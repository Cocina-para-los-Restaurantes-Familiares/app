import { KitchenOperation, Order, RoleCode } from '../types';
import { replanDemo, trainDemoModel } from '../modules/simulation/demo-planning.util';
import { createDemoTurnState, DEMO_ORDER, type DemoTurnState } from '../modules/simulation/demo-seed.fixture';

export function createDemoForRole(role: RoleCode, stationId: string | null): DemoTurnState {
  const initial = createDemoTurnState();
  const order = role === 'mozo'
    ? { ...DEMO_ORDER, tableId: 'tbl-2', dinersCount: 1, items: DEMO_ORDER.items.slice(0, 1) }
    : DEMO_ORDER;
  let state = applyDemoMutation(initial, '/api/orders', order);
  if (role === 'cocinero' && stationId === 'st-parrilla') {
    state = applyDemoMutation(state, '/api/stations/st-plancha/status', { status: 'fuera_servicio' });
  }
  const completedBeforeDemo = state.operations.filter((op) =>
    role === 'mozo' || role === 'dueno' ||
    (role === 'cocinero' && op.step_order === 1 && op.assigned_station_id !== stationId)
  );
  for (const op of completedBeforeDemo) {
    state = applyDemoMutation(state, `/api/operations/${op.id}/start`);
    state = applyDemoMutation(state, `/api/operations/${op.id}/complete`);
  }
  const firstOrder = state.orders[0];
  if (role === 'dueno' && firstOrder) {
    state = applyDemoMutation(state, `/api/orders/${firstOrder.id}/deliver`);
  }
  return state;
}

/**
 * Reducer local puro para el Modo Demo Guiada.
 * Permite ejecutar toda la coreografía interactiva sin escribir en SQLite ni depender del rol de sesión.
 */
export function applyDemoMutation(
  state: DemoTurnState,
  url: string,
  body: Record<string, unknown> = {}
): DemoTurnState {
  const nextVersion = state.kitchenVersion + 1;
  const nextSeq = state.eventSeq + 1;
  const now = new Date().toISOString();

  if (url === '/api/fm/retrain') {
    const predictionModel = trainDemoModel(state, now);
    const trained = { ...state, eventSeq: nextSeq, serverTime: now, fmModel: predictionModel.metrics, predictionModel };
    return state.operations.some((op) => op.status === 'pendiente') ? replanDemo(trained, 'demo_modelo_fm') : trained;
  }

  // 1. Crear pedido local
  if (url === '/api/orders') {
    const tableId = String(body.tableId ?? state.tables[0]?.id ?? 'tbl-1');
    const table = state.tables.find((t) => t.id === tableId);
    const items = (body.items as Array<{ dishId: string; quantity: number; courseWave?: number }>) ?? [];
    const orderId = `demo-ord-${nextSeq}`;

    const newUnits: Order['units'] = [];
    const newOps: KitchenOperation[] = [];

    items.forEach((item, itemIdx) => {
      const dish = state.dishes.find((d) => d.id === item.dishId);
      if (!dish) return;
      const qty = Math.max(1, Number(item.quantity || 1));
      const wave = (item.courseWave ?? dish.default_course_wave) as 1 | 2 | 3;

      for (let q = 1; q <= qty; q++) {
        const unitId = `${orderId}-u-${itemIdx}-${q}`;
        newUnits.push({
          id: unitId,
          order_id: orderId,
          dish_id: dish.id,
          dish_name: dish.name,
          unit_index: q,
          course_wave: wave,
          status: 'pendiente',
        });

        for (const step of dish.recipeSteps) {
          const st = state.stations.find((s) => s.id === step.primary_station_id && s.status === 'operativa') ??
            state.stations.find((s) => s.id === step.fallback_station_id && s.status === 'operativa') ??
            state.stations[0];
          const dur = step.base_duration_minutes;

          newOps.push({
            id: `${unitId}-op-${step.step_order}`,
            order_id: orderId,
            order_unit_id: unitId,
            dish_id: dish.id,
            dish_name: dish.name,
            table_id: tableId,
            table_label: table?.label ?? tableId,
            step_order: step.step_order,
            course_wave: wave,
            operation_name: step.operation_name,
            batch_key: step.batch_key,
            assigned_station_id: st?.id ?? step.primary_station_id,
            station_name: st?.name ?? 'Cocina',
            status: 'pendiente',
            is_locked_in_progress: 0,
            table_sync_signal: Number(body.priorityLevel ?? 1) >= 3 ? 'urgente' : 'disparar_ahora',
            hold_until_minute: wave > 1 ? 5 : 0,
            estimated_duration_minutes: dur,
            prediction_source: 'base',
            model_version: 'base-1.0',
            planned_start_minute: 0,
            planned_end_minute: 0,
            sequence_rank: state.operations.length + newOps.length + 1,
            priority_level: Number(body.priorityLevel ?? 1),
            ingredients_summary: step.ingredients_summary,
            instructions: step.instructions,
            started_by_name: null,
            started_at: null,
          });
        }
      }
    });

    const newOrder: Order = {
      id: orderId,
      table_id: tableId,
      table_label: table?.label ?? tableId,
      table_number: table?.table_number ?? 1,
      waiter_id: 'demo-mozo',
      waiter_name: 'Demo Mozo',
      diners_count: Number(body.dinersCount ?? 4),
      status: 'pendiente',
      priority_level: Number(body.priorityLevel ?? 1),
      priority_reason: null,
      notes: (body.notes as string | undefined) ?? null,
      created_at: now,
      units: newUnits,
    };

    if (!table || !newOps.length) return state;
    return replanDemo({
      ...state,
      kitchenVersion: nextVersion,
      eventSeq: nextSeq,
      serverTime: now,
      tables: state.tables.map((t) => (t.id === tableId ? { ...t, status: 'ocupada' } : t)),
      orders: [newOrder, ...state.orders],
      operations: [...state.operations, ...newOps],
    }, 'demo_comanda');
  }

  // 2. Iniciar operación individual (respetando parallel_capacity)
  const startMatch = url.match(/^\/api\/operations\/([^/]+)\/start$/);
  if (startMatch) {
    const opId = startMatch[1];
    const targetOp = state.operations.find((o) => o.id === opId);
    if (!targetOp || targetOp.status !== 'pendiente') return state;

    const station = state.stations.find((s) => s.id === targetOp.assigned_station_id);
    const currentInProgress = state.operations.filter(
      (o) => o.assigned_station_id === targetOp.assigned_station_id && o.status === 'en_curso'
    ).length;
    if (station && currentInProgress >= station.parallel_capacity) {
      return state;
    }

    let targetOrderId = '';
    const operations = state.operations.map((op) => {
      if (op.id !== opId) return op;
      targetOrderId = op.order_id;
      return { ...op, status: 'en_curso' as const, is_locked_in_progress: 1, started_at: now };
    });
    const orders = state.orders.map((o) =>
      o.id === targetOrderId
        ? {
            ...o,
            status: o.status === 'pendiente' ? 'en_preparacion' : o.status,
            units: o.units.map((u) =>
              u.id === targetOp.order_unit_id && u.status === 'pendiente' ? { ...u, status: 'en_preparacion' } : u
            ),
          }
        : o
    );
    return { ...state, kitchenVersion: nextVersion, eventSeq: nextSeq, serverTime: now, operations, orders };
  }

  // 3. Iniciar lote compatible (respetando parallel_capacity de la estación)
  if (url === '/api/operations/batch-start') {
    const stationId = String(body.stationId ?? '');
    const batchKey = String(body.batchKey ?? '');
    const station = state.stations.find((s) => s.id === stationId);
    const currentInProgress = state.operations.filter(
      (o) => o.assigned_station_id === stationId && o.status === 'en_curso'
    ).length;
    let remainingSlots = Math.max(0, (station?.parallel_capacity ?? 2) - currentInProgress);

    const affectedOrders = new Set<string>();
    const affectedUnits = new Set<string>();
    const operations = state.operations.map((op) => {
      if (
        remainingSlots > 0 &&
        op.assigned_station_id === stationId &&
        op.batch_key === batchKey &&
        op.status === 'pendiente'
      ) {
        remainingSlots -= 1;
        affectedOrders.add(op.order_id);
        affectedUnits.add(op.order_unit_id);
        return { ...op, status: 'en_curso' as const, is_locked_in_progress: 1, started_at: now };
      }
      return op;
    });
    if (!affectedUnits.size) return state;
    const orders = state.orders.map((o) =>
      affectedOrders.has(o.id)
        ? {
            ...o,
            status: o.status === 'pendiente' ? 'en_preparacion' : o.status,
            units: o.units.map((u) =>
              affectedUnits.has(u.id) && u.status === 'pendiente' ? { ...u, status: 'en_preparacion' } : u
            ),
          }
        : o
    );
    return { ...state, kitchenVersion: nextVersion, eventSeq: nextSeq, serverTime: now, operations, orders };
  }

  // 4. Completar operación
  const completeMatch = url.match(/^\/api\/operations\/([^/]+)\/complete$/);
  if (completeMatch) {
    const opId = completeMatch[1];
    if (!state.operations.some((op) => op.id === opId && op.status === 'en_curso')) return state;
    let targetOrderId = '';
    let targetUnitId = '';
    let targetTableId = '';
    const operations = state.operations.map((op) => {
      if (op.id !== opId) return op;
      targetOrderId = op.order_id;
      targetUnitId = op.order_unit_id;
      targetTableId = op.table_id;
      return { ...op, status: 'completada' as const, is_locked_in_progress: 0 };
    });
    const allUnitDone = operations
      .filter((o) => o.order_unit_id === targetUnitId && o.status !== 'cancelada')
      .every((o) => o.status === 'completada');
    const allOrderDone = operations
      .filter((o) => o.order_id === targetOrderId && o.status !== 'cancelada')
      .every((o) => o.status === 'completada');
    const orders = state.orders.map((o) =>
      o.id === targetOrderId
        ? {
            ...o,
            status: allOrderDone ? 'listo_despacho' : allUnitDone ? 'parcialmente_listo' : o.status,
            units: o.units.map((u) =>
              u.id === targetUnitId && allUnitDone ? { ...u, status: 'lista' } : u
            ),
          }
        : o
    );
    const tables =
      allOrderDone || allUnitDone
        ? state.tables.map((t) => (t.id === targetTableId ? { ...t, status: 'por_entregar' as const } : t))
        : state.tables;
    return { ...state, kitchenVersion: nextVersion, eventSeq: nextSeq, serverTime: now, operations, orders, tables };
  }

  // 5. Entregar pedido en mesa
  const deliverMatch = url.match(/^\/api\/orders\/([^/]+)\/deliver$/);
  if (deliverMatch) {
    const orderId = deliverMatch[1];
    const targetOrder = state.orders.find((o) => o.id === orderId);
    if (targetOrder?.status !== 'listo_despacho') return state;
    const orders = state.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            status: 'entregado',
            units: o.units.map((u) => (u.status !== 'cancelada' ? { ...u, status: 'entregada' } : u)),
          }
        : o
    );
    const tables = targetOrder
      ? state.tables.map((t) => (t.id === targetOrder.table_id ? { ...t, status: 'libre' as const } : t))
      : state.tables;
    return { ...state, kitchenVersion: nextVersion, eventSeq: nextSeq, serverTime: now, orders, tables };
  }

  // 6. Toggle estación operativa / fuera de servicio (respetando fallback_station_id)
  const stationMatch = url.match(/^\/api\/stations\/([^/]+)\/status$/);
  if (stationMatch) {
    const stationId = stationMatch[1];
    const nextStatus = (body.status as 'operativa' | 'fuera_servicio') ?? 'fuera_servicio';
    const stations = state.stations.map((s) =>
      s.id === stationId
        ? {
            ...s,
            status: nextStatus,
            out_of_service_reason: nextStatus === 'fuera_servicio' ? String(body.reason ?? 'Contingencia demo') : null,
          }
        : s
    );

    if (!state.stations.some((station) => station.id === stationId)) return state;
    return replanDemo({ ...state, kitchenVersion: nextVersion, eventSeq: nextSeq, serverTime: now, stations }, 'demo_estacion');
  }

  // 7. Prioridad de pedido
  const prioMatch = url.match(/^\/api\/orders\/([^/]+)\/priority$/);
  if (prioMatch) {
    const orderId = prioMatch[1];
    const priorityLevel = Number(body.priorityLevel ?? 2);
    const orders = state.orders.map((o) =>
      o.id === orderId ? { ...o, priority_level: priorityLevel, priority_reason: String(body.reason ?? '') } : o
    );
    const operations = state.operations.map((op) => op.order_id === orderId ? { ...op, priority_level: priorityLevel } : op);
    return replanDemo({ ...state, kitchenVersion: nextVersion, eventSeq: nextSeq, serverTime: now, orders, operations }, 'demo_prioridad');
  }

  return state;
}
