import { DatabaseSync } from 'node:sqlite';
import { ExceptionDecision, ExceptionType, OrderStatus, OrderSummary } from '../domain/order.entity.js';
import {
  NewOrderOperationRecord,
  OrderDishCatalogItem,
  OrderRecipeStep,
  OrderRepository,
  StationLoadSnapshot,
} from '../domain/order.repository.js';

export class SqliteOrderRepository implements OrderRepository {
  constructor(private readonly db: DatabaseSync) {}

  insertOrder(params: {
    orderId: string;
    tableId: string;
    waiterId: string;
    dinersCount: number;
    priorityLevel: number;
    notes: string | null;
    targetWaveGapMinutes: number;
    now: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO orders (id, table_id, waiter_id, diners_count, status, priority_level, notes, target_wave_gap_minutes, entity_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pendiente', ?, ?, ?, 1, ?, ?)`
      )
      .run(
        params.orderId,
        params.tableId,
        params.waiterId,
        params.dinersCount,
        params.priorityLevel,
        params.notes,
        params.targetWaveGapMinutes,
        params.now,
        params.now
      );
  }

  markTableOccupied(tableId: string): void {
    this.db.prepare("UPDATE dining_tables SET status = 'ocupada' WHERE id = ?").run(tableId);
  }

  releaseTableIfNoOpenOrders(tableId: string): void {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM orders WHERE table_id = ? AND status NOT IN ('entregado', 'cancelado')")
      .get(tableId) as { cnt: number };
    if (Number(row.cnt) === 0) {
      this.db.prepare("UPDATE dining_tables SET status = 'libre' WHERE id = ?").run(tableId);
    }
  }

  getStationsLoadSnapshot(): StationLoadSnapshot[] {
    const stations = this.db
      .prepare('SELECT id, status, parallel_capacity FROM stations')
      .all() as Array<{
      id: string;
      status: 'operativa' | 'fuera_servicio';
      parallel_capacity: number;
    }>;

    const loads = this.db
      .prepare(
        "SELECT assigned_station_id, COUNT(*) AS cnt FROM kitchen_operations WHERE status IN ('pendiente', 'en_curso') GROUP BY assigned_station_id"
      )
      .all() as Array<{ assigned_station_id: string; cnt: number }>;

    const loadMap = new Map<string, number>();
    for (const l of loads) {
      loadMap.set(l.assigned_station_id, Number(l.cnt));
    }

    return stations.map((s) => ({
      id: s.id,
      status: s.status,
      parallelCapacity: Number(s.parallel_capacity),
      activeLoad: loadMap.get(s.id) ?? 0,
    }));
  }

  getDishCatalogMap(): Map<string, OrderDishCatalogItem> {
    const rows = this.db.prepare('SELECT id, default_course_wave FROM dishes WHERE is_active = 1').all() as Array<{
      id: string;
      default_course_wave: number;
    }>;
    const map = new Map<string, OrderDishCatalogItem>();
    for (const d of rows) {
      map.set(d.id, { id: d.id, defaultCourseWave: Number(d.default_course_wave) });
    }
    return map;
  }

  getRecipeStepsByDishMap(): Map<string, OrderRecipeStep[]> {
    const rows = this.db
      .prepare('SELECT * FROM recipe_steps ORDER BY dish_id, step_order ASC')
      .all() as Array<{
      id: string;
      dish_id: string;
      step_order: number;
      operation_name: string;
      batch_key: string;
      primary_station_id: string;
      fallback_station_id: string | null;
      base_duration_minutes: number;
    }>;

    const map = new Map<string, OrderRecipeStep[]>();
    for (const s of rows) {
      const list = map.get(s.dish_id) ?? [];
      list.push({
        id: s.id,
        dishId: s.dish_id,
        stepOrder: Number(s.step_order),
        operationName: s.operation_name,
        batchKey: s.batch_key,
        primaryStationId: s.primary_station_id,
        fallbackStationId: s.fallback_station_id,
        baseDurationMinutes: Number(s.base_duration_minutes),
      });
      map.set(s.dish_id, list);
    }
    return map;
  }

  insertOrderUnit(params: {
    unitId: string;
    orderId: string;
    dishId: string;
    unitIndex: number;
    courseWave: number;
    specialNotes: string | null;
    now: string;
  }): void {
    this.db
      .prepare(
        'INSERT INTO order_units (id, order_id, dish_id, unit_index, course_wave, special_notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        params.unitId,
        params.orderId,
        params.dishId,
        params.unitIndex,
        params.courseWave,
        params.specialNotes,
        'pendiente',
        params.now
      );
  }

  insertKitchenOperation(op: NewOrderOperationRecord): void {
    this.db
      .prepare(
        `INSERT INTO kitchen_operations (
          id, order_id, order_unit_id, recipe_step_id, dish_id, table_id, step_order, course_wave,
          operation_name, batch_key, assigned_station_id, status, is_locked_in_progress,
          table_sync_signal, hold_until_minute, estimated_duration_minutes, prediction_source, model_version,
          prediction_context_json, planned_start_minute, planned_end_minute, sequence_rank, entity_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', 0, 'disparar_ahora', 0, ?, ?, ?, ?, 0, 0, 0, 1)`
      )
      .run(
        op.id,
        op.orderId,
        op.orderUnitId,
        op.recipeStepId,
        op.dishId,
        op.tableId,
        op.stepOrder,
        op.courseWave,
        op.operationName,
        op.batchKey,
        op.assignedStationId,
        op.estimatedDurationMinutes,
        op.predictionSource,
        op.modelVersion,
        op.predictionContextJson
      );
  }

  findOrderById(orderId: string): OrderSummary | null {
    const row = this.db
      .prepare('SELECT id, table_id, status, priority_level FROM orders WHERE id = ?')
      .get(orderId) as
      | { id: string; table_id: string; status: OrderStatus; priority_level: number }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      tableId: row.table_id,
      status: row.status,
      priorityLevel: Number(row.priority_level),
    };
  }

  findRawOrderRow(orderId: string): Record<string, unknown> | null {
    return (
      (this.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
        | Record<string, unknown>
        | undefined) ?? null
    );
  }

  countNonPendingOperations(orderId: string): number {
    const row = this.db
      .prepare("SELECT COUNT(*) as cnt FROM kitchen_operations WHERE order_id = ? AND status != 'pendiente'")
      .get(orderId) as { cnt: number };
    return Number(row.cnt);
  }

  markOrderDelivered(orderId: string, now: string): void {
    this.db
      .prepare("UPDATE orders SET status = 'entregado', delivered_at = ?, updated_at = ? WHERE id = ?")
      .run(now, now, orderId);
    this.db
      .prepare("UPDATE order_units SET status = 'entregada' WHERE order_id = ? AND status != 'cancelada'")
      .run(orderId);
  }

  markOrderCancelledPreStart(orderId: string, now: string): void {
    this.db
      .prepare("UPDATE orders SET status = 'cancelado', entity_version = entity_version + 1, updated_at = ? WHERE id = ?")
      .run(now, orderId);
    this.db
      .prepare("UPDATE kitchen_operations SET status = 'cancelada', updated_at = ? WHERE order_id = ? AND status = 'pendiente'")
      .run(now, orderId);
  }

  updateOrderPriority(orderId: string, priorityLevel: number, reason: string, now: string): void {
    this.db
      .prepare(
        'UPDATE orders SET priority_level = ?, priority_reason = ?, entity_version = entity_version + 1, updated_at = ? WHERE id = ?'
      )
      .run(priorityLevel, reason, now, orderId);
  }

  insertExceptionRequest(params: {
    id: string;
    orderId: string;
    requestedByUserId: string;
    requestType: ExceptionType;
    reason: string;
    now: string;
  }): void {
    this.db
      .prepare(
        "INSERT INTO exception_requests (id, order_id, requested_by_user_id, request_type, reason, status, created_at) VALUES (?, ?, ?, ?, ?, 'pendiente', ?)"
      )
      .run(
        params.id,
        params.orderId,
        params.requestedByUserId,
        params.requestType,
        params.reason,
        params.now
      );
  }

  findExceptionById(
    exceptionId: string
  ): { id: string; orderId: string; requestType: ExceptionType; status: 'pendiente' | ExceptionDecision } | null {
    const row = this.db
      .prepare('SELECT id, order_id, request_type, status FROM exception_requests WHERE id = ?')
      .get(exceptionId) as
      | { id: string; order_id: string; request_type: ExceptionType; status: 'pendiente' | ExceptionDecision }
      | undefined;
    if (!row) return null;
    return { id: row.id, orderId: row.order_id, requestType: row.request_type, status: row.status };
  }

  resolveExceptionRequest(params: {
    exceptionId: string;
    decision: ExceptionDecision;
    resolvedByUserId: string;
    resolutionNote: string | null;
    now: string;
  }): void {
    this.db
      .prepare(
        'UPDATE exception_requests SET status = ?, resolved_by_user_id = ?, resolution_note = ?, resolved_at = ? WHERE id = ?'
      )
      .run(
        params.decision,
        params.resolvedByUserId,
        params.resolutionNote,
        params.now,
        params.exceptionId
      );
  }

  applyApprovedExceptionToOrder(
    orderId: string,
    requestType: ExceptionType,
    now: string
  ): void {
    if (requestType === 'urgencia') {
      this.db
        .prepare(
          "UPDATE orders SET priority_level = 3, priority_reason = 'Excepción urgencia aprobada', updated_at = ? WHERE id = ?"
        )
        .run(now, orderId);
    } else if (requestType === 'cancelar') {
      this.db
        .prepare("UPDATE orders SET status = 'cancelado', updated_at = ? WHERE id = ?")
        .run(now, orderId);
      this.db
        .prepare("UPDATE kitchen_operations SET status = 'cancelada' WHERE order_id = ? AND status = 'pendiente'")
        .run(orderId);
    }
  }
}
