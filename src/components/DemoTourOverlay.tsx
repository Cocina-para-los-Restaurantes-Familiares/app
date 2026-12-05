import React, { useEffect, useRef, useState } from 'react';
import { useKitchen } from '../context/KitchenContext';
import { DEMO_ORDER } from '../modules/simulation/demo-seed.fixture';
import { ROLE_LABELS, RoleCode } from '../types';
import { FastForward, Pause, Play, Sparkles, X } from 'lucide-react';

export interface DemoOverride {
  stationId: string | null;
  tab: string | null;
}

interface Props {
  role: RoleCode;
  activeStationId: string;
  onOverrideChange: (override: DemoOverride) => void;
  onClose: () => void;
}

const TOUR_STEPS = [
  {
    id: "opening", role: 'chef_ejecutivo', title: 'Apertura del turno demo',
    breadcrumb: 'Chef Ejecutivo › Control Táctico',
    narration: 'El Chef Ejecutivo abre el turno de práctica con una comanda pendiente. Entrena el Factorization Machine con datos de ejemplo para estimar cuánto durará la preparación de los platos.',
  },
  {
    id: "order", role: 'mozo', title: 'Toma de comanda',
    breadcrumb: 'Mozo › Nueva Comanda',
    narration: 'Para la Mesa 1, el mozo registra un ceviche como Entrada y dos lomos como Fondo. La categoría le indica a cocina cuándo debe servir cada plato.',
  },
  {
    id: "contingency", role: 'chef_ejecutivo', title: 'Prioridad y contingencia',
    breadcrumb: 'Chef Ejecutivo › Control Táctico',
    narration: 'El Chef Ejecutivo marca la comanda como urgente. Cocina puede adelantar las tareas pendientes sin interrumpir las que ya están en preparación.',
  },
  {
    id: "cook", role: 'cocinero', title: 'Preparación en estaciones',
    breadcrumb: 'Cocinero › Estación asignada',
    narration: 'Cada cocinero ve las tareas asignadas a su estación. Aquí verás cómo se inicia una tarea y se marca como lista para el pase.',
  },
  {
    id: "model", role: 'chef_ejecutivo', title: 'Revisión del modelo y del despacho',
    breadcrumb: 'Chef Ejecutivo › Recetas y Modelo FM › Gantt',
    narration: 'El Chef Ejecutivo revisa el modelo. El MAE indica por cuántos minutos se desvía, en promedio, una estimación de la duración observada.',
  },
  {
    id: "delivery", role: 'mozo', title: 'Entrega en mesa',
    breadcrumb: 'Mozo › Mesas y Comandas',
    narration: 'La Mesa 2 tiene una comanda de práctica lista para servir. Al confirmar la entrega, el sistema registra la venta y libera esa mesa.',
  },
  {
    id: "owner", role: 'dueno', title: 'Facturación y Gantt',
    breadcrumb: 'Dueño › ROI › Gantt',
    narration: 'El Dueño revisa la venta confirmada. En el Gantt, cada barra representa una operación y se ubica en la fila de su estación.',
  },
  {
    id: 'admin', role: 'admin_local', title: 'Operación y reportes',
    breadcrumb: 'Administrador › Operación y Turno › Reportes',
    narration: 'El Administrador revisa las comandas activas, las mesas ocupadas y las estaciones del turno de práctica.',
  },
] as const;

export const DemoTourOverlay: React.FC<Props> = ({ role, activeStationId, onOverrideChange, onClose }) => {
  const { state, mutateDemo, simMinute, setSimMinute, setSimSpeed } = useKitchen();
  const [stepIndex, setStepIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [completed, setCompleted] = useState(false);
  const [detail, setDetail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0, visible: false });
  const [playingGantt, setPlayingGantt] = useState(false);

  const current = useRef({ state, paused, speedMult, simMinute, setSimMinute, setSimSpeed });
  current.current = { state, paused, speedMult, simMinute, setSimMinute, setSimSpeed };
  const cancelled = useRef(false);
  const steps = TOUR_STEPS.filter((step) => step.role === role);
  const currentStep = steps[stepIndex];

  useEffect(() => {
    if (!playingGantt) return;
    setSimSpeed(paused ? 0 : 10);
  }, [paused, playingGantt, setSimSpeed]);

  useEffect(() => {
    if (!currentStep) return;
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

    const showView = async (tab: string | null, stationId: string | null = null, target?: string) => {
      setCursorPos({ x: 0, y: 0, visible: false });
      onOverrideChange({ tab, stationId });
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

    const explain = async (text: string, ms = 5000) => {
      setDetail(text);
      await present(ms);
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

    const getOrder = (tableId = 'tbl-1') => {
      const order = current.current.state?.orders.find((candidate) => candidate.table_id === tableId);
      if (!order) throw new Error('No se encontró la comanda de práctica.');
      return order;
    };

    const run = async () => {
      setDetail('');
      switch (currentStep.id) {
        case 'opening':
          await showView('ops', null, '[data-demo-target="btn-station-toggle"]');
          await present(4000);
          await change('/api/fm/retrain', 'entrenar el modelo demo');
          setDetail('El salón y las estaciones que ves pertenecen al turno de práctica.');
          break;
        case 'order': {
          await showView('new', null, '[data-demo-target="btn-submit-order"]');
          pointAt('[data-demo-target="btn-submit-order"]');
          await present(5500);
          await change('/api/orders', 'enviar la comanda', DEMO_ORDER);
          await showView('orders', null, '[data-demo-target="mozo-tab-orders"]');
          setDetail('La Mesa 1 queda ocupada y la comanda aparece pendiente. Cocina ya puede ver qué preparaciones necesita.');
          break;
        }
        case 'contingency':
          await showView('ops', null, '[data-demo-target="btn-station-toggle"]');
          await present(4500);
          await change('/api/orders/' + getOrder().id + '/priority', 'subir la prioridad', { priorityLevel: 3, reason: 'Prioridad de la comanda demo' });
          pointAt('[data-demo-target="btn-station-toggle"]');
          await explain('Ahora simulamos una avería de la Plancha. El planificador busca una estación de respaldo para las tareas pendientes.');
          await change('/api/stations/st-plancha/status', 'declarar la contingencia', { status: 'fuera_servicio' });
          setDetail('El salteado del lomo se reasigna a la Parrilla. La Freidora conserva la preparación de las papas.');
          break;
        case 'cook': {
          const order = getOrder();
          const operations = current.current.state?.operations.filter((op) => op.order_id === order.id) ?? [];
          const tasks = operations.filter((op) => op.assigned_station_id === activeStationId && op.status === 'pendiente');
          await showView(null, activeStationId, '[data-demo-station="' + activeStationId + '"]');
          const firstTask = tasks[0];
          if (!firstTask) {
            setDetail('En esta estación no hay preparaciones pendientes para la comanda de práctica.');
            break;
          }
          const canBatch = tasks.length > 1 && tasks.every((op) => op.batch_key === firstTask.batch_key);
          if (canBatch) {
            pointAt('[data-demo-target="btn-batch-start"]');
            await explain('Estas tareas comparten la misma preparación. Iniciar un lote ocupa los puestos disponibles de la estación.');
            await change('/api/operations/batch-start', 'iniciar el lote', { stationId: activeStationId, batchKey: firstTask.batch_key });
          }
          for (const op of tasks) {
            const inProgress = current.current.state?.operations.find((candidate) => candidate.id === op.id)?.status === 'en_curso';
            if (!inProgress) {
              pointAt('[data-demo-target="btn-op-start"]');
              await explain('Al iniciar ' + op.operation_name + ', la tarea pasa a En curso y ocupa un puesto.', 3500);
              await change('/api/operations/' + op.id + '/start', 'iniciar ' + op.operation_name);
            }
            pointAt('[data-demo-target="btn-op-complete"]');
            await explain('Al marcar la preparación como lista, el puesto queda disponible y la comanda actualiza su progreso.', 3500);
            await change('/api/operations/' + op.id + '/complete', 'completar ' + op.operation_name);
          }
          setDetail('Terminaste las tareas de tu estación para esta comanda. El tablero muestra el trabajo que queda en cocina.');
          break;
        }
        case 'model':
          await showView('recetas', null, '[data-demo-target="btn-fm-retrain"]');
          await present(5500);
          await showView('gantt', null, '[data-demo-target="gantt-speed-10"]');
          setDetail('En el Gantt puedes ver qué tareas usan una estimación del modelo y cómo quedó el plan tras la contingencia.');
          break;
        case 'delivery': {
          const delivery = getOrder('tbl-2');
          const target = '[data-demo-delivery="' + delivery.id + '"]';
          await showView('orders', null, target);
          pointAt(target);
          await present(5000);
          await change('/api/orders/' + delivery.id + '/deliver', 'confirmar la entrega');
          setDetail('La comanda pasa a entregada. La venta ya se puede consultar en el panel del Dueño.');
          break;
        }
        case 'owner':
          await showView('roi', null, '[data-demo-target="gantt-speed-10"]');
          await present(5000);
          await showView('gantt', null, '[data-demo-target="gantt-speed-10"]');
          pointAt('[data-demo-target="gantt-speed-10"]');
          await explain('FIFO toma los pedidos en orden de llegada. FJSSP también considera las estaciones disponibles y qué preparaciones deben terminar primero.', 6500);
          current.current.setSimMinute(0);
          setPlayingGantt(true);
          await waitFor(() => current.current.simMinute >= 1, 'El reloj del Gantt no avanzó.', 12000);
          setPlayingGantt(false);
          current.current.setSimSpeed(0);
          setDetail('Compara el tiempo total del turno y la diferencia entre los momentos en que quedan listos los platos de una misma mesa.');
          break;
        case 'admin':
          await showView('operacion', null, '[data-demo-target="admin-operacion"]');
          await present(5500);
          await showView('reportes', null, '[data-demo-target="gantt-speed-10"]');
          setDetail('En Reportes puedes comparar el tiempo total de preparación y la espera de las comandas en FJSSP y FIFO.');
          break;
      }

      await present(5000);
      setCursorPos({ x: 0, y: 0, visible: false });
      if (stepIndex < steps.length - 1) setStepIndex(stepIndex + 1);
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
  }, [stepIndex, steps.length, currentStep, role, activeStationId, mutateDemo, onOverrideChange]);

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
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                <Sparkles className="h-3 w-3" />
                Paso {stepIndex + 1}/{steps.length}
              </span>
              <span className="truncate font-display text-xs font-bold text-white">
                {completed ? 'Recorrido completado' : currentStep.title}
              </span>
            </div>
            <p aria-live="polite" className="mt-1 text-sm leading-relaxed text-slate-200">
              {completed ? 'Completaste el recorrido de este perfil en el turno de práctica.' : detail || currentStep.narration}
            </p>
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
