import { Request, Response, Router } from 'express';
import { nowIso } from '../../../utils/crypto.js';
import { requireRoles } from '../../iam/infrastructure/auth.middleware.js';
import { ReplanScheduleUseCase } from '../../planning/application/replan-schedule.use-case.js';
import { SqlitePlanningRepository } from '../../planning/infrastructure/sqlite-planning.repository.js';
import {
  assertExpectedKitchenVersion,
  buildAcceptedOutcome,
  executeIdempotentMutation,
} from '../../sync/infrastructure/http-mutation.adapter.js';
import { ToggleStationStatusUseCase } from '../application/toggle-station-status.use-case.js';
import { UpdateRecipeStepUseCase } from '../application/update-recipe-step.use-case.js';
import { StationStatus } from '../domain/station.entity.js';
import { SqliteCatalogRepository } from './sqlite-catalog.repository.js';

export function createCatalogRouter(): Router {
  const router = Router();

  router.post('/stations/:id/status', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const stationId = String(req.params.id);
    const { status, reason, expectedKitchenVersion } = req.body as {
      status: StationStatus;
      reason?: string;
      expectedKitchenVersion?: number;
    };

    executeIdempotentMutation(
      req,
      res,
      actor,
      `/api/stations/${stationId}/status`,
      (db, clientMutationId) => {
        const repo = new SqliteCatalogRepository(db);
        assertExpectedKitchenVersion(db, expectedKitchenVersion, {
          currentEntity: repo.findStationById(stationId),
          recordConflict: {
            clientMutationId,
            actor,
            entityType: 'station',
            entityId: stationId,
            attemptedAction: 'ESTADO_ESTACION',
            rawBody: req.body,
          },
        });

        new ToggleStationStatusUseCase(repo).execute({
          stationId,
          status,
          reason,
          now: nowIso(),
        });

        const outcome = buildAcceptedOutcome(db, clientMutationId, actor, {
          audit: {
            action: 'ESTADO_ESTACION',
            entityType: 'station',
            entityId: stationId,
            detail: `Estación ${status}: ${reason ?? ''}`,
          },
        });

        new ReplanScheduleUseCase(new SqlitePlanningRepository(db)).execute(
          outcome.ack.kitchenVersion,
          `estacion_${status}:${stationId}`
        );
        return outcome;
      }
    );
  });

  router.post('/recipes/:stepId', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, ['chef_ejecutivo', 'admin_local', 'dueno']);
    if (!actor) return;
    const stepId = String(req.params.stepId);
    const { baseDurationMinutes, fallbackStationId, instructions } = req.body as {
      baseDurationMinutes: number;
      fallbackStationId?: string | null;
      instructions?: string;
    };

    executeIdempotentMutation(
      req,
      res,
      actor,
      `/api/recipes/${stepId}`,
      (db, clientMutationId) => {
        new UpdateRecipeStepUseCase(new SqliteCatalogRepository(db)).execute({
          stepId,
          baseDurationMinutes,
          fallbackStationId,
          instructions,
          updatedBy: actor.userId,
          now: nowIso(),
        });

        const outcome = buildAcceptedOutcome(db, clientMutationId, actor, {
          audit: {
            action: 'EDITAR_RECETA',
            entityType: 'recipe_step',
            entityId: stepId,
            detail: `Nueva duración base: ${baseDurationMinutes} min`,
          },
        });

        new ReplanScheduleUseCase(new SqlitePlanningRepository(db)).execute(
          outcome.ack.kitchenVersion,
          `receta_actualizada:${stepId}`
        );
        return outcome;
      }
    );
  });

  return router;
}
