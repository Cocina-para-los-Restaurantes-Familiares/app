import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConflictError } from '../../../shared/domain/domain-error.js';
import {
  assertOrderCanBeCancelledPreStart,
  clampPriorityLevel,
  computeKitchenSaturation,
} from './order.entity.js';

describe('Orders Domain — Order Rules', () => {
  it('prevents pre-start cancellation if kitchen already started operations', () => {
    assert.throws(
      () =>
        assertOrderCanBeCancelledPreStart(
          { id: 'ord-1', tableId: 't-1', status: 'en_preparacion', priorityLevel: 1 },
          1
        ),
      ConflictError
    );
  });

  it('clamps priority level between 1 and 3', () => {
    assert.equal(clampPriorityLevel(0), 1);
    assert.equal(clampPriorityLevel(2), 2);
    assert.equal(clampPriorityLevel(9), 3);
  });

  it('detects peak period when saturation crosses threshold', () => {
    const res = computeKitchenSaturation(12, 8, 0.55);
    assert.equal(res.peakPeriod, 'hora_punta');
    assert.ok(res.satRatio >= 0.55);
  });
});
