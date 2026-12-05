import { useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { useKitchen } from '../../../context/KitchenContext';
import type { ScheduleAssignment } from '../../../types';

interface Props {
  assignments?: ScheduleAssignment[];
  planLabel?: string;
}

export function FmModelPanel({ assignments, planLabel }: Props) {
  const { state, mutate, showToast } = useKitchen();
  const [isRetraining, setIsRetraining] = useState(false);
  const fm = state?.fmModel;
  const fmCount = assignments?.filter((assignment) => assignment.predictionSource === 'fm_v1').length ?? 0;

  const handleRetrainFm = async () => {
    setIsRetraining(true);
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
    } finally {
      setIsRetraining(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Sparkles aria-hidden="true" className="h-4 w-4 text-amber-400" />
            Factorization Machine (2.º orden)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Estima la duración de cada operación según el plato, la estación, la carga y la hora punta.
          </p>
        </div>
        <button
          type="button"
          data-demo-target="btn-fm-retrain"
          onClick={handleRetrainFm}
          disabled={isRetraining}
          className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {isRetraining ? 'Reentrenando…' : 'Reentrenar FM'}
        </button>
      </div>
      {fm ? (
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
      ) : (
        <p className="mt-3 text-xs text-slate-400">Aún no hay un modelo entrenado.</p>
      )}
      {!!assignments?.length && (
        <p className="mt-3 border-t border-slate-800 pt-3 text-xs text-slate-400">
          {planLabel} · <strong className="text-slate-200">{fmCount}</strong> operaciones con estimación FM
          {' · '}
          <strong className="text-slate-200">{assignments.length - fmCount}</strong> con duración base
        </p>
      )}
    </div>
  );
}
