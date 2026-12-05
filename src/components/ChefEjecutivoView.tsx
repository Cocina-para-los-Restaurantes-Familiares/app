import React, { useEffect, useState } from 'react';
import { useKitchen } from '../context/KitchenContext';
import { ChefRecipePanel } from './ChefRecipePanel';
import { CocineroView } from './CocineroView';
import { FloorPlan } from './FloorPlan';
import { GanttComparison } from './GanttComparison';
import { MozoView } from './MozoView';
import { StationControlStrip } from './StationControlStrip';
import { AlertCircle, BookOpen, CheckCircle2, ChefHat, Flame, Power, ShieldAlert, Utensils, XCircle } from 'lucide-react';

interface Props {
  demoTab?: string | null;
}

type ChefTab = 'ops' | 'cocineros' | 'mozos' | 'gantt' | 'exceptions' | 'recetas';

export const ChefEjecutivoView: React.FC<Props> = ({ demoTab }) => {
  const { state, mutate, showToast } = useKitchen();
  const [tab, setTab] = useState<ChefTab>('ops');
  const [priorityModal, setPriorityModal] = useState<{ orderId: string; current: number } | null>(null);
  const [newPriority, setNewPriority] = useState(3);
  const [priorityReason, setPriorityReason] = useState('');

  useEffect(() => {
    if (demoTab && ['ops', 'cocineros', 'mozos', 'gantt', 'exceptions', 'recetas'].includes(demoTab)) {
      setTab(demoTab as ChefTab);
    }
  }, [demoTab]);

  if (!state) return null;

  const handleToggleStation = async (stationId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'operativa' ? 'fuera_servicio' : 'operativa';
    try {
      await mutate({
        url: `/api/stations/${stationId}/status`,
        body: {
          status: nextStatus,
          reason: nextStatus === 'fuera_servicio' ? 'Contingencia declarada por Chef Ejecutivo' : undefined,
          expectedKitchenVersion: state.kitchenVersion,
        },
        queueableOffline: false,
        label: 'Estado estación',
      });
      showToast(
        nextStatus === 'fuera_servicio'
          ? 'Estación fuera de servicio — FJSSP replanificó hacia respaldo'
          : 'Estación reactivada y planificada',
        'ok'
      );
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const handleChangePriority = async () => {
    if (!priorityModal || priorityReason.trim().length < 3) return;
    try {
      await mutate({
        url: `/api/orders/${priorityModal.orderId}/priority`,
        body: {
          priorityLevel: newPriority,
          reason: priorityReason,
          expectedKitchenVersion: state.kitchenVersion,
        },
        queueableOffline: false,
        label: 'Cambiar prioridad',
      });
      setPriorityModal(null);
      setPriorityReason('');
      showToast('Prioridad actualizada y cola replanificada con FJSSP', 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const handleResolveException = async (id: string, decision: 'aprobada' | 'rechazada') => {
    try {
      await mutate({
        url: `/api/exceptions/${id}/resolve`,
        body: { decision, expectedKitchenVersion: state.kitchenVersion },
        queueableOffline: false,
        label: 'Resolver excepción',
      });
      showToast(`Excepción ${decision}`, 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const pendingExceptions = state.exceptions.filter((e) => e.status === 'pendiente');
  const pendingConflicts = state.conflicts.filter((c) => c.status === 'pendiente');

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          data-demo-target="chef-tab-ops"
          onClick={() => setTab('ops')}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'ops' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          Control Táctico & Estaciones
        </button>
        <button
          data-demo-target="chef-tab-cocineros"
          onClick={() => setTab('cocineros')}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'cocineros' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <ChefHat className="h-3.5 w-3.5" />
          Cocineros en Vivo
        </button>
        <button
          data-demo-target="chef-tab-mozos"
          onClick={() => setTab('mozos')}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'mozos' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Utensils className="h-3.5 w-3.5" />
          Salón & Mozos
        </button>
        <button
          data-demo-target="chef-tab-gantt"
          onClick={() => setTab('gantt')}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'gantt' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          Gantt FJSSP vs FIFO
        </button>
        <button
          data-demo-target="chef-tab-exceptions"
          onClick={() => setTab('exceptions')}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'exceptions' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          Excepciones & Conflictos
          {(pendingExceptions.length + pendingConflicts.length) > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] text-white">
              {pendingExceptions.length + pendingConflicts.length}
            </span>
          )}
        </button>
        <button
          data-demo-target="chef-tab-recetas"
          onClick={() => setTab('recetas')}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'recetas' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          Carta, Recetas & Modelo FM
        </button>
      </div>

      {tab === 'cocineros' && <CocineroView initialStationId={state.stations[0]?.id ?? null} />}

      {tab === 'mozos' && <MozoView />}

      {tab === 'gantt' && <GanttComparison />}

      {tab === 'recetas' && <ChefRecipePanel />}

      {tab === 'ops' && (
        <div className="space-y-5">
          <StationControlStrip />
          <FloorPlan />
          {/* Station Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {state.stations.map((st) => {
              const activeCount = state.operations.filter(
                (op) => op.assigned_station_id === st.id && op.status === 'en_curso'
              ).length;
              const pendingCount = state.operations.filter(
                (op) => op.assigned_station_id === st.id && op.status === 'pendiente'
              ).length;
              const isDown = st.status === 'fuera_servicio';

              return (
                <div
                  key={st.id}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isDown ? 'border-rose-500/50 bg-rose-500/10' : 'border-slate-800 bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-sm font-bold text-white">{st.name}</h3>
                      <p className="text-[11px] text-slate-400">Capacidad: {st.parallel_capacity} paralelos</p>
                    </div>
                    <button
                      data-demo-target={st.id === 'st-plancha' ? 'btn-station-toggle' : `btn-station-toggle-${st.id}`}
                      onClick={() => handleToggleStation(st.id, st.status)}
                      title={isDown ? 'Reactivar estación' : 'Declarar fuera de servicio'}
                      className={`rounded-lg p-2 text-xs font-semibold transition ${
                        isDown
                          ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                          : 'bg-slate-800 text-rose-300 hover:bg-rose-500/20'
                      }`}
                    >
                      <Power className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="text-amber-300">{activeCount} en curso</span>
                    <span className="text-slate-400">{pendingCount} en cola</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Orders Table */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            <div className="border-b border-slate-800 px-4 py-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-400" />
                Control de Turno y Prioridades
              </h3>
              <span className="font-mono text-xs text-slate-400">
                kitchenVersion: v{state.kitchenVersion}
              </span>
            </div>
            <div className="divide-y divide-slate-800/80">
              {state.orders
                .filter((o) => o.status !== 'entregado' && o.status !== 'cancelado')
                .map((o) => (
                  <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-white">{o.table_label}</span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                          {o.status}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            o.priority_level === 3
                              ? 'bg-rose-500/20 text-rose-300'
                              : o.priority_level === 2
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          Prioridad {o.priority_level}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Mozo: {o.waiter_name} • {o.units.length} platos {o.priority_reason ? `• "${o.priority_reason}"` : ''}
                      </p>
                    </div>
                    <button
                      data-demo-target="btn-priority-open"
                      onClick={() => {
                        setPriorityModal({ orderId: o.id, current: o.priority_level });
                        setNewPriority(o.priority_level === 3 ? 2 : 3);
                      }}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:border-amber-500/50"
                    >
                      Cambiar Prioridad
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'exceptions' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-400" />
              Excepciones Post-Inicio ({pendingExceptions.length} pendientes)
            </h3>
            {state.exceptions.length === 0 ? (
              <p className="text-xs text-slate-500">Sin solicitudes de excepción.</p>
            ) : (
              state.exceptions.map((ex) => (
                <div key={ex.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">
                      {ex.table_label} • {ex.request_type.toUpperCase()}
                    </span>
                    <span className="text-slate-400">{ex.status}</span>
                  </div>
                  <p className="text-xs text-slate-300">{ex.reason}</p>
                  <div className="text-[11px] text-slate-500">Solicitó: {ex.requested_by_name}</div>
                  {ex.status === 'pendiente' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => handleResolveException(ex.id, 'aprobada')}
                        className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar
                      </button>
                      <button
                        onClick={() => handleResolveException(ex.id, 'rechazada')}
                        className="flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-300"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Rechazar
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              Conflictos de Sincronización ({pendingConflicts.length} pendientes)
            </h3>
            {state.conflicts.length === 0 ? (
              <p className="text-xs text-slate-500">Sin conflictos de versión detectados.</p>
            ) : (
              state.conflicts.map((c) => (
                <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{c.attempted_action}</span>
                    <span className="text-slate-400">{c.status}</span>
                  </div>
                  <p className="text-slate-300">{c.conflict_reason}</p>
                  <div className="text-[11px] text-slate-500">
                    Esperaba v{c.expected_version} vs actual v{c.actual_version}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Priority Modal */}
      {priorityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">Cambiar Prioridad (Motivo Obligatorio)</h3>
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((p) => (
                <button
                  key={p}
                  onClick={() => setNewPriority(p)}
                  className={`rounded-xl py-2 text-xs font-bold ${
                    newPriority === p ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  Nivel {p}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={priorityReason}
              onChange={(e) => setPriorityReason(e.target.value)}
              placeholder="Ej: Mesa con adultos mayores / demora acumulada..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setPriorityModal(null)}
                className="flex-1 rounded-xl border border-slate-700 py-2.5 text-xs font-semibold text-slate-300"
              >
                Cancelar
              </button>
              <button
                onClick={handleChangePriority}
                disabled={priorityReason.trim().length < 3}
                className="flex-1 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-50"
              >
                Replanificar FJSSP
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
