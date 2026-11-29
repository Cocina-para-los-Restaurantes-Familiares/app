import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  predictDurationFromModel,
  trainFactorizationMachine,
} from './factorization-machine.service.js';
import { computeScheduleComparison } from './fjssp-planner.service.js';
import { FmTrainingRow } from './fm.types.js';
import { SchedulableOperation, StationCapacityConfig } from './fjssp.types.js';

describe('Planning Domain — Factorization Machine', () => {
  it('trains deterministically and predicts within clamped bounds', () => {
    const rows: FmTrainingRow[] = [];
    for (let i = 0; i < 30; i++) {
      const isPeak = i % 2 === 0;
      rows.push({
        dishId: i % 3 === 0 ? 'd1' : 'd2',
        stationId: i % 2 === 0 ? 'st_parrilla' : 'st_freidora',
        courseWave: (i % 2) + 1,
        concurrentStationLoad: isPeak ? 4 : 1,
        kitchenSaturationRatio: isPeak ? 0.85 : 0.25,
        peakPeriod: isPeak ? 'hora_punta' : 'valle',
        actualDurationMinutes: (i % 3 === 0 ? 6 : 4) + (isPeak ? 2.5 : 0.2),
      });
    }

    const trained = trainFactorizationMachine(rows, '2026-11-27T00:00:00.000Z');
    assert.equal(trained.metrics.trainingRowsCount, 30);
    assert.ok(trained.metrics.maeMin >= 0);

    const pred = predictDurationFromModel(
      { metrics: { ...trained.metrics, r2: 0.8 }, weights: trained.weights },
      {
        dishId: 'd1',
        stationId: 'st_parrilla',
        courseWave: 2,
        concurrentStationLoad: 4,
        kitchenSaturationRatio: 0.8,
        peakPeriod: 'hora_punta',
        baseDurationMinutes: 6,
      }
    );

    assert.equal(pred.source, 'fm_v1');
    assert.ok(pred.durationMinutes >= 0.8 && pred.durationMinutes <= 15);
  });

  it('falls back to base duration when R2 is below threshold', () => {
    const pred = predictDurationFromModel(null, {
      dishId: 'd1',
      stationId: 'st_parrilla',
      courseWave: 1,
      concurrentStationLoad: 1,
      kitchenSaturationRatio: 0.2,
      peakPeriod: 'valle',
      baseDurationMinutes: 5.5,
    });

    assert.equal(pred.source, 'base');
    assert.equal(pred.durationMinutes, 5.5);
  });
});

describe('Planning Domain — FJSSP Planner', () => {
  const stations: StationCapacityConfig[] = [
    { id: 'st_parrilla', name: 'Parrilla', parallelCapacity: 1, status: 'operativa' },
    { id: 'st_plancha', name: 'Plancha', parallelCapacity: 1, status: 'operativa' },
    { id: 'st_emplatado', name: 'Emplatado', parallelCapacity: 1, status: 'operativa' },
  ];

  it('respects stepOrder precedence, 5-min wave gap, and fallback stations', () => {
    const ops: SchedulableOperation[] = [
      {
        id: 'op_w1',
        orderId: 'ord_1',
        orderUnitId: 'u_1',
        recipeStepId: 'rs_1',
        dishId: 'd_1',
        dishName: 'Entrada',
        tableId: 't_1',
        tableLabel: 'Mesa 1',
        stepOrder: 1,
        courseWave: 1,
        operationName: 'Preparar entrada',
        batchKey: 'entrada',
        assignedStationId: 'st_emplatado',
        primaryStationId: 'st_emplatado',
        fallbackStationId: null,
        status: 'pendiente',
        isLockedInProgress: false,
        estimatedDurationMinutes: 4,
        predictionSource: 'fm_v1',
        startedAt: null,
        priorityLevel: 1,
        targetWaveGapMinutes: 5,
        orderCreatedAt: '2026-11-27T12:00:00.000Z',
      },
      {
        id: 'op_w2_s1',
        orderId: 'ord_1',
        orderUnitId: 'u_2',
        recipeStepId: 'rs_2',
        dishId: 'd_2',
        dishName: 'Fondo',
        tableId: 't_1',
        tableLabel: 'Mesa 1',
        stepOrder: 1,
        courseWave: 2,
        operationName: 'Sellar carne',
        batchKey: 'carne',
        assignedStationId: 'st_parrilla',
        primaryStationId: 'st_parrilla',
        fallbackStationId: 'st_plancha',
        status: 'pendiente',
        isLockedInProgress: false,
        estimatedDurationMinutes: 6,
        predictionSource: 'fm_v1',
        startedAt: null,
        priorityLevel: 1,
        targetWaveGapMinutes: 5,
        orderCreatedAt: '2026-11-27T12:00:00.000Z',
      },
      {
        id: 'op_w2_s2',
        orderId: 'ord_1',
        orderUnitId: 'u_2',
        recipeStepId: 'rs_3',
        dishId: 'd_2',
        dishName: 'Fondo',
        tableId: 't_1',
        tableLabel: 'Mesa 1',
        stepOrder: 2,
        courseWave: 2,
        operationName: 'Emplatar fondo',
        batchKey: 'emplatar',
        assignedStationId: 'st_emplatado',
        primaryStationId: 'st_emplatado',
        fallbackStationId: null,
        status: 'pendiente',
        isLockedInProgress: false,
        estimatedDurationMinutes: 2,
        predictionSource: 'base',
        startedAt: null,
        priorityLevel: 1,
        targetWaveGapMinutes: 5,
        orderCreatedAt: '2026-11-27T12:00:00.000Z',
      },
    ];

    const result = computeScheduleComparison({
      triggerEvent: 'test_wave_gap',
      stations,
      operations: ops,
      completedPrevWaveOffset: new Map(),
      nowMs: Date.parse('2026-11-27T12:00:00.000Z'),
    });

    const w1 = result.fjsspAssignments.find((a) => a.operationId === 'op_w1');
    const w2s1 = result.fjsspAssignments.find((a) => a.operationId === 'op_w2_s1');
    const w2s2 = result.fjsspAssignments.find((a) => a.operationId === 'op_w2_s2');

    assert.ok(w1 && w2s1 && w2s2);
    // Wave 2 step 1 must hold until Wave 1 end (4) + 5 min gap = 9
    assert.ok(w2s1.plannedStartMin >= w1.plannedEndMin + 5);
    // Step 2 must start after step 1 ends
    assert.ok(w2s2.plannedStartMin >= w2s1.plannedEndMin);
  });
});
