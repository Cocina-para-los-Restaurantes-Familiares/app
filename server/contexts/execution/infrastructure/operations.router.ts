import { Request, Response, Router } from 'express';
import { nowIso } from '../../../utils/crypto.js';
import { requireRoles } from '../../iam/infrastructure/auth.middleware.js';
import {
  buildAcceptedOutcome,
  executeIdempotentMutation,
} from '../../sync/infrastructure/http-mutation.adapter.js';
import {
  BatchStartOperationsUseCase,
  CompleteOperationUseCase,
  StartOperationUseCase,
} from '../application/operation.use-cases.js';
import { SqliteOperationRepository } from './sqlite-operation.repository.js';

export function createOperationsRouter(): Router {
  const router = Router();

  router.post('/operations/:id/start', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['cocinero', 'chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const allowedStationId = actor.activeRole === 'cocinero' ? actor.activeStationId : undefined;
    const opId = String(req.params.id);

    executeIdempotentMutation(
      req,
      res,
      actor,
      `/api/operations/${opId}/start`,
      (db, clientMutationId) => {
        const result = new StartOperationUseCase(new SqliteOperationRepository(db)).execute(
          opId,
          actor.userId,
          nowIso(),
          allowedStationId
        );
        return buildAcceptedOutcome(db, clientMutationId, actor, {
          currentEntity: result.updatedEntity,
          audit: {
            action: 'INICIAR_OPERACION',
            entityType: 'kitchen_operation',
            entityId: opId,
            detail: `Iniciada: ${result.operationName}`,
          },
        });
      }
    );
  });

  router.post('/operations/batch-start', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['cocinero', 'chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const allowedStationId = actor.activeRole === 'cocinero' ? actor.activeStationId : undefined;
    const { stationId, batchKey } = req.body as { stationId: string; batchKey: string };

    if (!stationId || !batchKey) {
      res.status(400).json({ error: 'stationId y batchKey requeridos' });
      return;
    }

    executeIdempotentMutation(
      req,
      res,
      actor,
      '/api/operations/batch-start',
      (db, clientMutationId) => {
        const startedIds = new BatchStartOperationsUseCase(
          new SqliteOperationRepository(db)
        ).execute(stationId, batchKey, actor.userId, nowIso(), allowedStationId);

        return buildAcceptedOutcome(db, clientMutationId, actor, {
          incrementKitchenVersion: startedIds.length > 0,
          broadcast: startedIds.length > 0,
          currentEntity: { startedIds },
          audit: {
            action: 'INICIAR_LOTE',
            entityType: 'station',
            entityId: stationId,
            detail: `Lote ${batchKey}: ${startedIds.length} operaciones iniciadas`,
          },
        });
      }
    );
  });

  router.post('/operations/:id/complete', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['cocinero', 'chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const allowedStationId = actor.activeRole === 'cocinero' ? actor.activeStationId : undefined;
    const opId = String(req.params.id);

    executeIdempotentMutation(
      req,
      res,
      actor,
      `/api/operations/${opId}/complete`,
      (db, clientMutationId) => {
        const { actualMinutes } = new CompleteOperationUseCase(
          new SqliteOperationRepository(db)
        ).execute(opId, actor.userId, nowIso(), allowedStationId);

        return buildAcceptedOutcome(db, clientMutationId, actor, {
          audit: {
            action: 'COMPLETAR_OPERACION',
            entityType: 'kitchen_operation',
            entityId: opId,
            detail: `Completada en ${actualMinutes} min`,
          },
        });
      }
    );
  });

  return router;
}
