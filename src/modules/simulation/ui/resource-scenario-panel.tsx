import { useMemo, useState } from 'react';
import type { KitchenState } from '../../../types';
import { createResourceScenario, runResourceScenario } from '../resource-scenario';

const fieldClass = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100';
const buttonClass = 'rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700';

function CountSelect({ label, value, max, onChange }: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <select aria-label={label} className={fieldClass} value={value} onChange={(event) => onChange(Number(event.target.value))}>
      {Array.from({ length: Math.max(max, value) + 1 }, (_, count) => (
        <option key={count} value={count}>{count}</option>
      ))}
    </select>
  );
}

const formatNumber = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

function minutes(value: number | null) {
  return value === null ? '—' : `${formatNumber.format(value)} min`;
}

export function ResourceScenarioPanel({ state }: { state: KitchenState }) {
  const [catalog] = useState(() => ({
    stations: state.stations,
    tables: state.tables,
    dishes: state.dishes.filter((dish) => dish.is_active && dish.recipeSteps.length > 0),
  }));
  const { stations, tables, dishes } = catalog;
  const [dishId, setDishId] = useState(() =>
    (dishes.find((dish) => dish.recipeSteps.some((step) => step.primary_station_id === 'st-parrilla')) ?? dishes[0])?.id ?? '',
  );
  const [tripMinutes, setTripMinutes] = useState(2);
  const [base, setBase] = useState(() => createResourceScenario(stations, tables));
  const [scenario, setScenario] = useState(base);
  const dish = dishes.find((item) => item.id === dishId);
  const reference = useMemo(
    () => dish && runResourceScenario(base, stations, tables, dish, tripMinutes),
    [base, stations, tables, dish, tripMinutes],
  );
  const result = useMemo(
    () => dish && runResourceScenario(scenario, stations, tables, dish, tripMinutes),
    [scenario, stations, tables, dish, tripMinutes],
  );

  if (!reference || !result) {
    return <p className="text-sm text-slate-300">Se necesita un plato activo con pasos de receta para simular.</p>;
  }

  const metrics = [
    {
      name: 'Fin de cocina',
      before: reference.readyCount > 0 && reference.readyCount === reference.orderCount ? reference.kitchenMinutes : null,
      after: result.readyCount > 0 && result.readyCount === result.orderCount ? result.kitchenMinutes : null,
    },
    {
      name: 'Última entrega en mesa',
      before: reference.deliveredCount === reference.orderCount ? reference.lastDelivery : null,
      after: result.deliveredCount === result.orderCount ? result.lastDelivery : null,
    },
    {
      name: 'Espera media en el pase',
      before: reference.deliveredCount === reference.orderCount ? reference.averagePassWait : null,
      after: result.deliveredCount === result.orderCount ? result.averagePassWait : null,
    },
  ];

  return (
    <div className="space-y-4 text-sm text-slate-200">
      <p className="text-xs text-slate-400">
        Simulación independiente. Cada pedido contiene una porción del plato elegido y entra al minuto cero.
        La base inicial usa un cocinero por puesto operativo, dos mozos y un pedido por mesa.
        Cada mozo lleva un pedido por viaje.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs">
          Plato de prueba
          <select className={fieldClass + ' max-w-full'} value={dishId} onChange={(event) => setDishId(event.target.value)}>
            {dishes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs">
          Viaje ida y vuelta (min)
          <select className={fieldClass} value={tripMinutes} onChange={(event) => setTripMinutes(Number(event.target.value))}>
            {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <div className="grid gap-1 text-xs">
          <span>Mozos · base {base.waiters}</span>
          <CountSelect label="Mozos" value={scenario.waiters} max={8} onChange={(waiters) => setScenario((prev) => ({ ...prev, waiters }))} />
        </div>
        <button type="button" className={buttonClass} onClick={() => setBase(scenario)}>Usar escenario como base</button>
        <button type="button" className={buttonClass} onClick={() => setScenario(base)}>Volver a la base</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="pb-2 text-left font-semibold text-white">Puestos y personal de cocina</caption>
            <thead className="text-slate-400"><tr><th>Estación</th><th>Puestos</th><th>Cocineros</th><th>Operativos</th></tr></thead>
            <tbody>
              {stations.map((station) => {
                const capacity = scenario.stations[station.id];
                const initial = base.stations[station.id];
                if (!capacity || !initial) return null;
                const update = (field: 'slots' | 'cooks', value: number) => {
                  setScenario((prev) => ({ ...prev, stations: { ...prev.stations, [station.id]: { ...capacity, [field]: value } } }));
                };
                return (
                  <tr key={station.id} className="border-t border-slate-800">
                    <th scope="row" className="py-2 pr-2 font-medium">{station.name}</th>
                    <td><CountSelect label={`Puestos de ${station.name}`} value={capacity.slots} max={8} onChange={(value) => update('slots', value)} /></td>
                    <td><CountSelect label={`Cocineros de ${station.name}`} value={capacity.cooks} max={8} onChange={(value) => update('cooks', value)} /></td>
                    <td>{Math.min(capacity.slots, capacity.cooks)} <span className="text-slate-400">/ base {Math.min(initial.slots, initial.cooks)}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="pb-2 text-left font-semibold text-white">Pedidos por mesa y última entrega</caption>
            <thead className="text-slate-400"><tr><th>Mesa</th><th>Pedidos</th><th>Base</th><th>Escenario</th></tr></thead>
            <tbody>
              {tables.map((table) => (
                <tr key={table.id} className="border-t border-slate-800">
                  <th scope="row" className="py-1 pr-2 font-medium">{table.label}</th>
                  <td>
                    <CountSelect label={`Pedidos en ${table.label}`} value={scenario.ordersByTable[table.id] ?? 0} max={4} onChange={(value) => {
                      setScenario((prev) => ({ ...prev, ordersByTable: { ...prev.ordersByTable, [table.id]: value } }));
                    }} />
                    <span className="ml-1 text-slate-400">/ {base.ordersByTable[table.id] ?? 0}</span>
                  </td>
                  <td>{minutes(reference.deliveryByTable.get(table.id) ?? null)}</td>
                  <td>{minutes(result.deliveryByTable.get(table.id) ?? null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/70 p-3">
        <table className="w-full text-left text-xs">
          <caption className="pb-2 text-left font-semibold text-white">Comparación de tiempos estimados</caption>
          <thead className="text-slate-400"><tr><th>Indicador</th><th>Base</th><th>Escenario</th><th>Cambio</th></tr></thead>
          <tbody>
            {metrics.map(({ name, before, after }) => {
              const delta = before !== null && after !== null ? Number((after - before).toFixed(2)) : null;
              return (
                <tr key={name} className="border-t border-slate-800">
                  <th scope="row" className="py-2 font-medium">{name}</th>
                  <td>{minutes(before)}</td>
                  <td>{minutes(after)}</td>
                  <td className={delta !== null && delta < 0 ? 'text-emerald-300' : delta !== null && delta > 0 ? 'text-amber-300' : 'text-slate-300'}>
                    {delta !== null && delta > 0 ? '+' : ''}{minutes(delta)}
                  </td>
                </tr>
              );
            })}
            <tr className="border-t border-slate-800">
              <th scope="row" className="py-2 font-medium">Pedidos preparados</th>
              <td>{reference.readyCount}/{reference.orderCount}</td>
              <td>{result.readyCount}/{result.orderCount}</td>
              <td />
            </tr>
            <tr className="border-t border-slate-800">
              <th scope="row" className="py-2 font-medium">Pedidos entregados</th>
              <td>{reference.deliveredCount}/{reference.orderCount}</td>
              <td>{result.deliveredCount}/{result.orderCount}</td>
              <td />
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-400">Los tiempos totales requieren completar todos los pedidos de cada caso. Mantén el mismo número de pedidos para aislar el efecto del personal o los equipos.</p>
        {(!reference.planValid || !result.planValid) && <p className="mt-2 text-xs text-amber-300">El planificador no encontró un plan válido para una de las configuraciones.</p>}
        {(reference.usedFifoFallback || result.usedFifoFallback) && <p className="mt-2 text-xs text-amber-300">El planificador usó FIFO como respaldo en una de las configuraciones.</p>}
      </div>
    </div>
  );
}
