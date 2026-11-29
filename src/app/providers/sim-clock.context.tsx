import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type SimSpeed = 0 | 1 | 2 | 3 | 5 | 10 | 15 | 20 | 30;
export const SIM_SPEED_OPTIONS = [1, 2, 3, 5, 10, 20] as const;

interface SimClockContextValue {
  simMinute: number;
  setSimMinute: React.Dispatch<React.SetStateAction<number>>;
  simSpeed: SimSpeed;
  setSimSpeed: React.Dispatch<React.SetStateAction<SimSpeed>>;
  maxSimTime: number;
  setMaxSimTime: React.Dispatch<React.SetStateAction<number>>;
}

const SimClockContext = createContext<SimClockContextValue | null>(null);

export const SimClockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [clock, setClock] = useState<{ simMinute: number; simSpeed: SimSpeed }>({
    simMinute: 0,
    simSpeed: 0,
  });
  const { simMinute, simSpeed } = clock;
  const [maxSimTime, setMaxSimTime] = useState<number>(15);

  const setSimMinute: React.Dispatch<React.SetStateAction<number>> = useCallback((action) => {
    setClock((prev) => ({
      ...prev,
      simMinute: typeof action === 'function' ? action(prev.simMinute) : action,
    }));
  }, []);

  const setSimSpeed: React.Dispatch<React.SetStateAction<SimSpeed>> = useCallback(
    (action) => {
      setClock((prev) => {
        const nextSpeed = typeof action === 'function' ? action(prev.simSpeed) : action;
        const replay = prev.simSpeed === 0 && nextSpeed > 0 && prev.simMinute >= maxSimTime;
        return { simMinute: replay ? 0 : prev.simMinute, simSpeed: nextSpeed };
      });
    },
    [maxSimTime]
  );

  useEffect(() => {
    if (simSpeed === 0) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const elapsedMs = now - lastTs;
      if (elapsedMs >= 40) {
        lastTs = now;
        const elapsedMinutes = Math.min(elapsedMs, 100) * simSpeed / 60_000;
        setClock((prev) => {
          if (prev.simSpeed !== simSpeed) return prev;
          const next = prev.simMinute + elapsedMinutes;
          return next >= maxSimTime
            ? { simMinute: maxSimTime, simSpeed: 0 }
            : { ...prev, simMinute: next };
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simSpeed, maxSimTime]);

  const value = useMemo<SimClockContextValue>(
    () => ({ simMinute, setSimMinute, simSpeed, setSimSpeed, maxSimTime, setMaxSimTime }),
    [simMinute, setSimMinute, simSpeed, setSimSpeed, maxSimTime]
  );

  return <SimClockContext.Provider value={value}>{children}</SimClockContext.Provider>;
};

export function useSimClock(): SimClockContextValue {
  const ctx = useContext(SimClockContext);
  if (!ctx) throw new Error('useSimClock debe usarse dentro de SimClockProvider');
  return ctx;
}
