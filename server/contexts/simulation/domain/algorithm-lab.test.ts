import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  explainFmPrediction,
  predictDurationFromModel,
  trainFactorizationMachine,
} from '../../planning/domain/factorization-machine.service.js';
import { ActiveFmModel, FmTrainingRow } from '../../planning/domain/fm.types.js';
import { PlanningRepository } from '../../planning/domain/planning.repository.js';
import {
  ComparePlanningLabUseCase,
  PreviewFmTrainingUseCase,
  RunSimulationLabUseCase,
} from '../application/algorithm-lab.use-cases.js';
import {
  buildSanMiguelCatalog,
  createDeterministicRng,
  simulateTrueOperationDuration,
} from './shift-simulator.service.js';

function buildSampleRows(count: number): FmTrainingRow[] {
  const catalog = buildSanMiguelCatalog();
  const rng = createDeterministicRng(4242);
  const rows: FmTrainingRow[] = [];
  for (let i = 0; i < count; i++) {
    const dish = catalog[i % catalog.length]!;
    const step = dish.steps[i % dish.steps.length]!;
    const useFallback = Boolean(step.fallbackStationId) && i % 3 === 0;
    const stationId = useFallback ? step.fallbackStationId! : step.primaryStationId;
    const peakPeriod = i % 2 === 0 ? 'hora_punta' : 'valle';
    const load = peakPeriod === 'hora_punta' ? 3 : 1;
    const sat = peakPeriod === 'hora_punta' ? 0.75 : 0.3;
    const actualDurationMinutes = simulateTrueOperationDuration({
      dishId: dish.id,
      stepId: step.id,
      stepFamily: step.stepFamily,
      stationId,
      baseDurationMinutes: step.baseDurationMinutes,
      courseWave: dish.defaultCourseWave,
      quantityOrBatch: 1 + (i % 2),
      concurrentStationLoad: load,
      kitchenSaturationRatio: sat,
      peakPeriod,
      isFallbackStation: useFallback,
      cookCapacityRatio: 1,
      rng,
    });
    rows.push({
      dishId: dish.id,
      recipeStepId: step.id,
      stepFamily: step.stepFamily,
      stationId,
      courseWave: dish.defaultCourseWave,
      quantityOrBatch: 1 + (i % 2),
      isFallbackStation: useFallback,
      concurrentStationLoad: load,
      kitchenSaturationRatio: sat,
      peakPeriod,
      baseDurationMinutes: step.baseDurationMinutes,
      actualDurationMinutes,
    });
  }
  return rows;
}

function createInMemoryPlanningRepo(rows: FmTrainingRow[]): PlanningRepository {
  let activeModel: ActiveFmModel | null = null;
  return {
    getTrainingRows: () => rows,
    getTrainingDataBreakdown: () => ({
      localSeedCount: rows.length,
      externalDatasetCount: 0,
      shiftCapturedCount: 0,
      totalCount: rows.length,
    }),
    saveTrainedFmModel: (metrics, weights) => {
      activeModel = { metrics, weights, approvedByChef: true };
    },
    getActiveFmModel: () => activeModel,
    getStationCapacities: () => [
      { id: 'st-parrilla', name: 'Parrilla', parallelCapacity: 2, status: 'operativa' },
      { id: 'st-freidora', name: 'Freidora', parallelCapacity: 2, status: 'operativa' },
      { id: 'st-plancha', name: 'Plancha', parallelCapacity: 2, status: 'operativa' },
      { id: 'st-frios', name: 'Fríos/Emplatado', parallelCapacity: 3, status: 'operativa' },
    ],
    getSchedulableOperations: () => [],
    getCompletedWaveOffsets: () => new Map(),
    applyPlannedAssignments: () => {},
    saveScheduleSnapshot: () => {},
  };
}

describe('Algorithm Lab Telemetry & Use Cases', () => {
  it('records epochHistory and splitInfo during FM training and matches explainFmPrediction with predictDurationFromModel', () => {
    const rows = buildSampleRows(240);
    const trained = trainFactorizationMachine(rows, '2026-12-04T00:00:00.000Z');
    const history = trained.metrics.epochHistory ?? [];

    assert.equal(history.length, trained.metrics.epochsTrained);
    assert.ok(history.length >= 11 && history.length <= 85);
    assert.equal(history.filter((e) => e.isBest).length, 1);
    assert.deepEqual(trained.metrics.splitInfo, {
      totalRows: 240,
      trainCount: 192,
      valCount: 48,
    });

    const activeModel: ActiveFmModel = {
      metrics: trained.metrics,
      weights: trained.weights,
      approvedByChef: true,
    };

    const sampleInput = {
      dishId: 'dish-lomo',
      recipeStepId: 'st-lomo-carne',
      stepFamily: 'salteado' as const,
      stationId: 'st-plancha',
      courseWave: 2,
      quantityOrBatch: 2,
      isFallbackStation: false,
      concurrentStationLoad: 3,
      kitchenSaturationRatio: 0.78,
      peakPeriod: 'hora_punta' as const,
      baseDurationMinutes: 5.0,
    };

    const pred = predictDurationFromModel(activeModel, sampleInput);
    const explained = explainFmPrediction(activeModel, sampleInput);
    assert.equal(explained.durationMinutes, pred.durationMinutes);
    assert.equal(explained.source, pred.source);
    assert.equal(explained.factorInteractions.length, 6);

    const lowR2Model: ActiveFmModel = {
      ...activeModel,
      metrics: { ...activeModel.metrics, r2: 0.25 },
    };
    const fallbackExplained = explainFmPrediction(lowR2Model, sampleInput);
    assert.equal(fallbackExplained.source, 'base');
    assert.equal(fallbackExplained.fallbackReason, 'r2_bajo_umbral');
    assert.equal(fallbackExplained.durationMinutes, 5.0);
  });

  it('runs PreviewFmTrainingUseCase, ComparePlanningLabUseCase (with outage), and RunSimulationLabUseCase cleanly', () => {
    const repo = createInMemoryPlanningRepo(buildSampleRows(240));
    const fmPreview = new PreviewFmTrainingUseCase(repo).execute('2026-12-04T00:00:00.000Z');
    assert.ok(fmPreview.samplePredictions.length >= 4);
    assert.equal(fmPreview.dataBreakdown.totalCount, 240);

    const compareNormal = new ComparePlanningLabUseCase(repo).execute({ sourceMode: 'demo_rush_hour' });
    assert.equal(compareNormal.comparison.fjsspValid, true);
    assert.equal(compareNormal.comparison.fifoValid, true);
    assert.equal(compareNormal.comparison.budgetExhausted, false);

    const compareOutage = new ComparePlanningLabUseCase(repo).execute({
      sourceMode: 'demo_rush_hour',
      outOfServiceStationIds: ['st-plancha'],
    });
    assert.equal(compareOutage.comparison.fjsspValid, true);
    assert.ok(compareOutage.summary.fallbackAssignedCount > 0);

    const simResult = new RunSimulationLabUseCase().execute({
      scenario: 'hora_punta_carta_menu',
      seed: 3000,
    });
    assert.equal(simResult.allValid, true);
    assert.equal(simResult.variants.length, 4);
  });
});
