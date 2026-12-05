import React, { useEffect, useState } from 'react';
import { COURSE_NAMES } from '../utils/courseNames';
import { useKitchen } from '../context/KitchenContext';
import { KitchenOperation } from '../types';
import { Check, Flame, Layers, Lock, Play, Sparkles } from 'lucide-react';

interface Props {
  initialStationId?: string | null;
  readOnly?: boolean;
}

export const CocineroView: React.FC<Props> = ({
  initialStationId = null,
  readOnly = false,
}) => {
  const { state, mutate, showToast, demoActive } = useKitchen();
  const [stationId, setStationId] = useState<string>(() => {
    return (
      initialStationId ||
      localStorage.getItem('cf_last_station') ||
      state?.stations[0]?.id ||
      'st-parrilla'
    );
  });

  useEffect(() => {
    if (initialStationId) {
      setStationId(initialStationId);
    }
  }, [initialStationId]);

  useEffect(() => {
    if (stationId && !demoActive) {
      localStorage.setItem('cf_last_station', stationId);
    }
  }, [stationId, demoActive]);

  if (!state) return null;

  const currentStation = state.stations.find((s) => s.id === stationId) ?? state.stations[0];
  const stationOps = state.operations.filter(
    (op) => op.assigned_station_id === stationId && op.status !== 'completada'
  );

  const inProgressOps = stationOps.filter((op) => op.status === 'en_curso');
  const pendingOps = stationOps.filter((op) => op.status === 'pendiente');

  // Batching inteligente: agrupar operaciones pendientes por batch_key
  const batchGroups = new Map<string, KitchenOperation[]>();
  for (const op of pendingOps) {
    if (!batchGroups.has(op.batch_key)) batchGroups.set(op.batch_key, []);
    batchGroups.get(op.batch_key)!.push(op);
  }
  const multiBatches = Array.from(batchGroups.entries()).filter(([, list]) => list.length >= 2);

  const handleStartOp = async (op: KitchenOperation) => {
    try {
      const res = await mutate({
        url: `/api/operations/${op.id}/start`,
        body: {},
        queueableOffline: true,
        label: `Iniciar ${op.operation_name}`,
      });
      showToast(
        res.queued ? 'Sin red: inicio encolado offline' : `Iniciado: ${op.operation_name}`,
        res.queued ? 'warn' : 'ok'
      );
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const handleCompleteOp = async (op: KitchenOperation) => {
    try {
      const res = await mutate({
        url: `/api/operations/${op.id}/complete`,
        body: {},
        queueableOffline: true,
        label: `Completar ${op.operation_name}`,
      });
      showToast(
        res.queued ? 'Sin red: completado encolado offline' : `Listo: ${op.dish_name}`,
        res.queued ? 'warn' : 'ok'
      );
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const handleBatchStart = async (batchKey: string) => {
    try {
      await mutate({
        url: '/api/operations/batch-start',
        body: { stationId, batchKey },
        queueableOffline: false,
        label: `Iniciar lote ${batchKey}`,
      });
      showToast(`Lote "${batchKey}" iniciado`, 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-4">
      {/* Station Selector Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {state.stations.map((s) => {
          const active = s.id === stationId;
          const count = state.operations.filter(
            (op) => op.assigned_station_id === s.id && op.status !== 'completada'
          ).length;
          return (
            <button
              key={s.id}
              data-demo-station={active ? s.id : undefined}
              onClick={() => setStationId(s.id)}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span>{s.name}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                  active ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {count}
              </span>
              {s.status === 'fuera_servicio' && (
                <span className="h-2 w-2 rounded-full bg-rose-500" title="Fuera de servicio" />
              )}
            </button>
          );
        })}
      </div>

      {currentStation?.status === 'fuera_servicio' && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          Estación marcada <strong>Fuera de servicio</strong> ({currentStation.out_of_service_reason}). Las nuevas tareas se redirigen automáticamente a estaciones de respaldo.
        </div>
      )}

      {/* Batching Inteligente */}
      {!readOnly && multiBatches.length > 0 && (
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
            <Layers className="h-4 w-4" />
            Lotes Compatibles Detectados (Batching)
          </div>
          <div className="flex flex-wrap gap-2">
            {multiBatches.map(([bKey, list], idx) => (
              <button
                key={bKey}
                data-demo-target={idx === 0 ? 'btn-batch-start' : undefined}
                onClick={() => handleBatchStart(bKey)}
                className="flex items-center gap-2 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                <Play className="h-3.5 w-3.5" />
                Iniciar lote: {bKey.replace('_', ' ')} ({list.length})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* En Curso (Locked) */}
      {inProgressOps.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
            <Flame className="h-4 w-4" /> En Curso — Bloqueadas ({inProgressOps.length})
          </h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {inProgressOps.map((op, idx) => (
              <div
                key={op.id}
                className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-white">
                      {op.table_label} • {op.dish_name}
                    </span>
                    <span className="flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      <Lock className="h-3 w-3" /> En curso
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-amber-100">{op.operation_name}</p>
                  <p className="mt-1 text-[11px] text-slate-300">{op.instructions}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-xs text-slate-300">
                    ETA: {op.estimated_duration_minutes}m ({op.prediction_source === 'fm_v1' ? 'FM v1' : 'Base'})
                  </span>
                  {!readOnly && (
                    <button
                      data-demo-target={idx === 0 ? 'btn-op-complete' : undefined}
                      onClick={() => handleCompleteOp(op)}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 active:bg-emerald-400"
                    >
                      <Check className="h-4 w-4" />
                      Completar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cola Pendiente */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Cola Planificada FJSSP ({pendingOps.length})
        </h3>
        {pendingOps.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            No hay operaciones pendientes en {currentStation?.name}.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pendingOps.map((op, idx) => {
              const signalBadge =
                op.table_sync_signal === 'urgente'
                  ? { cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40', txt: 'URGENTE' }
                  : op.table_sync_signal === 'esperar_ritmo_mesa'
                    ? {
                        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                        txt: `Esperar ritmo mesa (t=${op.hold_until_minute}m)`,
                      }
                    : { cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', txt: '¡Disparar ahora!' };

              return (
                <div
                  key={op.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {op.table_label} • {op.dish_name}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${signalBadge.cls}`}>
                        {signalBadge.txt}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-200">
                      Etapa {op.step_order} ({COURSE_NAMES[op.course_wave]}): {op.operation_name}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">{op.ingredients_summary}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                      <span>
                        {op.planned_start_minute}m→{op.planned_end_minute}m ({op.estimated_duration_minutes}m)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-sky-300">
                        <Sparkles className="h-2.5 w-2.5" />
                        {op.prediction_source === 'fm_v1' ? 'FM v1' : 'Base (Receta)'}
                      </span>
                    </div>
                    {!readOnly && (
                      <button
                        data-demo-target={idx === 0 ? 'btn-op-start' : undefined}
                        onClick={() => handleStartOp(op)}
                        className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 active:bg-amber-400"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Iniciar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
