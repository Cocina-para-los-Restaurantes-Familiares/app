import { KitchenState } from '../../types';

export function deriveKitchenStateAtMinute(
  rawState: KitchenState | null,
  simMinute: number
): KitchenState | null {
  if (!rawState) return null;
  if (simMinute <= 0) return rawState;

  const derivedOps = rawState.operations.map((op) => {
    if (op.status === 'completada' || op.status === 'cancelada') return op;
    if (simMinute >= op.planned_end_minute && op.planned_end_minute > 0) {
      return { ...op, status: 'completada' as const, is_locked_in_progress: 0 };
    }
    if (simMinute >= op.planned_start_minute && op.planned_end_minute > op.planned_start_minute) {
      return { ...op, status: 'en_curso' as const, is_locked_in_progress: 1 };
    }
    return op;
  });

  const opsByUnit = new Map<string, typeof derivedOps>();
  for (const op of derivedOps) {
    if (op.status === 'cancelada') continue;
    const list = opsByUnit.get(op.order_unit_id) ?? [];
    list.push(op);
    opsByUnit.set(op.order_unit_id, list);
  }

  const derivedOrders = rawState.orders.map((order) => {
    if (order.status === 'entregado' || order.status === 'cancelado') return order;

    const derivedUnits = order.units.map((unit) => {
      if (unit.status === 'entregada' || unit.status === 'cancelada') return unit;
      const unitOps = opsByUnit.get(unit.id) ?? [];
      if (unitOps.length === 0) return unit;

      const allDone = unitOps.every((op) => op.status === 'completada');
      const anyStarted = unitOps.some((op) => op.status === 'en_curso' || op.status === 'completada');
      const maxUnitEnd = Math.max(...unitOps.map((op) => op.planned_end_minute));

      let nextUnitStatus = unit.status;
      if (allDone && maxUnitEnd > 0 && simMinute >= maxUnitEnd + 1.5) {
        nextUnitStatus = 'entregada';
      } else if (allDone) {
        nextUnitStatus = 'lista';
      } else if (anyStarted) {
        nextUnitStatus = 'en_preparacion';
      } else {
        nextUnitStatus = 'pendiente';
      }
      return nextUnitStatus === unit.status ? unit : { ...unit, status: nextUnitStatus };
    });

    const activeUnits = derivedUnits.filter((u) => u.status !== 'cancelada');
    let nextOrderStatus = order.status;
    if (activeUnits.length > 0) {
      if (activeUnits.every((u) => u.status === 'entregada')) {
        nextOrderStatus = 'entregado';
      } else if (activeUnits.every((u) => u.status === 'lista' || u.status === 'entregada')) {
        nextOrderStatus = 'listo_despacho';
      } else if (activeUnits.some((u) => u.status === 'lista' || u.status === 'entregada')) {
        nextOrderStatus = 'parcialmente_listo';
      } else if (activeUnits.some((u) => u.status === 'en_preparacion')) {
        nextOrderStatus = 'en_preparacion';
      } else {
        nextOrderStatus = 'pendiente';
      }
    }

    return { ...order, units: derivedUnits, status: nextOrderStatus };
  });

  const derivedTables = rawState.tables.map((tbl) => {
    const activeTableOrders = derivedOrders.filter(
      (o) => o.table_id === tbl.id && o.status !== 'cancelado' && o.status !== 'entregado'
    );
    let nextTableStatus: 'libre' | 'ocupada' | 'por_entregar' = 'libre';
    if (
      activeTableOrders.some(
        (o) => o.status === 'listo_despacho' || o.status === 'parcialmente_listo'
      )
    ) {
      nextTableStatus = 'por_entregar';
    } else if (activeTableOrders.length > 0) {
      nextTableStatus = 'ocupada';
    }
    return nextTableStatus === tbl.status ? tbl : { ...tbl, status: nextTableStatus };
  });

  return {
    ...rawState,
    operations: derivedOps,
    orders: derivedOrders,
    tables: derivedTables,
  };
}
