import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  Printer,
} from 'lucide-react';
import {
  LAB_SCENARIOS,
  LAB_SEED_MAX,
  LAB_SEED_MIN,
  VARIANT_LABELS,
} from './algorithm-lab.config';
import { buildTradeoffNarrative, exportSimulationCsv } from './algorithm-lab.util';
import { ShiftScenarioId, SimulationLabRunResult } from './algorithm-lab.types';
import { TermHint } from './TermHint';

interface Props {
  scenario: ShiftScenarioId;
  seed: number;
  simulation: SimulationLabRunResult | null;
  loading: boolean;
  onScenarioChange: (scenario: ShiftScenarioId) => void;
  onSeedChange: (seed: number) => void;
  onRunSimulation: () => void;
  onExportJson: () => void;
}

export const SimulationResultsPanel: React.FC<Props> = ({
  scenario,
  seed,
  simulation,
  loading,
  onScenarioChange,
  onSeedChange,
  onRunSimulation,
  onExportJson,
}) => {
  const scenarioMeta = LAB_SCENARIOS.find((s) => s.id === scenario) ?? LAB_SCENARIOS[1]!;

  const chartData = useMemo(() => {
    if (!simulation) return [];
    return simulation.variants.map((v) => ({
      name: VARIANT_LABELS[v.variant],
      makespanMin: v.makespanMin,
      medianWaitMin: v.medianGroupWaitMin,
      p90WaitMin: v.p90GroupWaitMin,
      computeTimeMs: v.computeTimeMs,
    }));
  }, [simulation]);

  const narrative = useMemo(
    () => (simulation ? buildTradeoffNarrative(simulation) : []),
    [simulation]
  );

  return (
    <div className="space-y-4">
      {/* Header & Scenario/Seed Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div>
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-sky-400" />
            Panel 3 — Comparativa Multi-Escenario (7 Escenarios × 4 Variantes)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">{scenarioMeta.shortDesc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scenario}
            onChange={(e) => onScenarioChange(e.target.value as ShiftScenarioId)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
          >
            {LAB_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300">
            <span>Semilla:</span>
            <input
              type="number"
              min={LAB_SEED_MIN}
              max={LAB_SEED_MAX}
              value={seed}
              onChange={(e) => {
                const v = Math.min(LAB_SEED_MAX, Math.max(LAB_SEED_MIN, Number(e.target.value) || LAB_SEED_MIN));
                onSeedChange(v);
              }}
              className="w-16 bg-transparent font-mono font-bold text-amber-300 focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={onRunSimulation}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {loading ? 'Simulando...' : 'Ejecutar Simulación'}
          </button>
        </div>
      </div>

      {simulation && (
        <>
          {/* Validation Badge + Export Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {simulation.allValid ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  validateSchedulePlan: 4/4 variantes válidas (100% factible)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-300">
                  <AlertTriangle className="h-4 w-4" />
                  Advertencia de factibilidad detectada
                </span>
              )}
              <span className="font-mono text-xs text-slate-400">
                Modelo {simulation.fmModelVersion} • Semilla {simulation.seed}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportJson}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar JSON
              </button>
              <button
                type="button"
                onClick={() => exportSimulationCsv(simulation)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-500"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-500"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir
              </button>
            </div>
          </div>

          {/* Charts: Time metrics & Compute ms */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-8 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
              <h4 className="font-display text-sm font-bold text-white flex items-center">
                Comparativa de Tiempos: Tiempo Total (Makespan), Espera Típica y Caso Extremo (P90)
                <TermHint text="Makespan = fin del último plato. Mediana = espera del 50% de mesas. P90 = espera máxima para el 90% de mesas." />
              </h4>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <YAxis
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Minutos', angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#020617',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="makespanMin" name="Makespan (min)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="medianWaitMin" name="Mediana espera (min)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="p90WaitMin" name="P90 espera (min)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
              <h4 className="font-display text-sm font-bold text-white">
                Tiempo de Cómputo vs. Límite ({simulation.budgetLimitMs} ms)
              </h4>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 10 }} />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#020617',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                      }}
                    />
                    <ReferenceLine
                      y={simulation.budgetLimitMs}
                      stroke="#f43f5e"
                      strokeDasharray="4 4"
                      label={{
                        value: `Límite ${simulation.budgetLimitMs}ms`,
                        position: 'insideTopRight',
                        fill: '#fb7185',
                        fontSize: 10,
                      }}
                    />
                    <Bar dataKey="computeTimeMs" name="Cómputo (ms)" fill="#a855f7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Comparative Table + Trade-off reading */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Variante</th>
                    <th className="py-2 px-2 text-right">
                      Tiempo Total (Makespan)
                      <TermHint text="Minutos totales hasta entregar el último plato del escenario." />
                    </th>
                    <th className="py-2 px-2 text-right">
                      Espera Típica (Mediana)
                      <TermHint text="Tiempo de espera del 50% de mesas." />
                    </th>
                    <th className="py-2 px-2 text-right">
                      Espera P90
                      <TermHint text="El 90% de las mesas se atiende dentro de este tiempo." />
                    </th>
                    <th className="py-2 px-2 text-right">Cómputo</th>
                    <th className="py-2 pl-2 text-right">Validez</th>
                  </tr>
                </thead>
                <tbody>
                  {simulation.variants.map((v) => (
                    <tr key={v.variant} className="border-b border-slate-800/60">
                      <td className="py-2.5 pr-3 font-semibold text-white">
                        {VARIANT_LABELS[v.variant]}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-300">
                        {v.makespanMin}m
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-sky-300">
                        {v.medianGroupWaitMin}m
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-300">
                        {v.p90GroupWaitMin}m
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-purple-300">
                        {v.computeTimeMs} ms
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            v.planValid
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {v.planValid ? 'Válido' : 'Inválido'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5">
              <h4 className="font-display text-sm font-bold text-white flex items-center">
                Conclusión Automática de Ventajas y Trade-offs
                <TermHint text="Resume qué tanto tiempo total ahorra FJSSP frente a FIFO y si existe algún costo en espera intermedia." />
              </h4>
              <ul className="space-y-2 text-xs text-slate-300">
                {narrative.map((line, i) => (
                  <li key={i} className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
