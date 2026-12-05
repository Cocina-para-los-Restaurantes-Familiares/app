import React, { useState } from 'react';
import { useKitchen } from '../../context/KitchenContext';
import { DEMO_ORDER } from '../../modules/simulation/demo-seed.fixture';
import { evaluateDishAvailability } from '../../utils/dishAvailability';
import { COURSE_NAMES } from '../../utils/courseNames';
import { AlertTriangle, Minus, Plus, Send } from 'lucide-react';

interface Props {
  onCreated: () => void;
  previewDemoOrder?: boolean;
}

export const NewOrderForm: React.FC<Props> = ({ onCreated, previewDemoOrder = false }) => {
  const { state, mutate, showToast, stationStaffOff } = useKitchen();
  const [tableId, setTableId] = useState<string>(state?.tables[0]?.id ?? 'tbl-1');
  const [dinersCount, setDinersCount] = useState(previewDemoOrder ? DEMO_ORDER.dinersCount : 4);
  const [priorityLevel, setPriorityLevel] = useState(1);
  const [notes, setNotes] = useState('');
  const [cart, setCart] = useState<Record<string, { qty: number; wave: number }>>(() =>
    previewDemoOrder
      ? Object.fromEntries(DEMO_ORDER.items.map((item) => [item.dishId, { qty: item.quantity, wave: item.courseWave }]))
      : {}
  );
  const [submitting, setSubmitting] = useState(false);

  if (!state) return null;

  const updateCart = (dishId: string, defaultWave: number, delta: number) => {
    setCart((prev) => {
      const cur = prev[dishId] ?? { qty: 0, wave: defaultWave };
      const nextQty = Math.max(0, cur.qty + delta);
      if (nextQty === 0) {
        const copy = { ...prev };
        delete copy[dishId];
        return copy;
      }
      return { ...prev, [dishId]: { ...cur, qty: nextQty } };
    });
  };

  const handleCreateOrder = async () => {
    const items = Object.entries(cart).map(([dishId, v]) => ({
      dishId,
      quantity: v.qty,
      courseWave: v.wave,
    }));
    if (items.length === 0) {
      showToast('Agrega al menos un plato a la comanda', 'warn');
      return;
    }

    setSubmitting(true);
    try {
      const res = await mutate({
        url: '/api/orders',
        body: { tableId, dinersCount, priorityLevel, notes, items },
        queueableOffline: true,
        label: `Nuevo pedido ${tableId}`,
      });
      setCart({});
      setNotes('');
      onCreated();
      showToast(
        res.queued
          ? 'Sin red: pedido guardado en cola offline ("Pendiente de envío")'
          : 'Comanda enviada a cocina y planificada con FJSSP',
        res.queued ? 'warn' : 'ok'
      );
    } catch (err) {
      showToast((err as Error).message, 'err');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div>
        <label className="text-xs font-semibold text-slate-300">Mesa</label>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {state.tables.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTableId(t.id)}
              className={`rounded-xl border py-2.5 text-xs font-semibold transition ${
                tableId === t.id
                  ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                  : 'border-slate-800 bg-slate-950 text-slate-300'
              }`}
            >
              <div>{t.label}</div>
              <div className="text-[10px] font-normal text-slate-400">{t.status}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-slate-300">Comensales</label>
          <input
            type="number"
            min={1}
            max={16}
            value={dinersCount}
            onChange={(e) => setDinersCount(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-300">Prioridad</label>
          <select
            value={priorityLevel}
            onChange={(e) => setPriorityLevel(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            <option value={1}>1 - Normal</option>
            <option value={2}>2 - Alta</option>
            <option value={3}>3 - Urgente</option>
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-semibold text-slate-300">Carta Familiar Peruana</label>
        {state.dishes.some((d) => !evaluateDishAvailability(d, state.stations, stationStaffOff).available) && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div>
              Algunos platos están temporalmente bloqueados por estación detenida o sin personal. Platos disponibles:{' '}
              <strong>
                {state.dishes
                  .filter((d) => evaluateDishAvailability(d, state.stations, stationStaffOff).available)
                  .map((d) => d.name)
                  .join(', ') || 'Ninguno'}
              </strong>
            </div>
          </div>
        )}
        {state.dishes.map((d) => {
          const item = cart[d.id];
          const qty = item?.qty ?? 0;
          const wave = item?.wave ?? d.default_course_wave;
          const availability = evaluateDishAvailability(d, state.stations, stationStaffOff);
          return (
            <div
              key={d.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                availability.available
                  ? 'border-slate-800 bg-slate-950/80'
                  : 'border-rose-500/30 bg-rose-950/20 opacity-75'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-white">{d.name}</span>
                  {!availability.available && (
                    <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                      No disponible ({availability.reason})
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400">
                  S/ {d.price_pen.toFixed(2)} • {COURSE_NAMES[wave]}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {qty > 0 && (
                  <select
                    aria-label="Momento del servicio"
                    value={wave}
                    onChange={(e) =>
                      setCart((prev) => ({
                        ...prev,
                        [d.id]: { qty, wave: Number(e.target.value) },
                      }))
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-amber-300"
                  >
                    <option value={1}>{COURSE_NAMES[1]}</option>
                    <option value={2}>{COURSE_NAMES[2]}</option>
                    <option value={3}>{COURSE_NAMES[3]}</option>
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => updateCart(d.id, d.default_course_wave, -1)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 active:bg-slate-700"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center font-mono text-sm font-bold text-white">{qty}</span>
                <button
                  type="button"
                  disabled={!availability.available}
                  onClick={() => updateCart(d.id, d.default_course_wave, 1)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/20 p-2 text-amber-300 active:bg-amber-500 active:text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notas especiales (ej. sin ají, término medio...)"
        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
      />

      <button
        type="button"
        data-demo-target="btn-submit-order"
        disabled={submitting}
        onClick={handleCreateOrder}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3.5 font-display text-sm font-bold text-slate-950 active:bg-amber-400 disabled:opacity-50"
      >
        <Send className="h-4 w-4" />
        {submitting ? 'Enviando...' : 'Enviar Comanda a Cocina'}
      </button>
    </div>
  );
};
