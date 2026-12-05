import { useState } from 'react';
import { AdminDuenoView } from './modules/admin';
import { AlgorithmLabView } from './modules/algorithm-lab';
import { ChefEjecutivoView } from './modules/catalog';
import { CocineroView } from './modules/execution';
import { LoginScreen, ProfileSelector } from './modules/iam';
import { MozoView } from './modules/orders';
import { DemoOverride, DemoTourOverlay } from './modules/simulation';
import { KitchenProvider, useKitchen } from './context/KitchenContext';
import { ROLE_LABELS, RoleCode } from './types';
import { FlaskConical, LogOut, RefreshCw, Sparkles, Users, Wifi, WifiOff } from 'lucide-react';

const SIMULATOR_ELIGIBLE_ROLES: ReadonlyArray<RoleCode> = [
  'chef_ejecutivo',
  'admin_local',
  'dueno',
];

function AppShell() {
  const {
    session,
    setSession,
    roles,
    setRoles,
    showProfilePicker,
    setShowProfilePicker,
    authChecked,
    state,
    wsStatus,
    offlineCount,
    toast,
    demoActive,
    startDemoMode,
    exitDemoMode,
    fetchState,
    selectProfile,
    logout,
  } = useKitchen();

  const [showDemoTour, setShowDemoTour] = useState(false);
  const [demoOverride, setDemoOverride] = useState<DemoOverride | null>(null);
  const [showAlgorithmLab, setShowAlgorithmLab] = useState(false);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Conectando con Cocina Flujo...
      </div>
    );
  }

  if (!session) {
    return (
      <LoginScreen
        onAuthenticated={(data) => {
          setSession(data.session);
          setRoles(data.roles);
          setShowProfilePicker(data.needsProfileSelection);
        }}
      />
    );
  }

  if (showProfilePicker && state) {
    return (
      <ProfileSelector
        userName={session.fullName}
        roles={roles}
        stations={state.stations}
        onSelect={selectProfile}
      />
    );
  }

  const effectiveRole = session.activeRole;
  const effectiveStation = demoOverride ? demoOverride.stationId : session.activeStationId;
  const demoView = demoOverride
    ? [effectiveRole, effectiveStation ?? '', demoOverride.tab ?? ''].join(':')
    : undefined;
  const canAccessLab = SIMULATOR_ELIGIBLE_ROLES.includes(effectiveRole);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 font-display font-bold text-slate-950">
              CF
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {demoOverride ? (
                  <>
                    <span className="font-display text-sm font-bold text-amber-300">
                      Demo de {ROLE_LABELS[effectiveRole]}
                    </span>
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                      Anfitrión: {session.fullName}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-display text-sm font-bold text-white">{session.fullName}</span>
                    <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                      {ROLE_LABELS[effectiveRole]}
                    </span>
                  </>
                )}
                {demoActive && (
                  <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                    DEMO AISLADA
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                <span
                  className={`inline-flex items-center gap-1 ${
                    wsStatus === 'connected'
                      ? 'text-emerald-400'
                      : wsStatus === 'connecting'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {wsStatus === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {wsStatus === 'connected'
                    ? 'Conectado (LAN Tiempo Real)'
                    : wsStatus === 'connecting'
                      ? 'Sincronizando...'
                      : 'Sin conexión (Cola offline activa)'}
                </span>
                {state && (
                  <span>
                    • v{state.kitchenVersion} #{state.eventSeq}
                  </span>
                )}
                {offlineCount > 0 && (
                  <span className="rounded bg-amber-500/20 px-1.5 text-amber-300">
                    Pendiente envío: {offlineCount}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canAccessLab && (
              <button
                type="button"
                onClick={() => setShowAlgorithmLab((prev) => !prev)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  showAlgorithmLab
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-amber-500/40 bg-slate-900 text-amber-300 hover:bg-amber-500/15'
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {showAlgorithmLab ? 'Volver a Operación' : 'Simulador de Planificación'}
                </span>
              </button>
            )}

            <button
              disabled={demoActive}
              onClick={() => {
                startDemoMode();
                setShowDemoTour(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Modo Demo</span> ≤3m
            </button>

            {!demoActive && roles.length > 1 && (
              <button
                onClick={() => setShowProfilePicker(true)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <Users className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cambiar Perfil</span>
              </button>
            )}

            <button
              onClick={fetchState}
              title="Sincronizar estado"
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <button
              onClick={logout}
              disabled={demoActive}
              title="Cerrar sesión"
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main
        key={demoView ?? 'live'}
        data-demo-view={state && demoActive ? demoView : undefined}
        data-demo-seq={demoActive ? state?.eventSeq : undefined}
        className="mx-auto w-full max-w-7xl flex-1 p-4"
      >
        {!state ? (
          <div className="py-12 text-center text-sm text-slate-400">Cargando estado de cocina...</div>
        ) : showAlgorithmLab && canAccessLab ? (
          <AlgorithmLabView />
        ) : effectiveRole === 'mozo' ? (
          <MozoView initialTab={demoOverride?.tab === 'new' ? 'new' : 'orders'} />
        ) : effectiveRole === 'cocinero' ? (
          <CocineroView initialStationId={effectiveStation} />
        ) : effectiveRole === 'chef_ejecutivo' ? (
          <ChefEjecutivoView demoTab={demoOverride?.tab ?? null} />
        ) : (
          <AdminDuenoView activeRole={effectiveRole} demoTab={demoOverride?.tab ?? null} />
        )}
      </main>

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl ${
            toast.type === 'err'
              ? 'border-rose-500/50 bg-rose-950/95 text-rose-200'
              : toast.type === 'warn'
                ? 'border-amber-500/50 bg-amber-950/95 text-amber-200'
                : 'border-emerald-500/50 bg-emerald-950/95 text-emerald-200'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {showDemoTour && demoActive && (
        <DemoTourOverlay
          role={effectiveRole}
          activeStationId={session.activeStationId ?? session.defaultStationId ?? 'st-parrilla'}
          onOverrideChange={setDemoOverride}
          onClose={() => {
            setDemoOverride(null);
            setShowDemoTour(false);
            exitDemoMode();
          }}
        />
      )}
    </div>
  );
}

export function App() {
  return (
    <KitchenProvider>
      <AppShell />
    </KitchenProvider>
  );
}

export default App;
