import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError } from '../../../shared/domain/domain-error.js';
import { ToggleStationStatusUseCase } from '../application/toggle-station-status.use-case.js';
import { UpdateRecipeStepUseCase } from '../application/update-recipe-step.use-case.js';
import { CatalogRepository } from './catalog.repository.js';
import { RecipeStepUpdate, validateRecipeDuration } from './recipe-step.entity.js';
import { resolveOutOfServiceReason, StationStatus } from './station.entity.js';

describe('Catalog Domain & Use Cases', () => {
  it('validates recipe duration > 0 and finite', () => {
    assert.throws(() => validateRecipeDuration(0), ValidationError);
    assert.throws(() => validateRecipeDuration(-3), ValidationError);
    assert.throws(() => validateRecipeDuration(NaN), ValidationError);
    assert.equal(validateRecipeDuration(4.5), 4.5);
  });

  it('resolves out-of-service reason and clears it when operativa', () => {
    assert.equal(resolveOutOfServiceReason('operativa', 'Cualquiera'), null);
    assert.equal(resolveOutOfServiceReason('fuera_servicio', undefined), 'Mantenimiento / contingencia');
    assert.equal(resolveOutOfServiceReason('fuera_servicio', 'Fuga de gas'), 'Fuga de gas');
  });

  it('executes ToggleStationStatusUseCase and UpdateRecipeStepUseCase against in-memory repo', () => {
    const calls: string[] = [];
    const repo: CatalogRepository = {
      findStationById: () => null,
      updateStationStatus: (id: string, status: StationStatus, reason: string | null) => {
        calls.push(`station:${id}:${status}:${reason}`);
      },
      updateRecipeStep: (u: RecipeStepUpdate) => {
        calls.push(`recipe:${u.stepId}:${u.baseDurationMinutes}`);
      },
    };

    new ToggleStationStatusUseCase(repo).execute({
      stationId: 'st-parrilla',
      status: 'fuera_servicio',
      reason: 'Limpieza',
      now: '2026-11-28T00:00:00.000Z',
    });
    new UpdateRecipeStepUseCase(repo).execute({
      stepId: 'rs-1',
      baseDurationMinutes: 6,
      updatedBy: 'usr-chef',
      now: '2026-11-28T00:00:00.000Z',
    });

    assert.deepEqual(calls, ['station:st-parrilla:fuera_servicio:Limpieza', 'recipe:rs-1:6']);
  });
});
