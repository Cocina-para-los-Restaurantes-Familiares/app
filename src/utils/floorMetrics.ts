import { KitchenState } from '../types';

export interface TableFloorMetric {
  readyUnits: number;
  totalUnits: number;
  readyOps: number;
  totalOps: number;
  pendingOps: number;
  activeOps: number;
  waitMin: number;
  dispersionMin: number;
  hasReadyPass: boolean;
}

export function formatSimClock(simMinute: number): string {
  const totalSeconds = Math.max(0, Math.round(simMinute * 60));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeTableMetrics(
  state: KitchenState | null,
  simMinute: number
): Map<string, TableFloorMetric> {
  const map = new Map<string, TableFloorMetric>();
  if (!state) return map;

  for (const tbl of state.tables) {
    const tblOps = state.operations.filter((o) => o.table_id === tbl.id && o.status !== 'cancelada');
    const readyOps = tblOps.filter((o) => o.status === 'completada').length;
    const pendingOps = tblOps.filter((o) => o.status === 'pendiente').length;
    const activeOps = tblOps.filter((o) => o.status === 'en_curso').length;

    const tblOrders = state.orders.filter(
      (o) => o.table_id === tbl.id && o.status !== 'cancelado' && o.status !== 'entregado'
    );
    const activeUnits = tblOrders.flatMap((o) => o.units).filter((u) => u.status !== 'cancelada');
    const readyUnits = activeUnits.filter((u) => u.status === 'lista').length;

    const ends = tblOps.map((o) => o.planned_end_minute).filter((n) => n > 0);
    const minEnd = ends.length > 0 ? Math.min(...ends) : 0;
    const maxEnd = ends.length > 0 ? Math.max(...ends) : 0;
    const waitMin = maxEnd > simMinute ? Number((maxEnd - simMinute).toFixed(1)) : 0;
    const dispersionMin = Number((maxEnd - minEnd).toFixed(1));

    map.set(tbl.id, {
      readyUnits,
      totalUnits: activeUnits.length,
      readyOps,
      totalOps: tblOps.length,
      pendingOps,
      activeOps,
      waitMin,
      dispersionMin,
      hasReadyPass: readyUnits > 0 || tbl.status === 'por_entregar',
    });
  }

  return map;
}
