import React, { useMemo, useState } from 'react';
import { SIM_SPEED_OPTIONS } from '../app/providers/sim-clock.context';
import { useKitchen } from '../context/KitchenContext';
import { FmModelPanel } from '../modules/planning/ui/fm-model-panel';
import { ScheduleAssignment, Station } from '../types';
import { formatSimClock } from '../utils/floorMetrics';
import { AlertTriangle, BarChart3, Clock, Columns2, Flame, Lock, Pause, Play, PlusCircle, RotateCcw, TrendingDown } from 'lucide-react';

const WAVE_COLORS: Record<number, string> = {
  1: 'bg-sky-500/85 border-sky-300 text-slate-950',
  2: 'bg-amber-500/85 border-amber-300 text-slate-950',
  3: 'bg-emerald-500/85 border-emerald-300 text-slate-950',
};

/**
 * Asigna carriles (lanes) por capacidad paralela de estación para evitar solapamiento visual.
 */
function assignLanes(ops: ScheduleAssignment[], capacity: number): Array<ScheduleAssignment & { lane: number }> {
  const sorted = [...ops].sort((a, b) => a.plannedStartMin - b.plannedStartMin);
  const laneEnds = new Array<number>(Math.max(1, capacity)).fill(0);
  return sorted.map((op) => {
    let bestLane = 0;
    let earliestEnd = Infinity;
    for (let l = 0; l < laneEnds.length; l++) {
      const end = laneEnds[l] ?? 0;
      if (end <= op.plannedStartMin + 0.01) {
        bestLane = l;
        break;
      }
      if (end < earliestEnd) {
        earliestEnd = end;
        bestLane = l;
      }
    }
    laneEnds[bestLane] = Math.max(laneEnds[bestLane] ?? 0, op.plannedEndMin);
    return { ...op, lane: bestLane };
  });
}

const TimelineGrid: React.FC<{
  title: string;
  accentClass: string;
  assignments: ScheduleAssignment[];
  stations: Station[];
  maxTime: number;
  simMinute: number;
}> = ({ title, accentClass, assignments, stations, maxTime, simMinute }) => {
  const ticks = Array.from({ length: Math.ceil(maxTime / 5) + 1 }, (_, i) => i * 5);
  const playheadPct = Math.min(100, Math.max(0, (simMinute / maxTime) * 100));

  return (
    <div className="space-y-2.5">
      <div className={`text-xs font-bold ${accentClass}`}>{title}</div>
      <div className="overflow-x-auto">
        <div className="relative min-w-[540px] space-y-2">
          <div className="relative ml-32 h-6 border-b border-slate-800 text-[10px] font-mono text-slate-400">
            {ticks.map((t) => (
              <div key={t} style={{ left: `${(t / maxTime) * 100}%` }} className="absolute -translate-x-1/2">
                {t}m
              </div>
            ))}
            <div style={{ left: `${playheadPct}%` }} className="pointer-events-none absolute top-0 bottom-0 z-20 -translate-x-1/2">
              <div className="rounded bg-rose-500 px-1 py-0.5 text-[9px] font-bold text-white shadow">
                {simMinute.toFixed(1)}m
              </div>
            </div>
          </div>

          {stations.map((st) => {
            const stOps = assignments.filter((a) => a.stationId === st.id);
            const lanedOps = assignLanes(stOps, st.parallel_capacity);
            const laneCount = Math.max(1, st.parallel_capacity, ...lanedOps.map((o) => o.lane + 1));

            return (
              <div key={st.id} className="flex items-start gap-2.5">
                <div className="w-32 shrink-0 pr-1 pt-1">
                  <div className="text-xs font-semibold text-slate-200">{st.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {st.parallel_capacity} slots •{' '}
                    <span className={st.status === 'operativa' ? 'text-emerald-400' : 'text-rose-400'}>
                      {st.status === 'operativa' ? 'OK' : 'OFF'}
                    </span>
                  </div>
                </div>
                <div
                  style={{ height: `${laneCount * 28 + 10}px` }}
                  className="relative flex-1 rounded-lg bg-slate-950/70 p-1.5 border border-slate-800/80"
                >
                  <div
                    style={{ left: `${playheadPct}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-rose-500/80 shadow-[0_0_8px_rgba(244,63,94,0.8)]"
                  />
                  {lanedOps.length === 0 ? (
                    <div className="flex h-full items-center px-2 text-[11px] text-slate-600">Sin operaciones</div>
                  ) : (
                    lanedOps.map((op) => {
                      const leftPct = (op.plannedStartMin / maxTime) * 100;
                      const widthPct = Math.max(3.5, ((op.plannedEndMin - op.plannedStartMin) / maxTime) * 100);
                      const baseColorCls = WAVE_COLORS[op.courseWave] ?? WAVE_COLORS[2];
                      const isDone = simMinute >= op.plannedEndMin;
                      const isCooking = simMinute >= op.plannedStartMin && simMinute < op.plannedEndMin;
                      const remainingMin = Math.max(0, op.plannedEndMin - simMinute);
                      const progressPct = isCooking
                        ? Math.min(
                            100,
                            Math.max(
                              0,
                              ((simMinute - op.plannedStartMin) / Math.max(0.1, op.plannedEndMin - op.plannedStartMin)) * 100
                            )
                          )
                        : isDone
                          ? 100
                          : 0;

                      const statusLabel = isDone ? '✓' : isCooking ? `-${remainingMin.toFixed(1)}m` : `${op.estimatedDurationMin}m`;

                      return (
                        <div
                          key={op.operationId}
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            top: `${op.lane * 28 + 5}px`,
                          }}
                          title={`${op.tableLabel} • ${op.dishName} (${op.operationName}) | ${op.plannedStartMin}m - ${op.plannedEndMin}m | ${op.predictionSource === 'fm_v1' ? 'Estimación FM' : 'Duración base'}: ${op.estimatedDurationMin} min`}
                          className={`absolute flex h-6 items-center gap-1 overflow-hidden rounded border px-1.5 text-[10px] font-semibold shadow-sm transition ${
                            isDone
                              ? 'border-emerald-500/60 bg-emerald-950/80 text-emerald-300 opacity-75'
                              : isCooking
                                ? `${baseColorCls} ring-2 ring-white/70`
                                : baseColorCls
                          }`}
                        >
                          {isCooking && (
                            <div
                              style={{ width: `${progressPct}%` }}
                              className="pointer-events-none absolute inset-y-0 left-0 bg-white/25"
                            />
                          )}
                          {op.isLockedInProgress && <Lock className="relative z-10 h-2.5 w-2.5 shrink-0" />}
                          <span className="relative z-10 truncate">
                            {op.tableLabel}: {op.dishName.split(' ')[0]} ({statusLabel})
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const GanttComparison: React.FC = () => {
  const { state, simMinute, setSimMinute, simSpeed, setSimSpeed, maxSimTime, mutate, showToast } = useKitchen();
  const [viewMode, setViewMode] = useState<'side-by-side' | 'fjssp' | 'fifo'>('side-by-side');

  const schedule = state?.latestSchedule ?? null;
  const stations = state?.stations ?? [];

  const activeAssignments = useMemo(() => {
    if (!schedule) return [];
    return viewMode === 'fifo' ? schedule.fifoAssignments : schedule.fjsspAssignments;
  }, [schedule, viewMode]);

  if (!schedule) {
    return (
      <div className="space-y-4">
        <FmModelPanel />
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
          <BarChart3 className="mx-auto mb-2 h-8 w-8 text-slate-500" />
          <p className="text-sm">No hay planificación activa todavía. Crea un pedido o ejecuta el Modo Demo Hora Punta.</p>
        </div>
      </div>
    );
  }

  const makespanGain =
    schedule.fifoMakespanMin > 0
      ? (((schedule.fifoMakespanMin - schedule.fjsspMakespanMin) / schedule.fifoMakespanMin) * 100).toFixed(1)
      : '0.0';
  const dispGain =
    schedule.fifoTableDispersionMin > 0
      ? (((schedule.fifoTableDispersionMin - schedule.fjsspTableDispersionMin) / schedule.fifoTableDispersionMin) * 100).toFixed(1)
      : '0.0';

  const completedCount = activeAssignments.filter((a) => simMinute >= a.plannedEndMin).length;
  const activeCount = activeAssignments.filter((a) => simMinute >= a.plannedStartMin && simMinute < a.plannedEndMin).length;
  const isTiedWithFifo =
    schedule.fjsspMakespanMin === schedule.fifoMakespanMin &&
    schedule.fjsspTableDispersionMin === schedule.fifoTableDispersionMin;

  return (
    <div className="space-y-4">
      {isTiedWithFifo && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 px-4 py-2.5 text-xs text-sky-200">
          <span className="font-bold text-sky-300">Nota operativa:</span>{' '}
          Sin congestión actual en estaciones, el orden de llegada (FIFO) y la planificación inteligente (FJSSP) alcanzan el mismo mínimo de receta ({schedule.fjsspMakespanMin}m). Para ver la mejora bajo alta demanda o averías, abre el <span className="font-semibold text-amber-300">Simulador de Planificación</span> en la barra superior.
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tiempo Total (Makespan)</span>
            <TrendingDown className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-emerald-400">{schedule.fjsspMakespanMin}m</span>
            <span className="font-mono text-xs text-slate-400 line-through">FIFO {schedule.fifoMakespanMin}m</span>
          </div>
          <p className="mt-1 text-xs text-emerald-300">
            {Number(makespanGain) >= 0 ? `-${makespanGain}% tiempo total` : `+${Math.abs(Number(makespanGain))}%`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Desfase por Mesa (SLACK)</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-amber-400">{schedule.fjsspTableDispersionMin}m</span>
            <span className="font-mono text-xs text-slate-400 line-through">FIFO {schedule.fifoTableDispersionMin}m</span>
          </div>
          <p className="mt-1 text-xs text-amber-200/80">
            {Number(dispGain) >= 0 ? `-${dispGain}% desfase en mesa` : 'Alineación del servicio'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Espera Promedio</span>
            <Clock className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-sky-400">{schedule.fjsspAvgWaitMin}m</span>
            <span className="font-mono text-xs text-slate-400">vs FIFO {schedule.fifoAvgWaitMin}m</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">Objetivo de 5 min entre tiempos del servicio</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Motor & Cómputo</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              v{schedule.kitchenVersion}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-slate-100">{schedule.computeTimeMs} ms</span>
            {schedule.budgetExhausted && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                Budget cap
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs text-slate-400">Disparador: {schedule.triggerEvent}</p>
        </div>
      </div>

      <FmModelPanel assignments={activeAssignments} planLabel={viewMode === 'fifo' ? 'FIFO' : 'FJSSP'} />

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setViewMode('side-by-side')}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'side-by-side' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              Comparativa Lado a Lado
            </button>
            <button
              onClick={() => setViewMode('fjssp')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'fjssp' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              FJSSP ({schedule.fjsspMakespanMin}m)
            </button>
            <button
              onClick={() => setViewMode('fifo')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'fifo' ? 'bg-rose-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              FIFO ({schedule.fifoMakespanMin}m)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-1.5">
            <span className="mr-1 font-mono text-xs font-bold text-amber-400">
              {formatSimClock(simMinute)} ({simMinute.toFixed(1)}m)
            </span>
            <span className="mr-2 hidden sm:inline text-[10px] text-slate-400">
              ({activeCount} activas • {completedCount}/{activeAssignments.length} listas)
            </span>
            <button
              onClick={() => setSimSpeed(simSpeed === 0 ? 1 : 0)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                simSpeed === 0 ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}
            >
              {simSpeed === 0 ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              {simSpeed === 0 ? 'Play' : 'Pausa'}
            </button>
            {SIM_SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                data-demo-target={spd === 10 ? 'gantt-speed-10' : undefined}
                onClick={() => setSimSpeed(spd)}
                className={`rounded-lg px-2 py-1 font-mono text-[11px] font-semibold transition ${
                  simSpeed === spd ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {spd === 1 ? '1x' : `${spd}x`}
              </button>
            ))}
            <input
              type="range"
              min={0}
              max={maxSimTime}
              step={0.1}
              value={simMinute}
              onChange={(e) => {
                setSimSpeed(0);
                setSimMinute(Number(e.target.value));
              }}
              aria-label="Control temporal de simulación"
              className="w-24 accent-amber-400 cursor-pointer"
            />
            <button
              onClick={() => {
                setSimSpeed(0);
                setSimMinute(0);
              }}
              className="rounded-lg bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 hover:text-white"
              title="Reiniciar reloj a t = 0m"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Eventos en vivo de simulación */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
          <span className="font-semibold text-slate-300">Eventos en Vivo:</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const freeTable = state?.tables.find((t) => t.status === 'libre') ?? state?.tables[0];
                const dish = state?.dishes.find((d) => d.is_active === 1) ?? state?.dishes[0];
                if (!freeTable || !dish) return;
                await mutate({
                  url: '/api/orders',
                  body: {
                    tableId: freeTable.id,
                    dinersCount: 4,
                    priorityLevel: 3,
                    notes: 'Comanda urgente inyectada desde simulación',
                    items: [{ dishId: dish.id, quantity: 2, courseWave: dish.default_course_wave }],
                  },
                  queueableOffline: false,
                  label: 'Comanda urgente',
                });
                showToast(`Comanda urgente inyectada en ${freeTable.label}`, 'ok');
              }}
              className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <PlusCircle className="h-3.5 w-3.5" /> + Inyectar Comanda Urgente
            </button>
            <button
              type="button"
              onClick={async () => {
                const target = state?.stations.find((s) => s.id === 'st-freidora') ?? state?.stations[0];
                if (!target) return;
                const nextStatus = target.status === 'operativa' ? 'fuera_servicio' : 'operativa';
                await mutate({
                  url: `/api/stations/${target.id}/status`,
                  body: {
                    status: nextStatus,
                    reason: nextStatus === 'fuera_servicio' ? 'Avería simulada en vivo' : undefined,
                    expectedKitchenVersion: state?.kitchenVersion,
                  },
                  queueableOffline: false,
                  label: 'Simular avería',
                });
                showToast(
                  `${target.name} ${nextStatus === 'fuera_servicio' ? 'detenida por avería' : 'reactivada'}`,
                  nextStatus === 'fuera_servicio' ? 'warn' : 'ok'
                );
              }}
              className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <AlertTriangle className="h-3.5 w-3.5" /> Simular Avería Freidora
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Entrada
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Fondo
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Postre
          </span>
          <span className="flex items-center gap-1.5">
            <Lock className="h-3 w-3 text-white" /> En curso
          </span>
        </div>

        {viewMode === 'side-by-side' ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <TimelineGrid
              title={`FJSSP Optimizado (Makespan ${schedule.fjsspMakespanMin}m • Dispersión ${schedule.fjsspTableDispersionMin}m)`}
              accentClass="text-emerald-400"
              assignments={schedule.fjsspAssignments}
              stations={stations}
              maxTime={maxSimTime}
              simMinute={simMinute}
            />
            <TimelineGrid
              title={`FIFO Baseline (Makespan ${schedule.fifoMakespanMin}m • Dispersión ${schedule.fifoTableDispersionMin}m)`}
              accentClass="text-rose-400"
              assignments={schedule.fifoAssignments}
              stations={stations}
              maxTime={maxSimTime}
              simMinute={simMinute}
            />
          </div>
        ) : (
          <TimelineGrid
            title={viewMode === 'fjssp' ? 'FJSSP Optimizado' : 'FIFO Baseline'}
            accentClass={viewMode === 'fjssp' ? 'text-emerald-400' : 'text-rose-400'}
            assignments={activeAssignments}
            stations={stations}
            maxTime={maxSimTime}
            simMinute={simMinute}
          />
        )}
      </div>
    </div>
  );
};
