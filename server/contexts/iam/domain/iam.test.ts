import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenError } from '../../../shared/domain/domain-error.js';
import { resolveStationForRole } from './session.entity.js';
import { RolePolicy } from './user.entity.js';

describe('IAM Domain — RolePolicy & Session', () => {
  it('allows only dueno to grant admin_local or dueno roles', () => {
    assert.throws(
      () => RolePolicy.assertCanGrantRoles('admin_local', [{ roleCode: 'admin_local' }]),
      ForbiddenError
    );
    assert.doesNotThrow(() =>
      RolePolicy.assertCanGrantRoles('dueno', [{ roleCode: 'admin_local' }])
    );
    assert.doesNotThrow(() =>
      RolePolicy.assertCanGrantRoles('admin_local', [{ roleCode: 'mozo' }, { roleCode: 'cocinero' }])
    );
  });

  it('resolves station only for cocinero role', () => {
    assert.equal(resolveStationForRole('mozo', 'st-parrilla', 'st-plancha', 'st-frios'), null);
    assert.equal(
      resolveStationForRole('cocinero', undefined, 'st-plancha', 'st-frios'),
      'st-plancha'
    );
    assert.equal(resolveStationForRole('cocinero', 'st-freidora', 'st-plancha', 'st-frios'), 'st-freidora');
  });
});
