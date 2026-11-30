import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { SIM_SPEED_OPTIONS } from '../app/providers/sim-clock.context';
import { ResourceScenarioPanel } from '../modules/simulation/ui/resource-scenario-panel';
import { useKitchen } from '../context/KitchenContext';
import { computeTableMetrics, formatSimClock } from '../utils/floorMetrics';
import { FloorDetailPanel } from './FloorDetailPanel';
import { PixelFloorView } from './PixelFloorView';
import { Pause, Play, RotateCcw, X } from 'lucide-react';

interface StationPos {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

interface TablePos {
  x: number;
  y: number;
  r: number;
}

const STATION_COORDS: Record<string, StationPos> = {
  'st-parrilla': { x: 24, y: 28, w: 170, h: 72, color: '#f97316' },
  'st-freidora': { x: 24, y: 114, w: 170, h: 72, color: '#eab308' },
  'st-plancha': { x: 24, y: 200, w: 170, h: 72, color: '#38bdf8' },
  'st-frios': { x: 24, y: 286, w: 170, h: 72, color: '#34d399' },
};

const TABLE_COORDS: Record<number, TablePos> = {
  1: { x: 565, y: 65, r: 26 },
  2: { x: 705, y: 65, r: 26 },
  3: { x: 565, y: 145, r: 26 },
  4: { x: 705, y: 145, r: 26 },
  5: { x: 565, y: 225, r: 26 },
  6: { x: 705, y: 225, r: 26 },
  7: { x: 565, y: 305, r: 26 },
  8: { x: 705, y: 305, r: 26 },
};

const PASS_X = 352;
const PASS_Y = 185;

export const FloorPlan: React.FC = () => {
  const { state, simMinute, setSimMinute, simSpeed, setSimSpeed, maxSimTime, focusedEntity, setFocusedEntity } = useKitchen();
  const [viewMode, setViewMode] = useState<'ambos' | 'pixel' | 'tecnico'>('pixel');
  const [scenarioOpened, setScenarioOpened] = useState(false);
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});
  const [runnerDots, setRunnerDots] = useState<
    Array<{ id: string; x: number; y: number; color: string; label: string }>
  >([]);

  const tableStats = useMemo(() => computeTableMetrics(state, simMinute), [state, simMinute]);

  const activeRoutes = useMemo(() => {
    if (!state) return [];
    const activeRoutes: Array<{ id: string; pathKey: string; color: string; offset: number; label: string }> = [];

    for (const tbl of state.tables) {
      const tblOps = state.operations.filter((o) => o.table_id === tbl.id && o.status !== 'cancelada');
      const readyOrActiveCount = tblOps.filter((o) => o.status === 'en_curso' || o.status === 'completada').length;
      if (readyOrActiveCount > 0 || tbl.status === 'por_entregar') {
        const orderUnitsCount = state.orders
          .filter((o) => o.table_id === tbl.id && o.status !== 'entregado' && o.status !== 'cancelado')
          .reduce((sum, o) => sum + o.units.length, 0);
        const countLabel = orderUnitsCount > 0 ? orderUnitsCount : readyOrActiveCount;
        activeRoutes.push({
          id: `route-${tbl.id}`,
          pathKey: `tbl-${tbl.table_number}`,
          color: tbl.status === 'por_entregar' ? '#34d399' : '#fbbf24',
          offset: ((tbl.table_number * 0.23) + simMinute * 0.05) % 1,
          label: `M${tbl.table_number} • ${countLabel} pl`,
        });
      }
    }

    return activeRoutes;
  }, [state, simMinute]);
  const animateRoutes = useEffectEvent((elapsedSec: number) => {
    const dots: Array<{ id: string; x: number; y: number; color: string; label: string }> = [];

    for (const route of activeRoutes) {
      const pathEl = pathRefs.current[route.pathKey];
      if (!pathEl) continue;
      const len = pathEl.getTotalLength();
      if (len <= 0) continue;
      const t = (elapsedSec * 0.28 + route.offset) % 1;
      const pt = pathEl.getPointAtLength(t * len);
      dots.push({ id: route.id, x: pt.x, y: pt.y, color: route.color, label: route.label });
    }
    setRunnerDots(dots);
  });

  const hasVisibleRoutes = viewMode !== 'pixel' && activeRoutes.length > 0;
  useEffect(() => {
    if (!hasVisibleRoutes) {
      setRunnerDots([]);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const animate = (now: number) => {
      animateRoutes((now - start) / 1000);
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [hasVisibleRoutes]);

  if (!state) return null;

  const showPixel = viewMode === 'pixel' || viewMode === 'ambos';
  const showTecnico = viewMode === 'tecnico' || viewMode === 'ambos';

  const focusedStation =
    focusedEntity?.kind === 'station' ? state.stations.find((s) => s.id === focusedEntity.id) : null;
  const focusedTable =
    focusedEntity?.kind === 'table' ? state.tables.find((t) => t.id === focusedEntity.id) : null;
  const focusedOps = focusedStation
    ? state.operations.filter((o) => o.assigned_station_id === focusedStation.id && o.status !== 'completada' && o.status !== 'cancelada')
    : focusedTable
      ? state.operations.filter((o) => o.table_id === focusedTable.id && o.status !== 'cancelada')
      : [];

  return (
    <div className="space-y-3">
      {/* Selector de vista + Reloj de simulación en vivo */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 px-4 py-2.5">
        <h2 className="font-display text-lg font-semibold text-white">Plano de cocina</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-1">
            <span className="font-mono text-[11px] font-bold text-amber-400">
              {formatSimClock(simMinute)} ({simMinute.toFixed(1)}m)
            </span>
            <button
              type="button"
              onClick={() => setSimSpeed(simSpeed === 0 ? 1 : 0)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                simSpeed === 0 ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}
            >
              {simSpeed === 0 ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              {simSpeed === 0 ? 'Play' : 'Pausa'}
            </button>
            {SIM_SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                aria-pressed={simSpeed === spd}
                onClick={() => setSimSpeed(spd)}
                className={`rounded-lg px-1.5 py-1 font-mono text-[10px] font-semibold transition ${
                  simSpeed === spd ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {spd}x
              </button>
            ))}
            <input
              type="range"
              min={0}
              max={maxSimTime}
              step={0.1}
              value={simMinute}
              onChange={(e) => {
                setSimSpeed(0);
                setSimMinute(Number(e.target.value));
              }}
              aria-label="Línea de tiempo de simulación"
              className="w-20 accent-amber-400 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => {
                setSimSpeed(0);
                setSimMinute(0);
              }}
              className="rounded-lg bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 hover:text-white"
              title="Reiniciar reloj a t = 0m"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1">
          {(
            [
              { id: 'pixel', label: '8-Bit Cenital' },
              { id: 'tecnico', label: 'Plano Técnico' },
              { id: 'ambos', label: 'Ambos' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={viewMode === opt.id}
              onClick={() => setViewMode(opt.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === opt.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Barra de inspección cruzada compartida */}
      {focusedEntity && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-amber-300">
              {focusedStation
                ? `Estación: ${focusedStation.name} (Cap: ${focusedStation.parallel_capacity} • ${focusedStation.status})`
                : focusedTable
                  ? `${focusedTable.label} (${focusedTable.status})`
                  : `Mozo M${(focusedEntity.kind === 'waiter' ? focusedEntity.waiterIndex : 0) + 1} (En recorrido Salón ↔ Pase)`}
            </span>
            {focusedOps.length > 0 && (
              <span className="text-slate-300">
                • {focusedOps.slice(0, 4).map((o) => `${o.dish_name.split(' ')[0]} (${o.status})`).join(', ')}
                {focusedOps.length > 4 ? ` +${focusedOps.length - 4}` : ''}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFocusedEntity(null)}
            className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-slate-900"
          >
            <X className="h-3 w-3" />
            Limpiar foco
          </button>
        </div>
      )}

      <div className={`grid items-start gap-4 ${focusedEntity ? 'xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]' : ''}`}>
        <div className={`grid min-w-0 gap-4 ${viewMode === 'ambos' && !focusedEntity ? '2xl:grid-cols-2' : ''}`}>
        {showPixel && <PixelFloorView />}
        {showTecnico && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  Plano 2D en Vivo — Cocina, Pase y Salón
                </h3>
                <p className="text-[11px] text-slate-400">
                  Slots de capacidad paralela, rutas de traslado y dispersión por mesa (t = {simMinute.toFixed(1)}m)
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-300">
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> En preparación
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Por entregar
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Fuera de servicio
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <svg
                viewBox="0 0 800 380"
                className="w-full min-w-[640px] rounded-xl border border-slate-800 bg-slate-950/90"
                role="img"
                aria-label="Plano 2D de cocina y salón"
              >
                <rect x="10" y="10" width="215" height="360" rx="12" fill="#0f172a" stroke="#1e293b" strokeWidth="1.5" />
                <text x="24" y="20" fill="#64748b" fontSize="10" fontWeight="700">
                  COCINA (ESTACIONES)
                </text>

                <rect x="245" y="10" width="215" height="360" rx="12" fill="#0f172a" stroke="#1e293b" strokeWidth="1.5" />
                <text x="260" y="20" fill="#64748b" fontSize="10" fontWeight="700">
                  PASE / DESPACHO
                </text>

                <rect x="480" y="10" width="310" height="360" rx="12" fill="#0f172a" stroke="#1e293b" strokeWidth="1.5" />
                <text x="495" y="20" fill="#64748b" fontSize="10" fontWeight="700">
                  SALÓN (MESAS)
                </text>

                {state.stations.map((st) => {
                  const pos = STATION_COORDS[st.id];
                  if (!pos) return null;
                  const isFocused = focusedEntity?.kind === 'station' && focusedEntity.id === st.id;
                  const d = `M ${pos.x + pos.w} ${pos.y + pos.h / 2} C ${pos.x + pos.w + 60} ${pos.y + pos.h / 2}, ${PASS_X - 60} ${PASS_Y}, ${PASS_X} ${PASS_Y}`;
                  const stOps = state.operations.filter((o) => o.assigned_station_id === st.id && o.status !== 'cancelada');
                  const activeOp = stOps.find((o) => o.status === 'en_curso');
                  const pendingOps = stOps.filter((o) => o.status === 'pendiente');
                  const nextOp = activeOp ?? pendingOps[0];
                  const hasBatch =
                    !activeOp &&
                    pendingOps.length >= 2 &&
                    pendingOps.some((o, i) => pendingOps.findIndex((p) => p.batch_key === o.batch_key) !== i);
                  const stageStatus = activeOp ? 'En curso' : hasBatch ? 'En lote' : pendingOps.length > 0 ? 'Cola' : null;
                  const midX = (pos.x + pos.w + PASS_X) / 2 - 12;
                  const midY = (pos.y + pos.h / 2 + PASS_Y) / 2;

                  return (
                    <g key={`path-st-${st.id}`}>
                      <path
                        d={d}
                        fill="none"
                        stroke={isFocused ? '#fbbf24' : st.status === 'fuera_servicio' ? '#ef4444' : '#334155'}
                        strokeWidth={isFocused ? 3 : 2}
                        strokeDasharray={st.status === 'fuera_servicio' ? '4 4' : undefined}
                      />
                      {nextOp && stageStatus && st.status === 'operativa' && (simMinute > 0 || Boolean(activeOp)) && (
                        <g transform={`translate(${midX - 42}, ${midY - 10})`}>
                          <rect
                            x="0"
                            y="0"
                            width="84"
                            height="18"
                            rx="5"
                            fill="#0f172a"
                            stroke={activeOp ? '#f59e0b' : hasBatch ? '#38bdf8' : '#475569'}
                            strokeWidth="1"
                          />
                          <text x="42" y="12" textAnchor="middle" fill={activeOp ? '#fde68a' : hasBatch ? '#bae6fd' : '#cbd5e1'} fontSize="7.5" fontWeight="700">
                            {nextOp.dish_name.split(' ')[0]} • {stageStatus}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {state.tables.map((tbl) => {
                  const tPos = TABLE_COORDS[tbl.table_number];
                  if (!tPos) return null;
                  const isFocused = focusedEntity?.kind === 'table' && focusedEntity.id === tbl.id;
                  const d = `M ${PASS_X} ${PASS_Y} C ${PASS_X + 70} ${PASS_Y}, ${tPos.x - 90} ${tPos.y}, ${tPos.x - tPos.r} ${tPos.y}`;
                  return (
                    <path
                      key={`path-tbl-${tbl.id}`}
                      ref={(el) => {
                        pathRefs.current[`tbl-${tbl.table_number}`] = el;
                      }}
                      d={d}
                      fill="none"
                      stroke={
                        isFocused
                          ? '#fbbf24'
                          : tbl.status === 'por_entregar'
                            ? '#10b981'
                            : tbl.status === 'ocupada'
                              ? '#f59e0b'
                              : '#1e293b'
                      }
                      strokeWidth={isFocused ? 3.2 : 2}
                      strokeDasharray="5 4"
                    />
                  );
                })}

                <rect x={PASS_X - 54} y={PASS_Y - 68} width="108" height="136" rx="10" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.5" />
                <text x={PASS_X} y={PASS_Y - 51} textAnchor="middle" fill="#fbbf24" fontSize="10" fontWeight="700">
                  PASE • Sync SLACK
                </text>
                {state.tables.map((tbl, idx) => {
                  const m = tableStats.get(tbl.id);
                  const readyCount = m?.readyUnits ?? 0;
                  const isReadyTable = tbl.status === 'por_entregar';
                  const col = idx % 2;
                  const row = Math.floor(idx / 2);
                  const bx = PASS_X - 46 + col * 48;
                  const by = PASS_Y - 40 + row * 24;
                  return (
                    <g key={`pass-tbl-${tbl.id}`}>
                      <rect
                        x={bx}
                        y={by}
                        width="44"
                        height="18"
                        rx="4"
                        fill={isReadyTable ? '#065f46' : readyCount > 0 ? '#78350f' : '#0f172a'}
                        stroke={isReadyTable ? '#34d399' : readyCount > 0 ? '#f59e0b' : '#334155'}
                        strokeWidth="1"
                      />
                      <text x={bx + 22} y={by + 12} textAnchor="middle" fill="#f8fafc" fontSize="8" fontWeight="700">
                        M{tbl.table_number}:{readyCount}{isReadyTable ? '✓' : ''}
                      </text>
                    </g>
                  );
                })}

                {state.stations.map((st) => {
                  const pos = STATION_COORDS[st.id];
                  if (!pos) return null;
                  const stOps = state.operations.filter((o) => o.assigned_station_id === st.id && o.status !== 'cancelada');
                  const activeOps = stOps.filter((o) => o.status === 'en_curso');
                  const pendingCount = stOps.filter((o) => o.status === 'pendiente').length;
                  const isDown = st.status === 'fuera_servicio';
                  const isFocused = focusedEntity?.kind === 'station' && focusedEntity.id === st.id;

                  return (
                    <g
                      key={st.id}
                      onClick={() => setFocusedEntity(isFocused ? null : { kind: 'station', id: st.id })}
                      className="cursor-pointer"
                    >
                      <rect
                        x={pos.x}
                        y={pos.y}
                        width={pos.w}
                        height={pos.h}
                        rx="10"
                        fill={isDown ? '#450a0a' : '#1e293b'}
                        stroke={isFocused ? '#fbbf24' : isDown ? '#ef4444' : pos.color}
                        strokeWidth={isFocused ? 3 : 1.8}
                      />
                      <text x={pos.x + 10} y={pos.y + 18} fill="#f8fafc" fontSize="11" fontWeight="700">
                        {st.name}
                      </text>
                      <text x={pos.x + pos.w - 8} y={pos.y + 18} textAnchor="end" fill={isDown ? '#fca5a5' : '#94a3b8'} fontSize="9">
                        {isDown ? 'OFF' : `En: ${activeOps.length}/${st.parallel_capacity} • Cola: ${pendingCount}`}
                      </text>

                      {isDown ? (
                        <g>
                          <rect x={pos.x + 10} y={pos.y + 28} width={pos.w - 20} height="32" rx="6" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1" />
                          <text x={pos.x + pos.w / 2} y={pos.y + 42} textAnchor="middle" fill="#fecaca" fontSize="8.5" fontWeight="700">
                            FUERA DE SERVICIO
                          </text>
                          <text x={pos.x + pos.w / 2} y={pos.y + 54} textAnchor="middle" fill="#fca5a5" fontSize="7.5">
                            {(st.out_of_service_reason ?? 'Sin personal / Avería').slice(0, 26)}
                          </text>
                          <title>{st.out_of_service_reason ?? 'Estación fuera de servicio'}</title>
                        </g>
                      ) : Array.from({ length: st.parallel_capacity }).map((_, slotIdx) => {
                        const op = activeOps[slotIdx];
                        const slotW = (pos.w - 24 - (st.parallel_capacity - 1) * 6) / st.parallel_capacity;
                        const sx = pos.x + 12 + slotIdx * (slotW + 6);
                        const sy = pos.y + 28;
                        return (
                          <g key={slotIdx}>
                            <rect
                              x={sx}
                              y={sy}
                              width={slotW}
                              height={32}
                              rx="6"
                              fill={op ? '#f59e0b' : '#0f172a'}
                              fillOpacity={op ? 0.22 : 0.9}
                              stroke={op ? '#fbbf24' : '#334155'}
                              strokeWidth="1"
                            />
                            <text x={sx + slotW / 2} y={sy + 14} textAnchor="middle" fill={op ? '#fde68a' : '#64748b'} fontSize="9" fontWeight="600">
                              {op ? op.dish_name.split(' ')[0] : `Slot ${slotIdx + 1}`}
                            </text>
                            <text x={sx + slotW / 2} y={sy + 26} textAnchor="middle" fill="#94a3b8" fontSize="8">
                              {op ? op.table_label : 'Libre'}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {state.tables.map((tbl) => {
                  const tPos = TABLE_COORDS[tbl.table_number];
                  if (!tPos) return null;
                  const stats = tableStats.get(tbl.id) ?? {
                    readyUnits: 0,
                    totalUnits: 0,
                    readyOps: 0,
                    totalOps: 0,
                    pendingOps: 0,
                    activeOps: 0,
                    waitMin: 0,
                    dispersionMin: 0,
                    hasReadyPass: false,
                  };
                  const isFocused = focusedEntity?.kind === 'table' && focusedEntity.id === tbl.id;
                  const fill =
                    tbl.status === 'por_entregar'
                      ? '#7f1d1d'
                      : tbl.status === 'ocupada'
                        ? '#451a03'
                        : '#064e3b';
                  const stroke = isFocused
                    ? '#fbbf24'
                    : tbl.status === 'por_entregar'
                      ? '#ef4444'
                      : tbl.status === 'ocupada'
                        ? '#f59e0b'
                        : '#10b981';

                  return (
                    <g
                      key={tbl.id}
                      onClick={() =>
                        setFocusedEntity(
                          isFocused ? null : { kind: 'table', id: tbl.id, tableNumber: tbl.table_number }
                        )
                      }
                      className="cursor-pointer"
                    >
                      <circle cx={tPos.x} cy={tPos.y} r={tPos.r} fill={fill} stroke={stroke} strokeWidth={isFocused ? 3.5 : 2.2} />
                      <text x={tPos.x} y={tPos.y - 3} textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="700">
                        {tbl.label}
                      </text>
                      <text x={tPos.x} y={tPos.y + 10} textAnchor="middle" fill="#cbd5e1" fontSize="8">
                        {stats.totalOps > 0 ? `${stats.readyUnits}/${stats.totalUnits} pl` : 'Libre'}
                      </text>
                      {stats.totalOps > 0 && (
                        <text x={tPos.x} y={tPos.y + tPos.r + 12} textAnchor="middle" fill="#fbbf24" fontSize="8" fontWeight="600">
                          Esp:{stats.waitMin}m • D:{stats.dispersionMin}m
                        </text>
                      )}
                    </g>
                  );
                })}

                {runnerDots.map((dot) => (
                  <g key={dot.id}>
                    <circle cx={dot.x} cy={dot.y} r="6" fill={dot.color} fillOpacity="0.3" />
                    <circle cx={dot.x} cy={dot.y} r="3.5" fill={dot.color} />
                    <rect x={dot.x - 24} y={dot.y - 20} width="48" height="13" rx="4" fill="#0f172a" stroke={dot.color} strokeWidth="1" />
                    <text x={dot.x} y={dot.y - 11} textAnchor="middle" fill="#f8fafc" fontSize="7.5" fontWeight="700">
                      {dot.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )}
        </div>
        {focusedEntity && <div className="min-w-0"><FloorDetailPanel /></div>}
      </div>
      {!focusedEntity && (
        <details className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <summary className="w-fit cursor-pointer text-sm font-semibold text-slate-200">Detalle de mesas</summary>
          <div className="mt-3"><FloorDetailPanel /></div>
        </details>
      )}
      <details
        className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3"
        onToggle={(event) => { if (event.currentTarget.open) setScenarioOpened(true); }}
      >
        <summary className="w-fit cursor-pointer text-sm font-semibold text-slate-200">
          Comparar mesas, personal y equipos
        </summary>
        {scenarioOpened && <ResourceScenarioPanel state={state} />}
      </details>
    </div>
  );
};
