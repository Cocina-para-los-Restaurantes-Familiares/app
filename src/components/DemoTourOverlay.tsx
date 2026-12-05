import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SimSpeed, useKitchen } from '../context/KitchenContext';
import { ROLE_LABELS, RoleCode } from '../types';
import { ArrowRight, FastForward, Pause, Play, SkipForward, Sparkles, X } from 'lucide-react';

export interface DemoOverride {
  role: RoleCode;
  stationId: string | null;
  tab: string | null;
}

interface Props {
  onOverrideChange: (override: DemoOverride | null) => void;
  onClose: () => void;
}

type SceneAction =
  | { kind: 'mutate'; url: string; body?: Record<string, unknown>; label: string }
  | { kind: 'point'; selector: string; timeoutMs?: number }
  | { kind: 'click'; selector: string; timeoutMs?: number }
  | { kind: 'wait'; ms: number }
  | { kind: 'waitSim'; deltaMin: number }
  | { kind: 'setSimSpeed'; speed: SimSpeed }
  | { kind: 'switchView'; role: RoleCode; stationId: string | null; tab: string | null }
  | { kind: 'narrate'; msg: string; level?: 'ok' | 'warn' };

interface TourStep {
  id: number;
  title: string;
  narration: string;
  breadcrumb: string;
  flowAction: string;
  nextActor: string;
  role: RoleCode;
  stationId: string | null;
  tab: string | null;
  actions: SceneAction[];
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 1,
    title: '1. Apertura de Turno y Modelo FM (Chef Ejecutivo)',
    narration: 'Inicializa el turno en t = 0m con facturación confirmada S/ 0.00, entrena el FM de 2.º orden y prepara la planta.',
    breadcrumb: 'Chef Ejecutivo › Control Táctico › Apertura Hora Punta',
    flowAction: 'FM + Apertura Limpia (t = 0)',
    nextActor: 'Mozo (Salón)',
    role: 'chef_ejecutivo',
    stationId: null,
    tab: 'ops',
    actions: [
      { kind: 'setSimSpeed', speed: 0 },
      { kind: 'mutate', url: '/api/demo/rush-hour', body: {}, label: 'Demo Hora Punta' },
      { kind: 'narrate', msg: 'Demo: Turno Hora Punta cargado en modo aislado', level: 'ok' },
      { kind: 'wait', ms: 2000 },
    ],
  },
  {
    id: 2,
    title: '2. Toma de Comanda en Salón (Mozo)',
    narration: 'El Mozo abre + Nueva Comanda, verifica disponibilidad de carta en tiempo real y envía platos por oleadas.',
    breadcrumb: 'Mozo › + Nueva Comanda › Envío por Oleadas',
    flowAction: 'Nueva Comanda (Oleada 1 → 2)',
    nextActor: 'Chef Ejecutivo (Táctico)',
    role: 'mozo',
    stationId: null,
    tab: null,
    actions: [
      { kind: 'setSimSpeed', speed: 0 },
      { kind: 'click', selector: '[data-demo-target="btn-new-order"]' },
      { kind: 'wait', ms: 600 },
      { kind: 'point', selector: '[data-demo-target="btn-submit-order"]' },
      { kind: 'wait', ms: 550 },
      {
        kind: 'mutate',
        url: '/api/orders',
        body: {
          tableId: 'tbl-1',
          dinersCount: 3,
          priorityLevel: 2,
          notes: 'Demo guiada (oleadas)',
          items: [
            { dishId: 'dish-ceviche', quantity: 1, courseWave: 1 },
            { dishId: 'dish-lomo', quantity: 1, courseWave: 2 },
          ],
        },
        label: 'Demo: Nueva comanda',
      },
      { kind: 'wait', ms: 1300 },
    ],
  },
  {
    id: 3,
    title: '3. Priorización y Contingencia Táctica (Chef Ejecutivo)',
    narration: 'El Chef Ejecutivo recibe la comanda en KDS, prueba una contingencia de estación y observa la replanificación FJSSP.',
    breadcrumb: 'Chef Ejecutivo › Control Táctico › Contingencia Estación',
    flowAction: 'Balanceo FJSSP + Contingencia',
    nextActor: 'Cocinero (Estaciones)',
    role: 'chef_ejecutivo',
    stationId: null,
    tab: 'ops',
    actions: [
      { kind: 'setSimSpeed', speed: 0 },
      { kind: 'click', selector: '[data-demo-target="chef-tab-ops"]' },
      { kind: 'wait', ms: 400 },
      { kind: 'click', selector: '[data-demo-target="btn-station-toggle"]' },
      { kind: 'wait', ms: 1600 },
    ],
  },
  {
    id: 4,
    title: '4. Ejecución en Estaciones (Cocinero)',
    narration: 'En Freidora y Parrilla, inicia lotes compatibles respetando capacidad paralela y completa operaciones hacia el Pase.',
    breadcrumb: 'Cocinero › Freidora / Parrilla › Lote y Pase',
    flowAction: 'Lote → Completar hacia Pase',
    nextActor: 'Chef Ejecutivo (Calidad)',
    role: 'cocinero',
    stationId: 'st-freidora',
    tab: null,
    actions: [
      { kind: 'setSimSpeed', speed: 0 },
      { kind: 'click', selector: '[data-demo-target="btn-batch-start"]' },
      { kind: 'wait', ms: 1000 },
      { kind: 'switchView', role: 'cocinero', stationId: 'st-parrilla', tab: null },
      { kind: 'wait', ms: 400 },
      { kind: 'click', selector: '[data-demo-target="btn-op-start"]' },
      { kind: 'wait', ms: 850 },
      { kind: 'click', selector: '[data-demo-target="btn-op-complete"]' },
      { kind: 'wait', ms: 1200 },
    ],
  },
  {
    id: 5,
    title: '5. Control de Calidad y Estándares FM (Chef Ejecutivo)',
    narration: 'Audita el modelo FM de 2.º orden y supervisa los platos listos en el Pase.',
    breadcrumb: 'Chef Ejecutivo › Estándares & FM › Supervisión Pase',
    flowAction: 'Modelo FM → Supervisión Mozos',
    nextActor: 'Mozo (Entrega en Mesa)',
    role: 'chef_ejecutivo',
    stationId: null,
    tab: 'recetas',
    actions: [
      { kind: 'setSimSpeed', speed: 0 },
      { kind: 'click', selector: '[data-demo-target="chef-tab-recetas"]' },
      { kind: 'wait', ms: 400 },
      { kind: 'click', selector: '[data-demo-target="btn-fm-retrain"]' },
      { kind: 'wait', ms: 1000 },
      { kind: 'click', selector: '[data-demo-target="chef-tab-mozos"]' },
      { kind: 'switchView', role: 'chef_ejecutivo', stationId: null, tab: 'mozos' },
      { kind: 'wait', ms: 1400 },
    ],
  },
  {
    id: 6,
    title: '6. Entrega en Mesa y Facturación (Mozo)',
    narration: 'El Mozo entrega el pedido completo en mesa, liberándola en ambos planos y confirmando la facturación.',
    breadcrumb: 'Mozo › Mesas & Progreso › Confirmar Entrega',
    flowAction: 'Confirmar Entrega en Mesa',
    nextActor: 'Dueño (ROI & Gantt)',
    role: 'mozo',
    stationId: null,
    tab: null,
    actions: [
      { kind: 'setSimSpeed', speed: 0 },
      { kind: 'click', selector: '[data-demo-target="mozo-tab-orders"]' },
      { kind: 'wait', ms: 350 },
      { kind: 'click', selector: '[data-demo-target="btn-deliver-order"]' },
      { kind: 'wait', ms: 1400 },
    ],
  },
  {
    id: 7,
    title: '7. Auditoría, Equipos y Gantt Global 10x (Dueño)',
    narration: 'Revisa ROI económico, gobernanza de roles y activa la simulación comparativa FJSSP vs. FIFO a 10x.',
    breadcrumb: 'Dueño › ROI & Gantt Global › Simulación 10x',
    flowAction: 'ROI → Gantt FJSSP vs. FIFO (10x)',
    nextActor: 'Fin del Flujo',
    role: 'dueno',
    stationId: null,
    tab: 'roi',
    actions: [
      { kind: 'setSimSpeed', speed: 0 },
      { kind: 'click', selector: '[data-demo-target="dueno-tab-roi"]' },
      { kind: 'wait', ms: 1400 },
      { kind: 'click', selector: '[data-demo-target="dueno-tab-gantt"]' },
      { kind: 'switchView', role: 'dueno', stationId: null, tab: 'gantt' },
      { kind: 'wait', ms: 400 },
      { kind: 'click', selector: '[data-demo-target="gantt-speed-10"]' },
      { kind: 'setSimSpeed', speed: 10 },
      { kind: 'waitSim', deltaMin: 6 },
    ],
  },
];

const HIGHLIGHT_CLASSES = ['ring-4', 'ring-amber-400/90', 'ring-offset-2', 'ring-offset-slate-950', 'animate-pulse'];

export const DemoTourOverlay: React.FC<Props> = ({ onOverrideChange, onClose }) => {
  const { mutate, showToast, simMinute, setSimSpeed, startDemoMode, exitDemoMode } = useKitchen();

  const [stepIndex, setStepIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [completed, setCompleted] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    visible: false,
  });
  const [clicking, setClicking] = useState(false);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const speedMultRef = useRef(speedMult);
  speedMultRef.current = speedMult;
  const simMinuteRef = useRef(simMinute);
  simMinuteRef.current = simMinute;
  const highlightedElRef = useRef<HTMLElement | null>(null);

  const clearHighlight = useCallback(() => {
    if (highlightedElRef.current) {
      highlightedElRef.current.classList.remove(...HIGHLIGHT_CLASSES);
      highlightedElRef.current = null;
    }
  }, []);

  useEffect(() => {
    startDemoMode();
    return () => {
      clearHighlight();
      exitDemoMode();
    };
  }, [startDemoMode, exitDemoMode, clearHighlight]);

  const waitWithPause = useCallback(async (ms: number, isCancelled: () => boolean) => {
    let remaining = ms;
    while (remaining > 0 && !isCancelled()) {
      await new Promise((r) => setTimeout(r, 80));
      if (!pausedRef.current) {
        remaining -= 80 * speedMultRef.current;
      }
    }
  }, []);

  const waitForSelector = useCallback(
    async (selector: string, timeoutMs: number, isCancelled: () => boolean): Promise<HTMLElement | null> => {
      const deadline = performance.now() + timeoutMs;
      while (performance.now() < deadline && !isCancelled()) {
        const el = document.querySelector(selector) as HTMLElement | null;
        if (el) return el;
        await new Promise((r) => setTimeout(r, 100));
      }
      return null;
    },
    []
  );

  const pointToElement = useCallback(
    (el: HTMLElement) => {
      clearHighlight();
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add(...HIGHLIGHT_CLASSES);
      highlightedElRef.current = el;

      const rect = el.getBoundingClientRect();
      setCursorPos({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        visible: true,
      });
    },
    [clearHighlight]
  );

  const triggerClickRipple = useCallback(() => {
    setClicking(true);
    setTimeout(() => setClicking(false), 500);
  }, []);

  useEffect(() => {
    const step = TOUR_STEPS[stepIndex];
    if (!step) return;

    let cancelled = false;
    const isCancelled = () => cancelled;

    onOverrideChange({
      role: step.role,
      stationId: step.stationId,
      tab: step.tab,
    });

    const runScene = async () => {
      await waitWithPause(450, isCancelled);
      if (cancelled) return;

      for (const action of step.actions) {
        if (cancelled) return;

        if (action.kind === 'wait') {
          await waitWithPause(action.ms, isCancelled);
        } else if (action.kind === 'waitSim') {
          const targetMin = simMinuteRef.current + action.deltaMin;
          let guardMs = 15000;
          while (simMinuteRef.current < targetMin && guardMs > 0 && !cancelled) {
            await new Promise((r) => setTimeout(r, 100));
            if (!pausedRef.current) guardMs -= 100;
          }
        } else if (action.kind === 'setSimSpeed') {
          setSimSpeed(action.speed);
        } else if (action.kind === 'switchView') {
          onOverrideChange({ role: action.role, stationId: action.stationId, tab: action.tab });
          await waitWithPause(250, isCancelled);
        } else if (action.kind === 'narrate') {
          showToast(action.msg, action.level ?? 'ok');
        } else if (action.kind === 'mutate') {
          await mutate({
            url: action.url,
            body: action.body ?? {},
            queueableOffline: false,
            label: action.label,
          }).catch(() => {});
          await waitWithPause(250, isCancelled);
        } else if (action.kind === 'point' || action.kind === 'click') {
          const el = await waitForSelector(action.selector, action.timeoutMs ?? 2800, isCancelled);
          if (cancelled) return;
          if (!el) {
            showToast(`Demo: selector no visible (${action.selector}), continuando`, 'warn');
            continue;
          }
          pointToElement(el);
          await waitWithPause(650, isCancelled);
          if (cancelled) return;
          if (action.kind === 'click') {
            triggerClickRipple();
            el.click();
            await waitWithPause(250, isCancelled);
          }
        }
      }

      clearHighlight();
      if (cancelled) return;

      if (stepIndex < TOUR_STEPS.length - 1) {
        setStepIndex((i) => i + 1);
      } else {
        setCompleted(true);
        setPaused(true);
      }
    };

    runScene();
    return () => {
      cancelled = true;
      clearHighlight();
    };
  }, [
    stepIndex,
    clearHighlight,
    mutate,
    onOverrideChange,
    pointToElement,
    setSimSpeed,
    showToast,
    triggerClickRipple,
    waitForSelector,
    waitWithPause,
  ]);

  const currentStep = TOUR_STEPS[stepIndex];
  if (!currentStep) return null;

  const handleExit = () => {
    clearHighlight();
    onOverrideChange(null);
    exitDemoMode();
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
          {clicking && (
            <span className="absolute -left-3 -top-3 h-10 w-10 animate-ping rounded-full bg-amber-400/60" />
          )}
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
                {completed ? 'Tour completado' : currentStep.title}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">{currentStep.narration}</p>
          </div>

          <div className="flex items-center gap-1.5">
            {!completed && (
              <button
                onClick={() => setPaused((p) => !p)}
                className="flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
              >
                {paused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
                {paused ? 'Reanudar' : 'Pausar'}
              </button>
            )}

            {stepIndex < TOUR_STEPS.length - 1 && (
              <button
                onClick={() => {
                  setCompleted(false);
                  setStepIndex((i) => i + 1);
                }}
                className="flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <SkipForward className="h-3.5 w-3.5 text-sky-400" />
                Siguiente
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
