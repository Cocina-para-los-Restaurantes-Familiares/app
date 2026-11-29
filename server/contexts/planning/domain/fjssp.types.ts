export interface StationCapacityConfig {
  id: string;
  name: string;
  parallelCapacity: number;
  status: 'operativa' | 'fuera_servicio';
}

export interface SchedulableOperation {
  id: string;
  orderId: string;
  orderUnitId: string;
  recipeStepId: string;
  dishId: string;
  dishName: string;
  tableId: string;
  tableLabel: string;
  stepOrder: number;
  courseWave: number;
  operationName: string;
  batchKey: string;
  assignedStationId: string;
  primaryStationId: string;
  fallbackStationId: string | null;
  status: 'pendiente' | 'en_curso' | 'completada' | 'cancelada';
  isLockedInProgress: boolean;
  estimatedDurationMinutes: number;
  predictionSource: 'fm_v1' | 'base';
  startedAt: string | null;
  priorityLevel: number;
  targetWaveGapMinutes: number;
  orderCreatedAt: string;
  dependsOnOpIds?: string[];
  stationDurations?: Record<
    string,
    { durationMinutes: number; predictionSource: 'fm_v1' | 'base' }
  >;
  requiredExtraResourceIds?: string[];
  readySignalAtMin?: number | null;
  targetWaitMinutes?: number;
}

export interface BlockedOperation {
  operationId: string;
  orderId: string;
  orderUnitId: string;
  tableId: string;
  operationName: string;
  reason: string;
}

export interface ScheduleAssignment {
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
  status: 'pendiente' | 'en_curso' | 'completada' | 'cancelada';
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

export interface ScheduleComparisonResult {
  triggerEvent: string;
  fjsspMakespanMin: number;
  fifoMakespanMin: number;
  fjsspAvgWaitMin: number;
  fifoAvgWaitMin: number;
  fjsspTableDispersionMin: number;
  fifoTableDispersionMin: number;
  budgetExhausted: boolean;
  computeTimeMs: number;
  fjsspAssignments: ScheduleAssignment[];
  fifoAssignments: ScheduleAssignment[];
  fjsspBlocked: BlockedOperation[];
  fifoBlocked: BlockedOperation[];
  fjsspValid: boolean;
  fifoValid: boolean;
  usedFifoFallback?: boolean;
}
