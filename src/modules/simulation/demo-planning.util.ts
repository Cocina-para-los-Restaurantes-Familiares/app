import { computeScheduleComparison } from '../../../server/contexts/planning/domain/fjssp-planner.service';
import { predictDurationFromModel, trainFactorizationMachine } from '../../../server/contexts/planning/domain/factorization-machine.service';
import type { ActiveFmModel } from '../../../server/contexts/planning/domain/fm.types';
import type { KitchenState } from '../../types';
import type { DemoTurnState } from './demo-seed.fixture';

export function trainDemoModel(state: KitchenState, trainedAt: string): ActiveFmModel {
  const rows = state.dishes.flatMap((dish) => dish.recipeSteps.flatMap((step) =>
    Array.from({ length: 80 }, (_, index) => {
      const load = index % 3;
      const saturation = (index % 10) / 10;
      return {
        dishId: dish.id,
        recipeStepId: step.id,
        stationId: step.primary_station_id,
        courseWave: dish.default_course_wave,
        concurrentStationLoad: load,
        kitchenSaturationRatio: saturation,
        peakPeriod: index % 2 === 0 ? 'valle' as const : 'hora_punta' as const,
        baseDurationMinutes: step.base_duration_minutes,
        actualDurationMinutes: step.base_duration_minutes + 0.5 * load + saturation,
      };
    })
  ));
  return {
    ...trainFactorizationMachine(rows, trainedAt),
    coveredPairs: [...new Set(rows.map((row) => `${row.recipeStepId}::${row.stationId}`))],
  };
}

export function replanDemo(state: DemoTurnState, triggerEvent: string): DemoTurnState {
  const orderDates = new Map(state.orders.map((order) => [order.id, order.created_at]));
  const recipeSteps = new Map(state.dishes.flatMap((dish) =>
    dish.recipeSteps.map((step) => [`${dish.id}:${step.step_order}`, step] as const)
  ));
  const inProgress = state.operations.filter((op) => op.status === 'en_curso');
  const capacity = state.stations.reduce((total, station) =>
    total + (station.status === 'operativa' ? station.parallel_capacity : 0), 0);
  const saturation = Math.min(1, inProgress.length / Math.max(1, capacity));
  const plan = computeScheduleComparison({
    triggerEvent,
    stations: state.stations.map((station) => ({
      id: station.id,
      name: station.name,
      parallelCapacity: station.parallel_capacity,
      status: station.status,
    })),
    operations: state.operations.map((op) => {
      const step = recipeSteps.get(`${op.dish_id}:${op.step_order}`);
      const stationIds = op.status === 'pendiente' && step
        ? [step.primary_station_id, ...(step.fallback_station_id ? [step.fallback_station_id] : [])]
        : [];
      const stationDurations = Object.fromEntries(stationIds.map((stationId) => {
        const prediction = predictDurationFromModel(state.predictionModel, {
          dishId: op.dish_id,
          recipeStepId: step?.id,
          stationId,
          courseWave: op.course_wave,
          isFallbackStation: stationId === step?.fallback_station_id,
          concurrentStationLoad: inProgress.filter((active) => active.assigned_station_id === stationId).length,
          kitchenSaturationRatio: saturation,
          peakPeriod: 'hora_punta',
          baseDurationMinutes: step?.base_duration_minutes ?? op.estimated_duration_minutes,
        });
        return [stationId, { durationMinutes: prediction.durationMinutes, predictionSource: prediction.source }];
      }));
      return {
        id: op.id,
        orderId: op.order_id,
        orderUnitId: op.order_unit_id,
        recipeStepId: step?.id ?? op.id,
        dishId: op.dish_id,
        dishName: op.dish_name,
        tableId: op.table_id,
        tableLabel: op.table_label,
        stepOrder: op.step_order,
        courseWave: op.course_wave,
        operationName: op.operation_name,
        batchKey: op.batch_key,
        assignedStationId: op.assigned_station_id,
        primaryStationId: step?.primary_station_id ?? op.assigned_station_id,
        fallbackStationId: step?.fallback_station_id ?? null,
        status: op.status,
        isLockedInProgress: Boolean(op.is_locked_in_progress),
        estimatedDurationMinutes: op.estimated_duration_minutes,
        predictionSource: op.prediction_source,
        stationDurations,
        startedAt: op.started_at,
        priorityLevel: op.priority_level,
        targetWaveGapMinutes: 5,
        orderCreatedAt: orderDates.get(op.order_id) ?? state.serverTime,
      };
    }),
    completedPrevWaveOffset: new Map(),
  });
  const assignments = new Map(plan.fjsspAssignments.map((assignment) => [assignment.operationId, assignment]));
  return {
    ...state,
    latestSchedule: {
      ...plan,
      id: `demo-plan-${state.eventSeq}`,
      kitchenVersion: state.kitchenVersion,
      createdAt: state.serverTime,
    },
    operations: state.operations.map((op) => {
      const assignment = assignments.get(op.id);
      if (!assignment) return op;
      return {
        ...op,
        assigned_station_id: assignment.stationId,
        station_name: assignment.stationName,
        estimated_duration_minutes: assignment.estimatedDurationMin,
        prediction_source: assignment.predictionSource,
        model_version: assignment.predictionSource === 'fm_v1' ? state.predictionModel?.metrics.modelVersion ?? op.model_version : 'base-v1',
        planned_start_minute: assignment.plannedStartMin,
        planned_end_minute: assignment.plannedEndMin,
        hold_until_minute: assignment.holdUntilMin,
        sequence_rank: assignment.sequenceRank,
        table_sync_signal: assignment.tableSyncSignal,
      };
    }),
  };
}
