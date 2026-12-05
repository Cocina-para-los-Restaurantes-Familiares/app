import { ExceptionDecision, ExceptionType, OrderSummary } from './order.entity.js';

export interface OrderDishCatalogItem {
  id: string;
  defaultCourseWave: number;
}

export interface OrderRecipeStep {
  id: string;
  dishId: string;
  stepOrder: number;
  operationName: string;
  batchKey: string;
  primaryStationId: string;
  fallbackStationId: string | null;
  baseDurationMinutes: number;
}

export interface StationLoadSnapshot {
  id: string;
  status: 'operativa' | 'fuera_servicio';
  parallelCapacity: number;
  activeLoad: number;
}

export interface NewOrderOperationRecord {
  id: string;
  orderId: string;
  orderUnitId: string;
  recipeStepId: string;
  dishId: string;
  tableId: string;
  stepOrder: number;
  courseWave: number;
  operationName: string;
  batchKey: string;
  assignedStationId: string;
  estimatedDurationMinutes: number;
  predictionSource: 'fm_v1' | 'base';
  modelVersion: string;
  predictionContextJson: string;
}

export interface OrderRepository {
  insertOrder(params: {
    orderId: string;
    tableId: string;
    waiterId: string;
    dinersCount: number;
    priorityLevel: number;
    notes: string | null;
    targetWaveGapMinutes: number;
    now: string;
  }): void;
  markTableOccupied(tableId: string): void;
  releaseTableIfNoOpenOrders(tableId: string): void;

  getStationsLoadSnapshot(): StationLoadSnapshot[];
  getDishCatalogMap(): Map<string, OrderDishCatalogItem>;
  getRecipeStepsByDishMap(): Map<string, OrderRecipeStep[]>;

  insertOrderUnit(params: {
    unitId: string;
    orderId: string;
    dishId: string;
    unitIndex: number;
    courseWave: number;
    specialNotes: string | null;
    now: string;
  }): void;
  insertKitchenOperation(op: NewOrderOperationRecord): void;

  findOrderById(orderId: string): OrderSummary | null;
  findRawOrderRow(orderId: string): Record<string, unknown> | null;
  countNonPendingOperations(orderId: string): number;

  markOrderDelivered(orderId: string, now: string): void;
  markOrderCancelledPreStart(orderId: string, now: string): void;
  updateOrderPriority(orderId: string, priorityLevel: number, reason: string, now: string): void;

  insertExceptionRequest(params: {
    id: string;
    orderId: string;
    requestedByUserId: string;
    requestType: ExceptionType;
    reason: string;
    now: string;
  }): void;
  findExceptionById(
    exceptionId: string
  ): { id: string; orderId: string; requestType: ExceptionType; status: 'pendiente' | ExceptionDecision } | null;
  resolveExceptionRequest(params: {
    exceptionId: string;
    decision: ExceptionDecision;
    resolvedByUserId: string;
    resolutionNote: string | null;
    now: string;
  }): void;
  applyApprovedExceptionToOrder(
    orderId: string,
    requestType: ExceptionType,
    now: string
  ): void;
}
