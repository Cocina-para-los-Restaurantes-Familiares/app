import { Request, Response, Router } from 'express';
import { getDb } from '../../../db/connection.js';
import { DomainError } from '../../../shared/domain/domain-error.js';
import { requireRoles } from '../../iam/infrastructure/auth.middleware.js';
import { FmPredictionInput } from '../../planning/domain/fm.types.js';
import { SqlitePlanningRepository } from '../../planning/infrastructure/sqlite-planning.repository.js';
import {
  ComparePlanningLabUseCase,
  ExplainFmInferenceUseCase,
  PreviewFmTrainingUseCase,
  RunSimulationLabUseCase,
} from '../application/algorithm-lab.use-cases.js';
import { ShiftScenarioId } from '../domain/shift-simulator.service.js';

const LAB_ROLES = ['chef_ejecutivo', 'admin_local', 'dueno'] as const;

export function createLabRouter(): Router {
  const router = Router();

  router.post('/lab/fm/train-preview', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, [...LAB_ROLES]);
    if (!actor) return;

    try {
      const result = new PreviewFmTrainingUseCase(new SqlitePlanningRepository(getDb())).execute();
      res.json(result);
    } catch (err) {
      const status = err instanceof DomainError ? err.httpStatus : 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/lab/fm/explain', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, [...LAB_ROLES]);
    if (!actor) return;

    try {
      const body = (req.body ?? {}) as Partial<FmPredictionInput> & { simulateLowR2?: boolean };
      const input: FmPredictionInput = {
        dishId: String(body.dishId ?? 'dish-lomo'),
        recipeStepId: body.recipeStepId ? String(body.recipeStepId) : undefined,
        stepFamily: body.stepFamily,
        stationId: String(body.stationId ?? 'st-plancha'),
        courseWave: Number(body.courseWave ?? 2),
        quantityOrBatch: body.quantityOrBatch !== undefined ? Number(body.quantityOrBatch) : 1,
        isFallbackStation: Boolean(body.isFallbackStation),
        concurrentStationLoad: Number(body.concurrentStationLoad ?? 2),
        kitchenSaturationRatio: Number(body.kitchenSaturationRatio ?? 0.65),
        peakPeriod: body.peakPeriod === 'valle' ? 'valle' : 'hora_punta',
        baseDurationMinutes: Number(body.baseDurationMinutes ?? 5),
      };
      const explanation = new ExplainFmInferenceUseCase(new SqlitePlanningRepository(getDb())).execute(
        input,
        { simulateLowR2: Boolean(body.simulateLowR2) }
      );
      res.json(explanation);
    } catch (err) {
      const status = err instanceof DomainError ? err.httpStatus : 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/lab/planning/compare', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, [...LAB_ROLES]);
    if (!actor) return;

    try {
      const body = (req.body ?? {}) as {
        outOfServiceStationIds?: string[];
        useFreshFm?: boolean;
        sourceMode?: 'live' | 'demo_rush_hour';
      };
      const result = new ComparePlanningLabUseCase(new SqlitePlanningRepository(getDb())).execute({
        outOfServiceStationIds: Array.isArray(body.outOfServiceStationIds)
          ? body.outOfServiceStationIds.map(String)
          : [],
        useFreshFm: body.useFreshFm !== false,
        sourceMode: body.sourceMode === 'live' ? 'live' : 'demo_rush_hour',
      });
      res.json(result);
    } catch (err) {
      const status = err instanceof DomainError ? err.httpStatus : 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/lab/simulation/run', (req: Request, res: Response) => {
    const actor = requireRoles(req, res, [...LAB_ROLES]);
    if (!actor) return;

    try {
      const body = (req.body ?? {}) as { scenario?: ShiftScenarioId; seed?: number };
      const result = new RunSimulationLabUseCase().execute({
        scenario: (body.scenario ?? 'hora_punta_carta_menu') as ShiftScenarioId,
        seed: Number(body.seed ?? 3000),
      });
      res.json(result);
    } catch (err) {
      const status = err instanceof DomainError ? err.httpStatus : 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  return router;
}
