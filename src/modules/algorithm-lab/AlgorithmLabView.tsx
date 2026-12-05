import React, { useCallback, useEffect, useState } from 'react';
import { Database, FlaskConical, Layers, Play, Sparkles } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { LAB_SCENARIOS, LAB_SEED_MAX, LAB_SEED_MIN } from './algorithm-lab.config';
import {
  FmTrainingPreviewResult,
  LabStep,
  PlanningLabCompareResult,
  PlaybackSpeed,
  ShiftScenarioId,
  SimulationLabRunResult,
} from './algorithm-lab.types';
import { exportLabRunJson } from './algorithm-lab.util';
import { FjsspGanttComparison } from './FjsspGanttComparison';
import { FmTrainingVisualizer } from './FmTrainingVisualizer';
import { SimulationResultsPanel } from './SimulationResultsPanel';
import { PresentationGlossary } from './TermHint';

const STEPPER_ITEMS: Array<{ step: LabStep; title: string; subtitle: string }> = [
  { step: 1, title: '1. Datos Históricos', subtitle: 'Semilla + Dataset + Turno' },
  { step: 2, title: '2. Predicción de Tiempos (FM)', subtitle: 'Ajuste por congestión (k=6)' },
  { step: 3, title: '3. Planificación FJSSP vs. FIFO', subtitle: 'Gantt + Lotes + Respaldo' },
  { step: 4, title: '4. Simulación de Escenarios', subtitle: '7 Escenarios × 4 Variantes' },
];

export const AlgorithmLabView: React.FC = () => {
  const [activeStep, setActiveStep] = useState<LabStep>(1);
  const [scenario, setScenario] = useState<ShiftScenarioId>('hora_punta_carta_menu');
  const [seed, setSeed] = useState<number>(3000);
  const [speed, setSpeed] = useState<PlaybackSpeed>('2x');
  const [autoPlaySignal, setAutoPlaySignal] = useState<number>(0);

  const [fmPreview, setFmPreview] = useState<FmTrainingPreviewResult | null>(null);
  const [planningCompare, setPlanningCompare] = useState<PlanningLabCompareResult | null>(null);
  const [simulation, setSimulation] = useState<SimulationLabRunResult | null>(null);

  const [outOfServiceIds, setOutOfServiceIds] = useState<string[]>([]);
  const [loadingFm, setLoadingFm] = useState<boolean>(false);
  const [loadingPlanning, setLoadingPlanning] = useState<boolean>(false);
  const [loadingSim, setLoadingSim] = useState<boolean>(false);
  const [runningPipeline, setRunningPipeline] = useState<boolean>(false);
  const [showGlossary, setShowGlossary] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runFmPreview = useCallback(async (): Promise<FmTrainingPreviewResult | null> => {
    setLoadingFm(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<FmTrainingPreviewResult>('/api/lab/fm/train-preview', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setFmPreview(res);
      setAutoPlaySignal((n) => n + 1);
      return res;
    } catch (err) {
      setErrorMsg((err as Error).message);
      return null;
    } finally {
      setLoadingFm(false);
    }
  }, []);

  const runPlanningCompare = useCallback(
    async (outIds: string[] = outOfServiceIds): Promise<PlanningLabCompareResult | null> => {
      setLoadingPlanning(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch<PlanningLabCompareResult>('/api/lab/planning/compare', {
          method: 'POST',
          body: JSON.stringify({
            outOfServiceStationIds: outIds,
            useFreshFm: true,
            sourceMode: 'demo_rush_hour',
          }),
        });
        setPlanningCompare(res);
        return res;
      } catch (err) {
        setErrorMsg((err as Error).message);
        return null;
      } finally {
        setLoadingPlanning(false);
      }
    },
    [outOfServiceIds]
  );

  const runSimulation = useCallback(
    async (sc: ShiftScenarioId = scenario, sd: number = seed): Promise<SimulationLabRunResult | null> => {
      setLoadingSim(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch<SimulationLabRunResult>('/api/lab/simulation/run', {
          method: 'POST',
          body: JSON.stringify({ scenario: sc, seed: sd }),
        });
        setSimulation(res);
        return res;
      } catch (err) {
        setErrorMsg((err as Error).message);
        return null;
      } finally {
        setLoadingSim(false);
      }
    },
    [scenario, seed]
  );

  // Initial load for Step 1 data overview
  useEffect(() => {
    void runFmPreview();
  }, [runFmPreview]);

  const handleToggleStationOutage = (stationId: string) => {
    const next = outOfServiceIds.includes(stationId)
      ? outOfServiceIds.filter((id) => id !== stationId)
      : [...outOfServiceIds, stationId];
    setOutOfServiceIds(next);
    void runPlanningCompare(next);
  };

  const handleRunFullPipeline = async () => {
    setRunningPipeline(true);
    setActiveStep(2);
    await runFmPreview();
    setActiveStep(3);
    await runPlanningCompare(outOfServiceIds);
    setActiveStep(4);
    await runSimulation(scenario, seed);
    setRunningPipeline(false);
  };

  const handleStepSelect = async (step: LabStep) => {
    setActiveStep(step);
    if ((step === 1 || step === 2) && !fmPreview) {
      await runFmPreview();
    } else if (step === 3 && !planningCompare) {
      await runPlanningCompare(outOfServiceIds);
    } else if (step === 4 && !simulation) {
      await runSimulation(scenario, seed);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Global Control Bar */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/20 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-amber-400" />
              Simulador de Planificación y Predicción de Tiempos
            </h2>
            <p className="text-xs text-slate-400">
              Pruebas en vivo sobre los motores reales del sistema sin alterar los pedidos actuales de la cocina.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Escenario de simulación"
              value={scenario}
              onChange={(e) => setScenario(e.target.value as ShiftScenarioId)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
            >
              {LAB_SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300">
              <span>Semilla:</span>
              <input
                type="number"
                min={LAB_SEED_MIN}
                max={LAB_SEED_MAX}
                value={seed}
                onChange={(e) =>
                  setSeed(
                    Math.min(LAB_SEED_MAX, Math.max(LAB_SEED_MIN, Number(e.target.value) || LAB_SEED_MIN))
                  )
                }
                className="w-14 bg-transparent font-mono font-bold text-amber-300 focus:outline-none"
              />
            </label>

            <select
              aria-label="Velocidad de reproducción"
              value={speed}
              onChange={(e) => setSpeed(e.target.value as PlaybackSpeed)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="1x">Velocidad 1x</option>
              <option value="2x">Velocidad 2x</option>
              <option value="5x">Velocidad 5x</option>
              <option value="instant">Instantáneo</option>
            </select>

            <button
              type="button"
              onClick={handleRunFullPipeline}
              disabled={runningPipeline}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 shadow-lg shadow-amber-500/20"
            >
              <Play className="h-3.5 w-3.5" />
              {runningPipeline ? 'Ejecutando Pipeline...' : 'Ejecutar Pipeline Completo'}
            </button>
          </div>
        </div>

        {/* Stepper 1 -> 2 -> 3 -> 4 */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPPER_ITEMS.map((item) => {
            const isActive = activeStep === item.step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => void handleStepSelect(item.step)}
                className={`rounded-xl border px-3 py-2 text-left transition ${
                  isActive
                    ? 'border-amber-500 bg-amber-500/15 text-white'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <div className="text-xs font-bold">{item.title}</div>
                <div className="text-[10px] opacity-80">{item.subtitle}</div>
              </button>
            );
          })}
        </div>

        <PresentationGlossary
          open={showGlossary}
          onToggle={() => setShowGlossary((prev) => !prev)}
        />
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-4 py-2.5 text-xs text-rose-200">
          Error en el simulador: {errorMsg}
        </div>
      )}

      {/* Step 1: Data Summary Banner */}
      {activeStep === 1 && fmPreview && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Database className="h-4 w-4 text-sky-400" />
                Paso 1 — Fuente de Datos para Entrenamiento e Inferencia
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Registros reales almacenados en SQLite combinando semilla reproducible, dataset abierto importado y capturas del turno.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleStepSelect(2)}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Continuar al Paso 2: Predicción de Tiempos
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Semilla Reproducible Base</div>
              <div className="mt-1 font-mono text-2xl font-bold text-sky-300">
                {fmPreview.dataBreakdown.localSeedCount} filas
              </div>
              <div className="text-[11px] text-slate-500">Generadas determinísticamente en SQLite</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Dataset Externo Importado</div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-300">
                {fmPreview.dataBreakdown.externalDatasetCount} filas
              </div>
              <div className="text-[11px] text-slate-500">restaurant-kitchen-ticket-timings-v1</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Registros Capturados en Turno</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {fmPreview.dataBreakdown.shiftCapturedCount} filas
              </div>
              <div className="text-[11px] text-slate-500">
                División 80/20: {fmPreview.metrics.splitInfo?.trainCount} entrenamiento / {fmPreview.metrics.splitInfo?.valCount} validación
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Panel 1: FM Training */}
      {(activeStep === 2 || activeStep === 3 || activeStep === 4) && (
        <FmTrainingVisualizer
          preview={fmPreview}
          loading={loadingFm}
          speed={speed}
          onTrainClick={() => void runFmPreview()}
          autoPlaySignal={autoPlaySignal}
        />
      )}

      {/* Step 2 CTA to Step 3 */}
      {activeStep === 2 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleStepSelect(3)}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            <Layers className="h-3.5 w-3.5" />
            Continuar al Paso 3: Planificar FJSSP vs. FIFO
          </button>
        </div>
      )}

      {/* Panel 2: FJSSP vs FIFO Gantt */}
      {(activeStep === 3 || activeStep === 4) && (
        <FjsspGanttComparison
          data={planningCompare}
          loading={loadingPlanning}
          outOfServiceStationIds={outOfServiceIds}
          onToggleStationOutage={handleToggleStationOutage}
          onRunCompare={() => void runPlanningCompare(outOfServiceIds)}
        />
      )}

      {/* Panel 3: Controlled Simulation */}
      {activeStep === 4 && (
        <SimulationResultsPanel
          scenario={scenario}
          seed={seed}
          simulation={simulation}
          loading={loadingSim}
          onScenarioChange={(sc) => {
            setScenario(sc);
            void runSimulation(sc, seed);
          }}
          onSeedChange={(sd) => {
            setSeed(sd);
            void runSimulation(scenario, sd);
          }}
          onRunSimulation={() => void runSimulation(scenario, seed)}
          onExportJson={() =>
            exportLabRunJson({
              fmPreview,
              planningCompare,
              simulation,
            })
          }
        />
      )}
    </div>
  );
};
