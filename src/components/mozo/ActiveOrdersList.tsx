import React from 'react';
import { Order } from '../../types';
import { useKitchen } from '../../context/KitchenContext';
import { AlertTriangle, CheckCircle2, Utensils } from 'lucide-react';

interface Props {
  activeOrders: Order[];
  readOnly?: boolean;
  onDeliver: (orderId: string) => void;
  onCancelPreStart: (orderId: string) => void;
  onOpenException: (orderId: string) => void;
}

export const ActiveOrdersList: React.FC<Props> = ({
  activeOrders,
  readOnly = false,
  onDeliver,
  onCancelPreStart,
  onOpenException,
}) => {
  const { state } = useKitchen();
  if (!state) return null;

  if (activeOrders.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
        <Utensils className="mx-auto mb-2 h-8 w-8 text-slate-600" />
        No hay comandas activas en salón. Crea una nueva comanda o inicia el Modo Demo.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {activeOrders.map((order, orderIdx) => {
        const totalUnits = order.units.length;
        const readyUnits = order.units.filter((u) => u.status === 'lista').length;
        const pct = totalUnits > 0 ? Math.round((readyUnits / totalUnits) * 100) : 0;
        const isReady = order.status === 'listo_despacho';

        return (
          <div
            key={order.id}
            className={`rounded-2xl border p-4 space-y-3 ${
              isReady ? 'border-emerald-500/60 bg-emerald-500/10' : 'border-slate-800 bg-slate-900/80'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-bold text-white">{order.table_label}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                    {order.status.replace('_', ' ')}
                  </span>
                  {order.priority_level >= 2 && (
                    <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                      P{order.priority_level}
                    </span>
                  )}
                </div>
                {order.notes && <p className="mt-1 text-xs text-slate-400">{order.notes}</p>}
              </div>
              <span className="font-mono text-xs text-slate-400">
                {readyUnits}/{totalUnits} listos
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all ${isReady ? 'bg-emerald-400' : 'bg-amber-400'}`}
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="space-y-1">
              {order.units.map((u) => (
                <div key={u.id} className="flex items-center justify-between text-xs text-slate-300">
                  <span>
                    <span className="font-mono text-[10px] text-slate-500 mr-1.5">O{u.course_wave}</span>
                    {u.dish_name} #{u.unit_index}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      u.status === 'lista'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : u.status === 'en_preparacion'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {u.status}
                  </span>
                </div>
              ))}
            </div>

            {!readOnly && (
              <div className="flex gap-2 pt-1">
                <button
                  data-demo-target={orderIdx === 0 ? 'btn-deliver-order' : undefined}
                  onClick={() => onDeliver(order.id)}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                    isReady
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmar Entrega
                </button>
                <button
                  onClick={() => onOpenException(order.id)}
                  className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs font-medium text-amber-300 hover:border-amber-500/50"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Excepción
                </button>
                {order.status !== 'cancelado' &&
                  state.operations
                    .filter((op) => op.order_id === order.id)
                    .every((op) => op.status === 'pendiente') && (
                    <button
                      onClick={() => onCancelPreStart(order.id)}
                      className="flex items-center justify-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                      title="Cancelar pedido antes de que cocina inicie"
                    >
                      Cancelar
                    </button>
                  )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
