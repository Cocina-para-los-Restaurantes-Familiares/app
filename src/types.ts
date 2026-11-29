export type RoleCode =
  | 'dueno'
  | 'admin_local'
  | 'chef_ejecutivo'
  | 'jefe_cocina'
  | 'cocinero'
  | 'mozo';

export type FloorEntityFocus =
  | { kind: 'station'; id: string }
  | { kind: 'table'; id: string; tableNumber: number }
  | { kind: 'waiter'; waiterIndex: number }
  | null;

export const ROLE_LABELS: Record<RoleCode, string> = {
  dueno: 'Dueño',
  admin_local: 'Administrador',
  chef_ejecutivo: 'Chef Ejecutivo',
  jefe_cocina: 'Jefe de Cocina',
  cocinero: 'Cocinero',
  mozo: 'Mozo',
};

export interface UserRoleInfo {
  role_code: RoleCode;
  assigned_station_id: string | null;
  station_name: string | null;
}

export interface SessionInfo {
  sessionId: string;
  userId: string;
  fullName: string;
  username: string;
  activeRole: RoleCode;
  activeStationId: string | null;
  defaultStationId: string | null;
}

export interface Station {
  id: string;
  code: string;
  name: string;
  parallel_capacity: number;
  status: 'operativa' | 'fuera_servicio';
  out_of_service_reason: string | null;
}

export interface RecipeStep {
  id: string;
  dish_id: string;
  step_order: number;
  operation_name: string;
  batch_key: string;
  primary_station_id: string;
  primary_station_name: string;
  fallback_station_id: string | null;
  fallback_station_name: string | null;
  base_duration_minutes: number;
  ingredients_summary: string;
  instructions: string;
}

export interface Dish {
  id: string;
  code: string;
  name: string;
  category: string;
  default_course_wave: 1 | 2 | 3;
  price_pen: number;
  is_active: number;
  recipeSteps: RecipeStep[];
}

export interface DiningTable {
  id: string;
  table_number: number;
  label: string;
  seats: number;
  status: 'libre' | 'ocupada' | 'por_entregar';
}

export interface OrderUnit {
  id: string;
  order_id: string;
  dish_id: string;
  dish_name: string;
  unit_index: number;
  course_wave: 1 | 2 | 3;
  status: string;
}

export interface Order {
  id: string;
  table_id: string;
  table_label: string;
  table_number: number;
  waiter_id: string;
  waiter_name: string;
  diners_count: number;
  status: string;
  priority_level: number;
  priority_reason: string | null;
  notes: string | null;
  created_at: string;
  units: OrderUnit[];
}

export interface KitchenOperation {
  id: string;
  order_id: string;
  order_unit_id: string;
  dish_id: string;
  dish_name: string;
  table_id: string;
  table_label: string;
  step_order: number;
  course_wave: 1 | 2 | 3;
  operation_name: string;
  batch_key: string;
  assigned_station_id: string;
  station_name: string;
  status: 'pendiente' | 'en_curso' | 'completada' | 'cancelada';
  is_locked_in_progress: number;
  table_sync_signal: 'esperar_ritmo_mesa' | 'disparar_ahora' | 'urgente';
  hold_until_minute: number;
  estimated_duration_minutes: number;
  prediction_source: 'fm_v1' | 'base';
  model_version: string;
  planned_start_minute: number;
  planned_end_minute: number;
  sequence_rank: number;
  priority_level: number;
  ingredients_summary: string;
  instructions: string;
  started_by_name: string | null;
  started_at: string | null;
}

export interface ScheduleAssignment {
  operationId: string;
  orderId: string;
  tableLabel: string;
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
}

export interface ScheduleSnapshot {
  id: string;
  kitchenVersion: number;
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
  createdAt: string;
}

export interface FmModelMetrics {
  modelVersion: string;
  trainingRowsCount: number;
  maeMin: number;
  mapePct: number;
  r2: number;
  trainedAt: string;
}

export interface ExceptionRequest {
  id: string;
  order_id: string;
  table_label: string;
  request_type: 'modificar' | 'cancelar' | 'urgencia';
  reason: string;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  requested_by_name: string;
  resolved_by_name: string | null;
  created_at: string;
}

export interface SyncConflict {
  id: string;
  user_name: string;
  active_role: string;
  entity_type: string;
  entity_id: string;
  attempted_action: string;
  expected_version: number | null;
  actual_version: number;
  conflict_reason: string;
  status: 'pendiente' | 'resuelto' | 'descartado';
  created_at: string;
}

export interface AuditLog {
  id: string;
  kitchen_version: number;
  event_seq: number;
  user_name: string | null;
  active_role: string | null;
  action: string;
  detail: string;
  created_at: string;
}

export interface KitchenState {
  kitchenVersion: number;
  eventSeq: number;
  serverTime: string;
  stations: Station[];
  dishes: Dish[];
  tables: DiningTable[];
  orders: Order[];
  operations: KitchenOperation[];
  exceptions: ExceptionRequest[];
  conflicts: SyncConflict[];
  latestSchedule: ScheduleSnapshot | null;
  fmModel: FmModelMetrics | null;
  auditLogs: AuditLog[];
  users: Array<{
    id: string;
    full_name: string;
    username: string;
    is_active: number;
    roles: UserRoleInfo[];
  }>;
}
