import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type SimSpeed = 0 | 1 | 2 | 5 | 10 | 15 | 20 | 30;

const SPEED_PER_SECOND: Record<SimSpeed, number> = {
  0: 0,
  1: 1 / 60,
  2: 2 / 60,
  5: 5 / 60,
  10: 10 / 60,
  15: 15 / 60,
  20: 20 / 60,
  30: 30 / 60,
};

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
  const [simMinute, setSimMinute] = useState<number>(0);
  const [simSpeed, setSimSpeedRaw] = useState<SimSpeed>(0);
  const [maxSimTime, setMaxSimTime] = useState<number>(15);

  const setSimSpeed: React.Dispatch<React.SetStateAction<SimSpeed>> = useCallback(
    (action) => {
      setSimSpeedRaw((prevSpeed) => {
        const nextSpeed = typeof action === 'function' ? action(prevSpeed) : action;
        if (nextSpeed > 0) {
          setSimMinute((prevMin) => (prevMin >= maxSimTime - 0.05 ? 0 : prevMin));
        }
        return nextSpeed;
      });
    },
    [maxSimTime]
  );

  useEffect(() => {
    if (simSpeed === 0) return;
    let rafId = 0;
    let lastTs = performance.now();
    const rate = SPEED_PER_SECOND[simSpeed];

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setSimMinute((prev) => {
        const next = prev + dtSec * rate;
        if (next >= maxSimTime) {
          setSimSpeedRaw(0);
          return maxSimTime;
        }
        return Number(next.toFixed(3));
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simSpeed, maxSimTime]);

  const value = useMemo<SimClockContextValue>(
    () => ({ simMinute, setSimMinute, simSpeed, setSimSpeed, maxSimTime, setMaxSimTime }),
    [simMinute, simSpeed, setSimSpeed, maxSimTime]
  );

  return <SimClockContext.Provider value={value}>{children}</SimClockContext.Provider>;
};

export function useSimClock(): SimClockContextValue {
  const ctx = useContext(SimClockContext);
  if (!ctx) throw new Error('useSimClock debe usarse dentro de SimClockProvider');
  return ctx;
}
