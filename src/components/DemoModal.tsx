import React, { useState } from 'react';
import { apiFetch } from '../api/client';
import { KitchenState } from '../types';
import { Play, RotateCcw, Sparkles, X } from 'lucide-react';

interface Props {
  state: KitchenState;
  onClose: () => void;
  onToast: (msg: string, type?: 'ok' | 'warn' | 'err') => void;
}

export const DemoModal: React.FC<Props> = ({ state, onClose, onToast }) => {
  const [loading, setLoading] = useState(false);

  const handleRunRushHour = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        fmMetrics: { maeMin: number; mapePct: number; r2: number };
        scheduleSummary: {
          fjsspMakespanMin: number;
          fifoMakespanMin: number;
          fjsspTableDispersionMin: number;
          fifoTableDispersionMin: number;
        };
      }>('/api/demo/rush-hour', { method: 'POST', body: '{}' });
      onToast(
        `Hora Punta cargada: FM R²=${res.fmMetrics.r2} | FJSSP ${res.scheduleSummary.fjsspMakespanMin}m vs FIFO ${res.scheduleSummary.fifoMakespanMin}m`,
        'ok'
      );
      onClose();
    } catch (err) {
      onToast((err as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    setLoading(true);
    try {
      await apiFetch('/api/demo/reset', { method: 'POST', body: '{}' });
      onToast('Turno reiniciado a estado limpio', 'ok');
      onClose();
    } catch (err) {
      onToast((err as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl rounded-2xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              <Sparkles className="h-3 w-3" /> Modo Demo Guiada (≤ 3 min)
            </span>
            <h2 className="mt-1 font-display text-xl font-bold text-white">
              Simulación de Turno Hora Punta
            </h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <ol className="space-y-2.5 text-xs text-slate-300">
          <li className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <strong className="text-amber-300">1. Entrenamiento FM 2.º Orden:</strong> Reentrena el predictor sobre{' '}
            {state.fmModel?.trainingRowsCount ?? 240} registros sintéticos y valida{' '}
            <span className="font-mono text-emerald-300">
              MAE={state.fmModel?.maeMin ?? '—'}m, R²={state.fmModel?.r2 ?? '—'}
            </span>
            .
          </li>
          <li className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <strong className="text-amber-300">2. Inyección de 4 Mesas Familiares:</strong> Ceviche, Causa, Lomo Saltado, Milanesa, Parrillada Familiar y Postre con{' '}
            <span className="text-sky-300">oleadas escalonadas de 5 minutos</span>.
          </li>
          <li className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <strong className="text-amber-300">3. Comparativa FJSSP vs FIFO:</strong> Observa el Gantt en vivo, inicia lotes como Cocinero (bloqueo{' '}
            <code className="text-amber-200">en_curso</code>) y prueba poner una estación fuera de servicio como Jefe de Cocina.
          </li>
        </ol>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            onClick={handleRunRushHour}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 px-4 font-display text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {loading ? 'Simulando...' : 'Cargar Dataset y Simular Turno Hora Punta'}
          </button>
          <button
            onClick={handleReset}
            disabled={loading}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-xs font-semibold text-slate-300 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
            Limpiar Turno
          </button>
        </div>
      </div>
    </div>
  );
};
