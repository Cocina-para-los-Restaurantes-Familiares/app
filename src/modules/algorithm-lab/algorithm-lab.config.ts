import { ExperimentVariantId, PlaybackSpeed, ShiftScenarioId } from './algorithm-lab.types';

export const LAB_SCENARIOS: ReadonlyArray<{
  id: ShiftScenarioId;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'valle_completo',
    label: '1. Valle Completo',
    shortDesc: 'Demanda baja/media con servicio completo de entradas y fondos.',
  },
  {
    id: 'hora_punta_carta_menu',
    label: '2. Hora Punta (Carta + Menú)',
    shortDesc: 'Alta concurrencia con mezcla de platos a la carta y menú del día.',
  },
  {
    id: 'ausencia_y_emplatado_compartido',
    label: '3. Ausencia y Emplatado Compartido',
    shortDesc: 'Dotación reducida de cocineros y cuello de botella en pase compartido.',
  },
  {
    id: 'averia_con_y_sin_respaldo',
    label: '4. Avería con y sin Respaldo',
    shortDesc: 'Falla de estación evaluando reasignación a estación alternativa.',
  },
  {
    id: 'mesa_parcial_tardia_urgencia',
    label: '5. Mesa Parcial Tardía y Urgencia',
    shortDesc: 'Comanda rezagada y pedido con prioridad nivel 3 (urgente).',
  },
  {
    id: 'preparaciones_paralelas_y_lotes',
    label: '6. Preparaciones Paralelas y Lotes',
    shortDesc: 'Ramas DAG paralelas (carne + papas) y aprovechamiento de lotes.',
  },
  {
    id: 'incidencias_ejecucion_y_reconexion',
    label: '7. Incidencias y Reconexión',
    shortDesc: 'Perturbaciones dinámicas en ejecución y recuperación de capacidad.',
  },
];

export const LAB_SEED_MIN = 3000;
export const LAB_SEED_MAX = 3029;

export const PLAYBACK_SPEED_MS: Record<PlaybackSpeed, number> = {
  '1x': 120,
  '2x': 60,
  '5x': 24,
  instant: 0,
};

export const VARIANT_LABELS: Record<ExperimentVariantId, string> = {
  receta_fifo: 'Receta Base + FIFO',
  receta_fjssp: 'Receta Base + FJSSP',
  fm_fifo: 'FM 2.º Orden + FIFO',
  fm_fjssp: 'FM 2.º Orden + FJSSP',
};

export const LAB_CONSTANTS = {
  latentDimK: 6,
  maxEpochs: 85,
  earlyStopPatience: 8,
  minR2Threshold: 0.45,
  fjsspBatchScoreBonus: -1.5,
  fallbackStationPenalty: 1.2,
  targetWaveGapMinutes: 5,
  budgetLimitMs: 120,
} as const;
