import { useEffect, useState } from 'react';
import { COURSE_NAMES } from '../utils/courseNames';
import { useKitchen } from '../context/KitchenContext';
import { RecipeStep } from '../types';
import { FmModelPanel } from '../modules/planning/ui/fm-model-panel';
import { BookOpen, Save } from 'lucide-react';

export function ChefRecipePanel() {
  const { state, mutate, showToast, sendWsMessage } = useKitchen();
  const [editingStep, setEditingStep] = useState<RecipeStep | null>(null);
  const [dur, setDur] = useState<number>(5);
  const [fallbackId, setFallbackId] = useState<string>('');

  const editingStepId = editingStep?.id;
  useEffect(() => {
    if (!editingStepId) return;
    return () => {
      sendWsMessage({ type: 'ENTITY_UNLOCK', entityType: 'recipe_step', entityId: editingStepId });
    };
  }, [editingStepId, sendWsMessage]);

  if (!state) return null;

  const closeEdit = () => {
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

  return (
    <div className="space-y-5">
      <FmModelPanel />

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
                    {dish.category} • {COURSE_NAMES[dish.default_course_wave]} • S/ {dish.price_pen.toFixed(2)}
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
}
