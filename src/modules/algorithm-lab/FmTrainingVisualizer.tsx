import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import { PLAYBACK_SPEED_MS } from './algorithm-lab.config';
import { TermHint } from './TermHint';
import {
  FmInferenceExplanation,
  FmPredictionInput,
  FmTrainingPreviewResult,
  PlaybackSpeed,
} from './algorithm-lab.types';

interface Props {
  preview: FmTrainingPreviewResult | null;
  loading: boolean;
  speed: PlaybackSpeed;
  onTrainClick: () => void;
  autoPlaySignal: number;
}

const DISH_OPTIONS: Array<{
  dishId: string;
  recipeStepId: string;
  stepFamily: string;
  label: string;
  defaultStation: string;
  baseDurationMinutes: number;
  courseWave: number;
}> = [
  {
    dishId: 'dish-lomo',
    recipeStepId: 'st-lomo-carne',
    stepFamily: 'salteado',
    label: 'Lomo Saltado (Saltear carne)',
    defaultStation: 'st-plancha',
    baseDurationMinutes: 5.0,
    courseWave: 2,
  },
  {
    dishId: 'dish-lomo',
    recipeStepId: 'st-lomo-papas',
    stepFamily: 'fritura',
    label: 'Lomo Saltado (Freír papas)',
    defaultStation: 'st-freidora',
    baseDurationMinutes: 4.2,
    courseWave: 2,
  },
  {
    dishId: 'dish-ceviche',
    recipeStepId: 'st-cev-1',
    stepFamily: 'frios',
    label: 'Ceviche Clásico (Cortar y marinar)',
    defaultStation: 'st-frios',
    baseDurationMinutes: 4.5,
    courseWave: 1,
  },
  {
    dishId: 'dish-milanesa',
    recipeStepId: 'st-mil-1',
    stepFamily: 'fritura',
    label: 'Milanesa con Papas (Freidora)',
    defaultStation: 'st-freidora',
    baseDurationMinutes: 5.5,
    courseWave: 2,
  },
  {
    dishId: 'dish-parrillada',
    recipeStepId: 'st-parr-1',
    stepFamily: 'coccion',
    label: 'Parrillada Familiar (Asar cortes)',
    defaultStation: 'st-parrilla',
    baseDurationMinutes: 8.5,
    courseWave: 2,
  },
  {
    dishId: 'dish-postre',
    recipeStepId: 'st-pos-1',
    stepFamily: 'postre',
    label: 'Suspiro a la Limeña (Postre)',
    defaultStation: 'st-frios',
    baseDurationMinutes: 2.0,
    courseWave: 3,
  },
];

const STATION_OPTIONS = [
  { id: 'st-plancha', label: 'Plancha' },
  { id: 'st-parrilla', label: 'Parrilla' },
  { id: 'st-freidora', label: 'Freidora' },
  { id: 'st-frios', label: 'Fríos/Emplatado' },
];

export const FmTrainingVisualizer: React.FC<Props> = ({
  preview,
  loading,
  speed,
  onTrainClick,
  autoPlaySignal,
}) => {
  const epochHistory = preview?.metrics.epochHistory ?? [];
  const totalEpochs = epochHistory.length;

  const [visibleCount, setVisibleCount] = useState<number>(totalEpochs);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedSampleIdx, setSelectedSampleIdx] = useState<number>(0);

  // Interactive what-if state
  const [whatIfDishIdx, setWhatIfDishIdx] = useState<number>(0);
  const [whatIfStation, setWhatIfStation] = useState<string>('st-plancha');
  const [whatIfWave, setWhatIfWave] = useState<number>(2);
  const [whatIfLoad, setWhatIfLoad] = useState<number>(3);
  const [whatIfSat, setWhatIfSat] = useState<number>(0.78);
  const [whatIfPeak, setWhatIfPeak] = useState<'valle' | 'hora_punta'>('hora_punta');
  const [whatIfFallback, setWhatIfFallback] = useState<boolean>(false);
  const [simulateLowR2, setSimulateLowR2] = useState<boolean>(false);
  const [customExplanation, setCustomExplanation] = useState<FmInferenceExplanation | null>(null);
  const [explaining, setExplaining] = useState<boolean>(false);

  // Trigger animation when new training arrives or autoPlaySignal increments
  useEffect(() => {
    if (totalEpochs === 0) {
      setVisibleCount(0);
      setIsPlaying(false);
      return;
    }
    if (speed === 'instant') {
      setVisibleCount(totalEpochs);
      setIsPlaying(false);
    } else {
      setVisibleCount(1);
      setIsPlaying(true);
    }
  }, [preview, autoPlaySignal, totalEpochs, speed]);

  useEffect(() => {
    if (!isPlaying || visibleCount >= totalEpochs) {
      if (visibleCount >= totalEpochs) setIsPlaying(false);
      return;
    }
    const delay = PLAYBACK_SPEED_MS[speed];
    if (delay === 0) {
      setVisibleCount(totalEpochs);
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setVisibleCount((prev) => Math.min(totalEpochs, prev + 1));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isPlaying, visibleCount, totalEpochs, speed]);

  const displayedEpochs = useMemo(
    () => epochHistory.slice(0, Math.max(1, visibleCount)),
    [epochHistory, visibleCount]
  );

  const currentEpoch = displayedEpochs[displayedEpochs.length - 1];
  const bestEpoch = useMemo(() => epochHistory.find((e) => e.isBest), [epochHistory]);

  const activeExplanation: FmInferenceExplanation | null =
    customExplanation ?? preview?.samplePredictions[selectedSampleIdx]?.explanation ?? null;

  const runWhatIfExplain = async (overrides?: Partial<{
    dishIdx: number;
    stationId: string;
    wave: number;
    load: number;
    sat: number;
    peak: 'valle' | 'hora_punta';
    isFallback: boolean;
    lowR2: boolean;
  }>) => {
    const dIdx = overrides?.dishIdx ?? whatIfDishIdx;
    const dish = DISH_OPTIONS[dIdx] ?? DISH_OPTIONS[0]!;
    const payload: FmPredictionInput & { simulateLowR2: boolean } = {
      dishId: dish.dishId,
      recipeStepId: dish.recipeStepId,
      stepFamily: dish.stepFamily,
      stationId: overrides?.stationId ?? whatIfStation,
      courseWave: overrides?.wave ?? whatIfWave,
      quantityOrBatch: 2,
      isFallbackStation: overrides?.isFallback ?? whatIfFallback,
      concurrentStationLoad: overrides?.load ?? whatIfLoad,
      kitchenSaturationRatio: overrides?.sat ?? whatIfSat,
      peakPeriod: overrides?.peak ?? whatIfPeak,
      baseDurationMinutes: dish.baseDurationMinutes,
      simulateLowR2: overrides?.lowR2 ?? simulateLowR2,
    };

    setExplaining(true);
    try {
      const res = await apiFetch<FmInferenceExplanation>('/api/lab/fm/explain', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCustomExplanation(res);
    } catch {
      // Keep previous explanation if network hiccups
    } finally {
      setExplaining(false);
    }
  };

  const r2Value = preview?.metrics.r2 ?? 0;
  const minR2 = preview?.config.minR2Threshold ?? 0.45;
  const r2Pct = Math.min(100, Math.max(0, r2Value * 100));

  return (
    <div className="space-y-4">
      {/* Header & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div>
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Cpu className="h-4 w-4 text-amber-400" />
            Panel 1 — Modelo Predictivo de Tiempos (FM, k = {preview?.config.latentDimK ?? 6})
            <TermHint text="Factorization Machine: estima cuánto tardará cada plato considerando estación, congestión, hora punta y relaciones entre variables." />
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Entrenamiento con parada temprana (paciencia = {preview?.config.earlyStopPatience ?? 8} épocas).
            Si la precisión R² &lt; {minR2}, usa automáticamente el tiempo fijo de receta por seguridad.
          </p>
        </div>

        <button
          type="button"
          onClick={onTrainClick}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition"
        >
          <Activity className="h-3.5 w-3.5" />
          {loading ? 'Entrenando FM...' : 'Entrenar FM Ahora'}
        </button>
      </div>

      {/* Data Breakdown & Split */}
      {preview && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Database className="h-3.5 w-3.5 text-sky-400" />
              Registros Totales
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-white">
              {preview.dataBreakdown.totalCount}
            </div>
            <div className="text-[10px] text-slate-400">
              {preview.dataBreakdown.localSeedCount} semilla + {preview.dataBreakdown.externalDatasetCount} ext +{' '}
              {preview.dataBreakdown.shiftCapturedCount} turno
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400 flex items-center">
              División Datos (80/20)
              <TermHint text="80% de registros se usan para entrenar al modelo y 20% para evaluar si predice bien datos nuevos." />
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-sky-300">
              {preview.metrics.splitInfo?.trainCount ?? Math.floor(preview.metrics.trainingRowsCount * 0.8)} /{' '}
              {preview.metrics.splitInfo?.valCount ?? Math.ceil(preview.metrics.trainingRowsCount * 0.2)}
            </div>
            <div className="text-[10px] text-slate-400">{preview.featureKeysCount} variables activas</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400 flex items-center">
              Error Promedio (MAE)
              <TermHint text="Minutos promedio de error al predecir, comparado contra usar solo la duración fija de la receta (baseline)." />
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-amber-300">
              {preview.metrics.maeMin}m{' '}
              <span className="text-xs font-normal text-slate-400">
                / {preview.metrics.baselineMaeMin ?? '—'}m
              </span>
            </div>
            <div className="text-[10px] text-emerald-400">
              {preview.metrics.beatsBaseline ? '✓ Supera al baseline' : 'Por debajo del baseline'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400 flex items-center">
              Precisión R² (mín. {minR2})
              <TermHint text="Mide qué tanto explica el modelo la variación real (0 a 1). Si baja de 0.45, se activa el respaldo de receta." />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`font-mono text-lg font-bold ${
                  r2Value >= minR2 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {r2Value}
              </span>
              <span className="text-[10px] font-mono text-slate-400">MAPE {preview.metrics.mapePct}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden relative">
              <div
                style={{ left: `${minR2 * 100}%` }}
                className="absolute inset-y-0 w-0.5 bg-white/80 z-10"
                title={`Umbral ${minR2}`}
              />
              <div
                style={{ width: `${r2Pct}%` }}
                className={`h-full ${r2Value >= minR2 ? 'bg-emerald-500' : 'bg-rose-500'}`}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Estado del Modelo</div>
            <div className="mt-1 flex items-center gap-1.5">
              {r2Value >= minR2 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" /> fm_v1 activo
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-bold text-rose-300">
                  <ShieldAlert className="h-3.5 w-3.5" /> base fallback
                </span>
              )}
            </div>
            <div className="mt-1 text-[10px] text-slate-400">
              Épocas: {preview.metrics.epochsTrained ?? totalEpochs} / {preview.config.maxEpochs}
            </div>
          </div>
        </div>
      )}

      {/* Epoch Chart + Inference Inspector */}
      {preview && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Epoch-by-epoch Recharts LineChart */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold text-white flex items-center">
                  Evolución del Error (MAE) por Época
                  <TermHint text="Muestra cómo baja el error en cada pasada de entrenamiento hasta encontrar la parada óptima (Early Stop)." />
                </h4>
                <div className="text-[11px] font-mono text-slate-400">
                  Época {currentEpoch?.epoch ?? 0}/{totalEpochs} • Val MAE:{' '}
                  <span className="text-amber-300">{currentEpoch?.valMae ?? '—'}m</span> • Val R²:{' '}
                  <span className="text-emerald-300">{currentEpoch?.valR2 ?? '—'}</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (visibleCount >= totalEpochs) setVisibleCount(1);
                    setIsPlaying((p) => !p);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-amber-500"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isPlaying ? 'Pausar' : 'Reproducir'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisibleCount(1);
                    setIsPlaying(true);
                  }}
                  title="Reiniciar animación"
                  className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisibleCount(totalEpochs);
                    setIsPlaying(false);
                  }}
                  title="Ir al final"
                  className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
                >
                  <FastForward className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={displayedEpochs} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="epoch"
                    stroke="#94a3b8"
                    tick={{ fontSize: 11 }}
                    label={{ value: 'Época', position: 'insideBottomRight', offset: -2, fill: '#94a3b8', fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#94a3b8"
                    tick={{ fontSize: 11 }}
                    domain={['auto', 'auto']}
                    label={{ value: 'MAE (min)', angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 11 }}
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
                  {preview.metrics.baselineMaeMin !== undefined && (
                    <ReferenceLine
                      y={preview.metrics.baselineMaeMin}
                      stroke="#f43f5e"
                      strokeDasharray="4 4"
                      label={{
                        value: `Baseline (${preview.metrics.baselineMaeMin}m)`,
                        position: 'insideTopRight',
                        fill: '#fb7185',
                        fontSize: 10,
                      }}
                    />
                  )}
                  {bestEpoch && visibleCount >= bestEpoch.epoch && (
                    <ReferenceLine
                      x={bestEpoch.epoch}
                      stroke="#10b981"
                      strokeDasharray="3 3"
                      label={{
                        value: `Early Stop Best (#${bestEpoch.epoch})`,
                        position: 'top',
                        fill: '#34d399',
                        fontSize: 10,
                      }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="trainMae"
                    name="MAE Train"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="valMae"
                    name="MAE Validación"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Feature vector chips */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[11px] font-semibold text-slate-300 mb-1.5">
                Vector de Características (One-hot + Continuas):
              </div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {['dish', 'station', 'wave', 'load_norm', 'sat_ratio', 'peak', 'step', 'family', 'qty_norm', 'is_fallback'].map(
                  (f) => (
                    <span key={f} className="rounded bg-slate-800 px-2 py-0.5 text-amber-300">
                      {f}
                    </span>
                  )
                )}
              </div>
            </div>
          </div>

          {/* Right: Interactive Inference Inspector */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                <Sliders className="h-4 w-4 text-amber-400" />
                Inspector de Inferencia ("¿Qué pasa si...?")
              </h4>
              {explaining && <span className="text-[10px] text-amber-300 font-mono">Calculando...</span>}
            </div>

            {/* Preset samples */}
            <div className="flex flex-wrap gap-1.5">
              {preview.samplePredictions.map((sp, idx) => (
                <button
                  key={sp.label}
                  type="button"
                  onClick={() => {
                    setSelectedSampleIdx(idx);
                    setCustomExplanation(null);
                    const dIdx = DISH_OPTIONS.findIndex((d) => d.recipeStepId === sp.input.recipeStepId);
                    if (dIdx >= 0) setWhatIfDishIdx(dIdx);
                    setWhatIfStation(sp.input.stationId);
                    setWhatIfWave(sp.input.courseWave);
                    setWhatIfLoad(sp.input.concurrentStationLoad);
                    setWhatIfSat(sp.input.kitchenSaturationRatio);
                    setWhatIfPeak(sp.input.peakPeriod);
                    setWhatIfFallback(Boolean(sp.input.isFallbackStation));
                  }}
                  className={`rounded-lg px-2 py-1 text-[10px] font-medium border transition ${
                    customExplanation === null && selectedSampleIdx === idx
                      ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {sp.label.split('—')[0]?.trim()} ({sp.input.stationId.replace('st-', '')})
                </button>
              ))}
            </div>

            {/* Interactive controls */}
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="space-y-1">
                <span className="text-slate-400">Plato / Paso</span>
                <select
                  value={whatIfDishIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    const dish = DISH_OPTIONS[idx] ?? DISH_OPTIONS[0]!;
                    setWhatIfDishIdx(idx);
                    setWhatIfStation(dish.defaultStation);
                    setWhatIfWave(dish.courseWave);
                    setWhatIfFallback(false);
                    void runWhatIfExplain({
                      dishIdx: idx,
                      stationId: dish.defaultStation,
                      wave: dish.courseWave,
                      isFallback: false,
                    });
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                >
                  {DISH_OPTIONS.map((d, i) => (
                    <option key={d.recipeStepId} value={i}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400">Estación</span>
                <select
                  value={whatIfStation}
                  onChange={(e) => {
                    const st = e.target.value;
                    const dish = DISH_OPTIONS[whatIfDishIdx] ?? DISH_OPTIONS[0]!;
                    const isFb = st !== dish.defaultStation;
                    setWhatIfStation(st);
                    setWhatIfFallback(isFb);
                    void runWhatIfExplain({ stationId: st, isFallback: isFb });
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                >
                  {STATION_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400">Saturación ({Math.round(whatIfSat * 100)}%)</span>
                <input
                  type="range"
                  min={0.1}
                  max={1.2}
                  step={0.05}
                  value={whatIfSat}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const peak: 'valle' | 'hora_punta' = val >= 0.55 ? 'hora_punta' : 'valle';
                    setWhatIfSat(val);
                    setWhatIfPeak(peak);
                    void runWhatIfExplain({ sat: val, peak });
                  }}
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-400">Carga estación ({whatIfLoad} ops)</span>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={1}
                  value={whatIfLoad}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setWhatIfLoad(val);
                    void runWhatIfExplain({ load: val });
                  }}
                  className="w-full accent-amber-500"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateLowR2}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSimulateLowR2(checked);
                    void runWhatIfExplain({ lowR2: checked });
                  }}
                  className="rounded border-slate-600 accent-rose-500"
                />
                Simular baja precisión R² &lt; 0.45 (probar respaldo a receta)
              </label>
              <span className="font-mono text-slate-400">
                Oleada {whatIfWave} • {whatIfPeak}
              </span>
            </div>

            {/* Breakdown output */}
            {activeExplanation && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div>
                    <div className="text-[11px] text-slate-400">Duración Predicha Final</div>
                    <div className="font-mono text-xl font-bold text-amber-300">
                      {activeExplanation.durationMinutes} min
                    </div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        activeExplanation.source === 'fm_v1'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {activeExplanation.source}
                    </span>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Base receta: {activeExplanation.baseDurationMinutes}m
                      {activeExplanation.fallbackReason ? ` • ${activeExplanation.fallbackReason}` : ''}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="rounded bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">Sesgo w₀</div>
                    <div className="font-bold text-slate-200">{activeExplanation.w0}</div>
                  </div>
                  <div className="rounded bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">Lineal Σwᵢxᵢ</div>
                    <div className="font-bold text-sky-300">
                      {activeExplanation.linearSum >= 0 ? '+' : ''}
                      {activeExplanation.linearSum}
                    </div>
                  </div>
                  <div className="rounded bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">2.º Orden (k=6)</div>
                    <div className="font-bold text-purple-300">
                      {activeExplanation.interactionSum >= 0 ? '+' : ''}
                      {activeExplanation.interactionSum}
                    </div>
                  </div>
                </div>

                {activeExplanation.factorInteractions.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-slate-400">Contribución por factor latente (f = 1..6):</div>
                    <div className="grid grid-cols-6 gap-1 font-mono text-[10px]">
                      {activeExplanation.factorInteractions.map((fi) => (
                        <div key={fi.factor} className="rounded bg-slate-900 px-1.5 py-1 text-center">
                          <div className="text-slate-500">f{fi.factor}</div>
                          <div className={fi.contribution >= 0 ? 'text-amber-300' : 'text-emerald-300'}>
                            {fi.contribution >= 0 ? '+' : ''}
                            {fi.contribution.toFixed(2)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
