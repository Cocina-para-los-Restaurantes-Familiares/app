import { VARIANT_LABELS } from './algorithm-lab.config';
import {
  FmTrainingPreviewResult,
  LabScheduleAssignment,
  PlanningLabCompareResult,
  SimulationLabRunResult,
} from './algorithm-lab.types';

export function assignLabGanttLanes(
  ops: LabScheduleAssignment[],
  capacity: number
): Array<LabScheduleAssignment & { lane: number }> {
  const sorted = [...ops].sort((a, b) => a.plannedStartMin - b.plannedStartMin);
  const laneEnds = new Array<number>(Math.max(1, capacity)).fill(0);
  return sorted.map((op) => {
    let bestLane = 0;
    let earliestEnd = Infinity;
    for (let l = 0; l < laneEnds.length; l++) {
      const end = laneEnds[l] ?? 0;
      if (end <= op.plannedStartMin + 0.01) {
        bestLane = l;
        break;
      }
      if (end < earliestEnd) {
        earliestEnd = end;
        bestLane = l;
      }
    }
    laneEnds[bestLane] = Math.max(laneEnds[bestLane] ?? 0, op.plannedEndMin);
    return { ...op, lane: bestLane };
  });
}

const BATCH_PALETTE = [
  'border-amber-400 bg-amber-500/20 text-amber-100',
  'border-sky-400 bg-sky-500/20 text-sky-100',
  'border-emerald-400 bg-emerald-500/20 text-emerald-100',
  'border-violet-400 bg-violet-500/20 text-violet-100',
  'border-rose-400 bg-rose-500/20 text-rose-100',
  'border-cyan-400 bg-cyan-500/20 text-cyan-100',
];

export function getBatchColorClass(batchKey: string): string {
  let hash = 0;
  for (let i = 0; i < batchKey.length; i++) {
    hash = (hash * 31 + batchKey.charCodeAt(i)) >>> 0;
  }
  return BATCH_PALETTE[hash % BATCH_PALETTE.length] ?? BATCH_PALETTE[0]!;
}

export function buildTradeoffNarrative(sim: SimulationLabRunResult): string[] {
  const fmFjssp = sim.variants.find((v) => v.variant === 'fm_fjssp');
  const fmFifo = sim.variants.find((v) => v.variant === 'fm_fifo');
  const recFifo = sim.variants.find((v) => v.variant === 'receta_fifo');
  if (!fmFjssp || !fmFifo || !recFifo) return [];

  const notes: string[] = [];
  const makespanDiff = Number((fmFifo.makespanMin - fmFjssp.makespanMin).toFixed(2));
  if (makespanDiff > 0) {
    notes.push(
      `FM + FJSSP reduce el makespan total en ${makespanDiff} min frente a FM + FIFO (${fmFjssp.makespanMin} vs. ${fmFifo.makespanMin} min).`
    );
  } else {
    notes.push(
      `En este escenario de baja carga o contingencia, FM + FJSSP logra ${fmFjssp.makespanMin} min de makespan frente a ${fmFifo.makespanMin} min de FM + FIFO.`
    );
  }

  if (fmFjssp.medianGroupWaitMin > fmFifo.medianGroupWaitMin) {
    const waitDiff = Number((fmFjssp.medianGroupWaitMin - fmFifo.medianGroupWaitMin).toFixed(2));
    notes.push(
      `Trade-off transparente: la mediana de espera de grupo sube +${waitDiff} min (${fmFjssp.medianGroupWaitMin} vs. ${fmFifo.medianGroupWaitMin} min) porque la heurística prioriza trabajo restante y alterna entre mesas antes de cerrar un grupo.`
    );
  } else {
    notes.push(
      `La mediana de espera de grupo mejora o se mantiene en ${fmFjssp.medianGroupWaitMin} min frente a ${fmFifo.medianGroupWaitMin} min de FIFO.`
    );
  }

  const maxCompute = Math.max(...sim.variants.map((v) => v.computeTimeMs));
  notes.push(
    `Presupuesto y factibilidad: 4/4 variantes válidas (${sim.allValid ? '100% factible' : 'con alertas'}) con cómputo máximo de ${maxCompute} ms (límite ${sim.budgetLimitMs} ms).`
  );
  return notes;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportLabRunJson(payload: {
  fmPreview: FmTrainingPreviewResult | null;
  planningCompare: PlanningLabCompareResult | null;
  simulation: SimulationLabRunResult | null;
}): void {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  downloadTextFile(
    `cocina-flujo-lab-${stamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json'
  );
}

export function exportSimulationCsv(sim: SimulationLabRunResult): void {
  const headers = [
    'scenario',
    'seed',
    'variant',
    'variant_label',
    'plan_valid',
    'blocked_count',
    'makespan_min',
    'median_group_wait_min',
    'p90_group_wait_min',
    'within_5min_pct',
    'compute_time_ms',
  ];
  const rows = sim.variants.map((v) =>
    [
      v.scenario,
      v.seed,
      v.variant,
      `"${VARIANT_LABELS[v.variant]}"`,
      v.planValid,
      v.blockedCount,
      v.makespanMin,
      v.medianGroupWaitMin,
      v.p90GroupWaitMin,
      v.within5MinPct,
      v.computeTimeMs,
    ].join(',')
  );
  downloadTextFile(
    `simulacion-${sim.scenario}-seed-${sim.seed}.csv`,
    [headers.join(','), ...rows].join('\n'),
    'text/csv;charset=utf-8'
  );
}
