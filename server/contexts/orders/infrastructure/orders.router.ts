import { Request, Response, Router } from 'express';
import { newId, nowIso } from '../../../utils/crypto.js';
import { requireRoles } from '../../iam/infrastructure/auth.middleware.js';
import { PredictOperationDurationUseCase } from '../../planning/application/predict-operation-duration.use-case.js';
import { ReplanScheduleUseCase } from '../../planning/application/replan-schedule.use-case.js';
import { SqlitePlanningRepository } from '../../planning/infrastructure/sqlite-planning.repository.js';
import {
  assertExpectedKitchenVersion,
  buildAcceptedOutcome,
  executeIdempotentMutation,
} from '../../sync/infrastructure/http-mutation.adapter.js';
import { CreateOrderUseCase } from '../application/create-order.use-case.js';
import {
  CancelOrderUseCase,
  ChangeOrderPriorityUseCase,
  DeliverOrderUseCase,
  RequestExceptionUseCase,
  ResolveExceptionUseCase,
} from '../application/order.use-cases.js';
import { ExceptionDecision, ExceptionType } from '../domain/order.entity.js';
import { SqliteOrderRepository } from './sqlite-order.repository.js';

export function createOrdersRouter(): Router {
  const router = Router();

  router.post('/orders', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['mozo', 'chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;

    const { tableId, dinersCount, priorityLevel, notes, items } = req.body as {
      tableId: string;
      dinersCount?: number;
      priorityLevel?: number;
      notes?: string;
      items: Array<{ dishId: string; quantity: number; courseWave?: number; specialNotes?: string }>;
    };

    if (!tableId || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Mesa y al menos un plato son requeridos' });
      return;
    }

    executeIdempotentMutation(req, res, actor, '/api/orders', (db, clientMutationId) => {
      const planningRepo = new SqlitePlanningRepository(db);
      const predict = new PredictOperationDurationUseCase(planningRepo);
      const orderId = new CreateOrderUseCase(
        new SqliteOrderRepository(db),
        (input) => predict.execute(input),
        newId
      ).execute(
        {
          tableId,
          waiterId: actor.userId,
          dinersCount: dinersCount ?? 4,
          priorityLevel: priorityLevel ?? 1,
          notes,
          items,
        },
        nowIso()
      );

      const outcome = buildAcceptedOutcome(db, clientMutationId, actor, {
        httpStatus: 201,
        incrementKitchenVersion: true,
        currentEntity: { orderId },
        audit: {
          action: 'CREAR_PEDIDO',
          entityType: 'order',
          entityId: orderId,
          detail: `Pedido creado en mesa ${tableId}`,
        },
      });
      new ReplanScheduleUseCase(planningRepo).execute(
        outcome.ack.kitchenVersion,
        `nuevo_pedido:${orderId}`
      );
      return outcome;
    });
  });

  router.post('/orders/:id/deliver', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['mozo', 'chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const orderId = String(req.params.id);

    executeIdempotentMutation(req, res, actor, `/api/orders/${orderId}/deliver`, (db, clientMutationId) => {
      new DeliverOrderUseCase(new SqliteOrderRepository(db)).execute(orderId, nowIso());
      return buildAcceptedOutcome(db, clientMutationId, actor, {
        audit: {
          action: 'ENTREGAR_PEDIDO',
          entityType: 'order',
          entityId: orderId,
          detail: 'Pedido entregado en mesa',
        },
      });
    });
  });

  router.post('/orders/:id/cancel', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['mozo', 'chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const orderId = String(req.params.id);
    const { reason } = req.body as { reason?: string };

    executeIdempotentMutation(req, res, actor, `/api/orders/${orderId}/cancel`, (db, clientMutationId) => {
      const { auditDetail } = new CancelOrderUseCase(new SqliteOrderRepository(db)).execute(
        orderId,
        reason,
        nowIso()
      );
      const outcome = buildAcceptedOutcome(db, clientMutationId, actor, {
        audit: {
          action: 'CANCELAR_PEDIDO',
          entityType: 'order',
          entityId: orderId,
          detail: auditDetail,
        },
      });
      new ReplanScheduleUseCase(new SqlitePlanningRepository(db)).execute(
        outcome.ack.kitchenVersion,
        `cancelar_pre_inicio:${orderId}`
      );
      return outcome;
    });
  });

  router.post('/orders/:id/priority', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const orderId = String(req.params.id);
    const { priorityLevel, reason, expectedKitchenVersion } = req.body as {
      priorityLevel: number;
      reason: string;
      expectedKitchenVersion?: number;
    };

    if (!reason || reason.trim().length < 3) {
      res.status(400).json({ error: 'Motivo obligatorio para cambiar prioridad' });
      return;
    }

    executeIdempotentMutation(req, res, actor, `/api/orders/${orderId}/priority`, (db, clientMutationId) => {
      const repo = new SqliteOrderRepository(db);
      assertExpectedKitchenVersion(db, expectedKitchenVersion, {
        conflictReason: 'Versión de cocina desactualizada al cambiar prioridad',
        currentEntity: repo.findRawOrderRow(orderId),
        recordConflict: {
          clientMutationId,
          actor,
          entityType: 'order',
          entityId: orderId,
          attemptedAction: 'CAMBIAR_PRIORIDAD',
          rawBody: req.body,
        },
      });

      new ChangeOrderPriorityUseCase(repo).execute(orderId, priorityLevel, reason, nowIso());
      const outcome = buildAcceptedOutcome(db, clientMutationId, actor, {
        audit: {
          action: 'CAMBIAR_PRIORIDAD',
          entityType: 'order',
          entityId: orderId,
          detail: `Prioridad ${priorityLevel}: ${reason}`,
        },
      });
      new ReplanScheduleUseCase(new SqlitePlanningRepository(db)).execute(
        outcome.ack.kitchenVersion,
        `cambio_prioridad:${orderId}`
      );
      return outcome;
    });
  });

  router.post('/exceptions', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['mozo', 'chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const { orderId, requestType, reason } = req.body as {
      orderId: string;
      requestType: ExceptionType;
      reason: string;
    };

    if (!orderId || !reason) {
      res.status(400).json({ error: 'orderId y reason requeridos' });
      return;
    }

    executeIdempotentMutation(req, res, actor, '/api/exceptions', (db, clientMutationId) => {
      const exId = new RequestExceptionUseCase(new SqliteOrderRepository(db), newId).execute({
        orderId,
        requestedByUserId: actor.userId,
        requestType,
        reason,
        now: nowIso(),
      });

      return buildAcceptedOutcome(db, clientMutationId, actor, {
        httpStatus: 201,
        incrementKitchenVersion: false,
        audit: {
          action: 'SOLICITAR_EXCEPCION',
          entityType: 'exception_request',
          entityId: exId,
          detail: `${requestType}: ${reason}`,
        },
      });
    });
  });

  router.post('/exceptions/:id/resolve', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const exId = String(req.params.id);
    const { decision, resolutionNote, expectedKitchenVersion } = req.body as {
      decision: ExceptionDecision;
      resolutionNote?: string;
      expectedKitchenVersion?: number;
    };

    executeIdempotentMutation(req, res, actor, `/api/exceptions/${exId}/resolve`, (db, clientMutationId) => {
      assertExpectedKitchenVersion(db, expectedKitchenVersion, {
        conflictReason: 'Conflicto de versión al resolver excepción',
        currentEntity: db.prepare('SELECT * FROM exception_requests WHERE id = ?').get(exId) ?? null,
        recordConflict: {
          clientMutationId,
          actor,
          entityType: 'exception_request',
          entityId: exId,
          attemptedAction: 'RESOLVER_EXCEPCION',
          rawBody: req.body,
        },
      });

      new ResolveExceptionUseCase(new SqliteOrderRepository(db)).execute({
        exceptionId: exId,
        decision,
        resolvedByUserId: actor.userId,
        resolutionNote,
        now: nowIso(),
      });

      const outcome = buildAcceptedOutcome(db, clientMutationId, actor, {
        audit: {
          action: 'RESOLVER_EXCEPCION',
          entityType: 'exception_request',
          entityId: exId,
          detail: `${decision}`,
        },
      });
      new ReplanScheduleUseCase(new SqlitePlanningRepository(db)).execute(
        outcome.ack.kitchenVersion,
        `excepcion_${decision}:${exId}`
      );
      return outcome;
    });
  });

  return router;
}
