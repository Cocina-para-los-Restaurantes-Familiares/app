/**
 * Constantes explícitas y configurables para los motores de predicción (FM 2.º orden)
 * y planificación (FJSSP vs. FIFO).
 */
export const SCHEDULER_CONFIG = {
  /** Bono de desempate en minutos cuando el slot procesó el mismo batchKey inmediatamente antes */
  batchTieBreakerBonusMin: -0.05,
  /** Bono en la función de puntaje FJSSP por continuidad de lote */
  fjsspBatchScoreBonus: -1.5,
  /** Penalización leve por usar estación alternativa (fallback) en lugar de la primaria */
  fallbackStationPenalty: 1.2,
  /** Ventana objetivo entre oleadas (Entrada -> Fondo -> Postre) en minutos */
  targetWaveGapMinutes: 5,
  /** Umbral de saturación de cocina para clasificar como hora punta */
  peakSaturationThreshold: 0.55,
  /** Presupuesto máximo de cómputo por replanificación en milisegundos */
  defaultReplanBudgetMs: 120,
} as const;

export const FM_CONFIG = {
  latentDimK: 6,
  maxEpochs: 85,
  earlyStopPatience: 8,
  minImprovementDelta: 0.001,
  learningRate: 0.018,
  regW: 0.008,
  regV: 0.012,
  minR2Threshold: 0.45,
} as const;
