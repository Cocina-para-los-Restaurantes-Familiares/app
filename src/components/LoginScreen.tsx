import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { ROLE_LABELS, RoleCode, SessionInfo, UserRoleInfo } from '../types';
import { KeyRound, QrCode, Smartphone, ShieldCheck, Delete } from 'lucide-react';

interface PublicUser {
  id: string;
  full_name: string;
  username: string;
  roles: UserRoleInfo[];
}

interface LanPayload {
  primaryUrl: string;
  urls: string[];
  qrDataUrl: string;
  firewallLinux: string;
  firewallWindows: string;
}

interface Props {
  onAuthenticated: (data: {
    session: SessionInfo;
    roles: UserRoleInfo[];
    needsProfileSelection: boolean;
  }) => void;
}

export const LoginScreen: React.FC<Props> = ({ onAuthenticated }) => {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [lan, setLan] = useState<LanPayload | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  useEffect(() => {
    apiFetch<{ users: PublicUser[]; lan: LanPayload }>('/api/auth/profiles')
      .then((res) => {
        setUsers(res.users);
        setLan(res.lan);
        const firstUser = res.users[0];
        if (firstUser) setSelectedUserId(firstUser.id);
      })
      .catch(() => {
        setError('No se pudo conectar al servidor local');
      });
  }, []);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedUserId || !secret) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        session: SessionInfo;
        roles: UserRoleInfo[];
        needsProfileSelection: boolean;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUserId,
          secret,
          deviceLabel: window.innerWidth < 768 ? 'Celular LAN' : 'Tablet/Laptop LAN',
        }),
      });
      onAuthenticated(res);
    } catch (err) {
      setError((err as Error).message || 'Error de autenticación');
    } finally {
      setLoading(false);
    }
  };

  const appendDigit = (d: string) => {
    if (secret.length < 16) setSecret((prev) => prev + d);
  };

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-6 text-slate-100 flex flex-col items-center justify-center">
      <div className="w-full max-w-4xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 font-display font-bold text-slate-950">
                CF
              </span>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                Cocina Flujo
              </h1>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                LAN Local • Sin Internet
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Coordinación gastronómica en tiempo real • FJSSP + Factorization Machines 2.º Orden
            </p>
          </div>

          {lan && (
            <button
              type="button"
              onClick={() => setShowQrModal((v) => !v)}
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:bg-slate-800"
            >
              <QrCode className="h-4 w-4 text-amber-400" />
              <span>Conectar Celulares ({lan.primaryUrl})</span>
            </button>
          )}
        </div>

        {/* Optional LAN QR Panel */}
        {showQrModal && lan && (
          <div className="rounded-2xl border border-amber-500/30 bg-slate-900/90 p-5 flex flex-col sm:flex-row items-center gap-5">
            <img
              src={lan.qrDataUrl}
              alt="QR LAN"
              className="h-40 w-40 rounded-xl bg-white p-1.5 shadow-lg"
            />
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                <Smartphone className="h-4 w-4" />
                Escanea desde cualquier celular en la misma red Wi-Fi
              </div>
              <div className="space-y-1 font-mono text-slate-200">
                {lan.urls.map((u) => (
                  <div key={u} className="rounded bg-slate-950 px-2.5 py-1 inline-block mr-2 border border-slate-800">
                    {u}
                  </div>
                ))}
              </div>
              <p className="text-slate-400">
                Si el celular no carga, habilita el puerto TCP 3000 en el firewall del host:
              </p>
              <div className="space-y-1 font-mono text-[11px] text-slate-300">
                <div>Linux: <code className="text-emerald-300">{lan.firewallLinux}</code></div>
                <div>Windows: <code className="text-sky-300">{lan.firewallWindows}</code></div>
              </div>
            </div>
          </div>
        )}

        {/* Main Login Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Left: Personnel List */}
          <div className="md:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-200">
              1. Selecciona tu usuario
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-[360px] overflow-y-auto pr-1">
              {users.map((u) => {
                const isSelected = u.id === selectedUserId;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(u.id);
                      setError(null);
                    }}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/50'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-sm font-semibold text-white">{u.full_name}</span>
                    <span className="text-[11px] font-mono text-slate-400">@{u.username}</span>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {u.roles.map((r, i) => (
                        <span
                          key={i}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-200"
                        >
                          {ROLE_LABELS[r.role_code as RoleCode]}
                          {r.station_name ? ` (${r.station_name})` : ''}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 rounded-lg border border-slate-800/80 bg-slate-950/70 p-2.5 text-[11px] text-slate-400">
              <span className="font-semibold text-slate-300">PINs demo rápidos:</span>{' '}
              Dueño <code className="text-amber-300">1111</code> • Admin{' '}
              <code className="text-amber-300">2222</code> • Chef{' '}
              <code className="text-amber-300">3333</code> • Jefe (multi-perfil){' '}
              <code className="text-amber-300">4444</code> • Cocineros{' '}
              <code className="text-amber-300">5555-5558</code> • Mozos{' '}
              <code className="text-amber-300">6666-6667</code>
            </div>
          </div>

          {/* Right: PIN / Password Pad */}
          <form
            onSubmit={handleSubmit}
            className="md:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between"
          >
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
                <KeyRound className="h-4 w-4 text-amber-400" />
                2. Ingresa PIN o Contraseña
              </h2>

              <input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="PIN (4 dígitos) o contraseña"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-center font-mono text-lg tracking-widest text-white focus:border-amber-500 focus:outline-none"
                autoFocus
              />

              {/* Touch Keypad */}
              <div className="mt-4 grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendDigit(d)}
                    className="rounded-xl border border-slate-800 bg-slate-950 py-3 font-mono text-lg font-semibold text-slate-100 active:bg-amber-500 active:text-slate-950 hover:border-slate-700"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSecret('')}
                  className="rounded-xl border border-slate-800 bg-slate-950 py-3 text-xs font-medium text-slate-400 hover:text-white"
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  onClick={() => appendDigit('0')}
                  className="rounded-xl border border-slate-800 bg-slate-950 py-3 font-mono text-lg font-semibold text-slate-100 active:bg-amber-500 active:text-slate-950 hover:border-slate-700"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setSecret((s) => s.slice(0, -1))}
                  className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950 py-3 text-slate-300 hover:text-white"
                >
                  <Delete className="h-5 w-5" />
                </button>
              </div>

              {error && (
                <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !secret}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 font-display text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading ? 'Verificando...' : 'Ingresar al Turno'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
