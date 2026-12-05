import React from 'react';
import { useKitchen } from '../../context/KitchenContext';
import { GanttComparison } from '../GanttComparison';
import { BarChart3, DollarSign, TrendingDown } from 'lucide-react';

interface Props {
  totalSalesPen: number;
}

export const AdminRoiPanel: React.FC<Props> = ({ totalSalesPen }) => {
  const { state } = useKitchen();
  if (!state) return null;

  const sched = state.latestSchedule;
  const makespanSavedMin = sched ? Math.max(0, Number((sched.fifoMakespanMin - sched.fjsspMakespanMin).toFixed(1))) : 0;
  const makespanGainPct =
    sched && sched.fifoMakespanMin > 0
      ? (((sched.fifoMakespanMin - sched.fjsspMakespanMin) / sched.fifoMakespanMin) * 100).toFixed(1)
      : '0.0';
  const dispGainPct =
    sched && sched.fifoTableDispersionMin > 0
      ? (((sched.fifoTableDispersionMin - sched.fjsspTableDispersionMin) / sched.fifoTableDispersionMin) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
          <div className="flex items-center justify-between text-xs text-emerald-300">
            <span>Ahorro de Makespan (FJSSP vs FIFO)</span>
            <TrendingDown className="h-4 w-4" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-white">-{makespanGainPct}%</div>
          <p className="mt-1 text-xs text-emerald-200/80">{makespanSavedMin} min menos por tanda de servicio</p>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <div className="flex items-center justify-between text-xs text-amber-300">
            <span>Reducción Dispersión SLACK</span>
            <BarChart3 className="h-4 w-4" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-white">-{dispGainPct}%</div>
          <p className="mt-1 text-xs text-amber-200/80">Platos de cada mesa llegan sincronizados para cada tiempo del servicio</p>
        </div>

        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-5">
          <div className="flex items-center justify-between text-xs text-sky-300">
            <span>Capacidad Adicional Proyectada</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-white">+S/ {(totalSalesPen * 0.18).toFixed(0)}</div>
          <p className="mt-1 text-xs text-sky-200/80">Rotación extra estimada en hora punta (+18%)</p>
        </div>
      </div>
      <GanttComparison />
    </div>
  );
};
