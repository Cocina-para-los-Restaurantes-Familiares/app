import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useKitchen } from '../context/KitchenContext';
import { computeTableMetrics, formatSimClock } from '../utils/floorMetrics';

interface Point {
  x: number;
  y: number;
}

const STATION_RECTS: Record<string, { x: number; y: number; w: number; h: number; accent: string; label: string }> = {
  'st-parrilla': { x: 18, y: 22, w: 84, h: 66, accent: '#f97316', label: 'PARRILLA' },
  'st-freidora': { x: 112, y: 22, w: 84, h: 66, accent: '#eab308', label: 'FREIDORA' },
  'st-plancha': { x: 206, y: 22, w: 84, h: 66, accent: '#38bdf8', label: 'PLANCHA' },
  'st-frios': { x: 300, y: 22, w: 84, h: 66, accent: '#34d399', label: 'FRIOS' },
};

const TABLE_SPOTS: Record<number, { x: number; y: number; label: string }> = {
  1: { x: 64, y: 174, label: 'M1' },
  2: { x: 156, y: 174, label: 'M2' },
  3: { x: 248, y: 174, label: 'M3' },
  4: { x: 340, y: 174, label: 'M4' },
  5: { x: 64, y: 240, label: 'M5' },
  6: { x: 156, y: 240, label: 'M6' },
  7: { x: 248, y: 240, label: 'M7' },
  8: { x: 340, y: 240, label: 'M8' },
};

const WAITER_ROUTES = [
  {
    pass: { x: 90, y: 133 },
    patrol: [{ x: 108, y: 135 }, { x: 108, y: 205 }, { x: 30, y: 205 }, { x: 30, y: 135 }],
  },
  {
    pass: { x: 310, y: 133 },
    patrol: [{ x: 293, y: 136 }, { x: 293, y: 209 }, { x: 375, y: 209 }, { x: 375, y: 136 }],
  },
] as const;

interface ReadyTable {
  spot: Point;
  signature: string;
}

interface Waiter extends Point {
  station: typeof WAITER_ROUTES[number];
  phase: 'patrol' | 'pickup' | 'delivery' | 'return';
  patrolIndex: number;
  route: Point[];
  job: (ReadyTable & { tableId: string }) | null;
}

function createWaiters(): Waiter[] {
  return WAITER_ROUTES.map((station) => ({
    ...station.patrol[0], station, phase: 'patrol', patrolIndex: 1, route: [], job: null,
  }));
}

function routeToTable(pass: Point, spot: Point): Point[] {
  if (spot.y < 200) return [{ x: spot.x, y: pass.y }, { x: spot.x, y: spot.y - 29 }];
  const aisle = spot.x + (pass.x > spot.x ? 44 : -44);
  const tableY = spot.y - 32;
  return [{ x: aisle, y: pass.y }, { x: aisle, y: tableY }, { x: spot.x, y: tableY }];
}

const PixelSprite: React.FC<{
  x: number;
  y: number;
  shirtColor: string;
  highlightColor: string;
  hatColor: string;
  stepPhase: number;
  carrying?: 'ticket' | 'plate' | null;
  label?: string;
  focused?: boolean;
  onClick?: () => void;
}> = ({ x, y, shirtColor, highlightColor, hatColor, stepPhase, carrying = null, label, focused = false, onClick }) => {
  const footOffset = stepPhase % 2 === 0 ? 1 : -1;
  const px = Math.round(x);
  const py = Math.round(y);

  return (
    <g
      transform={`translate(${px - 8}, ${py - 8})`}
      onClick={onClick}
      className={onClick ? 'cursor-pointer' : undefined}
    >
      {focused && (
        <rect x="-1" y="-2" width="18" height="19" fill="none" stroke="#fbbf24" strokeWidth="1" />
      )}
      <rect x="2" y="13" width="12" height="3" fill="#020617" fillOpacity="0.65" />
      <rect x={3} y={11 + (footOffset > 0 ? 1 : 0)} width="3" height="2" fill="#0f172a" />
      <rect x={10} y={11 + (footOffset < 0 ? 1 : 0)} width="3" height="2" fill="#0f172a" />
      <rect x="2" y="5" width="12" height="7" fill={shirtColor} />
      <rect x="3" y="5" width="10" height="2" fill={highlightColor} />
      <rect x="4" y="1" width="8" height="6" fill="#fde68a" />
      <rect x="4" y="0" width="8" height="3" fill={hatColor} />
      {carrying === 'ticket' && (
        <>
          <rect x="13" y="4" width="4" height="5" fill="#fef08a" />
          <rect x="14" y="5" width="2" height="1" fill="#0f172a" />
        </>
      )}
      {carrying === 'plate' && (
        <>
          <rect x="13" y="4" width="5" height="5" fill="#f8fafc" />
          <rect x="14" y="5" width="3" height="3" fill="#34d399" />
        </>
      )}
      {label && (
        <text
          x="8"
          y="-3"
          textAnchor="middle"
          fill="#e2e8f0"
          fontSize="5"
          fontWeight="700"
          fontFamily="monospace"
        >
          {label}
        </text>
      )}
    </g>
  );
};

export const PixelFloorView: React.FC = () => {
  const {
    state, simMinute, simSpeed, maxSimTime, focusedEntity, setFocusedEntity,
    recordWaiterDelivery, demoActive, mutate,
  } = useKitchen();
  const [animationFrame, setAnimationFrame] = useState(0);
  const tickCount = Math.floor(animationFrame / 3);
  const [waiters, setWaiters] = useState(createWaiters);
  const [chefX, setChefX] = useState(200);
  const waitersRef = useRef(waiters);
  const previousMinute = useRef(simMinute);
  const deliveredSignatures = useRef(new Map<string, string>());

  const tableStats = useMemo(() => computeTableMetrics(state, simMinute), [state, simMinute]);
  const readyTables = useMemo(() => {
    const ready = new Map<string, ReadyTable>();
    if (!state) return ready;
    for (const table of state.tables) {
      const spot = TABLE_SPOTS[table.table_number];
      if (!spot || !tableStats.get(table.id)?.hasReadyPass) continue;
      const units = state.orders
        .filter((order) => order.table_id === table.id && order.status !== 'cancelado' && order.status !== 'entregado')
        .flatMap((order) => order.units)
        .filter((unit) => unit.status === 'lista')
        .map((unit) => unit.id)
        .sort();
      if (units.length > 0) ready.set(table.id, { spot, signature: units.join(',') });
    }
    return ready;
  }, [state, tableStats]);

  const animate = useEffectEvent((now: number, elapsedMs: number) => {
    if (simMinute < previousMinute.current) {
      waitersRef.current = createWaiters();
      deliveredSignatures.current.clear();
      setWaiters(waitersRef.current);
    }
    previousMinute.current = simMinute;
    if (!state || (simSpeed === 0 && simMinute > 0 && simMinute < maxSimTime)) return;

    setAnimationFrame((frame) => frame + 1);
    setChefX(200 + Math.round(Math.sin(now / 1200) * 48));
    for (const tableId of deliveredSignatures.current.keys()) {
      if (!readyTables.has(tableId)) deliveredSignatures.current.delete(tableId);
    }

    const claimed = new Set(waitersRef.current.flatMap((waiter) => waiter.job ? [waiter.job.tableId] : []));
    const stride = elapsedMs / 1000 * (simSpeed > 0 ? Math.min(110, 42 + simSpeed * 3.4) : 42);
    const nextWaiters = waitersRef.current.map((waiter): Waiter => {
      const { station } = waiter;
      if (waiter.phase === 'patrol') {
        for (const [tableId, table] of readyTables) {
          if (claimed.has(tableId) || deliveredSignatures.current.get(tableId) === table.signature) continue;
          claimed.add(tableId);
          return {
            ...waiter,
            phase: 'pickup',
            route: [
              ...(waiter.y > 145 ? [{ x: station.patrol[0].x, y: waiter.y }] : []),
              { x: station.patrol[0].x, y: station.pass.y },
              station.pass,
            ],
            job: { tableId, ...table },
          };
        }
      }

      const destination = waiter.route[0] ?? station.patrol[waiter.patrolIndex] ?? station.patrol[0];
      const distance = Math.hypot(destination.x - waiter.x, destination.y - waiter.y);
      if (distance > stride) {
        return {
          ...waiter,
          x: waiter.x + (destination.x - waiter.x) * stride / distance,
          y: waiter.y + (destination.y - waiter.y) * stride / distance,
        };
      }

      const arrived = { ...waiter, ...destination, route: waiter.route.slice(1) };
      if (arrived.route.length > 0) return arrived;
      if (arrived.phase === 'pickup' && arrived.job) {
        const ready = readyTables.get(arrived.job.tableId);
        if (ready) {
          return {
            ...arrived,
            phase: 'delivery',
            route: routeToTable(station.pass, ready.spot),
            job: { tableId: arrived.job.tableId, ...ready },
          };
        }
      }
      if (arrived.phase === 'delivery' && arrived.job) {
        const { tableId, spot, signature } = arrived.job;
        if (readyTables.has(tableId)) deliveredSignatures.current.set(tableId, signature);
        recordWaiterDelivery(tableId);
        if (demoActive && simMinute === 0) {
          const order = state.orders.find((item) => item.table_id === tableId && item.status === 'listo_despacho');
          if (order) {
            void mutate({
              url: `/api/orders/${order.id}/deliver`,
              body: { expectedKitchenVersion: state.kitchenVersion },
              queueableOffline: false,
              label: `Entrega automática ${order.table_label}`,
            });
          }
        }
        return {
          ...arrived,
          phase: 'return',
          route: [...routeToTable(station.pass, spot).slice(0, -1).reverse(), station.pass],
          job: null,
        };
      }
      return {
        ...arrived,
        phase: 'patrol',
        job: null,
        patrolIndex: arrived.phase === 'patrol' ? (arrived.patrolIndex + 1) % station.patrol.length : 0,
      };
    });

    waitersRef.current = nextWaiters;
    setWaiters(nextWaiters);
  });

  useEffect(() => {
    let frameId = 0;
    let lastFrame = performance.now();
    const loop = (now: number) => {
      const elapsed = now - lastFrame;
      if (elapsed >= 32) {
        lastFrame = now;
        animate(now, Math.min(elapsed, 100));
      }
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, []);

  if (!state) return null;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 bg-sky-400" />
            Vista Cenital 8-Bit — Mozos, Cocineros y Salón
          </h3>
          <p className="text-[11px] text-slate-400">
            Clic en estación o mesa para inspeccionar en ambos planos (t = {formatSimClock(simMinute)} / {simMinute.toFixed(1)}m)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 bg-blue-600 border border-sky-400" /> Mozo (Azul)
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 bg-slate-100 border border-amber-400" /> Cocinero
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 bg-amber-500" /> Jefe / Chef
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox="0 0 400 285"
          shapeRendering="crispEdges"
          className="w-full min-w-[540px] rounded-xl border border-slate-800 bg-[#0b1220]"
          role="img"
          aria-label="Vista cenital 8-bit de cocina y salón"
        >
          <rect x="0" y="0" width="400" height="106" fill="#111827" />
          <rect x="0" y="106" width="400" height="179" fill="#0f172a" />
          {Array.from({ length: 20 }).map((_, gx) => (
            <line key={`vx-${gx}`} x1={gx * 20} y1="0" x2={gx * 20} y2="285" stroke="#1e293b" strokeWidth="0.5" strokeOpacity="0.4" />
          ))}
          {Array.from({ length: 14 }).map((_, gy) => (
            <line key={`hy-${gy}`} x1="0" y1={gy * 20} x2="400" y2={gy * 20} stroke="#1e293b" strokeWidth="0.5" strokeOpacity="0.4" />
          ))}

          <text x="18" y="14" fill="#94a3b8" fontSize="6.5" fontWeight="700" fontFamily="monospace">
            COCINA CENITAL (4 ESTACIONES)
          </text>
          <text x="18" y="143" fill="#94a3b8" fontSize="6.5" fontWeight="700" fontFamily="monospace">
            SALÓN FAMILIAR (MESAS 1..{state.tables.length})
          </text>

          {state.stations.map((st, idx) => {
            const rect = STATION_RECTS[st.id];
            if (!rect) return null;
            const stOps = state.operations.filter((o) => o.assigned_station_id === st.id && o.status !== 'cancelada');
            const activeOps = stOps.filter((o) => o.status === 'en_curso');
            const pendingOps = stOps.filter((o) => o.status === 'pendiente');
            const isDown = st.status === 'fuera_servicio';
            const isWorking = !isDown && activeOps.length > 0;
            const isFocused = focusedEntity?.kind === 'station' && focusedEntity.id === st.id;

            return (
              <g
                key={st.id}
                onClick={() => setFocusedEntity(isFocused ? null : { kind: 'station', id: st.id })}
                className="cursor-pointer"
              >
                <rect
                  x={rect.x}
                  y={rect.y}
                  width={rect.w}
                  height={rect.h}
                  fill={isDown ? '#450a0a' : '#1e293b'}
                  stroke={isFocused ? '#fbbf24' : isDown ? '#ef4444' : rect.accent}
                  strokeWidth={isFocused ? 2.5 : 1.5}
                />
                <text x={rect.x + 5} y={rect.y + 10} fill="#f8fafc" fontSize="6" fontWeight="700" fontFamily="monospace">
                  {rect.label}
                </text>
                <text x={rect.x + rect.w - 4} y={rect.y + 10} textAnchor="end" fill={isDown ? '#fca5a5' : '#94a3b8'} fontSize="5" fontFamily="monospace">
                  {isDown ? 'OFF' : `${activeOps.length}/${st.parallel_capacity} • C:${pendingOps.length}`}
                </text>

                {isDown && (
                  <g>
                    <rect x={rect.x + 4} y={rect.y + 15} width={rect.w - 8} height="14" fill="#7f1d1d" stroke="#ef4444" strokeWidth="0.8" />
                    <text x={rect.x + rect.w / 2} y={rect.y + 24} textAnchor="middle" fill="#fecaca" fontSize="4.6" fontWeight="700" fontFamily="monospace">
                      {(st.out_of_service_reason ?? 'Sin servicio').slice(0, 17)}
                    </text>
                    <title>{st.out_of_service_reason ?? 'Estación fuera de servicio'}</title>
                  </g>
                )}

                {!isDown && Array.from({ length: st.parallel_capacity }).map((_, sIdx) => {
                  const sx = rect.x + 8 + sIdx * 24;
                  const sy = rect.y + 16;
                  const busy = Boolean(activeOps[sIdx]);
                  return (
                    <g key={sIdx}>
                      <rect x={sx} y={sy} width="18" height="14" fill="#090d16" stroke="#334155" strokeWidth="1" />
                      {busy && (
                        <rect
                          x={sx + 4}
                          y={sy + 3}
                          width="10"
                          height="8"
                          fill={tickCount % 2 === 0 ? rect.accent : '#fde047'}
                        />
                      )}
                    </g>
                  );
                })}

                <PixelSprite
                  x={
                    rect.x +
                    rect.w / 2 +
                    (isDown
                      ? 0
                      : isWorking
                        ? (tickCount % 2 === 0 ? -4 : 4)
                        : Math.round(Math.sin((tickCount + idx * 3) * 0.35) * 10))
                  }
                  y={rect.y + 52}
                  shirtColor="#334155"
                  highlightColor={rect.accent}
                  hatColor="#f8fafc"
                  stepPhase={isDown ? 0 : tickCount + idx}
                  carrying={isWorking ? 'plate' : null}
                  label={isDown ? 'OFF' : `En:${activeOps.length}/${st.parallel_capacity}`}
                />
              </g>
            );
          })}

          <rect x="18" y="100" width="366" height="22" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.5" />
          <text x="26" y="114" fill="#fbbf24" fontSize="7" fontWeight="700" fontFamily="monospace">
            PASE / COMANDAS
          </text>
          {/* Platos listos en pase por mesa */}
          {state.tables
            .filter((tbl) => {
              const m = tableStats.get(tbl.id);
              return (m?.readyUnits ?? 0) > 0 || tbl.status === 'por_entregar';
            })
            .slice(0, 6)
            .map((tbl, idx) => {
              const m = tableStats.get(tbl.id);
              const readyCount = m?.readyUnits ?? 0;
              const isReadyTable = tbl.status === 'por_entregar';
              return (
                <g key={tbl.id} transform={`translate(${126 + idx * 40}, 105)`}>
                  <rect
                    x="0"
                    y="0"
                    width="34"
                    height="12"
                    fill={isReadyTable ? '#065f46' : '#78350f'}
                    stroke={isReadyTable ? '#34d399' : '#f59e0b'}
                    strokeWidth="0.8"
                  />
                  <text x="17" y="8.5" textAnchor="middle" fill="#f8fafc" fontSize="5.5" fontWeight="700" fontFamily="monospace">
                    M{tbl.table_number}:{readyCount}{isReadyTable ? '✓' : ''}
                  </text>
                </g>
              );
            })}

          <PixelSprite
            x={chefX}
            y={94}
            shirtColor="#b45309"
            highlightColor="#fbbf24"
            hatColor="#fef3c7"
            stepPhase={tickCount}
            label="JEFE"
          />

          {state.tables.map((tbl) => {
            const spot = TABLE_SPOTS[tbl.table_number];
            if (!spot) return null;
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

            const tableColor =
              tbl.status === 'por_entregar'
                ? '#7f1d1d'
                : tbl.status === 'ocupada'
                  ? '#78350f'
                  : '#064e3b';
            const borderColor = isFocused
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
                <rect x={spot.x - 24} y={spot.y - 6} width="6" height="12" fill="#334155" />
                <rect x={spot.x + 18} y={spot.y - 6} width="6" height="12" fill="#334155" />
                <rect x={spot.x - 8} y={spot.y - 24} width="16" height="6" fill="#334155" />
                <rect x={spot.x - 8} y={spot.y + 18} width="16" height="6" fill="#334155" />

                <rect
                  x={spot.x - 18}
                  y={spot.y - 16}
                  width="36"
                  height="32"
                  fill={tableColor}
                  stroke={borderColor}
                  strokeWidth={isFocused ? 2.5 : 1.5}
                />
                <text x={spot.x} y={spot.y - 2} textAnchor="middle" fill="#f8fafc" fontSize="7.5" fontWeight="700" fontFamily="monospace">
                  {spot.label}
                </text>
                <text x={spot.x} y={spot.y + 8} textAnchor="middle" fill="#cbd5e1" fontSize="5" fontFamily="monospace">
                  {stats.totalOps > 0 ? `${stats.readyUnits}/${stats.totalUnits} pl` : 'LIBRE'}
                </text>
                {stats.totalOps > 0 && (
                  <text x={spot.x} y={spot.y + 30} textAnchor="middle" fill="#fbbf24" fontSize="4.5" fontWeight="700" fontFamily="monospace">
                    Esp:{stats.waitMin}m D:{stats.dispersionMin}m
                  </text>
                )}
              </g>
            );
          })}

          {waiters.map((w, idx) => {
            const isWaiterFocused = focusedEntity?.kind === 'waiter' && focusedEntity.waiterIndex === idx;
            return (
              <PixelSprite
                key={idx}
                x={w.x}
                y={w.y}
                shirtColor="#2563eb"
                highlightColor="#38bdf8"
                hatColor="#60a5fa"
                stepPhase={tickCount + idx}
                carrying={w.phase === 'delivery' ? 'plate' : null}
                label={`M${idx + 1}`}
                focused={isWaiterFocused}
                onClick={() =>
                  setFocusedEntity(isWaiterFocused ? null : { kind: 'waiter', waiterIndex: idx })
                }
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
};
