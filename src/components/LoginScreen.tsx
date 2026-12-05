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
  const selectedUser = users.find((user) => user.id === selectedUserId);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-5 py-10 text-slate-100">
      <div className="w-full max-w-md space-y-6">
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
            </div>
          </div>

          {lan && (
            <button
              type="button"
              aria-expanded={showQrModal}
              onClick={() => setShowQrModal((v) => !v)}
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:bg-slate-800"
            >
              <QrCode className="h-4 w-4 text-amber-400" />
              <span>Acceso móvil</span>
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
            <div className="min-w-0 space-y-2 text-xs">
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
              <div className="space-y-1 break-all font-mono text-[11px] text-slate-300">
                <div>Linux: <code className="text-emerald-300">{lan.firewallLinux}</code></div>
                <div>Windows: <code className="text-sky-300">{lan.firewallWindows}</code></div>
              </div>
            </div>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 sm:p-7"
        >
          <h2 className="font-display text-xl font-semibold text-white">Ingresar al turno</h2>
          <div>
            <label htmlFor="login-user" className="mb-2 block text-sm font-medium text-slate-200">Usuario</label>
            <select
              id="login-user"
              value={selectedUserId}
              disabled={users.length === 0}
              onChange={(event) => {
                setSelectedUserId(event.target.value);
                setSecret('');
                setError(null);
              }}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
            >
              {users.length === 0 && <option value="">Usuarios no disponibles</option>}
              {users.map((user) => <option key={user.id} value={user.id}>{user.full_name} (@{user.username})</option>)}
            </select>
            {selectedUser && selectedUser.roles.length > 0 && (
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                {selectedUser.roles.map((role) =>
                  ROLE_LABELS[role.role_code as RoleCode] + (role.station_name ? ` · ${role.station_name}` : '')
                ).join(' / ')}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="login-secret" className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-200">
              <KeyRound className="h-4 w-4 text-slate-400" />
              PIN o contraseña
            </label>

            <input
              id="login-secret"
              type="password"
              autoComplete="current-password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-base text-white focus:border-amber-500 focus:outline-none"
            />

            {/* Touch Keypad */}
            <details className="mt-3 text-sm text-slate-300">
              <summary className="w-fit cursor-pointer">Teclado numérico</summary>
              <div className="mt-3 grid grid-cols-3 gap-2">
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
                  aria-label="Borrar último dígito"
                  onClick={() => setSecret((s) => s.slice(0, -1))}
                  className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950 py-3 text-slate-300 hover:text-white"
                >
                  <Delete className="h-5 w-5" />
                </button>
              </div>
            </details>

            {error && (
              <div role="alert" className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !secret || !selectedUserId}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 font-display text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {loading ? 'Verificando...' : 'Ingresar al Turno'}
          </button>
        </form>
        <details className="px-1 text-xs leading-relaxed text-slate-400">
          <summary className="w-fit cursor-pointer text-slate-300">Consultar PINs de demostración</summary>
          <p className="mt-2">Dueño 1111 · Admin 2222 · Chefs Ejecutivos 3333 / 4444 · Cocineros 5555–5558 · Mozos 6666–6667</p>
        </details>
      </div>
    </div>
  );
};
