import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { FloorEntityFocus } from '../../types';

interface FloorFocusContextValue {
  focusedEntity: FloorEntityFocus;
  setFocusedEntity: React.Dispatch<React.SetStateAction<FloorEntityFocus>>;
  waiterDeliveredByTable: Record<string, number>;
  recordWaiterDelivery: (tableId: string) => void;
  resetFloorFocus: () => void;
  stationStaffOff: Record<string, boolean>;
  toggleStationStaff: (stationId: string) => void;
}

const FloorFocusContext = createContext<FloorFocusContextValue | null>(null);

export const FloorFocusProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [focusedEntity, setFocusedEntity] = useState<FloorEntityFocus>(null);
  const [waiterDeliveredByTable, setWaiterDeliveredByTable] = useState<Record<string, number>>({});
  const [stationStaffOff, setStationStaffOff] = useState<Record<string, boolean>>({});

  const toggleStationStaff = useCallback((stationId: string) => {
    setStationStaffOff((prev) => ({
      ...prev,
      [stationId]: !prev[stationId],
    }));
  }, []);

  const recordWaiterDelivery = useCallback((tableId: string) => {
    setWaiterDeliveredByTable((prev) => ({
      ...prev,
      [tableId]: (prev[tableId] ?? 0) + 1,
    }));
  }, []);

  const resetFloorFocus = useCallback(() => {
    setFocusedEntity(null);
    setWaiterDeliveredByTable({});
  }, []);

  const value = useMemo<FloorFocusContextValue>(
    () => ({
      focusedEntity,
      setFocusedEntity,
      waiterDeliveredByTable,
      recordWaiterDelivery,
      resetFloorFocus,
      stationStaffOff,
      toggleStationStaff,
    }),
    [focusedEntity, waiterDeliveredByTable, recordWaiterDelivery, resetFloorFocus, stationStaffOff, toggleStationStaff]
  );

  return <FloorFocusContext.Provider value={value}>{children}</FloorFocusContext.Provider>;
};

export function useFloorFocus(): FloorFocusContextValue {
  const ctx = useContext(FloorFocusContext);
  if (!ctx) throw new Error('useFloorFocus debe usarse dentro de FloorFocusProvider');
  return ctx;
}
