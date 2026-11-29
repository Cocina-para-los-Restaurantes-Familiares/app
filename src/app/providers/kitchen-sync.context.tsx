import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, flushOfflineQueue, loadOfflineQueue, mutateWithOfflineSupport } from '../../api/client';
import { applyDemoMutation } from '../../context/demoReducer';
import { createLocalDemoFallbackState } from '../../modules/simulation/demo-seed.fixture';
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
  fetchState: () => Promise<void>;
  sendWsMessage: (msg: Record<string, unknown>) => void;
}

const KitchenSyncContext = createContext<KitchenSyncContextValue | null>(null);

export const KitchenSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session } = useAuth();
  const { showToast } = useToast();
  const { simMinute, setSimMinute, setSimSpeed, setMaxSimTime } = useSimClock();
  const { resetFloorFocus } = useFloorFocus();

  const [serverState, setServerState] = useState<KitchenState | null>(null);
  const [demoState, setDemoState] = useState<KitchenState | null>(null);
  const [demoActive, setDemoActive] = useState(false);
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

  const rawState = demoActive ? demoState ?? serverState : serverState;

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
    if (serverState && serverState.dishes.length > 0) {
      setDemoState(structuredClone(serverState));
    } else {
      setDemoState(createLocalDemoFallbackState());
    }
    setSimMinute(0);
    setSimSpeed(0);
    setDemoActive(true);
  }, [serverState, setSimMinute, setSimSpeed]);

  const exitDemoMode = useCallback(() => {
    setDemoActive(false);
    setDemoState(null);
    setSimSpeed(0);
    setSimMinute(0);
    resetFloorFocus();
  }, [setSimMinute, setSimSpeed, resetFloorFocus]);

  const resetSyncState = useCallback(() => {
    setServerState(null);
    setDemoState(null);
    setDemoActive(false);
  }, []);

  const mutate = useCallback(
    async (params: MutateParams): Promise<{ queued: boolean; data?: unknown }> => {
      if (demoActive) {
        if (params.url === '/api/demo/rush-hour') {
          try {
            const res = await apiFetch('/api/demo/rush-hour', { method: 'POST', body: '{}' });
            const fresh = await apiFetch<KitchenState>('/api/state');
            setDemoState(fresh);
            setSimMinute(0);
            return { queued: false, data: res };
          } catch {
            setSimMinute(0);
            return { queued: false };
          }
        }
        setDemoState((prev) => {
          const base = prev ?? serverState;
          if (!base) return prev;
          return applyDemoMutation(
            base,
            params.url,
            (params.body as Record<string, unknown>) ?? {},
            simMinute
          );
        });
        return { queued: false };
      }

      return mutateWithOfflineSupport({
        ...params,
        onQueueChange: setOfflineCount,
      });
    },
    [demoActive, serverState, simMinute, setSimMinute]
  );

  const sendWsMessage = useCallback((msg: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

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
