import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError } from '../../../shared/domain/domain-error.js';
import {
  ALL_SHIFT_SCENARIOS,
  assertDisjointPartitions,
  buildSanMiguelCatalog,
  createDeterministicRng,
  generateSimulatedShift,
  getDefaultPartitionSeeds,
  simulateTrueOperationDuration,
} from './shift-simulator.service.js';

describe('Iteration 3 — Reproducible Shift Simulator & Disjoint Partitions', () => {
  it('reproduces identical external events for the same scenario and seed', () => {
    for (const scenario of ALL_SHIFT_SCENARIOS) {
      const a = generateSimulatedShift(scenario, 'eval', 3001);
      const b = generateSimulatedShift(scenario, 'eval', 3001);
      assert.deepEqual(a, b);
    }
  });

  it('generates ground-truth durations independently of FM predictions', () => {
    const catalog = buildSanMiguelCatalog();
    const lomo = catalog.find((d) => d.id === 'dish-lomo')!;
    const carneStep = lomo.steps[0]!;

    const d1 = simulateTrueOperationDuration({
      dishId: lomo.id,
      stepId: carneStep.id,
      stepFamily: carneStep.stepFamily,
      stationId: 'st-plancha',
      baseDurationMinutes: carneStep.baseDurationMinutes,
      courseWave: 2,
      quantityOrBatch: 1,
      concurrentStationLoad: 3,
      kitchenSaturationRatio: 0.78,
      peakPeriod: 'hora_punta',
      isFallbackStation: false,
      cookCapacityRatio: 1,
      rng: createDeterministicRng(42),
    });

    const dFallback = simulateTrueOperationDuration({
      dishId: lomo.id,
      stepId: carneStep.id,
      stepFamily: carneStep.stepFamily,
      stationId: 'st-parrilla',
      baseDurationMinutes: carneStep.baseDurationMinutes,
      courseWave: 2,
      quantityOrBatch: 1,
      concurrentStationLoad: 3,
      kitchenSaturationRatio: 0.78,
      peakPeriod: 'hora_punta',
      isFallbackStation: true,
      cookCapacityRatio: 1,
      rng: createDeterministicRng(42),
    });

    assert.ok(d1 > 0 && Number.isFinite(d1));
    assert.ok(dFallback > d1);
  });

  it('enforces disjoint train, tune, and eval partitions with 30 eval seeds', () => {
    const partitions = getDefaultPartitionSeeds();
    assert.equal(partitions.eval.length, 30);
    assertDisjointPartitions(partitions);

    assert.throws(
      () =>
        assertDisjointPartitions({
          train: [1000, 3000],
          tune: [2000],
          eval: [3000],
        }),
      ValidationError
    );
  });
});
