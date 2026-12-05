import React, { useState } from 'react';
import { useKitchen } from '../context/KitchenContext';
import { ActiveOrdersList } from './mozo/ActiveOrdersList';
import { NewOrderForm } from './mozo/NewOrderForm';
import { Clock, Eye } from 'lucide-react';

interface Props {
  readOnly?: boolean;
  initialTab?: 'orders' | 'new';
}

export const MozoView: React.FC<Props> = ({ readOnly = false, initialTab = 'orders' }) => {
  const { state, mutate, showToast, sendWsMessage } = useKitchen();
  const [tab, setTab] = useState(initialTab);
  const [exOrderId, setExOrderId] = useState<string | null>(null);
  const [exType, setExType] = useState<'modificar' | 'cancelar' | 'urgencia'>('urgencia');
  const [exReason, setExReason] = useState('');

  if (!state) return null;

  const activeOrders = state.orders.filter((o) => o.status !== 'entregado');

  const handleDeliver = async (orderId: string) => {
    if (readOnly) return;
    try {
      const res = await mutate({
        url: `/api/orders/${orderId}/deliver`,
        body: {},
        queueableOffline: true,
        label: `Entregar pedido ${orderId}`,
      });
      showToast(res.queued ? 'Entrega encolada offline' : 'Entrega en mesa confirmada', res.queued ? 'warn' : 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const handleCancelPreStart = async (orderId: string) => {
    if (readOnly) return;
    try {
      await mutate({
        url: `/api/orders/${orderId}/cancel`,
        body: { reason: 'Cancelado por mozo antes de iniciar cocina' },
        queueableOffline: false,
        label: `Cancelar pedido ${orderId}`,
      });
      showToast('Pedido cancelado antes de iniciar cocina', 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  const openExceptionModal = (orderId: string) => {
    if (readOnly) return;
    setExOrderId(orderId);
    sendWsMessage({ type: 'ENTITY_LOCK', entityType: 'order', entityId: orderId });
  };

  const closeExceptionModal = () => {
    if (exOrderId) {
      sendWsMessage({ type: 'ENTITY_UNLOCK', entityType: 'order', entityId: exOrderId });
    }
    setExOrderId(null);
  };

  const handleRequestException = async () => {
    if (readOnly || !exOrderId || !exReason.trim()) return;
    try {
      await mutate({
        url: '/api/exceptions',
        body: { orderId: exOrderId, requestType: exType, reason: exReason },
        queueableOffline: false,
        label: 'Solicitar excepción',
      });
      closeExceptionModal();
      setExReason('');
      showToast('Excepción enviada al Chef Ejecutivo', 'ok');
    } catch (err) {
      showToast((err as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-4">
      {readOnly && (
        <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-300">
          <Eye className="h-4 w-4 shrink-0" />
          Modo supervisión (solo lectura): puedes inspeccionar el estado del salón sin enviar comandas.
        </div>
      )}

      {!readOnly && (
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-900 p-1 border border-slate-800">
          <button
            data-demo-target="mozo-tab-orders"
            onClick={() => setTab('orders')}
            className={`rounded-lg py-2.5 text-xs font-semibold transition ${
              tab === 'orders' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Mesas & Progreso ({activeOrders.length})
          </button>
          <button
            data-demo-target="btn-new-order"
            onClick={() => setTab('new')}
            className={`rounded-lg py-2.5 text-xs font-semibold transition ${
              tab === 'new' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            + Nueva Comanda
          </button>
        </div>
      )}

      {!readOnly && tab === 'new' ? (
        <NewOrderForm onCreated={() => setTab('orders')} previewDemoOrder={initialTab === 'new'} />
      ) : (
        <ActiveOrdersList
          activeOrders={activeOrders}
          readOnly={readOnly}
          onDeliver={handleDeliver}
          onCancelPreStart={handleCancelPreStart}
          onOpenException={openExceptionModal}
        />
      )}

      {!readOnly && exOrderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" />
              Solicitar Excepción al Chef Ejecutivo
            </h3>
            <select
              value={exType}
              onChange={(e) => setExType(e.target.value as 'modificar' | 'cancelar' | 'urgencia')}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="urgencia">Urgencia / Priorizar mesa</option>
              <option value="modificar">Modificar plato</option>
              <option value="cancelar">Cancelar pedido</option>
            </select>
            <textarea
              value={exReason}
              onChange={(e) => setExReason(e.target.value)}
              placeholder="Motivo obligatorio para el Chef Ejecutivo..."
              rows={3}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <div className="flex gap-2">
              <button
                onClick={closeExceptionModal}
                className="flex-1 rounded-xl border border-slate-700 py-2.5 text-xs font-semibold text-slate-300"
              >
                Cancelar
              </button>
              <button
                onClick={handleRequestException}
                disabled={!exReason.trim()}
                className="flex-1 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-50"
              >
                Enviar Solicitud
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
