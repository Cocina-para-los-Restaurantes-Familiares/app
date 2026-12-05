import { DatabaseSync } from 'node:sqlite';
import { newId } from '../../../utils/crypto.js';
import { KitchenOperationEntity, OperationStatus } from '../domain/kitchen-operation.entity.js';
import { BatchCandidateOperation, OperationRepository } from '../domain/operation.repository.js';

export class SqliteOperationRepository implements OperationRepository {
  constructor(private readonly db: DatabaseSync) {}

  findOperationById(opId: string): KitchenOperationEntity | null {
    const row = this.db.prepare('SELECT * FROM kitchen_operations WHERE id = ?').get(opId) as
      | {
          id: string;
          order_id: string;
          order_unit_id: string;
          dish_id: string;
          table_id: string;
          step_order: number;
          course_wave: number;
          operation_name: string;
          assigned_station_id: string;
          status: OperationStatus;
          estimated_duration_minutes: number;
          started_at: string | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      orderId: row.order_id,
      orderUnitId: row.order_unit_id,
      dishId: row.dish_id,
      tableId: row.table_id,
      stepOrder: Number(row.step_order),
      courseWave: Number(row.course_wave),
      operationName: row.operation_name,
      assignedStationId: row.assigned_station_id,
      status: row.status,
      estimatedDurationMinutes: Number(row.estimated_duration_minutes),
      startedAt: row.started_at,
    };
  }

  findRawOperationRow(opId: string): Record<string, unknown> | null {
    return (
      (this.db.prepare('SELECT * FROM kitchen_operations WHERE id = ?').get(opId) as
        | Record<string, unknown>
        | undefined) ?? null
    );
  }

  countIncompletePreviousSteps(orderUnitId: string, stepOrder: number): number {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM kitchen_operations WHERE order_unit_id = ? AND step_order < ? AND status != 'completada'"
      )
      .get(orderUnitId, stepOrder) as { cnt: number };
    return Number(row.cnt);
  }

  markOperationInProgress(opId: string, userId: string, now: string): void {
    this.db
      .prepare(
        "UPDATE kitchen_operations SET status = 'en_curso', is_locked_in_progress = 1, started_by_user_id = ?, started_at = ?, entity_version = entity_version + 1 WHERE id = ?"
      )
      .run(userId, now, opId);
  }

  markUnitAndOrderInProgress(orderUnitId: string, orderId: string, now: string): void {
    this.db
      .prepare("UPDATE order_units SET status = 'en_preparacion' WHERE id = ? AND status = 'pendiente'")
      .run(orderUnitId);
    this.db
      .prepare("UPDATE orders SET status = 'en_preparacion', updated_at = ? WHERE id = ? AND status = 'pendiente'")
      .run(now, orderId);
  }

  listPendingBatchCandidates(stationId: string, batchKey: string): BatchCandidateOperation[] {
    const rows = this.db
      .prepare(
        `SELECT ko.id, ko.order_id, ko.order_unit_id, ko.step_order
         FROM kitchen_operations ko
         WHERE ko.assigned_station_id = ? AND ko.batch_key = ? AND ko.status = 'pendiente'
         ORDER BY ko.sequence_rank ASC`
      )
      .all(stationId, batchKey) as Array<{
      id: string;
      order_id: string;
      order_unit_id: string;
      step_order: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      orderId: r.order_id,
      orderUnitId: r.order_unit_id,
      stepOrder: Number(r.step_order),
    }));
  }

  getStationCapacityAndActiveLoad(stationId: string): {
    parallelCapacity: number;
    activeInProgressCount: number;
  } {
    const stationRow = this.db
      .prepare("SELECT parallel_capacity FROM stations WHERE id = ? AND status = 'operativa'")
      .get(stationId) as { parallel_capacity: number } | undefined;
    const activeRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM kitchen_operations WHERE assigned_station_id = ? AND status = 'en_curso'")
      .get(stationId) as { cnt: number };

    return {
      parallelCapacity: Number(stationRow?.parallel_capacity ?? 0),
      activeInProgressCount: Number(activeRow?.cnt ?? 0),
    };
  }

  getKitchenLoadSnapshot(): {
    activeOpsCount: number;
    totalOperationalCapacity: number;
  } {
    const capRow = this.db
      .prepare(
        "SELECT COALESCE(SUM(parallel_capacity), 0) AS total_cap FROM stations WHERE status = 'operativa'"
      )
      .get() as { total_cap: number };
    const opsRow = this.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM kitchen_operations WHERE status IN ('pendiente', 'en_curso')"
      )
      .get() as { cnt: number };

    return {
      activeOpsCount: Number(opsRow?.cnt ?? 0),
      totalOperationalCapacity: Number(capRow?.total_cap ?? 0),
    };
  }

  markOperationCompleted(opId: string, userId: string, actualMinutes: number, now: string): void {
    this.db
      .prepare(
        "UPDATE kitchen_operations SET status = 'completada', is_locked_in_progress = 0, completed_by_user_id = ?, completed_at = ?, actual_duration_minutes = ?, entity_version = entity_version + 1 WHERE id = ?"
      )
      .run(userId, now, actualMinutes, opId);
  }

  recordFmTrainingSample(params: {
    operationId: string;
    dishId: string;
    stationId: string;
    courseWave: number;
    concurrentStationLoad: number;
    kitchenSaturationRatio: number;
    peakPeriod: 'valle' | 'hora_punta';
    actualMinutes: number;
    now: string;
  }): void {
    this.db
      .prepare(
        "INSERT OR IGNORE INTO fm_training_records (id, operation_id, dish_id, station_id, course_wave, concurrent_station_load, kitchen_saturation_ratio, peak_period, actual_duration_minutes, data_origin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'operacion_turno', ?)"
      )
      .run(
        newId(),
        params.operationId,
        params.dishId,
        params.stationId,
        params.courseWave,
        params.concurrentStationLoad,
        params.kitchenSaturationRatio,
        params.peakPeriod,
        params.actualMinutes,
        params.now
      );
  }

  syncOrderAndTableProgressOnCompletion(
    orderUnitId: string,
    orderId: string,
    tableId: string,
    now: string
  ): void {
    const remainingUnitOps = (
      this.db
        .prepare("SELECT COUNT(*) AS cnt FROM kitchen_operations WHERE order_unit_id = ? AND status != 'completada'")
        .get(orderUnitId) as { cnt: number }
    ).cnt;

    if (Number(remainingUnitOps) === 0) {
      this.db
        .prepare("UPDATE order_units SET status = 'lista', actual_ready_at = ? WHERE id = ?")
        .run(now, orderUnitId);
    }

    const remainingOrderOps = (
      this.db
        .prepare("SELECT COUNT(*) AS cnt FROM kitchen_operations WHERE order_id = ? AND status != 'completada'")
        .get(orderId) as { cnt: number }
    ).cnt;

    if (Number(remainingOrderOps) === 0) {
      this.db
        .prepare("UPDATE orders SET status = 'listo_despacho', updated_at = ? WHERE id = ?")
        .run(now, orderId);
      this.db
        .prepare("UPDATE dining_tables SET status = 'por_entregar' WHERE id = ?")
        .run(tableId);
    } else if (Number(remainingUnitOps) === 0) {
      this.db
        .prepare(
          "UPDATE orders SET status = 'parcialmente_listo', updated_at = ? WHERE id = ? AND status != 'listo_despacho'"
        )
        .run(now, orderId);
    }
  }
}
