import { Request, Response, Router } from 'express';
import { bumpSystemState } from '../../../db/connection.js';
import { newId, nowIso } from '../../../utils/crypto.js';
import { requireActor } from '../../iam/infrastructure/auth.middleware.js';
import { CreateOrderUseCase } from '../../orders/application/create-order.use-case.js';
import { SqliteOrderRepository } from '../../orders/infrastructure/sqlite-order.repository.js';
import { PredictOperationDurationUseCase } from '../../planning/application/predict-operation-duration.use-case.js';
import { ReplanScheduleUseCase } from '../../planning/application/replan-schedule.use-case.js';
import { RetrainFmModelUseCase } from '../../planning/application/retrain-fm-model.use-case.js';
import { SqlitePlanningRepository } from '../../planning/infrastructure/sqlite-planning.repository.js';
import {
  buildAcceptedOutcome,
  executeIdempotentMutation,
  recordAuditEntry,
} from '../../sync/infrastructure/http-mutation.adapter.js';
import { LoadRushHourDemoUseCase, ResetDemoUseCase } from '../application/demo.use-cases.js';
import { SqliteDemoRepository } from './sqlite-demo.repository.js';

export function createDemoRouter(): Router {
  const router = Router();

  router.post('/demo/rush-hour', (req: Request, res: Response) => {
    const actor = requireActor(req, res);
    if (!actor) return;

    executeIdempotentMutation(req, res, actor, '/api/demo/rush-hour', (db, clientMutationId) => {
      const planningRepo = new SqlitePlanningRepository(db);
      const predict = new PredictOperationDurationUseCase(planningRepo);
      const useCase = new LoadRushHourDemoUseCase(
        new SqliteDemoRepository(db),
        new RetrainFmModelUseCase(planningRepo),
        new CreateOrderUseCase(new SqliteOrderRepository(db), (i) => predict.execute(i), newId),
        new ReplanScheduleUseCase(planningRepo)
      );

      let sys!: { kitchenVersion: number; eventSeq: number; serverTime: string };
      const payload = useCase.execute(nowIso(), () => {
        sys = bumpSystemState(db, true);
        return sys.kitchenVersion;
      });

      recordAuditEntry(
        db,
        sys.kitchenVersion,
        sys.eventSeq,
        actor,
        'DEMO_HORA_PUNTA',
        'system',
        'demo',
        `FM MAE=${payload.fmMetrics.maeMin}m R²=${payload.fmMetrics.r2} | FJSSP=${payload.scheduleSummary.fjsspMakespanMin}m vs FIFO=${payload.scheduleSummary.fifoMakespanMin}m`
      );

      return {
        httpStatus: 200,
        ack: {
          clientMutationId,
          status: 'accepted',
          kitchenVersion: sys.kitchenVersion,
          eventSeq: sys.eventSeq,
          serverTime: sys.serverTime,
          currentEntity: payload,
        },
        broadcast: true,
      };
    });
  });

  router.post('/demo/reset', (req: Request, res: Response) => {
    const actor = requireActor(req, res);
    if (!actor) return;

    executeIdempotentMutation(req, res, actor, '/api/demo/reset', (db, clientMutationId) => {
      new ResetDemoUseCase(new SqliteDemoRepository(db)).execute();
      return buildAcceptedOutcome(db, clientMutationId, actor, {
        incrementKitchenVersion: true,
      });
    });
  });

  return router;
}
