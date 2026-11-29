import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

export interface ToastMessage {
  msg: string;
  type: 'ok' | 'warn' | 'err';
}

interface ToastContextValue {
  toast: ToastMessage | null;
  showToast: (msg: string, type?: 'ok' | 'warn' | 'err') => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, type: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ msg, type });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const value = useMemo(() => ({ toast, showToast }), [toast, showToast]);
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de ToastProvider');
  return ctx;
}
