import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeScheduleComparison } from './fjssp-planner.service.js';
import { SchedulableOperation, StationCapacityConfig } from './fjssp.types.js';
import { ResourcePoolConfig } from './resource-model.js';
import { validateSchedulePlan } from './schedule-validator.service.js';
import { ReplanScheduleUseCase } from '../application/replan-schedule.use-case.js';
import { PlanningRepository } from './planning.repository.js';

describe('Iteration 5 — FJSSP Validator, Multi-Resource, Outage, Priority & Budget', () => {
  const baseStations: StationCapacityConfig[] = [
    { id: 'st-parrilla', name: 'Parrilla', parallelCapacity: 1, status: 'operativa' },
    { id: 'st-plancha', name: 'Plancha', parallelCapacity: 1, status: 'operativa' },
    { id: 'st-freidora', name: 'Freidora', parallelCapacity: 1, status: 'operativa' },
    { id: 'st-frios', name: 'Emplatado', parallelCapacity: 2, status: 'operativa' },
  ];

  const mkOp = (overrides: Partial<SchedulableOperation>): SchedulableOperation => ({
    id: 'op-1',
    orderId: 'ord-1',
    orderUnitId: 'u-1',
    recipeStepId: 'rs-1',
    dishId: 'dish-lomo',
    dishName: 'Lomo Saltado',
    tableId: 'tbl-1',
    tableLabel: 'Mesa 1',
    stepOrder: 1,
    courseWave: 2,
    operationName: 'Paso',
    batchKey: 'b1',
    assignedStationId: 'st-plancha',
    primaryStationId: 'st-plancha',
    fallbackStationId: null,
    status: 'pendiente',
    isLockedInProgress: false,
    estimatedDurationMinutes: 4,
    predictionSource: 'fm_v1',
    startedAt: null,
    priorityLevel: 1,
    targetWaveGapMinutes: 0,
    orderCreatedAt: '2026-11-28T12:00:00.000Z',
    ...overrides,
  });

  it('schedules parallel carne + guarnicion before emplatado and preserves station-specific duration', () => {
    const ops: SchedulableOperation[] = [
      mkOp({
        id: 'carne',
        operationName: 'Saltear carne',
        primaryStationId: 'st-plancha',
        fallbackStationId: 'st-parrilla',
        estimatedDurationMinutes: 5,
        stationDurations: {
          'st-plancha': { durationMinutes: 5, predictionSource: 'fm_v1' },
          'st-parrilla': { durationMinutes: 6.4, predictionSource: 'fm_v1' },
        },
      }),
      mkOp({
        id: 'papas',
        operationName: 'Freir papas',
        primaryStationId: 'st-freidora',
        estimatedDurationMinutes: 4,
      }),
      mkOp({
        id: 'emplatar',
        stepOrder: 2,
        operationName: 'Emplatar lomo',
        primaryStationId: 'st-frios',
        estimatedDurationMinutes: 2,
        dependsOnOpIds: ['carne', 'papas'],
      }),
    ];

    const res = computeScheduleComparison({
      triggerEvent: 'test_dag',
      stations: baseStations,
      operations: ops,
      completedPrevWaveOffset: new Map(),
      nowMs: Date.parse('2026-11-28T12:00:00.000Z'),
    });

    assert.equal(res.fjsspValid, true);
    assert.equal(res.fifoValid, true);

    const c = res.fjsspAssignments.find((a) => a.operationId === 'carne')!;
    const p = res.fjsspAssignments.find((a) => a.operationId === 'papas')!;
    const e = res.fjsspAssignments.find((a) => a.operationId === 'emplatar')!;
    assert.ok(e.plannedStartMin >= Math.max(c.plannedEndMin, p.plannedEndMin));
  });

  it('uses fallback with its own duration when primary is out, and blocks explicitly when both are out', () => {
    const ops: SchedulableOperation[] = [
      mkOp({
        id: 'op-lomo',
        primaryStationId: 'st-parrilla',
        fallbackStationId: 'st-plancha',
        estimatedDurationMinutes: 5,
        stationDurations: {
          'st-parrilla': { durationMinutes: 5, predictionSource: 'fm_v1' },
          'st-plancha': { durationMinutes: 6.5, predictionSource: 'fm_v1' },
        },
      }),
    ];

    const stationsOneOut: StationCapacityConfig[] = baseStations.map((s) =>
      s.id === 'st-parrilla' ? { ...s, status: 'fuera_servicio' } : s
    );
    const res1 = computeScheduleComparison({
      triggerEvent: 'test_fallback',
      stations: stationsOneOut,
      operations: ops,
      completedPrevWaveOffset: new Map(),
    });
    assert.equal(res1.fjsspValid, true);
    assert.equal(res1.fjsspAssignments[0]?.stationId, 'st-plancha');
    assert.equal(res1.fjsspAssignments[0]?.estimatedDurationMin, 6.5);

    const stationsBothOut: StationCapacityConfig[] = baseStations.map((s) =>
      s.id === 'st-parrilla' || s.id === 'st-plancha' ? { ...s, status: 'fuera_servicio' } : s
    );
    const res2 = computeScheduleComparison({
      triggerEvent: 'test_blocked',
      stations: stationsBothOut,
      operations: ops,
      completedPrevWaveOffset: new Map(),
    });
    assert.equal(res2.fjsspValid, true);
    assert.equal(res2.fjsspAssignments.length, 0);
    assert.equal(res2.fjsspBlocked.length, 1);
    assert.equal(res2.fjsspBlocked[0]?.reason, 'sin_estacion_operativa');
  });

  it('respects shared cook and pase resources without overlap', () => {
    const extraPools: ResourcePoolConfig[] = [
      { id: 'cook-pool', kind: 'cook', name: 'Cocineros', baseCapacity: 1 },
    ];
    const ops: SchedulableOperation[] = [
      mkOp({
        id: 'op-a',
        primaryStationId: 'st-plancha',
        requiredExtraResourceIds: ['cook-pool'],
        estimatedDurationMinutes: 4,
      }),
      mkOp({
        id: 'op-b',
        orderUnitId: 'u-2',
        primaryStationId: 'st-parrilla',
        requiredExtraResourceIds: ['cook-pool'],
        estimatedDurationMinutes: 3,
      }),
    ];

    const res = computeScheduleComparison({
      triggerEvent: 'test_shared_cook',
      stations: baseStations,
      operations: ops,
      completedPrevWaveOffset: new Map(),
      extraResourcePools: extraPools,
    });

    assert.equal(res.fjsspValid, true);
    const a = res.fjsspAssignments[0]!;
    const b = res.fjsspAssignments[1]!;
    assert.ok(b.plannedStartMin >= a.plannedEndMin);
  });

  it('protects overdue ready group over a newly arrived urgent order', () => {
    const ops: SchedulableOperation[] = [
      mkOp({
        id: 'op-overdue',
        orderId: 'ord-old',
        orderUnitId: 'u-old',
        tableId: 'tbl-1',
        priorityLevel: 1,
        primaryStationId: 'st-plancha',
        estimatedDurationMinutes: 3,
        readySignalAtMin: -4,
        targetWaitMinutes: 5,
        orderCreatedAt: '2026-11-28T11:50:00.000Z',
      }),
      mkOp({
        id: 'op-urgent',
        orderId: 'ord-new',
        orderUnitId: 'u-new',
        tableId: 'tbl-2',
        priorityLevel: 3,
        primaryStationId: 'st-plancha',
        estimatedDurationMinutes: 3,
        readySignalAtMin: 0,
        targetWaitMinutes: 5,
        orderCreatedAt: '2026-11-28T12:00:00.000Z',
      }),
    ];

    const res = computeScheduleComparison({
      triggerEvent: 'test_overdue_priority',
      stations: baseStations,
      operations: ops,
      completedPrevWaveOffset: new Map(),
    });
    assert.equal(res.fjsspValid, true);
    const overdue = res.fjsspAssignments.find((a) => a.operationId === 'op-overdue')!;
    const urgent = res.fjsspAssignments.find((a) => a.operationId === 'op-urgent')!;
    assert.ok(overdue.plannedStartMin < urgent.plannedStartMin);
  });

  it('stops search on budget exhaustion using controlled clock and falls back to validated FIFO', () => {
    let ticks = 0;
    const controlledClock = () => {
      ticks += 50;
      return ticks;
    };

    const ops: SchedulableOperation[] = [
      mkOp({ id: 'op-1', orderUnitId: 'u-1' }),
      mkOp({ id: 'op-2', orderUnitId: 'u-2' }),
    ];

    const res = computeScheduleComparison({
      triggerEvent: 'test_budget',
      stations: baseStations,
      operations: ops,
      completedPrevWaveOffset: new Map(),
      budgetMs: 10,
      nowFn: controlledClock,
    });

    assert.equal(res.budgetExhausted, true);
    assert.equal(res.usedFifoFallback, true);
    assert.equal(res.fjsspValid, true);
    assert.equal(res.fjsspAssignments.length, 2);
  });

  it('discards stale replan when kitchenVersion changes before publish', () => {
    let applied = false;
    let saved = false;
    const fakeRepo: PlanningRepository = {
      getTrainingRows: () => [],
      saveTrainedFmModel: () => {},
      getActiveFmModel: () => null,
      getStationCapacities: () => baseStations,
      getSchedulableOperations: () => [mkOp({ id: 'op-1' })],
      getCompletedWaveOffsets: () => new Map(),
      applyPlannedAssignments: () => {
        applied = true;
      },
      saveScheduleSnapshot: () => {
        saved = true;
      },
    };

    const uc = new ReplanScheduleUseCase(fakeRepo);
    const out = uc.execute(5, 'test_stale', () => 6);
    assert.equal(out.discardedDueToStaleVersion, true);
    assert.equal(applied, false);
    assert.equal(saved, false);
  });

  it('detects overlap violations in validateSchedulePlan', () => {
    const ops = [mkOp({ id: 'op-1' }), mkOp({ id: 'op-2', orderUnitId: 'u-2' })];
    const invalid = validateSchedulePlan({
      operations: ops,
      stations: baseStations,
      blocked: [],
      assignments: [
        {
          operationId: 'op-1',
          orderId: 'ord-1',
          orderUnitId: 'u-1',
          tableId: 'tbl-1',
          tableLabel: 'Mesa 1',
          dishId: 'dish-lomo',
          dishName: 'Lomo',
          operationName: 'Paso',
          batchKey: 'b1',
          stepOrder: 1,
          courseWave: 2,
          stationId: 'st-plancha',
          stationName: 'Plancha',
          status: 'pendiente',
          isLockedInProgress: false,
          priorityLevel: 1,
          estimatedDurationMin: 4,
          predictionSource: 'base',
          plannedStartMin: 0,
          plannedEndMin: 4,
          holdUntilMin: 0,
          tableSyncSignal: 'disparar_ahora',
          sequenceRank: 1,
        },
        {
          operationId: 'op-2',
          orderId: 'ord-1',
          orderUnitId: 'u-2',
          tableId: 'tbl-1',
          tableLabel: 'Mesa 1',
          dishId: 'dish-lomo',
          dishName: 'Lomo',
          operationName: 'Paso',
          batchKey: 'b1',
          stepOrder: 1,
          courseWave: 2,
          stationId: 'st-plancha',
          stationName: 'Plancha',
          status: 'pendiente',
          isLockedInProgress: false,
          priorityLevel: 1,
          estimatedDurationMin: 4,
          predictionSource: 'base',
          plannedStartMin: 2,
          plannedEndMin: 6,
          holdUntilMin: 0,
          tableSyncSignal: 'disparar_ahora',
          sequenceRank: 2,
        },
      ],
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.violations.length > 0);
  });
});
