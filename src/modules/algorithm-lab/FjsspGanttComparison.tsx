import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Layers,
  Lock,
  PowerOff,
  Timer,
} from 'lucide-react';
import { assignLabGanttLanes, getBatchColorClass } from './algorithm-lab.util';
import {
  LabScheduleAssignment,
  LabStationConfig,
  PlanningLabCompareResult,
} from './algorithm-lab.types';
import { TermHint } from './TermHint';

interface Props {
  data: PlanningLabCompareResult | null;
  loading: boolean;
  outOfServiceStationIds: string[];
  onToggleStationOutage: (stationId: string) => void;
  onRunCompare: () => void;
}

const GanttLaneGrid: React.FC<{
  title: string;
  subtitle: string;
  accentClass: string;
  assignments: LabScheduleAssignment[];
  stations: LabStationConfig[];
  maxTime: number;
  opPrimaryStationMap: Map<string, string>;
}> = ({ title, subtitle, accentClass, assignments, stations, maxTime, opPrimaryStationMap }) => {
  const safeMax = Math.max(10, Math.ceil(maxTime / 5) * 5);
  const tickStep = safeMax > 60 ? 10 : 5;
  const ticks = Array.from({ length: Math.floor(safeMax / tickStep) + 1 }, (_, i) => i * tickStep);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className={`font-display text-sm font-bold ${accentClass}`}>{title}</h4>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          {assignments.length} operaciones • Horizonte {safeMax} min
        </span>
      </div>

      <div className="overflow-x-auto">
        <div className="relative min-w-[640px] space-y-2">
          {/* Time axis */}
          <div className="relative ml-36 h-5 border-b border-slate-800 text-[10px] font-mono text-slate-400">
            {ticks.map((t) => (
              <div
                key={t}
                style={{ left: `${(t / safeMax) * 100}%` }}
                className="absolute -translate-x-1/2"
              >
                {t}m
              </div>
            ))}
          </div>

          {stations.map((st) => {
            const stOps = assignments.filter((a) => a.stationId === st.id);
            const lanedOps = assignLabGanttLanes(stOps, st.parallelCapacity);
            const laneCount = Math.max(1, st.parallelCapacity, ...lanedOps.map((o) => o.lane + 1));

            return (
              <div key={st.id} className="flex items-start gap-2.5">
                <div className="w-36 shrink-0 pr-1 pt-1">
                  <div className="text-xs font-semibold text-slate-200">{st.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {st.parallelCapacity} slots •{' '}
                    <span className={st.status === 'operativa' ? 'text-emerald-400' : 'text-rose-400 font-bold'}>
                      {st.status === 'operativa' ? 'Operativa' : 'AVERÍA'}
                    </span>
                  </div>
                </div>

                <div
                  style={{ height: `${laneCount * 30 + 10}px` }}
                  className={`relative flex-1 rounded-xl border p-1.5 ${
                    st.status === 'fuera_servicio'
                      ? 'border-rose-500/40 bg-rose-950/20'
                      : 'border-slate-800 bg-slate-950/80'
                  }`}
                >
                  {lanedOps.length === 0 ? (
                    <div className="flex h-full items-center px-2 text-[11px] text-slate-600">
                      {st.status === 'fuera_servicio' ? 'Estación fuera de servicio (tareas reasignadas)' : 'Sin operaciones'}
                    </div>
                  ) : (
                    lanedOps.map((op) => {
                      const leftPct = (op.plannedStartMin / safeMax) * 100;
                      const widthPct = Math.max(4, ((op.plannedEndMin - op.plannedStartMin) / safeMax) * 100);
                      const batchColor = getBatchColorClass(op.batchKey);
                      const primarySt = opPrimaryStationMap.get(op.operationId);
                      const isFallbackUsed = Boolean(primarySt && !op.isLockedInProgress && op.stationId !== primarySt);
                      const hasHoldWait = op.tableSyncSignal === 'esperar_ritmo_mesa' && op.holdUntilMin > 0;
                      const holdLeftPct = (Math.max(0, op.holdUntilMin - 5) / safeMax) * 100;
                      const holdWidthPct = Math.max(0, ((op.plannedStartMin - Math.max(0, op.holdUntilMin - 5)) / safeMax) * 100);

                      return (
                        <React.Fragment key={op.operationId}>
                          {hasHoldWait && holdWidthPct > 0.5 && (
                            <div
                              style={{
                                left: `${holdLeftPct}%`,
                                width: `${holdWidthPct}%`,
                                top: `${op.lane * 30 + 15}px`,
                              }}
                              title={`Holgura de mesa (targetWaveGapMinutes=5m) hasta ${op.holdUntilMin}m`}
                              className="absolute h-0.5 border-t border-dashed border-sky-400/80 pointer-events-none"
                            />
                          )}
                          <div
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              top: `${op.lane * 30 + 5}px`,
                            }}
                            title={`${op.tableLabel} • ${op.dishName} (${op.operationName}) | Lote: ${op.batchKey} | ${op.plannedStartMin}m–${op.plannedEndMin}m | Fuente: ${op.predictionSource}${
                              isFallbackUsed ? ' | Estación de respaldo (+1.2 pen.)' : ''
                            }${hasHoldWait ? ` | Hold hasta ${op.holdUntilMin}m` : ''}`}
                            className={`absolute flex h-6 items-center gap-1 overflow-hidden rounded-md border px-1.5 text-[10px] font-semibold shadow-sm ${batchColor} ${
                              op.isLockedInProgress ? 'ring-1 ring-white/80' : ''
                            }`}
                          >
                            {op.isLockedInProgress && <Lock className="h-2.5 w-2.5 shrink-0 text-white" />}
                            {isFallbackUsed && (
                              <span className="rounded bg-rose-500/80 px-1 text-[8px] font-bold text-white shrink-0">
                                FB
                              </span>
                            )}
                            <span className="truncate">
                              {op.tableLabel} · {op.dishName.split(' ')[0]} ({op.estimatedDurationMin}m)
                            </span>
                          </div>
                        </React.Fragment>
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

export const FjsspGanttComparison: React.FC<Props> = ({
  data,
  loading,
  outOfServiceStationIds,
  onToggleStationOutage,
  onRunCompare,
}) => {
  const [selectedDishDagIdx, setSelectedDishDagIdx] = useState<number>(2); // Lomo Saltado por defecto

  const maxTime = useMemo(() => {
    if (!data) return 30;
    return Math.max(
      20,
      data.comparison.fjsspMakespanMin,
      data.comparison.fifoMakespanMin
    );
  }, [data]);

  // Infer primary station map from recipeDags or FIFO assignments when all operational
  const opPrimaryStationMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!data) return map;
    for (const a of data.comparison.fifoAssignments) {
      map.set(a.operationId, a.stationId);
    }
    return map;
  }, [data]);

  const budgetPct = data
    ? Math.min(100, (data.comparison.computeTimeMs / data.budgetLimitMs) * 100)
    : 0;

  const selectedDag = data?.recipeDags[selectedDishDagIdx] ?? data?.recipeDags[0];

  return (
    <div className="space-y-4">
      {/* Header & Station Outage Simulator */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div>
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-400" />
            Panel 2 — Planificador Inteligente (FJSSP) vs. Orden de Llegada (FIFO)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Respeta platos ya en curso, agrupa lotes iguales, sincroniza mesas (holgura ≤ {data?.targetWaveGapMinutes ?? 5}m) y desvía a respaldo ante averías.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.stations.map((st) => {
            const isDown = outOfServiceStationIds.includes(st.id);
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onToggleStationOutage(st.id)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  isDown
                    ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-amber-500'
                }`}
              >
                <PowerOff className="h-3.5 w-3.5" />
                {isDown ? `Reactivar ${st.name}` : `Simular avería ${st.name}`}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onRunCompare}
            disabled={loading}
            className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? 'Planificando...' : 'Replanificar'}
          </button>
        </div>
      </div>

      {data && (
        <>
          {/* KPIs + Budget Thermometer */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400 flex items-center">
                Tiempo Total (Makespan)
                <TermHint text="Minutos totales hasta entregar el último plato del lote completo." />
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
                {data.comparison.fjsspMakespanMin}m{' '}
                <span className="text-xs font-normal text-slate-400">
                  vs {data.comparison.fifoMakespanMin}m
                </span>
              </div>
              <div className="text-[10px] text-slate-400">
                {data.comparison.fjsspMakespanMin <= data.comparison.fifoMakespanMin
                  ? `Ahorro ${(data.comparison.fifoMakespanMin - data.comparison.fjsspMakespanMin).toFixed(2)}m`
                  : 'Priorizando sincronía de mesa'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400 flex items-center">
                Desfase por Mesa (SLACK)
                <TermHint text="Diferencia promedio entre el primer y último plato de una misma mesa." />
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-300">
                {data.comparison.fjsspTableDispersionMin}m{' '}
                <span className="text-xs font-normal text-slate-400">
                  vs {data.comparison.fifoTableDispersionMin}m
                </span>
              </div>
              <div className="text-[10px] text-slate-400">
                {data.summary.waitingSyncCount} ops con holgura de oleada
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400 flex items-center">
                En Curso y Lotes
                <TermHint text="Locks = platos ya cocinándose que no se mueven. Lotes = grupos de platos iguales." />
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-sky-300">
                {data.summary.lockedCount} locks · {data.summary.batchGroupsCount} lotes
              </div>
              <div className="text-[10px] text-slate-400">
                {data.summary.fallbackAssignedCount} ops en estación respaldo
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400 flex items-center gap-1">
                <Timer className="h-3.5 w-3.5 text-amber-400" />
                Presupuesto ({data.budgetLimitMs} ms)
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-white">
                {data.comparison.computeTimeMs} ms
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${Math.max(3, budgetPct)}%` }}
                  className={`h-full ${
                    data.comparison.budgetExhausted ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Validador Independiente</div>
              <div className="mt-1 flex items-center gap-1.5">
                {data.comparison.fjsspValid ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Plan Válido
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-bold text-rose-300">
                    <AlertTriangle className="h-3.5 w-3.5" /> Con alertas
                  </span>
                )}
              </div>
              <div className="mt-1 text-[10px] text-slate-400">
                Bloqueadas: {data.comparison.fjsspBlocked.length} FJSSP / {data.comparison.fifoBlocked.length} FIFO
              </div>
            </div>
          </div>

          {/* Synchronized Stacked Gantt Charts */}
          <GanttLaneGrid
            title="Planificación Inteligente (FJSSP: Lotes + Estación Respaldo + Sincronía de Mesa)"
            subtitle="Color = mismo lote • Candado = ya en cocina • FB = estación alternativa • Línea punteada = espera para salir junto a su mesa"
            accentClass="text-emerald-400"
            assignments={data.comparison.fjsspAssignments}
            stations={data.stations}
            maxTime={maxTime}
            opPrimaryStationMap={opPrimaryStationMap}
          />

          <GanttLaneGrid
            title="Orden de Llegada (FIFO: Sin agrupar lotes ni desviar ante averías)"
            subtitle="Mismos pedidos y duraciones para comparar directamente contra la planificación inteligente"
            accentClass="text-amber-300"
            assignments={data.comparison.fifoAssignments}
            stations={data.stations}
            maxTime={maxTime}
            opPrimaryStationMap={opPrimaryStationMap}
          />

          {/* Recipe DAG Precedence Preview */}
          {selectedDag && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <GitBranch className="h-4 w-4 text-sky-400" />
                  Orden Obligatorio de Pasos por Receta (Grafo DAG)
                  <TermHint text="Muestra qué pasos de un plato deben terminar antes de iniciar el siguiente (dependencias)." />
                </div>
                <select
                  value={selectedDishDagIdx}
                  onChange={(e) => setSelectedDishDagIdx(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
                >
                  {data.recipeDags.map((d, idx) => (
                    <option key={d.dishId} value={idx}>
                      {d.dishName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedDag.steps.map((step, i) => (
                  <React.Fragment key={step.id}>
                    <div className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                      <div className="font-semibold text-white">
                        {step.stepOrder}. {step.operationName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {step.primaryStationId.replace('st-', '')}
                        {step.fallbackStationId ? ` → ${step.fallbackStationId.replace('st-', '')}` : ''} •{' '}
                        {step.baseDurationMinutes}m
                      </div>
                    </div>
                    {i < selectedDag.steps.length - 1 && (
                      <span className="text-slate-500 font-mono text-xs">→</span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
