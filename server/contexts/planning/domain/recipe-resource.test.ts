import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError } from '../../../shared/domain/domain-error.js';
import { normalizeRecipeDependencies, RecipeStepNode, validateRecipeGraph } from './recipe-graph.js';
import {
  canReserveAllResources,
  findEarliestMultiResourceSlot,
  ResourcePoolConfig,
  ResourceReservation,
  ServiceGroup,
} from './resource-model.js';
import { consumeMenuBatchPortion, splitServiceGroupForReadyDiners } from './service-group.entity.js';

describe('Iteration 2 — Recipe DAG, Resource Intervals, and Service Groups', () => {
  it('migrates legacy sequential recipe preserving stepOrder', () => {
    const legacy: RecipeStepNode[] = [
      {
        id: 's2',
        dishId: 'd1',
        stepOrder: 2,
        operationName: 'Emplatar',
        batchKey: 'emplatar',
        stepFamily: 'emplatado',
        primaryStationId: 'st-frios',
        fallbackStationId: null,
        baseDurationMinutes: 2,
        dependsOnStepIds: [],
        isAdvancePrepAllowed: false,
        maxPassWaitMinutes: 4,
        requiresCook: true,
        requiresPase: true,
      },
      {
        id: 's1',
        dishId: 'd1',
        stepOrder: 1,
        operationName: 'Sellar carne',
        batchKey: 'carne',
        stepFamily: 'coccion',
        primaryStationId: 'st-parrilla',
        fallbackStationId: 'st-plancha',
        baseDurationMinutes: 6,
        dependsOnStepIds: [],
        isAdvancePrepAllowed: false,
        maxPassWaitMinutes: 4,
        requiresCook: true,
        requiresPase: false,
      },
    ];

    const normalized = normalizeRecipeDependencies(legacy);
    assert.equal(normalized[0]?.id, 's1');
    assert.deepEqual(normalized[0]?.dependsOnStepIds, []);
    assert.equal(normalized[1]?.id, 's2');
    assert.deepEqual(normalized[1]?.dependsOnStepIds, ['s1']);
  });

  it('supports parallel carne + guarnicion before emplatado and rejects cyclic recipes', () => {
    const parallelSteps: RecipeStepNode[] = [
      {
        id: 'carne',
        dishId: 'd-lomo',
        stepOrder: 1,
        operationName: 'Saltear carne',
        batchKey: 'lomo-carne',
        stepFamily: 'salteado',
        primaryStationId: 'st-plancha',
        fallbackStationId: 'st-parrilla',
        baseDurationMinutes: 5,
        dependsOnStepIds: [],
        isAdvancePrepAllowed: false,
        maxPassWaitMinutes: 3,
        requiresCook: true,
        requiresPase: false,
      },
      {
        id: 'guarnicion',
        dishId: 'd-lomo',
        stepOrder: 1,
        operationName: 'Freir papas',
        batchKey: 'papas',
        stepFamily: 'fritura',
        primaryStationId: 'st-freidora',
        fallbackStationId: null,
        baseDurationMinutes: 4,
        dependsOnStepIds: [],
        isAdvancePrepAllowed: true,
        maxPassWaitMinutes: 4,
        requiresCook: true,
        requiresPase: false,
      },
      {
        id: 'emplatar',
        dishId: 'd-lomo',
        stepOrder: 2,
        operationName: 'Emplatar lomo',
        batchKey: 'emplatar',
        stepFamily: 'emplatado',
        primaryStationId: 'st-frios',
        fallbackStationId: null,
        baseDurationMinutes: 2,
        dependsOnStepIds: ['carne', 'guarnicion'],
        isAdvancePrepAllowed: false,
        maxPassWaitMinutes: 3,
        requiresCook: true,
        requiresPase: true,
      },
    ];

    const validated = validateRecipeGraph(parallelSteps);
    assert.equal(validated.length, 3);
    assert.deepEqual(validated[2]?.dependsOnStepIds, ['carne', 'guarnicion']);

    const cyclic: RecipeStepNode[] = [
      { ...parallelSteps[0]!, dependsOnStepIds: ['emplatar'] },
      parallelSteps[1]!,
      parallelSteps[2]!,
    ];
    assert.throws(() => validateRecipeGraph(cyclic), ValidationError);
  });

  it('reduces effective capacity during cook absence even when equipment is operational', () => {
    const pools = new Map<string, ResourcePoolConfig>([
      ['st-parrilla', { id: 'st-parrilla', kind: 'station', name: 'Parrilla', baseCapacity: 2 }],
      [
        'cook-pool',
        {
          id: 'cook-pool',
          kind: 'cook',
          name: 'Cocineros',
          baseCapacity: 2,
          // Ausencia de un cocinero entre t=5 y t=15 (capacidad baja de 2 a 1)
          windows: [{ startMin: 5, endMin: 15, capacity: 1 }],
        },
      ],
      ['shared-pase', { id: 'shared-pase', kind: 'shared_pase', name: 'Pase', baseCapacity: 1 }],
    ]);

    const reservations: ResourceReservation[] = [
      { resourceId: 'cook-pool', startMin: 5, endMin: 12, units: 1 },
    ];

    // En t=5, parrilla tiene cupo, pero cook-pool está ocupado por ausencia (cap=1, usado=1)
    assert.equal(
      canReserveAllResources(pools, reservations, ['st-parrilla', 'cook-pool'], 5, 9),
      false
    );

    const earliest = findEarliestMultiResourceSlot(
      pools,
      reservations,
      ['st-parrilla', 'cook-pool', 'shared-pase'],
      5,
      4
    );
    assert.equal(earliest, 12);
  });

  it('allows three diners to advance to fondos while a fourth stays in entrada, and tracks menu batches', () => {
    const group: ServiceGroup = {
      id: 'grp-1',
      tableId: 'tbl-1',
      orderId: 'ord-1',
      dinersCount: 4,
      status: 'comiendo_entrada',
      readySignalAtMin: null,
      targetWaitMinutes: 5,
      serveTogetherPreference: true,
      overrideReason: null,
    };

    const { readyGroup, waitingGroup } = splitServiceGroupForReadyDiners(group, 3, 'grp-1-ready', 8);
    assert.equal(readyGroup.dinersCount, 3);
    assert.equal(readyGroup.status, 'listo_para_fondos');
    assert.equal(readyGroup.readySignalAtMin, 8);
    assert.ok(waitingGroup);
    assert.equal(waitingGroup.dinersCount, 1);
    assert.equal(waitingGroup.status, 'comiendo_entrada');
    assert.equal(waitingGroup.readySignalAtMin, null);

    let batch = {
      dishId: 'dish-menu-seco',
      availablePortions: 1,
      batchSize: 6,
      batchPrepMinutes: 12,
      shortageCount: 0,
    };
    const r1 = consumeMenuBatchPortion(batch, false);
    assert.equal(r1.outcome, 'from_batch');
    batch = r1.pool;
    const r2 = consumeMenuBatchPortion(batch, false);
    assert.equal(r2.outcome, 'shortage_recorded');
    assert.equal(r2.pool.shortageCount, 1);
    const r3 = consumeMenuBatchPortion(r2.pool, true);
    assert.equal(r3.outcome, 'new_batch_required');
    assert.equal(r3.pool.availablePortions, 5);
  });
});
