export type RoleCode =
  | 'dueno'
  | 'admin_local'
  | 'chef_ejecutivo'
  | 'jefe_cocina'
  | 'cocinero'
  | 'mozo';

export interface StationRow {
  id: string;
  code: string;
  name: string;
  parallel_capacity: number;
  status: 'operativa' | 'fuera_servicio';
  out_of_service_reason: string | null;
  updated_at: string;
}

export interface DishRow {
  id: string;
  code: string;
  name: string;
  category: string;
  default_course_wave: 1 | 2 | 3;
  price_pen: number;
  is_active: number;
  updated_by: string | null;
  updated_at: string;
}

export interface RecipeStepRow {
  id: string;
  dish_id: string;
  step_order: number;
  operation_name: string;
  batch_key: string;
  primary_station_id: string;
  fallback_station_id: string | null;
  base_duration_minutes: number;
  ingredients_summary: string;
  instructions: string;
}

export interface MutationAck<T = unknown> {
  clientMutationId: string;
  status: 'accepted' | 'duplicate' | 'conflict' | 'rejected';
  kitchenVersion: number;
  eventSeq: number;
  serverTime: string;
  reason?: string;
  currentEntity?: T;
}

export interface FmModelWeights {
  w0: number;
  w: Record<string, number>;
  v: Record<string, number[]>;
  k: number;
  meanY: number;
  stdY: number;
}

export interface FmMetrics {
  modelVersion: string;
  trainingRowsCount: number;
  maeMin: number;
  mapePct: number;
  r2: number;
  trainedAt: string;
  baselineMaeMin?: number;
  epochsTrained?: number;
  beatsBaseline?: boolean;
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
}
