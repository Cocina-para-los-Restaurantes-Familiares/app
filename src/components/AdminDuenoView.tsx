import React, { useEffect, useState } from 'react';
import { COURSE_NAMES } from '../utils/courseNames';
import { useKitchen } from '../context/KitchenContext';
import { computeAdminSalesMetrics } from '../modules/admin/admin-metrics.util';
import { RBAC_MATRIX } from '../modules/admin/rbac-matrix.config';
import { DuenoAuditoriaTab } from '../modules/admin/ui/dueno-auditoria-tab';
import { ROLE_LABELS, RoleCode } from '../types';
import { AdminPersonalPanel } from './admin/AdminPersonalPanel';
import { AdminRoiPanel } from './admin/AdminRoiPanel';
import { FloorPlan } from './FloorPlan';
import { GanttComparison } from './GanttComparison';
import { StationControlStrip } from './StationControlStrip';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Crown,
  DollarSign,
  PlusCircle,
  Power,
  ShieldCheck,
  Users,
  Utensils,
} from 'lucide-react';

interface Props {
  activeRole: RoleCode;
  demoTab?: string | null;
}

type DuenoTab = 'resumen' | 'cocina' | 'mesas' | 'roi' | 'equipo' | 'auditoria' | 'gantt';
type AdminTab = 'operacion' | 'carta' | 'personal' | 'reportes';
type KpiKey = 'comandas' | 'facturacion' | 'rotacion' | 'fm';
type EquipoSubTab = 'alta' | 'directorio' | 'matriz';

export const AdminDuenoView: React.FC<Props> = ({ activeRole, demoTab }) => {
  const { state, mutate, showToast } = useKitchen();
  const isDueno = activeRole === 'dueno';
  const [duenoTab, setDuenoTab] = useState<DuenoTab>('resumen');
  const [adminTab, setAdminTab] = useState<AdminTab>('operacion');
  const [selectedKpi, setSelectedKpi] = useState<KpiKey | null>(null);
  const [equipoSubTab, setEquipoSubTab] = useState<EquipoSubTab>('alta');

  useEffect(() => {
    if (!demoTab) return;
    if (isDueno && ['resumen', 'cocina', 'mesas', 'roi', 'equipo', 'auditoria', 'gantt'].includes(demoTab)) {
      setDuenoTab(demoTab as DuenoTab);
    } else if (!isDueno && ['operacion', 'carta', 'personal', 'reportes'].includes(demoTab)) {
      setAdminTab(demoTab as AdminTab);
    }
  }, [demoTab, isDueno]);

  if (!state) return null;

  const {
    totalOrders,
    deliveredOrders,
    occupiedTables,
    confirmedSalesPen,
    inTransitSalesPen,
    totalSalesPen,
  } = computeAdminSalesMetrics(state);
  const activeOrders = state.orders.filter((o) => o.status !== 'entregado' && o.status !== 'cancelado');
  const dishMap = new Map(state.dishes.map((d) => [d.id, d]));
  const pendingConflicts = state.conflicts.filter((c) => c.status === 'pendiente');

  const handleToggleStation = async (stId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'operativa' ? 'fuera_servicio' : 'operativa';
    try {
      await mutate({
        url: `/api/stations/${stId}/status`,
        body: {
          status: nextStatus,
          reason: nextStatus === 'fuera_servicio' ? 'Contingencia desde Administración' : undefined,
          expectedKitchenVersion: state.kitchenVersion,
        },
        queueableOffline: false,
        label: 'Estado estación',
      });
      showToast(`Estación actualizada a ${nextStatus}`, 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const handleResolveConflict = async (id: string, status: 'resuelto' | 'descartado') => {
    try {
      await mutate({
        url: `/api/conflicts/${id}/resolve`,
        body: { status },
        queueableOffline: false,
        label: 'Resolver conflicto',
      });
      showToast(`Conflicto ${status}`, 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  if (isDueno) {
    const duenoTabs: { id: DuenoTab; label: string }[] = [
      { id: 'resumen', label: 'Resumen' },
      { id: 'cocina', label: 'Cocina' },
      { id: 'mesas', label: 'Mesas' },
      { id: 'gantt', label: 'Planificación' },
      { id: 'roi', label: 'Rendimiento' },
      { id: 'equipo', label: 'Equipo' },
      { id: 'auditoria', label: 'Auditoría' },
    ];

    return (
      <div className="space-y-5">
        <nav aria-label="Panel del dueño" className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-800">
          {duenoTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={duenoTab === t.id ? 'page' : undefined}
              data-demo-target={`dueno-tab-${t.id}`}
              onClick={() => setDuenoTab(t.id)}
              className={`border-b-2 px-3 py-2.5 text-sm font-medium transition ${
                duenoTab === t.id ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {duenoTab === 'resumen' && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-semibold text-white">Resumen del turno</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => setSelectedKpi((k) => (k === 'comandas' ? null : 'comandas'))}
                className={`text-left rounded-2xl border p-4 transition ${
                  selectedKpi === 'comandas'
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-slate-800 bg-slate-900/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Comandas del Turno</span>
                  <Activity className="h-4 w-4 text-amber-400" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-white">{totalOrders}</div>
                <div className="text-xs text-slate-400">{deliveredOrders} entregadas</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedKpi((k) => (k === 'facturacion' ? null : 'facturacion'))}
                className={`text-left rounded-2xl border p-4 transition ${
                  selectedKpi === 'facturacion'
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-900/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Facturación Confirmada</span>
                  <DollarSign className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-emerald-400">
                  S/ {confirmedSalesPen.toFixed(2)}
                </div>
                <div className="text-xs text-slate-400">
                  + S/ {inTransitSalesPen.toFixed(2)} en cocina/salón
                </div>
              </button>

              <button
                type="button"
                onClick={() => { setSelectedKpi('rotacion'); setDuenoTab('mesas'); }}
                className={`text-left rounded-2xl border p-4 transition ${
                  selectedKpi === 'rotacion'
                    ? 'border-sky-500 bg-sky-500/10'
                    : 'border-slate-800 bg-slate-900/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Rotación de Mesas</span>
                  <Utensils className="h-4 w-4 text-sky-400" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-sky-300">
                  {occupiedTables}/{state.tables.length}
                </div>
                <div className="text-xs text-slate-400">Ver estado del salón</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedKpi((k) => (k === 'fm' ? null : 'fm'))}
                className={`text-left rounded-2xl border p-4 transition ${
                  selectedKpi === 'fm'
                    ? 'border-purple-500 bg-purple-500/10'
                    : 'border-slate-800 bg-slate-900/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Precisión FM 2.º Orden</span>
                  <Crown className="h-4 w-4 text-purple-400" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-purple-300">
                  R² {state.fmModel?.r2 ?? '—'}
                </div>
                <div className="text-xs text-slate-400">MAE {state.fmModel?.maeMin ?? '—'} min</div>
              </button>
            </div>

            {selectedKpi === 'comandas' && (
              <div className="rounded-2xl border border-amber-500/40 bg-slate-900/90 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-xs font-bold text-amber-300 uppercase">
                    Desglose en Vivo de Comandas del Turno
                  </h4>
                  <button
                    type="button"
                    onClick={async () => {
                      const freeTbl = state.tables.find((t) => t.status === 'libre') ?? state.tables[0];
                      const dish = state.dishes.find((d) => d.is_active === 1) ?? state.dishes[0];
                      if (!freeTbl || !dish) return;
                      await mutate({
                        url: '/api/orders',
                        body: {
                          tableId: freeTbl.id,
                          dinersCount: 4,
                          priorityLevel: 2,
                          notes: 'Comanda simulada desde Resumen Ejecutivo',
                          items: [{ dishId: dish.id, quantity: 1, courseWave: dish.default_course_wave }],
                        },
                        queueableOffline: false,
                        label: 'Simular comanda',
                      });
                      showToast(`Nueva comanda agregada a ${freeTbl.label}`, 'ok');
                    }}
                    className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <PlusCircle className="h-3.5 w-3.5" /> + Simular Nueva Comanda
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-slate-400">Pendientes</div>
                    <div className="font-mono text-lg font-bold text-slate-200">
                      {state.orders.filter((o) => o.status === 'pendiente').length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-amber-300">En preparación</div>
                    <div className="font-mono text-lg font-bold text-amber-300">
                      {state.orders.filter((o) => o.status === 'en_preparacion' || o.status === 'parcialmente_listo').length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-sky-300">Listas en pase</div>
                    <div className="font-mono text-lg font-bold text-sky-300">
                      {state.orders.filter((o) => o.status === 'listo_despacho').length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-emerald-300">Entregadas</div>
                    <div className="font-mono text-lg font-bold text-emerald-400">{deliveredOrders}</div>
                  </div>
                </div>
              </div>
            )}

            {selectedKpi === 'facturacion' && (
              <div className="rounded-2xl border border-emerald-500/40 bg-slate-900/90 p-4 space-y-2 text-xs">
                <h4 className="font-display text-xs font-bold text-emerald-300 uppercase">
                  Desglose Financiero por Categoría
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {['Entradas', 'Fondos', 'Postres'].map((cat) => {
                    const catConfirmed = state.orders
                      .filter((o) => o.status === 'entregado')
                      .reduce(
                        (s, o) =>
                          s +
                          o.units
                            .filter((u) => dishMap.get(u.dish_id)?.category === cat)
                            .reduce((us, u) => us + (dishMap.get(u.dish_id)?.price_pen ?? 0), 0),
                        0
                      );
                    const catTransit = state.orders
                      .filter((o) => o.status !== 'entregado' && o.status !== 'cancelado')
                      .reduce(
                        (s, o) =>
                          s +
                          o.units
                            .filter((u) => dishMap.get(u.dish_id)?.category === cat)
                            .reduce((us, u) => us + (dishMap.get(u.dish_id)?.price_pen ?? 0), 0),
                        0
                      );
                    return (
                      <div key={cat} className="rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                        <div className="font-semibold text-white">{cat}</div>
                        <div className="font-mono text-emerald-400 font-bold">S/ {catConfirmed.toFixed(2)}</div>
                        <div className="text-[11px] text-slate-400">+ S/ {catTransit.toFixed(2)} en tránsito</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedKpi === 'fm' && (
              <div className="rounded-2xl border border-purple-500/40 bg-slate-900/90 p-4 text-xs text-slate-300">
                Modelo <strong className="text-purple-300">{state.fmModel?.modelVersion ?? 'fm-v1'}</strong> entrenado con{' '}
                <strong>{state.fmModel?.trainingRowsCount ?? 0}</strong> registros • MAPE{' '}
                <strong>{state.fmModel?.mapePct ?? '—'}%</strong> • R² <strong>{state.fmModel?.r2 ?? '—'}</strong>.
              </div>
            )}

          </div>
        )}
        {duenoTab === 'mesas' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="mb-4 font-display text-lg font-semibold text-white">Estado del salón</h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {state.tables.map((t) => {
                const isHighlighted =
                  selectedKpi === 'rotacion' && (t.status === 'ocupada' || t.status === 'por_entregar');
                return (
                  <div
                    key={t.id}
                    className={`rounded-xl border p-3 transition ${
                      isHighlighted
                        ? 'border-sky-400 bg-sky-500/15 ring-2 ring-sky-400/50'
                        : 'border-slate-800 bg-slate-950/70'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-white">{t.label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          t.status === 'por_entregar'
                            ? 'bg-rose-500/20 text-rose-300'
                            : t.status === 'ocupada'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">Capacidad: {t.seats} pers.</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {duenoTab === 'cocina' && (
          <div className="space-y-4">
            <FloorPlan />
            <details className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <summary className="w-fit cursor-pointer text-sm font-semibold text-slate-200">Control de estaciones y personal</summary>
              <div className="mt-3"><StationControlStrip compact /></div>
            </details>
          </div>
        )}

        {duenoTab === 'roi' && <AdminRoiPanel totalSalesPen={totalSalesPen} />}

        {duenoTab === 'equipo' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'alta', label: 'A. Alta de Nuevo Personal' },
                  { id: 'directorio', label: `B. Directorio Activo (${state.users.length})` },
                  { id: 'matriz', label: 'C. Matriz de Permisos (RBAC)' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setEquipoSubTab(sub.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    equipoSubTab === sub.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {equipoSubTab === 'alta' && (
              <div className="max-w-xl">
                <AdminPersonalPanel isDueno hideList />
              </div>
            )}

            {equipoSubTab === 'directorio' && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                    <Users className="h-4 w-4 text-sky-400" />
                    Directorio Activo y Asignación Multicargo
                  </h3>
                  <span className="text-[11px] text-slate-400">{state.users.length} colaboradores</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {state.users.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{u.full_name}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          @{u.username} • {u.is_active ? 'Activo' : 'Inactivo'}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1 justify-end">
                        {u.roles.map((r, idx) => (
                          <span
                            key={idx}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              r.role_code === 'dueno' || r.role_code === 'admin_local'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {ROLE_LABELS[r.role_code]}
                            {r.station_name ? ` (${r.station_name})` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {equipoSubTab === 'matriz' && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  Matriz de Permisos por Rol (RBAC)
                </h3>
                <p className="text-xs text-slate-400">
                  Comparativa explícita de capacidades. Solo el Dueño puede otorgar o revocar credenciales de Administrador.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3">Capacidad / Acción</th>
                        {(['dueno', 'admin_local', 'chef_ejecutivo', 'cocinero', 'mozo'] as RoleCode[]).map(
                          (rc) => (
                            <th key={rc} className="py-2 px-2 text-center font-semibold">
                              {ROLE_LABELS[rc]}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {RBAC_MATRIX.map((row) => (
                        <tr key={row.capability} className="border-b border-slate-800/60">
                          <td className="py-2.5 pr-3 text-slate-200">
                            {row.capability}
                            {row.duenoOnly && (
                              <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                Exclusivo Dueño
                              </span>
                            )}
                          </td>
                          {(['dueno', 'admin_local', 'chef_ejecutivo', 'cocinero', 'mozo'] as RoleCode[]).map(
                            (rc) => (
                              <td key={rc} className="py-2.5 px-2 text-center">
                                {row.roles[rc] ? (
                                  <span className="text-emerald-400 font-bold">✓</span>
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                              </td>
                            )
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {duenoTab === 'auditoria' && <DuenoAuditoriaTab auditLogs={state.auditLogs} />}

        {duenoTab === 'gantt' && <GanttComparison />}
      </div>
    );
  }

  const adminTabs: { id: AdminTab; label: string }[] = [
    { id: 'operacion', label: '1. Operación & Turno' },
    { id: 'carta', label: '2. Carta & Estaciones' },
    { id: 'personal', label: `3. Personal & Conflictos${pendingConflicts.length > 0 ? ` (${pendingConflicts.length})` : ''}` },
    { id: 'reportes', label: '4. Reportes & Gantt' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        {adminTabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setAdminTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              adminTab === t.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {adminTab === 'operacion' && (
        <div data-demo-target="admin-operacion" className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="text-xs text-slate-400">Pedidos Activos en Cocina</div>
              <div className="mt-2 font-mono text-2xl font-bold text-amber-400">{activeOrders.length}</div>
              <div className="text-xs text-slate-500">{deliveredOrders} entregados hoy</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="text-xs text-slate-400">Mesas Ocupadas</div>
              <div className="mt-2 font-mono text-2xl font-bold text-white">
                {occupiedTables}/{state.tables.length}
              </div>
              <div className="text-xs text-slate-500">Salón en servicio</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="text-xs text-slate-400">Cuello de Botella Actual</div>
              <div className="mt-2 font-display text-lg font-bold text-rose-300">
                {state.stations
                  .map((s) => ({
                    name: s.name,
                    load: state.operations.filter((op) => op.assigned_station_id === s.id && op.status !== 'completada').length,
                  }))
                  .sort((a, b) => b.load - a.load)[0]?.name ?? '—'}
              </div>
              <div className="text-xs text-slate-500">Mayor carga acumulada</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <h3 className="font-display text-sm font-bold text-white">Pedidos en Curso</h3>
            {activeOrders.length === 0 ? (
              <p className="text-xs text-slate-500">No hay pedidos activos en este momento.</p>
            ) : (
              activeOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold text-white">{o.table_label}</span>
                    <span className="ml-2 text-slate-400">Mozo: {o.waiter_name} • {o.units.length} platos</span>
                  </div>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300">{o.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {adminTab === 'carta' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">Estaciones y Capacidad Paralela</h3>
            <div className="space-y-2">
              {state.stations.map((st) => {
                const isDown = st.status === 'fuera_servicio';
                return (
                  <div
                    key={st.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{st.name}</div>
                      <div className="text-[11px] text-slate-400">
                        Capacidad: {st.parallel_capacity} paralelos •{' '}
                        <span className={isDown ? 'text-rose-400' : 'text-emerald-400'}>{st.status}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleToggleStation(st.id, st.status)}
                      className={`rounded-lg p-2 text-xs font-semibold ${
                        isDown ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-rose-300 hover:bg-rose-500/20'
                      }`}
                    >
                      <Power className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">Carta Activa ({state.dishes.length} platos)</h3>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {state.dishes.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">{d.name}</div>
                    <div className="text-[11px] text-slate-400">{d.category} • {COURSE_NAMES[d.default_course_wave]}</div>
                  </div>
                  <span className="font-mono font-bold text-emerald-400">S/ {d.price_pen.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {adminTab === 'personal' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <AdminPersonalPanel isDueno={false} />
          </div>
          <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              Conflictos de Sincronización ({pendingConflicts.length} pendientes)
            </h3>
            {state.conflicts.length === 0 ? (
              <p className="text-xs text-slate-500">Sin conflictos registrados en el turno.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {state.conflicts.map((c) => (
                  <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{c.attempted_action}</span>
                      <span className="text-[11px] text-slate-400">{c.status}</span>
                    </div>
                    <p className="text-slate-300">{c.conflict_reason}</p>
                    {c.status === 'pendiente' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => handleResolveConflict(c.id, 'resuelto')}
                          className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Resolver
                        </button>
                        <button
                          onClick={() => handleResolveConflict(c.id, 'descartado')}
                          className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300"
                        >
                          Descartar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {adminTab === 'reportes' && <GanttComparison />}
    </div>
  );
};
