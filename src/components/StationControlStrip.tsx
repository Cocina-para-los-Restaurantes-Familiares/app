import React from 'react';
import { useKitchen } from '../context/KitchenContext';
import { evaluateDishAvailability } from '../utils/dishAvailability';
import { Power, UserCheck, UserX } from 'lucide-react';

interface Props {
  compact?: boolean;
}

export const StationControlStrip: React.FC<Props> = ({ compact = false }) => {
  const { state, mutate, showToast, stationStaffOff, toggleStationStaff } = useKitchen();
  if (!state) return null;

  const handleTogglePower = async (stId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'operativa' ? 'fuera_servicio' : 'operativa';
    try {
      await mutate({
        url: `/api/stations/${stId}/status`,
        body: {
          status: nextStatus,
          reason: nextStatus === 'fuera_servicio' ? 'Avería / Parada operativa' : undefined,
          expectedKitchenVersion: state.kitchenVersion,
        },
        queueableOffline: false,
        label: 'Estado estación',
      });
      showToast(
        nextStatus === 'fuera_servicio'
          ? 'Estación detenida — Carta y FJSSP actualizados'
          : 'Estación reactivada',
        nextStatus === 'fuera_servicio' ? 'warn' : 'ok'
      );
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-200">
            Control Directo de Estaciones & Personal
          </h3>
          {!compact && (
            <p className="text-[11px] text-slate-400">
              Detener una estación o marcarla sin personal actualiza en tiempo real la disponibilidad de la carta y replanifica el FJSSP.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {state.stations.map((st) => {
          const isDown = st.status === 'fuera_servicio';
          const isStaffOff = Boolean(stationStaffOff[st.id]);
          const blockedDishes = state.dishes.filter(
            (d) => !evaluateDishAvailability(d, state.stations, stationStaffOff).available
          ).length;

          return (
            <div
              key={st.id}
              className={`rounded-xl border p-3 space-y-2 ${
                isDown ? 'border-rose-500/40 bg-rose-950/20' : 'border-slate-800 bg-slate-950/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-white">{st.name}</div>
                  <div className="text-[10px] text-slate-400">
                    Cap: {st.parallel_capacity} •{' '}
                    <span className={isDown ? 'text-rose-300 font-semibold' : 'text-emerald-400'}>
                      {isDown ? st.out_of_service_reason ?? 'OFF' : 'Operativa'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleTogglePower(st.id, st.status)}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                    isDown
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                  }`}
                >
                  <Power className="h-3 w-3" />
                  {isDown ? 'Reactivar' : 'Detener'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleStationStaff(st.id)}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                    isStaffOff
                      ? 'border border-amber-500/50 bg-amber-500/20 text-amber-200'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                  title={isStaffOff ? 'Marcar con personal asignado' : 'Simular estación sin personal'}
                >
                  {isStaffOff ? <UserX className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                  {isStaffOff ? 'Sin Personal' : 'Con Personal'}
                </button>
              </div>

              {isDown && blockedDishes > 0 && (
                <div className="text-[10px] text-rose-300">
                  {blockedDishes} plato(s) de carta bloqueados
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
