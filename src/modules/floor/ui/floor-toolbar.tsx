import React from 'react';
import { SimSpeed } from '../../../app/providers/sim-clock.context';
import { Pause, Play, RotateCcw } from 'lucide-react';

interface Props {
  viewMode: 'pixel' | 'tecnico';
  onChangeViewMode: (mode: 'pixel' | 'tecnico') => void;
  simMinute: number;
  maxSimTime: number;
  simSpeed: SimSpeed;
  onChangeSpeed: (speed: SimSpeed) => void;
  onResetClock: () => void;
  formattedClock: string;
}

const SPEEDS: SimSpeed[] = [1, 2, 5, 10, 20];

export const FloorToolbar: React.FC<Props> = ({
  viewMode,
  onChangeViewMode,
  simMinute,
  maxSimTime,
  simSpeed,
  onChangeSpeed,
  onResetClock,
  formattedClock,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2">
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => onChangeViewMode('pixel')}
        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
          viewMode === 'pixel'
            ? 'bg-amber-500 text-slate-950'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
        }`}
      >
        Vista 8-bit
      </button>
      <button
        type="button"
        onClick={() => onChangeViewMode('tecnico')}
        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
          viewMode === 'tecnico'
            ? 'bg-amber-500 text-slate-950'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
        }`}
      >
        Plano 2D Técnico
      </button>
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-xs text-slate-300">
        {formattedClock} / {maxSimTime.toFixed(0)}m ({simMinute.toFixed(1)}m)
      </span>
      <button
        type="button"
        onClick={() => onChangeSpeed(simSpeed === 0 ? 5 : 0)}
        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
      >
        {simSpeed === 0 ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
        {simSpeed === 0 ? 'Simular' : 'Pausar'}
      </button>
      {SPEEDS.map((spd) => (
        <button
          key={spd}
          type="button"
          onClick={() => onChangeSpeed(spd)}
          className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
            simSpeed === spd ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-400'
          }`}
        >
          {spd}x
        </button>
      ))}
      <button
        type="button"
        onClick={onResetClock}
        className="rounded-lg bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
        title="Reiniciar reloj"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
    </div>
  </div>
);
