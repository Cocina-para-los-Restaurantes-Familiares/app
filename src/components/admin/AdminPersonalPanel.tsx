import React, { useState } from 'react';
import { useKitchen } from '../../context/KitchenContext';
import { ROLE_LABELS, RoleCode } from '../../types';
import { UserPlus } from 'lucide-react';

interface Props {
  isDueno: boolean;
  hideList?: boolean;
}

export const AdminPersonalPanel: React.FC<Props> = ({ isDueno, hideList = false }) => {
  const { state, mutate, showToast } = useKitchen();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [roleCode, setRoleCode] = useState<RoleCode>('cocinero');
  const [stationId, setStationId] = useState<string>(state?.stations[0]?.id ?? '');

  if (!state) return null;

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !username || !pin) return;
    try {
      await mutate({
        url: '/api/admin/users',
        body: {
          fullName,
          username,
          pin,
          roles: [{ roleCode, stationId: roleCode === 'cocinero' ? stationId : null }],
        },
        queueableOffline: false,
        label: 'Alta de personal',
      });
      setFullName('');
      setUsername('');
      setPin('');
      showToast(`Personal "${fullName}" dado de alta`, 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
      <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
        <UserPlus className="h-4 w-4 text-amber-400" />
        Alta de Personal y Multicargo
        {!isDueno && (
          <span className="text-[10px] font-normal text-slate-400">(Solo Dueño otorga Administrador)</span>
        )}
      </h3>
      <form onSubmit={handleCreateUser} className="space-y-3">
        <input
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Nombre completo"
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="usuario.login"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN (4 dígitos)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={roleCode}
            onChange={(e) => setRoleCode(e.target.value as RoleCode)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            <option value="mozo">Mozo</option>
            <option value="cocinero">Cocinero</option>
            <option value="jefe_cocina">Jefe de Cocina</option>
            <option value="chef_ejecutivo">Chef Ejecutivo</option>
            {isDueno && <option value="admin_local">Administrador</option>}
          </select>
          {roleCode === 'cocinero' && (
            <select
              value={stationId}
              onChange={(e) => setStationId(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {state.stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <button
          type="submit"
          className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          Crear Usuario
        </button>
      </form>

      {!hideList && (
        <div className="space-y-1.5 max-h-60 overflow-y-auto pt-2 border-t border-slate-800">
          {state.users.map((u) => (
            <div key={u.id} className="flex items-center justify-between text-xs py-1">
              <span className="text-slate-200 font-medium">{u.full_name}</span>
              <span className="text-[11px] text-slate-400">
                {u.roles.map((r) => ROLE_LABELS[r.role_code]).join(', ')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
