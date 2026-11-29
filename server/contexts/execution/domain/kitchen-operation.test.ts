import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConflictError, ValidationError } from '../../../shared/domain/domain-error.js';
import {
  assertOperationCanComplete,
  assertOperationCanStart,
  computeActualDurationMinutes,
  computeRemainingStationSlots,
  KitchenOperationEntity,
} from './kitchen-operation.entity.js';
import { CompleteOperationUseCase } from '../application/operation.use-cases.js';
import { OperationRepository } from './operation.repository.js';

describe('Execution Domain — KitchenOperation', () => {
  const baseOp: KitchenOperationEntity = {
    id: 'op-1',
    orderId: 'ord-1',
    orderUnitId: 'unit-1',
    dishId: 'dish-1',
    tableId: 't-1',
    stepOrder: 2,
    courseWave: 2,
    operationName: 'Emplatar',
    assignedStationId: 'st-emplatado',
    status: 'pendiente',
    estimatedDurationMinutes: 3,
    startedAt: null,
  };

  it('rejects starting an operation when previous step is incomplete', () => {
    assert.throws(() => assertOperationCanStart(baseOp, 1), ValidationError);
  });

  it('rejects starting an operation that is already in progress', () => {
    assert.throws(
      () => assertOperationCanStart({ ...baseOp, status: 'en_curso' }, 0),
      ConflictError
    );
  });

  it('rejects completing an already completed operation', () => {
    assert.throws(
      () => assertOperationCanComplete({ ...baseOp, status: 'completada' }),
      ConflictError
    );
  });

  it('rejects completing a pending or cancelled operation without start', () => {
    assert.throws(
      () => assertOperationCanComplete({ ...baseOp, status: 'pendiente', startedAt: null }),
      ValidationError
    );
    assert.throws(
      () => assertOperationCanComplete({ ...baseOp, status: 'cancelada', startedAt: null }),
      ValidationError
    );
    assert.throws(
      () => assertOperationCanComplete({ ...baseOp, status: 'en_curso', startedAt: null }),
      ValidationError
    );
  });

  it('computes actual duration from startedAt and explicit nowMs', () => {
    const startIso = '2026-11-28T12:00:00.000Z';
    const endMs = Date.parse('2026-11-28T12:04:30.000Z');
    assert.equal(computeActualDurationMinutes(startIso, endMs), 4.5);
    assert.throws(() => computeActualDurationMinutes(null, endMs), ValidationError);
  });

  it('records real saturation and operationId when completing an in-progress operation', () => {
    const recordedSamples: Array<Record<string, unknown>> = [];
    const op: KitchenOperationEntity = {
      ...baseOp,
      status: 'en_curso',
      startedAt: '2026-11-28T12:00:00.000Z',
    };

    const fakeRepo: OperationRepository = {
      findOperationById: () => op,
      findRawOperationRow: () => null,
      countIncompletePreviousSteps: () => 0,
      markOperationInProgress: () => {},
      markUnitAndOrderInProgress: () => {},
      listPendingBatchCandidates: () => [],
      getStationCapacityAndActiveLoad: () => ({ parallelCapacity: 2, activeInProgressCount: 1 }),
      getKitchenLoadSnapshot: () => ({ activeOpsCount: 1, totalOperationalCapacity: 9 }),
      markOperationCompleted: () => {},
      recordFmTrainingSample: (params) => {
        recordedSamples.push(params);
      },
      syncOrderAndTableProgressOnCompletion: () => {},
    };

    const res = new CompleteOperationUseCase(fakeRepo).execute(
      op.id,
      'usr-cook-1',
      '2026-11-28T12:03:00.000Z'
    );

    assert.equal(res.actualMinutes, 3);
    assert.equal(recordedSamples.length, 1);
    assert.equal(recordedSamples[0]?.operationId, op.id);
    assert.equal(recordedSamples[0]?.peakPeriod, 'valle');
    assert.equal(recordedSamples[0]?.kitchenSaturationRatio, 0.17);
  });

  it('calculates remaining station slots safely', () => {
    assert.equal(computeRemainingStationSlots(2, 1), 1);
    assert.equal(computeRemainingStationSlots(2, 3), 0);
  });
});
