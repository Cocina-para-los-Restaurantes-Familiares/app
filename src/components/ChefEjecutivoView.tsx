import React, { useEffect, useState } from 'react';
import { useKitchen } from '../context/KitchenContext';
import { RecipeStep } from '../types';
import { CocineroView } from './CocineroView';
import { GanttComparison } from './GanttComparison';
import { MozoView } from './MozoView';
import { BookOpen, ChefHat, Eye, RefreshCw, Save, Sparkles, Utensils } from 'lucide-react';

interface Props {
  demoTab?: string | null;
}

type ChefTab = 'recetas' | 'mozos' | 'cocineros' | 'gantt';

export const ChefEjecutivoView: React.FC<Props> = ({ demoTab }) => {
  const { state, mutate, showToast, sendWsMessage } = useKitchen();
  const [tab, setTab] = useState<ChefTab>('recetas');
  const [editingStep, setEditingStep] = useState<RecipeStep | null>(null);
  const [dur, setDur] = useState<number>(5);
  const [fallbackId, setFallbackId] = useState<string>('');

  useEffect(() => {
    if (demoTab && ['recetas', 'mozos', 'cocineros', 'gantt'].includes(demoTab)) {
      setTab(demoTab as ChefTab);
    }
  }, [demoTab]);

  if (!state) return null;

  const closeEdit = () => {
    if (editingStep) {
      sendWsMessage({ type: 'ENTITY_UNLOCK', entityType: 'recipe_step', entityId: editingStep.id });
    }
    setEditingStep(null);
  };

  const handleSaveStep = async () => {
    if (!editingStep) return;
    try {
      await mutate({
        url: `/api/recipes/${editingStep.id}`,
        body: {
          baseDurationMinutes: dur,
          fallbackStationId: fallbackId || null,
        },
        queueableOffline: false,
        label: 'Actualizar receta',
      });
      closeEdit();
      showToast('Estándar de receta actualizado y planificado', 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const handleRetrainFm = async () => {
    try {
      await mutate({
        url: '/api/fm/retrain',
        body: {},
        queueableOffline: false,
        label: 'Reentrenar FM',
      });
      showToast('Factorization Machine 2.º orden reentrenado', 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const fm = state.fmModel;

  return (
    <div className="space-y-5">
      {/* Top Transversal Supervision Context Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          data-demo-target="chef-tab-recetas"
          onClick={() => setTab('recetas')}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'recetas' ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          Carta, Recetas & Modelo FM
        </button>
        <button
          data-demo-target="chef-tab-mozos"
          onClick={() => setTab('mozos')}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'mozos' ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Utensils className="h-3.5 w-3.5" />
          Supervisión Mozos (Salón)
        </button>
        <button
          data-demo-target="chef-tab-cocineros"
          onClick={() => setTab('cocineros')}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'cocineros' ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <ChefHat className="h-3.5 w-3.5" />
          Supervisión Cocineros (Estaciones)
        </button>
        <button
          data-demo-target="chef-tab-gantt"
          onClick={() => setTab('gantt')}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'gantt' ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          Gantt Global
        </button>
      </div>

      {tab === 'mozos' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
            <Eye className="h-4 w-4 shrink-0 text-sky-400" />
            <span>
              <strong>Modo Supervisión Transversal (Chef Ejecutivo):</strong> Auditoría macro de salón para revisar demoras por mesa y salida de oleadas.
            </span>
          </div>
          <MozoView readOnly />
        </div>
      )}

      {tab === 'cocineros' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <Eye className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Modo Supervisión de Estaciones (Chef Ejecutivo):</strong> Verificación en vivo de cumplimiento de estándares y tiempos por estación.
            </span>
          </div>
          <CocineroView initialStationId={state.stations[0]?.id ?? null} readOnly />
        </div>
      )}

      {tab === 'gantt' && <GanttComparison />}

      {tab === 'recetas' && (
        <>
          {/* FM 2nd-Order Model Panel */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  Modelo Predictivo: Factorization Machine (2.º Orden)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Captura interacciones par-a-par entre plato, estación, carga de cola y hora punta sin explosión combinatoria.
                </p>
              </div>
              <button
                data-demo-target="btn-fm-retrain"
                onClick={handleRetrainFm}
                className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reentrenar FM Ahora
              </button>
            </div>

            {fm && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">R² Validación</div>
                  <div className="font-mono text-xl font-bold text-emerald-400">{fm.r2}</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">MAE (Error Medio)</div>
                  <div className="font-mono text-xl font-bold text-amber-400">{fm.maeMin} min</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">MAPE (%)</div>
                  <div className="font-mono text-xl font-bold text-sky-400">{fm.mapePct}%</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Muestras / Versión</div>
                  <div className="font-mono text-xl font-bold text-slate-200">
                    {fm.trainingRowsCount} / {fm.modelVersion}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Recipe Standards Editor */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-sky-400" />
              Estándares de Recetas & Estaciones de Respaldo
            </h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {state.dishes.map((dish) => (
                <div key={dish.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-display text-sm font-bold text-white">{dish.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {dish.category} • Oleada {dish.default_course_wave} • S/ {dish.price_pen.toFixed(2)}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {dish.recipeSteps.map((step) => (
                      <div
                        key={step.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/80 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-medium text-slate-200">
                            {step.step_order}. {step.operation_name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Base: {step.base_duration_minutes}m • Lote: {step.batch_key}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setEditingStep(step);
                            setDur(step.base_duration_minutes);
                            setFallbackId(step.fallback_station_id ?? '');
                            sendWsMessage({ type: 'ENTITY_LOCK', entityType: 'recipe_step', entityId: step.id });
                          }}
                          className="shrink-0 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-500 hover:text-white"
                        >
                          Editar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Edit Recipe Step Modal */}
      {editingStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">
              Editar Estándar: {editingStep.operation_name}
            </h3>
            <div>
              <label className="text-xs text-slate-300">Duración base (minutos)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={dur}
                onChange={(e) => setDur(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-300">Estación de respaldo (Contingencia)</label>
              <select
                value={fallbackId}
                onChange={(e) => setFallbackId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="">Sin respaldo</option>
                {state.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <button
                onClick={closeEdit}
                className="flex-1 rounded-xl border border-slate-700 py-2.5 text-xs font-semibold text-slate-300"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveStep}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950"
              >
                <Save className="h-3.5 w-3.5" /> Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
