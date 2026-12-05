export type PlaybackSpeed = '1x' | '2x' | '5x' | 'instant';

export type LabStep = 1 | 2 | 3 | 4;

export type ShiftScenarioId =
  | 'valle_completo'
  | 'hora_punta_carta_menu'
  | 'ausencia_y_emplatado_compartido'
  | 'averia_con_y_sin_respaldo'
  | 'mesa_parcial_tardia_urgencia'
  | 'preparaciones_paralelas_y_lotes'
  | 'incidencias_ejecucion_y_reconexion';

export type ExperimentVariantId = 'receta_fifo' | 'receta_fjssp' | 'fm_fifo' | 'fm_fjssp';

export interface FmEpochTrace {
  epoch: number;
  trainMae: number;
  valMae: number;
  valR2: number;
  isBest: boolean;
}

export interface FmSplitInfo {
  totalRows: number;
  trainCount: number;
  valCount: number;
}

export interface FmTrainingDataBreakdown {
  localSeedCount: number;
  externalDatasetCount: number;
  shiftCapturedCount: number;
  totalCount: number;
}

export interface FmFeatureBreakdownItem {
  key: string;
  value: number;
  weight: number;
  linearContribution: number;
  latentVector: number[];
}

export interface FmFactorInteraction {
  factor: number;
  sumVx: number;
  sumVxSq: number;
  contribution: number;
}

export interface FmInferenceExplanation {
  durationMinutes: number;
  source: 'fm_v1' | 'base';
  modelVersion: string;
  fallbackReason?: string;
  w0: number;
  linearSum: number;
  interactionSum: number;
  rawMinutes: number;
  clampedMinutes: number;
  baseDurationMinutes: number;
  features: FmFeatureBreakdownItem[];
  factorInteractions: FmFactorInteraction[];
}

export interface FmPredictionInput {
  dishId: string;
  recipeStepId?: string;
  stepFamily?: string;
  stationId: string;
  courseWave: number;
  quantityOrBatch?: number;
  isFallbackStation?: boolean;
  concurrentStationLoad: number;
  kitchenSaturationRatio: number;
  peakPeriod: 'valle' | 'hora_punta';
  baseDurationMinutes: number;
}

export interface FmSamplePrediction {
  label: string;
  input: FmPredictionInput;
  explanation: FmInferenceExplanation;
}

export interface FmTrainingPreviewResult {
  metrics: {
    modelVersion: string;
    trainingRowsCount: number;
    maeMin: number;
    mapePct: number;
    r2: number;
    trainedAt: string;
    baselineMaeMin?: number;
    epochsTrained?: number;
    beatsBaseline?: boolean;
    epochHistory?: FmEpochTrace[];
    splitInfo?: FmSplitInfo;
  };
  dataBreakdown: FmTrainingDataBreakdown;
  featureKeysCount: number;
  config: {
    latentDimK: number;
    maxEpochs: number;
    earlyStopPatience: number;
    minImprovementDelta: number;
    learningRate: number;
    regW: number;
    regV: number;
    minR2Threshold: number;
  };
  samplePredictions: FmSamplePrediction[];
}

export interface LabStationConfig {
  id: string;
  name: string;
  parallelCapacity: number;
  status: 'operativa' | 'fuera_servicio';
}

export interface LabScheduleAssignment {
  operationId: string;
  orderId: string;
  orderUnitId: string;
  tableId: string;
  tableLabel: string;
  dishId: string;
  dishName: string;
  operationName: string;
  batchKey: string;
  stepOrder: number;
  courseWave: number;
  stationId: string;
  stationName: string;
  status: string;
  isLockedInProgress: boolean;
  priorityLevel: number;
  estimatedDurationMin: number;
  predictionSource: 'fm_v1' | 'base';
  plannedStartMin: number;
  plannedEndMin: number;
  holdUntilMin: number;
  tableSyncSignal: 'esperar_ritmo_mesa' | 'disparar_ahora' | 'urgente';
  sequenceRank: number;
}

export interface LabBlockedOperation {
  operationId: string;
  orderId: string;
  tableId: string;
  operationName: string;
  reason: string;
}

export interface PlanningLabCompareResult {
  sourceMode: 'live' | 'demo_rush_hour';
  stations: LabStationConfig[];
  comparison: {
    triggerEvent: string;
    fjsspMakespanMin: number;
    fifoMakespanMin: number;
    fjsspAvgWaitMin: number;
    fifoAvgWaitMin: number;
    fjsspTableDispersionMin: number;
    fifoTableDispersionMin: number;
    budgetExhausted: boolean;
    computeTimeMs: number;
    fjsspAssignments: LabScheduleAssignment[];
    fifoAssignments: LabScheduleAssignment[];
    fjsspBlocked: LabBlockedOperation[];
    fifoBlocked: LabBlockedOperation[];
    fjsspValid: boolean;
    fifoValid: boolean;
    usedFifoFallback?: boolean;
  };
  budgetLimitMs: number;
  targetWaveGapMinutes: number;
  summary: {
    totalOperations: number;
    lockedCount: number;
    batchGroupsCount: number;
    fallbackAssignedCount: number;
    waitingSyncCount: number;
  };
  recipeDags: Array<{
    dishId: string;
    dishName: string;
    steps: Array<{
      id: string;
      stepOrder: number;
      operationName: string;
      primaryStationId: string;
      fallbackStationId: string | null;
      dependsOnStepIds: string[];
      baseDurationMinutes: number;
    }>;
  }>;
}

export interface VariantShiftOutcomeSummary {
  scenario: ShiftScenarioId;
  seed: number;
  variant: ExperimentVariantId;
  planValid: boolean;
  violations: string[];
  blockedCount: number;
  readyGroupsTotal: number;
  readyGroupsDeliveredWithin5Min: number;
  within5MinPct: number;
  medianGroupWaitMin: number;
  p90GroupWaitMin: number;
  makespanMin: number;
  computeTimeMs: number;
  tracesCount: number;
}

export interface SimulationLabRunResult {
  scenario: ShiftScenarioId;
  seed: number;
  fmModelVersion: string;
  budgetLimitMs: number;
  allValid: boolean;
  variants: VariantShiftOutcomeSummary[];
}
