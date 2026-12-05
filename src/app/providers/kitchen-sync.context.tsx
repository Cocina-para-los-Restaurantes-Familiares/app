import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, flushOfflineQueue, loadOfflineQueue, mutateWithOfflineSupport } from '../../api/client';
import { applyDemoMutation, createDemoForRole } from '../../context/demoReducer';
import type { DemoTurnState } from '../../modules/simulation/demo-seed.fixture';
import { deriveKitchenStateAtMinute } from '../../modules/simulation/derive-kitchen-state.util';
import { KitchenState } from '../../types';
import { useAuth } from './auth.context';
import { useFloorFocus } from './floor-focus.context';
import { useSimClock } from './sim-clock.context';
import { useToast } from './toast.context';

export interface MutateParams {
  url: string;
  body?: unknown;
  queueableOffline: boolean;
  label: string;
}

interface KitchenSyncContextValue {
  state: KitchenState | null;
  wsStatus: 'connecting' | 'connected' | 'offline';
  offlineCount: number;
  setOfflineCount: React.Dispatch<React.SetStateAction<number>>;
  demoActive: boolean;
  startDemoMode: () => void;
  exitDemoMode: () => void;
  resetSyncState: () => void;
  mutate: (params: MutateParams) => Promise<{ queued: boolean; data?: unknown }>;
  mutateDemo: (params: MutateParams) => KitchenState;
  fetchState: () => Promise<void>;
  sendWsMessage: (msg: Record<string, unknown>) => void;
}

const KitchenSyncContext = createContext<KitchenSyncContextValue | null>(null);

export const KitchenSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session } = useAuth();
  const { showToast } = useToast();
  const { simMinute, simSpeed, setSimMinute, setSimSpeed, setMaxSimTime } = useSimClock();
  const { isolateFloorFocus } = useFloorFocus();

  const [serverState, setServerState] = useState<KitchenState | null>(null);
  const [demoState, setDemoState] = useState<KitchenState | null>(null);
  const demoStateRef = useRef<DemoTurnState | null>(null);
  const restoreLiveView = useRef<(() => void) | null>(null);
  const demoActive = demoState !== null;
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'offline'>('connecting');
  const [offlineCount, setOfflineCount] = useState(() => loadOfflineQueue().length);

  const lastSeqRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const data = await apiFetch<KitchenState>('/api/state');
      lastSeqRef.current = data.eventSeq;
      setServerState(data);
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    fetchState();

    let cancelled = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connectWs = () => {
      if (cancelled) return;
      if (attempt === 0) setWsStatus('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = async () => {
        attempt = 0;
        setWsStatus('connected');
        ws.send(JSON.stringify({ type: 'SYNC_REQUEST' }));
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PING' }));
          }
        }, 10000);

        const report = await flushOfflineQueue(setOfflineCount);
        if (report.flushed > 0) {
          showToast(`${report.flushed} acción(es) offline sincronizadas`, 'ok');
        } else if (report.expiredLabels.length > 0) {
          showToast(`${report.expiredLabels.length} acción(es) offline expiraron por tiempo`, 'warn');
        } else if (report.rejectedItems.length > 0) {
          const first = report.rejectedItems[0];
          showToast(
            `${report.rejectedItems.length} acción(es) rechazadas (${first?.label}: ${first?.reason})`,
            'err'
          );
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as {
            type: string;
            eventSeq?: number;
            payload?: KitchenState;
          };
          if (msg.type === 'STATE_UPDATED' || msg.type === 'SYNC_SNAPSHOT') {
            if (msg.payload && (msg.eventSeq ?? 0) >= lastSeqRef.current) {
              lastSeqRef.current = msg.eventSeq ?? msg.payload.eventSeq;
              setServerState(msg.payload);
            }
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (cancelled) return;
        attempt++;
        setWsStatus(attempt >= 2 ? 'offline' : 'connecting');
        const delays = [500, 1000, 2000, 4000];
        const delay = delays[Math.min(attempt - 1, delays.length - 1)] ?? 4000;
        reconnectTimer = setTimeout(connectWs, delay);
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      wsRef.current?.close();
    };
  }, [session, fetchState, showToast]);

  const rawState = demoState ?? serverState;

  useEffect(() => {
    const sched = rawState?.latestSchedule;
    const opEnds = (rawState?.operations ?? []).map((o) => o.planned_end_minute);
    const schedEnds = sched
      ? [
          sched.fjsspMakespanMin,
          sched.fifoMakespanMin,
          ...sched.fjsspAssignments.map((a) => a.plannedEndMin),
          ...sched.fifoAssignments.map((a) => a.plannedEndMin),
        ]
      : [];
    setMaxSimTime(Math.max(15, ...opEnds, ...schedEnds));
  }, [rawState, setMaxSimTime]);

  const state = useMemo(
    () => deriveKitchenStateAtMinute(rawState, simMinute),
    [rawState, simMinute]
  );

  const startDemoMode = useCallback(() => {
    if (demoStateRef.current || !session) return;
    const restoreFloorFocus = isolateFloorFocus();
    restoreLiveView.current = () => {
      setSimSpeed(simSpeed);
      setSimMinute(simMinute);
      restoreFloorFocus();
    };
    const initialState = createDemoForRole(session.activeRole, session.activeStationId ?? session.defaultStationId ?? 'st-parrilla');
    demoStateRef.current = initialState;
    setDemoState(initialState);
    setSimMinute(0);
    setSimSpeed(0);
  }, [session, simMinute, simSpeed, setSimMinute, setSimSpeed, isolateFloorFocus]);

  const exitDemoMode = useCallback(() => {
    demoStateRef.current = null;
    setDemoState(null);
    restoreLiveView.current?.();
    restoreLiveView.current = null;
  }, []);

  const resetSyncState = useCallback(() => {
    setServerState(null);
    demoStateRef.current = null;
    restoreLiveView.current?.();
    restoreLiveView.current = null;
    setDemoState(null);
  }, []);

  const mutateDemo = useCallback((params: MutateParams) => {
    const previous = demoStateRef.current;
    if (!previous) throw new Error('El turno demo ya terminó.');
    const next = applyDemoMutation(previous, params.url, (params.body as Record<string, unknown>) ?? {});
    if (next === previous) throw new Error(`No se pudo completar: ${params.label}.`);
    demoStateRef.current = next;
    setDemoState(next);
    return next;
  }, []);

  const mutate = useCallback(
    async (params: MutateParams): Promise<{ queued: boolean; data?: unknown }> => {
      if (demoActive || demoStateRef.current) {
        mutateDemo(params);
        return { queued: false };
      }

      return mutateWithOfflineSupport({
        ...params,
        onQueueChange: setOfflineCount,
      });
    },
    [demoActive, mutateDemo]
  );

  const sendWsMessage = useCallback((msg: Record<string, unknown>) => {
    if (!demoActive && !demoStateRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, [demoActive]);

  const value = useMemo<KitchenSyncContextValue>(
    () => ({
      state,
      wsStatus,
      offlineCount,
      setOfflineCount,
      demoActive,
      startDemoMode,
      exitDemoMode,
      resetSyncState,
      mutate,
      mutateDemo,
      fetchState,
      sendWsMessage,
    }),
    [
      state,
      wsStatus,
      offlineCount,
      demoActive,
      startDemoMode,
      exitDemoMode,
      resetSyncState,
      mutate,
      mutateDemo,
      fetchState,
      sendWsMessage,
    ]
  );

  return <KitchenSyncContext.Provider value={value}>{children}</KitchenSyncContext.Provider>;
};

export function useKitchenSync(): KitchenSyncContextValue {
  const ctx = useContext(KitchenSyncContext);
  if (!ctx) throw new Error('useKitchenSync debe usarse dentro de KitchenSyncProvider');
  return ctx;
}
