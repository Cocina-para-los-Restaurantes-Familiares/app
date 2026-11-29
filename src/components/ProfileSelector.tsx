import React from 'react';
import { ROLE_LABELS, RoleCode, Station, UserRoleInfo } from '../types';
import { ChefHat, ClipboardList, Crown, Flame, Settings, UtensilsCrossed } from 'lucide-react';

interface Props {
  userName: string;
  roles: UserRoleInfo[];
  stations: Station[];
  onSelect: (roleCode: RoleCode, stationId: string | null) => void;
}

const ROLE_META: Record<RoleCode, { desc: string; color: string; icon: React.ReactNode }> = {
  dueno: {
    desc: 'Reportes ejecutivos, personal y autorización de administradores',
    color: 'from-amber-500/20 to-amber-600/5 border-amber-500/40 text-amber-300',
    icon: <Crown className="h-8 w-8" />,
  },
  admin_local: {
    desc: 'Gestión operativa, catálogo, conflictos y métricas',
    color: 'from-sky-500/20 to-sky-600/5 border-sky-500/40 text-sky-300',
    icon: <Settings className="h-8 w-8" />,
  },
  chef_ejecutivo: {
    desc: 'Carta, recetas, precedencias y supervisión global de despacho',
    color: 'from-purple-500/20 to-purple-600/5 border-purple-500/40 text-purple-300',
    icon: <ChefHat className="h-8 w-8" />,
  },
  jefe_cocina: {
    desc: 'Coordinación en terreno, prioridades, estaciones y Gantt FJSSP',
    color: 'from-emerald-500/20 to-emerald-600/5 border-emerald-500/40 text-emerald-300',
    icon: <Flame className="h-8 w-8" />,
  },
  cocinero: {
    desc: 'Cola filtrada por estación, lotes y confirmación en 1 toque',
    color: 'from-orange-500/20 to-orange-600/5 border-orange-500/40 text-orange-300',
    icon: <UtensilsCrossed className="h-8 w-8" />,
  },
  mozo: {
    desc: 'Toma de comandas por oleadas, seguimiento y entrega en mesa',
    color: 'from-rose-500/20 to-rose-600/5 border-rose-500/40 text-rose-300',
    icon: <ClipboardList className="h-8 w-8" />,
  },
};

export const ProfileSelector: React.FC<Props> = ({ userName, roles, stations, onSelect }) => {
  const rememberedStation = localStorage.getItem('cf_last_station');

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-12 text-slate-100 flex flex-col items-center justify-center">
      <div className="w-full max-w-3xl text-center">
        <p className="text-xs font-medium uppercase tracking-widest text-amber-400">
          Selector de Perfil Activo
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-white">
          ¿Quién está operando ahora, {userName.split(' ')[0]}?
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Elige el cargo y estación con el que operarás en este dispositivo.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {roles.map((r) => {
            const meta = ROLE_META[r.role_code];
            const defaultSt =
              r.role_code === 'cocinero'
                ? r.assigned_station_id ?? rememberedStation ?? stations[0]?.id ?? null
                : null;
            const stName =
              r.station_name ?? stations.find((s) => s.id === defaultSt)?.name ?? null;

            return (
              <button
                key={r.role_code}
                onClick={() => onSelect(r.role_code, defaultSt)}
                className={`group flex flex-col items-center rounded-2xl border bg-gradient-to-b p-6 text-center transition hover:-translate-y-1 hover:shadow-xl ${meta.color}`}
              >
                <div className="mb-3 rounded-2xl bg-slate-950/60 p-4 transition group-hover:scale-110">
                  {meta.icon}
                </div>
                <span className="font-display text-lg font-bold text-white">
                  {ROLE_LABELS[r.role_code]}
                </span>
                {stName && (
                  <span className="mt-1 rounded-full bg-slate-950/70 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                    Estación: {stName}
                  </span>
                )}
                <p className="mt-2 text-xs text-slate-300/80">{meta.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
