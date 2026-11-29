import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { ROLE_LABELS, RoleCode, SessionInfo, UserRoleInfo } from '../../types';
import { useToast } from './toast.context';

interface AuthContextValue {
  session: SessionInfo | null;
  setSession: React.Dispatch<React.SetStateAction<SessionInfo | null>>;
  roles: UserRoleInfo[];
  setRoles: React.Dispatch<React.SetStateAction<UserRoleInfo[]>>;
  showProfilePicker: boolean;
  setShowProfilePicker: React.Dispatch<React.SetStateAction<boolean>>;
  authChecked: boolean;
  selectProfile: (roleCode: RoleCode, stationId: string | null) => Promise<void>;
  logout: (onLoggedOut?: () => void) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [roles, setRoles] = useState<UserRoleInfo[]>([]);
  const [showProfilePicker, setShowProfilePicker] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    apiFetch<{ session: SessionInfo; roles: UserRoleInfo[] }>('/api/auth/me')
      .then((res) => {
        setSession(res.session);
        setRoles(res.roles);
      })
      .catch(() => {
        setSession(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const selectProfile = useCallback(
    async (roleCode: RoleCode, stationId: string | null) => {
      try {
        const res = await apiFetch<{ session: SessionInfo }>('/api/auth/select-profile', {
          method: 'POST',
          body: JSON.stringify({ roleCode, stationId }),
        });
        setSession(res.session);
        setShowProfilePicker(false);
        showToast(`Perfil activo: ${ROLE_LABELS[roleCode]}`, 'ok');
      } catch (err) {
        showToast((err as Error).message, 'err');
      }
    },
    [showToast]
  );

  const logout = useCallback(async (onLoggedOut?: () => void) => {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    setSession(null);
    onLoggedOut?.();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      setSession,
      roles,
      setRoles,
      showProfilePicker,
      setShowProfilePicker,
      authChecked,
      selectProfile,
      logout,
    }),
    [session, roles, showProfilePicker, authChecked, selectProfile, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
