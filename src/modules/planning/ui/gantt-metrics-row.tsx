import React from 'react';
import { ScheduleSnapshot } from '../../../types';

interface Props {
  schedule: ScheduleSnapshot;
}

export const GanttMetricsRow: React.FC<Props> = ({ schedule }) => {
  const makespanSaved = Number((schedule.fifoMakespanMin - schedule.fjsspMakespanMin).toFixed(2));
  const dispersionSaved = Number(
    (schedule.fifoTableDispersionMin - schedule.fjsspTableDispersionMin).toFixed(2)
  );

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
        <div className="text-[11px] text-slate-400">Makespan FJSSP</div>
        <div className="font-mono text-lg font-bold text-emerald-400">
          {schedule.fjsspMakespanMin} min
        </div>
        <div className="text-[11px] text-slate-500">vs FIFO: {schedule.fifoMakespanMin} min</div>
      </div>
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
        <div className="text-[11px] text-slate-400">Ahorro Makespan</div>
        <div className="font-mono text-lg font-bold text-amber-400">
          {makespanSaved >= 0 ? `-${makespanSaved}` : `+${Math.abs(makespanSaved)}`} min
        </div>
        <div className="text-[11px] text-slate-500">Cómputo: {schedule.computeTimeMs} ms</div>
      </div>
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
        <div className="text-[11px] text-slate-400">Dispersión Mesa FJSSP</div>
        <div className="font-mono text-lg font-bold text-sky-400">
          {schedule.fjsspTableDispersionMin} min
        </div>
        <div className="text-[11px] text-slate-500">
          vs FIFO: {schedule.fifoTableDispersionMin} min
        </div>
      </div>
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
        <div className="text-[11px] text-slate-400">Mejora Sincronía</div>
        <div className="font-mono text-lg font-bold text-emerald-300">
          {dispersionSaved >= 0 ? `-${dispersionSaved}` : `+${Math.abs(dispersionSaved)}`} min
        </div>
        <div className="text-[11px] text-slate-500">
          {schedule.budgetExhausted ? 'Presupuesto agotado' : 'Óptimo en presupuesto'}
        </div>
      </div>
    </div>
  );
};
