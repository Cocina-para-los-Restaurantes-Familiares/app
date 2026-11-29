import { Request, Response, Router } from 'express';
import { nowIso } from '../../../utils/crypto.js';
import { requireRoles } from '../../iam/infrastructure/auth.middleware.js';
import {
  buildAcceptedOutcome,
  executeIdempotentMutation,
} from '../../sync/infrastructure/http-mutation.adapter.js';
import { RetrainFmModelUseCase } from '../application/retrain-fm-model.use-case.js';
import { SqlitePlanningRepository } from './sqlite-planning.repository.js';

export function createPlanningRouter(): Router {
  const router = Router();

  router.post('/fm/retrain', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['chef_ejecutivo', 'jefe_cocina', 'admin_local', 'dueno']);
    if (!actor) return;

    executeIdempotentMutation(req, res, actor, '/api/fm/retrain', (db, clientMutationId) => {
      const metrics = new RetrainFmModelUseCase(new SqlitePlanningRepository(db)).execute(nowIso());
      return buildAcceptedOutcome(db, clientMutationId, actor, {
        incrementKitchenVersion: false,
        currentEntity: { metrics },
        audit: {
          action: 'REENTRENAR_FM',
          entityType: 'fm_model',
          entityId: metrics.modelVersion,
          detail: `MAE=${metrics.maeMin}m R²=${metrics.r2}`,
        },
      });
    });
  });

  return router;
}
