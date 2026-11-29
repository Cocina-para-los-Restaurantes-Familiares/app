import React, { useCallback } from 'react';
import { AuthProvider, useAuth } from '../app/providers/auth.context';
import { FloorFocusProvider, useFloorFocus } from '../app/providers/floor-focus.context';
import { KitchenSyncProvider, MutateParams, useKitchenSync } from '../app/providers/kitchen-sync.context';
import { SimClockProvider, SimSpeed, useSimClock } from '../app/providers/sim-clock.context';
import { ToastProvider, useToast } from '../app/providers/toast.context';

export type { SimSpeed, MutateParams };

export const KitchenProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ToastProvider>
    <AuthProvider>
      <SimClockProvider>
        <FloorFocusProvider>
          <KitchenSyncProvider>{children}</KitchenSyncProvider>
        </FloorFocusProvider>
      </SimClockProvider>
    </AuthProvider>
  </ToastProvider>
);

export function useKitchen() {
  const toast = useToast();
  const auth = useAuth();
  const clock = useSimClock();
  const focus = useFloorFocus();
  const sync = useKitchenSync();

  const logout = useCallback(async () => {
    await auth.logout(sync.resetSyncState);
  }, [auth, sync.resetSyncState]);

  return {
    ...auth,
    ...toast,
    ...clock,
    ...focus,
    ...sync,
    logout,
  };
}
