import React, { useMemo } from 'react';
import { useKitchen } from '../context/KitchenContext';
import { computeTableMetrics } from '../utils/floorMetrics';
import { CheckCircle2, Clock, Flame, Power, UserCheck, UserX, Utensils } from 'lucide-react';

const WAVE_LABEL: Record<number, string> = {
  1: 'Entrada',
  2: 'Fondo',
  3: 'Postre',
};

export const FloorDetailPanel: React.FC = () => {
  const { state, simMinute, focusedEntity, setFocusedEntity, waiterDeliveredByTable, mutate, showToast, stationStaffOff, toggleStationStaff } = useKitchen();
  const tableMetrics = useMemo(() => computeTableMetrics(state, simMinute), [state, simMinute]);
  if (!state) return null;

  const focusedStation =
    focusedEntity?.kind === 'station' ? state.stations.find((s) => s.id === focusedEntity.id) : null;
  const focusedTable =
    focusedEntity?.kind === 'table' ? state.tables.find((t) => t.id === focusedEntity.id) : null;

  if (focusedStation) {
    const stOps = state.operations.filter(
      (o) => o.assigned_station_id === focusedStation.id && o.status !== 'cancelada'
    );
    const activeOps = stOps.filter((o) => o.status === 'en_curso');
    const pendingOps = stOps.filter((o) => o.status === 'pendiente');
    const completedOps = stOps.filter((o) => o.status === 'completada');

    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4 space-y-3 h-full">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
              <Flame className="h-4 w-4 text-amber-400" />
              {focusedStation.name}
            </h4>
            <p className="text-[11px] text-slate-400">
              Capacidad: {focusedStation.parallel_capacity} slots •{' '}
              {focusedStation.status === 'fuera_servicio'
                ? `OFF (${focusedStation.out_of_service_reason ?? 'Sin servicio'})`
                : 'Operativa'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFocusedEntity(null)}
            className="rounded-lg border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
          >
            Ver todo
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={async () => {
              const nextStatus = focusedStation.status === 'operativa' ? 'fuera_servicio' : 'operativa';
              await mutate({
                url: `/api/stations/${focusedStation.id}/status`,
                body: {
                  status: nextStatus,
                  reason: nextStatus === 'fuera_servicio' ? 'Detenida desde panel lateral' : undefined,
                  expectedKitchenVersion: state.kitchenVersion,
                },
                queueableOffline: false,
                label: 'Estado estación',
              });
              showToast(`${focusedStation.name}: ${nextStatus}`, nextStatus === 'fuera_servicio' ? 'warn' : 'ok');
            }}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
              focusedStation.status === 'fuera_servicio'
                ? 'bg-emerald-500 text-slate-950'
                : 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
            }`}
          >
            <Power className="h-3 w-3" />
            {focusedStation.status === 'fuera_servicio' ? 'Reactivar' : 'Detener Estación'}
          </button>
          <button
            type="button"
            onClick={() => toggleStationStaff(focusedStation.id)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
              stationStaffOff[focusedStation.id]
                ? 'border border-amber-500/50 bg-amber-500/20 text-amber-200'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {stationStaffOff[focusedStation.id] ? <UserX className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
            {stationStaffOff[focusedStation.id] ? 'Sin Personal' : 'Con Personal'}
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-300">Estado por Slot</div>
          {Array.from({ length: focusedStation.parallel_capacity }).map((_, idx) => {
            const op = activeOps[idx];
            const justFreed = !op && completedOps.length > 0;
            return (
              <div
                key={idx}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                  op
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    : justFreed
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400'
                }`}
              >
                <span className="font-semibold">Slot {idx + 1}</span>
                <span className="truncate ml-2">
                  {op ? `${op.dish_name.split(' ')[0]} (${op.table_label}) — En curso` : justFreed ? 'Liberado ✓' : 'Libre'}
                </span>
              </div>
            );
          })}
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-300">
            Cola pendiente ({pendingOps.length})
          </div>
          {pendingOps.length === 0 ? (
            <p className="text-xs text-slate-500">Sin operaciones en espera.</p>
          ) : (
            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
              {pendingOps.slice(0, 8).map((op) => (
                <div
                  key={op.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="text-slate-200 truncate">
                    {op.table_label} • {op.dish_name.split(' ')[0]}
                  </span>
                  <span className="font-mono text-slate-400">{op.estimated_duration_minutes}m</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Detalle de Mesa específica o resumen de las 4 mesas
  const tablesToShow = focusedTable ? [focusedTable] : state.tables;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4 space-y-3 h-full">
      <div className="flex items-center justify-between">
        <h4 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
          <Utensils className="h-4 w-4 text-sky-400" />
          {focusedTable ? `Detalle ${focusedTable.label}` : 'Detalle en Vivo por Mesa'}
        </h4>
        {focusedTable && (
          <button
            type="button"
            onClick={() => setFocusedEntity(null)}
            className="rounded-lg border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
          >
            Ver todas
          </button>
        )}
      </div>

      <div className="max-h-[340px] overflow-y-auto space-y-2.5 pr-1">
        {tablesToShow.map((tbl) => {
          const tblOps = state.operations.filter((o) => o.table_id === tbl.id && o.status !== 'cancelada');
          const pending = tblOps.filter((o) => o.status === 'pendiente').length;
          const cooking = tblOps.filter((o) => o.status === 'en_curso').length;
          const readyInPass = tableMetrics.get(tbl.id)?.readyUnits ?? 0;
          const delivered = waiterDeliveredByTable[tbl.id] ?? 0;
          const tblOrders = state.orders.filter(
            (o) => o.table_id === tbl.id && o.status !== 'entregado' && o.status !== 'cancelado'
          );

          return (
            <div
              key={tbl.id}
              onClick={() =>
                setFocusedEntity({ kind: 'table', id: tbl.id, tableNumber: tbl.table_number })
              }
              className="cursor-pointer rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-2 hover:border-slate-700"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">{tbl.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    tbl.status === 'por_entregar'
                      ? 'bg-rose-500/20 text-rose-300'
                      : tbl.status === 'ocupada'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {tbl.status === 'por_entregar' ? 'Por entregar' : tbl.status === 'ocupada' ? 'En curso' : 'Libre'}
                </span>
              </div>

              {tblOps.length > 0 ? (
                <div className="grid grid-cols-4 gap-1 text-center text-[10px]">
                  <div className="rounded bg-slate-900 py-1 text-slate-400">
                    Pend: <strong className="text-slate-200">{pending}</strong>
                  </div>
                  <div className="rounded bg-amber-500/10 py-1 text-amber-300">
                    Curso: <strong>{cooking}</strong>
                  </div>
                  <div className="rounded bg-sky-500/10 py-1 text-sky-300">
                    Pase: <strong>{readyInPass}</strong>
                  </div>
                  <div className="rounded bg-emerald-500/10 py-1 text-emerald-300">
                    Entr: <strong>{delivered}</strong>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Mesa libre y disponible
                </p>
              )}

              {focusedTable && tblOrders.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-slate-800/80">
                  {tblOrders.flatMap((ord) =>
                    ord.units.map((u) => (
                      <div key={u.id} className="flex items-center justify-between text-[11px] text-slate-300">
                        <span>
                          <Clock className="inline h-3 w-3 mr-1 text-slate-500" />
                          {WAVE_LABEL[u.course_wave] ?? `O${u.course_wave}`} • {u.dish_name} #{u.unit_index}
                        </span>
                        <span className="font-mono text-[10px] text-amber-300">{u.status}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
