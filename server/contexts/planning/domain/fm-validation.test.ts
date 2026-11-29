import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  predictDurationFromModel,
  predictRaw,
  trainFactorizationMachine,
} from './factorization-machine.service.js';
import { canChefApproveFmModel, evaluateFmAgainstReferences } from './fm-evaluation.service.js';
import { ActiveFmModel, FmModelWeights, FmTrainingRow } from './fm.types.js';
import {
  buildSanMiguelCatalog,
  createDeterministicRng,
  simulateTrueOperationDuration,
} from '../../simulation/domain/shift-simulator.service.js';

describe('Iteration 4 — Factorization Machine Validation & Fallback', () => {
  it('matches manual linear + second-order interaction calculation for known weights', () => {
    // 2 características activas: f1 (x=1), f2 (x=2)
    // w0 = 3, w[f1] = 0.5, w[f2] = 0.8
    // v[f1] = [1, 2], v[f2] = [3, -1]
    // linear = 3 + 0.5*1 + 0.8*2 = 5.1
    // f=0: sumVx = 1*1 + 3*2 = 7, sumVxSq = 1^2 + 6^2 = 37 => 0.5*(49 - 37) = 6
    // f=1: sumVx = 2*1 + (-1)*2 = 0, sumVxSq = 4 + 4 = 8 => 0.5*(0 - 8) = -4
    // total = 5.1 + 6 - 4 = 7.1
    const weights: FmModelWeights = {
      w0: 3,
      w: { f1: 0.5, f2: 0.8 },
      v: { f1: [1, 2], f2: [3, -1] },
      k: 2,
      meanY: 5,
      stdY: 1,
    };
    const raw = predictRaw(
      [
        ['f1', 1],
        ['f2', 2],
      ],
      weights
    );
    assert.ok(Math.abs(raw - 7.1) < 1e-9);
  });

  it('falls back to configured recipe duration with explicit reason when model is absent, unapproved, invalid, or uncovered', () => {
    const baseInput = {
      dishId: 'dish-lomo',
      recipeStepId: 'st-lomo-carne',
      stepFamily: 'salteado' as const,
      stationId: 'st-plancha',
      courseWave: 2,
      concurrentStationLoad: 2,
      kitchenSaturationRatio: 0.5,
      peakPeriod: 'valle' as const,
      baseDurationMinutes: 5.0,
    };

    const absent = predictDurationFromModel(null, baseInput);
    assert.equal(absent.source, 'base');
    assert.equal(absent.durationMinutes, 5.0);
    assert.equal(absent.fallbackReason, 'modelo_ausente');

    const dummyModel: ActiveFmModel = {
      metrics: {
        modelVersion: 'fm-v2.0',
        trainingRowsCount: 100,
        maeMin: 0.5,
        mapePct: 10,
        r2: 0.85,
        trainedAt: '2026-11-28T00:00:00.000Z',
      },
      weights: { w0: 4, w: {}, v: {}, k: 2, meanY: 4, stdY: 1 },
      approvedByChef: false,
    };

    const unapproved = predictDurationFromModel(dummyModel, baseInput);
    assert.equal(unapproved.source, 'base');
    assert.equal(unapproved.fallbackReason, 'modelo_no_aprobado_chef');

    const uncovered = predictDurationFromModel(
      { ...dummyModel, approvedByChef: true, coveredPairs: ['other-step::st-plancha'] },
      baseInput
    );
    assert.equal(uncovered.source, 'base');
    assert.equal(uncovered.fallbackReason, 'combinacion_sin_cobertura');

    const familyBlocked = predictDurationFromModel(
      { ...dummyModel, approvedByChef: true, fallbackFamilies: ['salteado'] },
      baseInput
    );
    assert.equal(familyBlocked.source, 'base');
    assert.equal(familyBlocked.fallbackReason, 'familia_respaldo:salteado');

    assert.equal(canChefApproveFmModel('chef_ejecutivo'), true);
    assert.equal(canChefApproveFmModel('cocinero'), false);
  });

  it('evaluates Plancha vs Parrilla alternatives and reduces MAE >= 10% over recipe & historical mean on reserved rows', () => {
    const catalog = buildSanMiguelCatalog();
    const rng = createDeterministicRng(20261128);

    const buildRows = (count: number): FmTrainingRow[] => {
      const rows: FmTrainingRow[] = [];
      for (let i = 0; i < count; i++) {
        const dish = catalog[i % catalog.length]!;
        const step = dish.steps[i % dish.steps.length]!;
        const useFallback = Boolean(step.fallbackStationId) && i % 3 === 0;
        const stationId = useFallback ? step.fallbackStationId! : step.primaryStationId;
        const peakPeriod = rng() > 0.45 ? 'hora_punta' : 'valle';
        const concurrentStationLoad =
          peakPeriod === 'hora_punta' ? 2 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 2);
        const kitchenSaturationRatio =
          peakPeriod === 'hora_punta'
            ? Number((0.6 + rng() * 0.35).toFixed(2))
            : Number((0.2 + rng() * 0.3).toFixed(2));
        const qty = 1 + (i % 2);
        const actualDurationMinutes = simulateTrueOperationDuration({
          dishId: dish.id,
          stepId: step.id,
          stepFamily: step.stepFamily,
          stationId,
          baseDurationMinutes: step.baseDurationMinutes,
          courseWave: dish.defaultCourseWave,
          quantityOrBatch: qty,
          concurrentStationLoad,
          kitchenSaturationRatio,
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
          quantityOrBatch: qty,
          isFallbackStation: useFallback,
          concurrentStationLoad,
          kitchenSaturationRatio,
          peakPeriod,
          baseDurationMinutes: step.baseDurationMinutes,
          actualDurationMinutes,
        });
      }
      return rows;
    };

    const trainRows = buildRows(320);
    const evalRows = buildRows(120);
    const trained = trainFactorizationMachine(trainRows, '2026-11-28T12:00:00.000Z');
    const activeModel: ActiveFmModel = {
      metrics: trained.metrics,
      weights: trained.weights,
      approvedByChef: true,
    };

    const report = evaluateFmAgainstReferences(activeModel, trainRows, evalRows);
    assert.equal(report.evalCount, 120);
    assert.equal(report.fmCoveragePct + report.baseFallbackPct, 100);
    assert.ok(report.fmMaeMin < report.bestReferenceMaeMin, `FM MAE ${report.fmMaeMin} vs Ref ${report.bestReferenceMaeMin}`);
    assert.ok(report.passesTenPercentRule, `MAE reduction ${report.maeReductionPct}% should be >= 10%`);

    // Mismo paso (Lomo carne) en Plancha vs Parrilla
    const predPlancha = predictDurationFromModel(activeModel, {
      dishId: 'dish-lomo',
      recipeStepId: 'st-lomo-carne',
      stepFamily: 'salteado',
      stationId: 'st-plancha',
      courseWave: 2,
      concurrentStationLoad: 3,
      kitchenSaturationRatio: 0.75,
      peakPeriod: 'hora_punta',
      baseDurationMinutes: 5.0,
      isFallbackStation: false,
    });
    const predParrilla = predictDurationFromModel(activeModel, {
      dishId: 'dish-lomo',
      recipeStepId: 'st-lomo-carne',
      stepFamily: 'salteado',
      stationId: 'st-parrilla',
      courseWave: 2,
      concurrentStationLoad: 3,
      kitchenSaturationRatio: 0.75,
      peakPeriod: 'hora_punta',
      baseDurationMinutes: 5.0,
      isFallbackStation: true,
    });
    assert.equal(predPlancha.source, 'fm_v1');
    assert.equal(predParrilla.source, 'fm_v1');
    assert.notEqual(predPlancha.durationMinutes, predParrilla.durationMinutes);
  });
});
