import { computeScheduleComparison } from '../../../server/contexts/planning/domain/fjssp-planner.service';
import type { SchedulableOperation } from '../../../server/contexts/planning/domain/fjssp.types';
import type { DiningTable, Dish, Station } from '../../types';

export interface ResourceScenario {
  stations: Record<string, { slots: number; cooks: number }>;
  ordersByTable: Record<string, number>;
  waiters: number;
}

export function createResourceScenario(stations: Station[], tables: DiningTable[]): ResourceScenario {
  return {
    stations: Object.fromEntries(stations.map((station) => {
      const slots = station.status === 'operativa' ? station.parallel_capacity : 0;
      return [station.id, { slots, cooks: slots }];
    })),
    ordersByTable: Object.fromEntries(tables.map((table) => [table.id, 1])),
    waiters: 2,
  };
}

export function runResourceScenario(
  scenario: ResourceScenario,
  stations: Station[],
  tables: DiningTable[],
  dish: Dish,
  tripMinutes: number,
) {
  const orders = tables.flatMap((table) =>
    Array.from({ length: scenario.ordersByTable[table.id] ?? 0 }, (_, index) => ({
      id: `${table.id}:${index + 1}`,
      table,
    })),
  );
  const operations = orders.flatMap(({ id, table }) =>
    dish.recipeSteps.map((step): SchedulableOperation => ({
      id: `${id}:${step.id}`,
      orderId: id,
      orderUnitId: id,
      recipeStepId: step.id,
      dishId: dish.id,
      dishName: dish.name,
      tableId: table.id,
      tableLabel: table.label,
      stepOrder: step.step_order,
      courseWave: dish.default_course_wave,
      operationName: step.operation_name,
      batchKey: step.batch_key,
      assignedStationId: step.primary_station_id,
      primaryStationId: step.primary_station_id,
      fallbackStationId: step.fallback_station_id,
      status: 'pendiente',
      isLockedInProgress: false,
      estimatedDurationMinutes: step.base_duration_minutes,
      predictionSource: 'base',
      startedAt: null,
      priorityLevel: 1,
      targetWaveGapMinutes: 0,
      orderCreatedAt: '1970-01-01T00:00:00.000Z',
    })),
  );
  const plan = computeScheduleComparison({
    triggerEvent: 'escenario_recursos',
    stations: stations.map((station) => {
      const { slots, cooks } = scenario.stations[station.id] ?? { slots: 0, cooks: 0 };
      const parallelCapacity = Math.min(slots, cooks);
      return {
        id: station.id,
        name: station.name,
        parallelCapacity,
        status: parallelCapacity > 0 ? 'operativa' : 'fuera_servicio',
      };
    }),
    operations,
    completedPrevWaveOffset: new Map(),
  });

  const prepared = new Map<string, { steps: number; readyAt: number }>();
  if (plan.fjsspValid) {
    for (const assignment of plan.fjsspAssignments) {
      const previous = prepared.get(assignment.orderId);
      prepared.set(assignment.orderId, {
        steps: (previous?.steps ?? 0) + 1,
        readyAt: Math.max(previous?.readyAt ?? 0, assignment.plannedEndMin),
      });
    }
  }
  const readyOrders = orders.flatMap(({ id, table }) => {
    const result = prepared.get(id);
    return result?.steps === dish.recipeSteps.length ? [{ tableId: table.id, readyAt: result.readyAt }] : [];
  }).sort((a, b) => a.readyAt - b.readyAt);

  const waiterFreeAt = Array<number>(scenario.waiters).fill(0);
  const deliveryByTable = new Map<string, number>();
  let totalPassWait = 0;
  let lastDelivery = 0;
  for (const order of readyOrders) {
    if (!waiterFreeAt.length) break;
    const earliest = Math.min(...waiterFreeAt);
    const start = Math.max(order.readyAt, earliest);
    const deliveredAt = start + tripMinutes / 2;
    waiterFreeAt[waiterFreeAt.indexOf(earliest)] = start + tripMinutes;
    totalPassWait += start - order.readyAt;
    lastDelivery = Math.max(lastDelivery, deliveredAt);
    deliveryByTable.set(order.tableId, deliveredAt);
  }
  return {
    planValid: plan.fjsspValid,
    usedFifoFallback: plan.usedFifoFallback,
    orderCount: orders.length,
    readyCount: readyOrders.length,
    deliveredCount: scenario.waiters ? readyOrders.length : 0,
    kitchenMinutes: plan.fjsspMakespanMin,
    lastDelivery: deliveryByTable.size > 0 ? lastDelivery : null,
    averagePassWait: deliveryByTable.size > 0 ? totalPassWait / readyOrders.length : null,
    deliveryByTable,
  };
}
