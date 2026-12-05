import React, { useEffect, useRef, useState } from 'react';
import { useKitchen } from '../context/KitchenContext';
import { DEMO_ORDER } from '../modules/simulation/demo-seed.fixture';
import { ROLE_LABELS, RoleCode } from '../types';
import { ArrowRight, FastForward, Pause, Play, Sparkles, X } from 'lucide-react';

export interface DemoOverride {
  role: RoleCode;
  stationId: string | null;
  tab: string | null;
}

interface Props {
  onOverrideChange: (override: DemoOverride) => void;
  onClose: () => void;
}

const TOUR_STEPS = [
  {
    role: 'chef_ejecutivo', title: 'Apertura del turno demo',
    breadcrumb: 'Chef Ejecutivo › Control Táctico', nextActor: 'Mozo',
    narration: 'Abre un turno de simulación con las mesas libres y entrena el Factorization Machine con datos de ejemplo.',
  },
  {
    role: 'mozo', title: 'Toma de comanda',
    breadcrumb: 'Mozo › Nueva Comanda', nextActor: 'Chef Ejecutivo',
    narration: 'Registra una entrada y dos fondos para la Mesa 1.',
  },
  {
    role: 'chef_ejecutivo', title: 'Prioridad y contingencia',
    breadcrumb: 'Chef Ejecutivo › Control Táctico', nextActor: 'Cocinero',
    narration: 'Sube la prioridad de la comanda y replanifica cuando la Plancha queda fuera de servicio.',
  },
  {
    role: 'cocinero', title: 'Preparación en estaciones',
    breadcrumb: 'Cocinero › Fríos, Freidora y Parrilla', nextActor: 'Chef Ejecutivo',
    narration: 'Prepara la entrada y los fondos. Los dos fondos se inician juntos en la Freidora.',
  },
  {
    role: 'chef_ejecutivo', title: 'Revisión del modelo y del despacho',
    breadcrumb: 'Chef Ejecutivo › Recetas y Modelo FM › Salón', nextActor: 'Mozo',
    narration: 'Revisa las métricas del modelo y verifica que la comanda está lista para despacho.',
  },
  {
    role: 'mozo', title: 'Entrega en mesa',
    breadcrumb: 'Mozo › Mesas y Comandas', nextActor: 'Dueño',
    narration: 'Confirma la entrega y libera la Mesa 1.',
  },
  {
    role: 'dueno', title: 'Facturación y Gantt',
    breadcrumb: 'Dueño › ROI › Gantt', nextActor: 'Fin del recorrido',
    narration: 'Revisa la venta confirmada y reproduce la comparación FJSSP y FIFO a 10×.',
  },
] as const;

export const DemoTourOverlay: React.FC<Props> = ({ onOverrideChange, onClose }) => {
  const { state, mutateDemo, simMinute, setSimMinute, setSimSpeed } = useKitchen();
  const [stepIndex, setStepIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0, visible: false });
  const [playingGantt, setPlayingGantt] = useState(false);

  const current = useRef({ state, paused, speedMult, simMinute, setSimMinute, setSimSpeed });
  current.current = { state, paused, speedMult, simMinute, setSimMinute, setSimSpeed };
  const cancelled = useRef(false);
  const orderId = useRef<string | null>(null);

  useEffect(() => {
    if (!playingGantt) return;
    setSimSpeed(paused ? 0 : 10);
  }, [paused, playingGantt, setSimSpeed]);

  useEffect(() => {
    let stale = false;
    const isCancelled = () => stale || cancelled.current;
    const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

    const waitFor = async (ready: () => boolean, message: string, timeout = 4000) => {
      let last = performance.now();
      let elapsed = 0;
      while (!isCancelled()) {
        const now = await nextFrame();
        if (isCancelled()) break;
        if (!current.current.paused) {
          if (ready()) return;
          elapsed += Math.max(0, now - last);
          if (elapsed >= timeout) throw new Error(message);
        }
        last = now;
      }
      throw new Error('Recorrido finalizado.');
    };

    const showView = async (role: RoleCode, tab: string | null, stationId: string | null = null, target?: string) => {
      setCursorPos({ x: 0, y: 0, visible: false });
      onOverrideChange({ role, tab, stationId });
      const view = [role, stationId ?? '', tab ?? ''].join(':');
      await waitFor(() => {
        const panel = document.querySelector<HTMLElement>('[data-demo-view]');
        return panel?.dataset.demoView === view && (!target || !!panel.querySelector(target));
      }, 'La vista de ' + ROLE_LABELS[role] + ' no terminó de cargar.');
    };

    const pointAt = (selector: string) => {
      const element = document.querySelector('[data-demo-view] ' + selector);
      if (!element) return;
      element.scrollIntoView({ block: 'center' });
      const rect = element.getBoundingClientRect();
      setCursorPos({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, visible: true });
    };

    const present = async (ms: number) => {
      let remaining = ms;
      let last = performance.now();
      await waitFor(() => {
        const now = performance.now();
        remaining -= Math.min(now - last, 50) * current.current.speedMult;
        last = now;
        return remaining <= 0;
      }, 'No se pudo mostrar la escena.', ms * 4 + 8000);
    };

    const change = async (url: string, label: string, body: Record<string, unknown> = {}) => {
      await waitFor(() => true, label);
      const next = mutateDemo({ url, body, label, queueableOffline: false });
      await waitFor(() => {
        const panel = document.querySelector<HTMLElement>('[data-demo-seq]');
        return Number(panel?.dataset.demoSeq) >= next.eventSeq;
      }, 'La vista no confirmó el cambio de ' + label + '.');
      return next;
    };

    const getOrder = () => {
      const order = current.current.state?.orders.find((candidate) => candidate.id === orderId.current);
      if (!order) throw new Error('No se encontró la comanda de la Mesa 1.');
      return order;
    };

    const run = async () => {
      switch (stepIndex) {
        case 0:
          await showView('chef_ejecutivo', 'ops', null, '[data-demo-target="btn-station-toggle"]');
          await change('/api/fm/retrain', 'entrenar el modelo demo');
          break;
        case 1: {
          await showView('mozo', 'new', null, '[data-demo-target="btn-submit-order"]');
          pointAt('[data-demo-target="btn-submit-order"]');
          await present(650);
          const next = await change('/api/orders', 'enviar la comanda', DEMO_ORDER);
          orderId.current = next.orders[0]?.id ?? null;
          await showView('mozo', 'orders', null, '[data-demo-target="mozo-tab-orders"]');
          break;
        }
        case 2:
          await showView('chef_ejecutivo', 'ops', null, '[data-demo-target="btn-station-toggle"]');
          await change('/api/orders/' + getOrder().id + '/priority', 'subir la prioridad', { priorityLevel: 3, reason: 'Prioridad de la comanda demo' });
          pointAt('[data-demo-target="btn-station-toggle"]');
          await present(650);
          await change('/api/stations/st-plancha/status', 'declarar la contingencia', { status: 'fuera_servicio' });
          break;
        case 3: {
          const order = getOrder();
          const operations = current.current.state?.operations.filter((op) => op.order_id === order.id) ?? [];
          for (const stationId of ['st-frios', 'st-freidora', 'st-parrilla']) {
            const tasks = operations.filter((op) => op.assigned_station_id === stationId);
            if (tasks.length === 0) continue;
            await showView('cocinero', null, stationId, '[data-demo-station="' + stationId + '"]');
            if (stationId === 'st-freidora') {
              const batchKey = tasks[0]?.batch_key;
              pointAt('[data-demo-target="btn-batch-start"]');
              await present(550);
              await change('/api/operations/batch-start', 'iniciar el lote', { stationId, batchKey });
            }
            for (const op of tasks) {
              if (stationId !== 'st-freidora') {
                pointAt('[data-demo-target="btn-op-start"]');
                await present(450);
                await change('/api/operations/' + op.id + '/start', 'iniciar ' + op.operation_name);
              }
              pointAt('[data-demo-target="btn-op-complete"]');
              await present(450);
              await change('/api/operations/' + op.id + '/complete', 'completar ' + op.operation_name);
            }
          }
          if (getOrder().status !== 'listo_despacho') throw new Error('La comanda sigue pendiente de preparación.');
          break;
        }
        case 4:
          await showView('chef_ejecutivo', 'recetas', null, '[data-demo-target="btn-fm-retrain"]');
          await present(1800);
          await showView('chef_ejecutivo', 'mozos', null, '[data-demo-target="mozo-tab-orders"]');
          break;
        case 5:
          await showView('mozo', 'orders', null, '[data-demo-target="btn-deliver-order"]');
          pointAt('[data-demo-target="btn-deliver-order"]');
          await present(650);
          await change('/api/orders/' + getOrder().id + '/deliver', 'confirmar la entrega');
          break;
        case 6:
          await showView('dueno', 'roi', null, '[data-demo-target="gantt-speed-10"]');
          await present(1800);
          await showView('dueno', 'gantt', null, '[data-demo-target="gantt-speed-10"]');
          pointAt('[data-demo-target="gantt-speed-10"]');
          current.current.setSimMinute(0);
          setPlayingGantt(true);
          await waitFor(() => current.current.simMinute >= 1, 'El reloj del Gantt no avanzó.', 12000);
          setPlayingGantt(false);
          current.current.setSimSpeed(0);
          break;
      }

      await present(1700);
      setCursorPos({ x: 0, y: 0, visible: false });
      if (stepIndex < TOUR_STEPS.length - 1) setStepIndex(stepIndex + 1);
      else setCompleted(true);
    };

    run().catch((reason: unknown) => {
      if (isCancelled()) return;
      setPlayingGantt(false);
      current.current.setSimSpeed(0);
      setCursorPos({ x: 0, y: 0, visible: false });
      setError(reason instanceof Error ? reason.message : 'No se pudo continuar el recorrido.');
    });
    return () => { stale = true; };
  }, [stepIndex, mutateDemo, onOverrideChange]);

  const currentStep = TOUR_STEPS[stepIndex];
  if (!currentStep) return null;

  const handleExit = () => {
    cancelled.current = true;
    onClose();
  };

  return (
    <>
      {cursorPos.visible && (
        <div
          style={{
            transform: `translate3d(${cursorPos.x}px, ${cursorPos.y}px, 0)`,
            transition: 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="pointer-events-none fixed left-0 top-0 z-[70] -ml-2 -mt-2"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            className="drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]"
          >
            <path
              d="M4 3L19 11L12 13L9 20L4 3Z"
              fill="#f59e0b"
              stroke="#0f172a"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}

      <div className="fixed bottom-4 left-1/2 z-[60] w-[95vw] max-w-3xl -translate-x-1/2 rounded-2xl border border-amber-500/40 bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur">
        {/* Miga de pan de ruta y flujo operativo */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[10px] font-medium text-slate-300 border border-slate-800">
          <span className="font-semibold text-sky-300">{currentStep.breadcrumb}</span>
          <div className="flex items-center gap-1.5">
            <span className="text-amber-300">{ROLE_LABELS[currentStep.role]}</span>
            <ArrowRight className="h-3 w-3 text-slate-500" />
            <span className="text-emerald-300">{currentStep.nextActor}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                <Sparkles className="h-3 w-3" />
                Paso {stepIndex + 1}/{TOUR_STEPS.length}
              </span>
              <span className="truncate font-display text-xs font-bold text-white">
                {completed ? 'Recorrido completado' : currentStep.title}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">{currentStep.narration}</p>
            {error && <p role="alert" className="mt-1 text-xs text-rose-300">{error}</p>}
          </div>

          <div className="flex items-center gap-1.5">
            {!completed && !error && (
              <button
                onClick={() => setPaused((p) => !p)}
                className="flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
              >
                {paused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
                {paused ? 'Reanudar' : 'Pausar'}
              </button>
            )}

            <button
              onClick={() => setSpeedMult((s) => (s === 1 ? 2 : 1))}
              className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold ${
                speedMult === 2 ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
              title="Velocidad del tour"
            >
              <FastForward className="h-3.5 w-3.5" />
              {speedMult}x
            </button>

            <button
              onClick={handleExit}
              className="flex items-center gap-1 rounded-xl bg-rose-500/20 border border-rose-500/40 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
            >
              <X className="h-3.5 w-3.5" />
              {completed ? 'Finalizar' : 'Salir'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
