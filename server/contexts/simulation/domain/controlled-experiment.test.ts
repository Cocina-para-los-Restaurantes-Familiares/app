import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  runControlledShiftVariant,
  runFullControlledExperiment,
  trainSimulatorFmModel,
} from './controlled-experiment.service.js';
import { getDefaultPartitionSeeds } from './shift-simulator.service.js';

describe('Iteration 6 — Controlled 4-Variant Experiment & Seed Plan Validation', () => {
  it('validates all plans across 7 scenarios x 30 reserved eval seeds x 4 variants with zero violations', () => {
    const report = runFullControlledExperiment();
    assert.equal(report.evalSeedsPerScenario, 30);
    assert.equal(report.aggregates.length, 7 * 4);
    assert.equal(report.allPlansValid, true);
    for (const agg of report.aggregates) {
      assert.equal(agg.validPlansCount, 30);
    }
  });

  it('reconstructs end-to-end operation trace with FM alternatives, chosen station, plan, and realized execution', () => {
    const partitions = getDefaultPartitionSeeds();
    const fmModel = trainSimulatorFmModel(partitions.train);
    const outcome = runControlledShiftVariant({
      scenario: 'hora_punta_carta_menu',
      seed: partitions.eval[0]!,
      variant: 'fm_fjssp',
      fmModel,
    });

    assert.equal(outcome.planValid, true);
    assert.ok(outcome.traces.length > 0);
    const firstTrace = outcome.traces[0]!;
    assert.ok(firstTrace.chosenStationId.length > 0);
    assert.ok(Object.keys(firstTrace.stationPredictions).length >= 1);
    assert.ok(firstTrace.realizedEndMin > firstTrace.realizedStartMin);
  });
});
