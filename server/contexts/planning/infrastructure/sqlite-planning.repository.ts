import { DatabaseSync } from 'node:sqlite';
import { newId, nowIso } from '../../../utils/crypto.js';
import {
  ActiveFmModel,
  FmMetrics,
  FmModelWeights,
  FmTrainingDataBreakdown,
  FmTrainingRow,
} from '../domain/fm.types.js';
import {
  SchedulableOperation,
  ScheduleAssignment,
  ScheduleComparisonResult,
  StationCapacityConfig,
} from '../domain/fjssp.types.js';
import { PlanningRepository } from '../domain/planning.repository.js';

export class SqlitePlanningRepository implements PlanningRepository {
  constructor(private readonly db: DatabaseSync) {}

  getTrainingRows(): FmTrainingRow[] {
    const rows = this.db
      .prepare(
        'SELECT dish_id, station_id, course_wave, concurrent_station_load, kitchen_saturation_ratio, peak_period, actual_duration_minutes FROM fm_training_records ORDER BY id ASC'
      )
      .all() as Array<{
      dish_id: string;
      station_id: string;
      course_wave: number;
      concurrent_station_load: number;
      kitchen_saturation_ratio: number;
      peak_period: 'valle' | 'hora_punta';
      actual_duration_minutes: number;
    }>;

    const localRows = rows.map((r) => ({
      dishId: r.dish_id,
      stationId: r.station_id,
      courseWave: Number(r.course_wave),
      concurrentStationLoad: Number(r.concurrent_station_load),
      kitchenSaturationRatio: Number(r.kitchen_saturation_ratio),
      peakPeriod: r.peak_period,
      actualDurationMinutes: Number(r.actual_duration_minutes),
    }));
    const externalRows = this.db
      .prepare(
        `SELECT dish_id, station_id, step_family, course_wave, quantity_or_batch,
                concurrent_station_load, kitchen_saturation_ratio, peak_period,
                base_duration_minutes, actual_duration_minutes
         FROM fm_external_training_records ORDER BY source_key`
      )
      .all() as Array<{
      dish_id: string;
      station_id: string;
      step_family: FmTrainingRow['stepFamily'];
      course_wave: number;
      quantity_or_batch: number;
      concurrent_station_load: number;
      kitchen_saturation_ratio: number;
      peak_period: 'valle' | 'hora_punta';
      base_duration_minutes: number;
      actual_duration_minutes: number;
    }>;

    return [
      ...localRows,
      ...externalRows.map((r) => ({
        dishId: r.dish_id,
        stationId: r.station_id,
        stepFamily: r.step_family,
        courseWave: Number(r.course_wave),
        quantityOrBatch: Number(r.quantity_or_batch),
        concurrentStationLoad: Number(r.concurrent_station_load),
        kitchenSaturationRatio: Number(r.kitchen_saturation_ratio),
        peakPeriod: r.peak_period,
        baseDurationMinutes: Number(r.base_duration_minutes),
        actualDurationMinutes: Number(r.actual_duration_minutes),
      })),
    ];
  }

  getTrainingDataBreakdown(): FmTrainingDataBreakdown {
    const localSeedRow = this.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM fm_training_records WHERE data_origin = 'sintetico_reproducible'"
      )
      .get() as { cnt: number };
    const shiftRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM fm_training_records WHERE data_origin = 'operacion_turno'")
      .get() as { cnt: number };
    const externalRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM fm_external_training_records')
      .get() as { cnt: number };

    const localSeedCount = Number(localSeedRow.cnt);
    const shiftCapturedCount = Number(shiftRow.cnt);
    const externalDatasetCount = Number(externalRow.cnt);
    return {
      localSeedCount,
      externalDatasetCount,
      shiftCapturedCount,
      totalCount: localSeedCount + externalDatasetCount + shiftCapturedCount,
    };
  }

  saveTrainedFmModel(metrics: FmMetrics, weights: FmModelWeights): void {
    this.db.prepare('UPDATE fm_model_states SET is_active = 0').run();
    this.db
      .prepare(
        'INSERT INTO fm_model_states (id, model_version, is_active, training_rows_count, validation_mae_min, validation_mape_pct, validation_r2, baseline_mae_min, epochs_trained, beats_baseline, weights_json, trained_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        newId(),
        metrics.modelVersion,
        metrics.trainingRowsCount,
        metrics.maeMin,
        metrics.mapePct,
        metrics.r2,
        metrics.baselineMaeMin ?? null,
        metrics.epochsTrained ?? null,
        metrics.beatsBaseline !== undefined ? (metrics.beatsBaseline ? 1 : 0) : null,
        JSON.stringify(weights),
        metrics.trainedAt
      );
  }

  getActiveFmModel(): ActiveFmModel | null {
    const row = this.db
      .prepare(
        'SELECT model_version, training_rows_count, validation_mae_min, validation_mape_pct, validation_r2, baseline_mae_min, epochs_trained, beats_baseline, weights_json, trained_at FROM fm_model_states WHERE is_active = 1 ORDER BY trained_at DESC LIMIT 1'
      )
      .get() as
      | {
          model_version: string;
          training_rows_count: number;
          validation_mae_min: number;
          validation_mape_pct: number;
          validation_r2: number;
          baseline_mae_min: number | null;
          epochs_trained: number | null;
          beats_baseline: number | null;
          weights_json: string;
          trained_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      metrics: {
        modelVersion: row.model_version,
        trainingRowsCount: Number(row.training_rows_count),
        maeMin: Number(row.validation_mae_min),
        mapePct: Number(row.validation_mape_pct),
        r2: Number(row.validation_r2),
        trainedAt: row.trained_at,
        baselineMaeMin: row.baseline_mae_min !== null ? Number(row.baseline_mae_min) : undefined,
        epochsTrained: row.epochs_trained !== null ? Number(row.epochs_trained) : undefined,
        beatsBaseline: row.beats_baseline !== null ? Boolean(row.beats_baseline) : undefined,
      },
      weights: JSON.parse(row.weights_json) as FmModelWeights,
    };
  }

  getStationCapacities(): StationCapacityConfig[] {
    const rows = this.db
      .prepare('SELECT id, name, parallel_capacity, status FROM stations')
      .all() as Array<{
      id: string;
      name: string;
      parallel_capacity: number;
      status: 'operativa' | 'fuera_servicio';
    }>;

    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      parallelCapacity: Number(s.parallel_capacity),
      status: s.status,
    }));
  }

  getSchedulableOperations(): SchedulableOperation[] {
    const rows = this.db
      .prepare(
        `SELECT ko.id, ko.order_id, ko.order_unit_id, ko.recipe_step_id, ko.dish_id, d.name AS dish_name,
                ko.table_id, dt.label AS table_label, ko.step_order, ko.course_wave, ko.operation_name,
                ko.batch_key, ko.assigned_station_id, rs.primary_station_id, rs.fallback_station_id,
                ko.status, ko.is_locked_in_progress, ko.estimated_duration_minutes, ko.prediction_source,
                ko.started_at, o.priority_level, o.target_wave_gap_minutes, o.created_at AS order_created_at
         FROM kitchen_operations ko
         JOIN orders o ON o.id = ko.order_id
         JOIN dishes d ON d.id = ko.dish_id
         JOIN dining_tables dt ON dt.id = ko.table_id
         JOIN recipe_steps rs ON rs.id = ko.recipe_step_id
         WHERE ko.status IN ('pendiente', 'en_curso') AND o.status != 'cancelado'`
      )
      .all() as Array<{
      id: string;
      order_id: string;
      order_unit_id: string;
      recipe_step_id: string;
      dish_id: string;
      dish_name: string;
      table_id: string;
      table_label: string;
      step_order: number;
      course_wave: number;
      operation_name: string;
      batch_key: string;
      assigned_station_id: string;
      primary_station_id: string;
      fallback_station_id: string | null;
      status: 'pendiente' | 'en_curso' | 'completada' | 'cancelada';
      is_locked_in_progress: number;
      estimated_duration_minutes: number;
      prediction_source: 'fm_v1' | 'base';
      started_at: string | null;
      priority_level: number;
      target_wave_gap_minutes: number;
      order_created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      orderId: r.order_id,
      orderUnitId: r.order_unit_id,
      recipeStepId: r.recipe_step_id,
      dishId: r.dish_id,
      dishName: r.dish_name,
      tableId: r.table_id,
      tableLabel: r.table_label,
      stepOrder: Number(r.step_order),
      courseWave: Number(r.course_wave),
      operationName: r.operation_name,
      batchKey: r.batch_key,
      assignedStationId: r.assigned_station_id,
      primaryStationId: r.primary_station_id,
      fallbackStationId: r.fallback_station_id,
      status: r.status,
      isLockedInProgress: r.is_locked_in_progress === 1,
      estimatedDurationMinutes: Number(r.estimated_duration_minutes),
      predictionSource: r.prediction_source,
      startedAt: r.started_at,
      priorityLevel: Number(r.priority_level),
      targetWaveGapMinutes: Number(r.target_wave_gap_minutes),
      orderCreatedAt: r.order_created_at,
    }));
  }

  getCompletedWaveOffsets(nowMs: number): Map<string, number> {
    const completedWaves = this.db
      .prepare(
        `SELECT ko.order_id, ko.course_wave, MAX(ko.completed_at) AS last_completed_at, o.target_wave_gap_minutes
         FROM kitchen_operations ko
         JOIN orders o ON o.id = ko.order_id
         WHERE ko.status = 'completada' AND o.status != 'cancelado'
         GROUP BY ko.order_id, ko.course_wave`
      )
      .all() as Array<{
      order_id: string;
      course_wave: number;
      last_completed_at: string | null;
      target_wave_gap_minutes: number;
    }>;

    const offsets = new Map<string, number>();
    for (const cw of completedWaves) {
      if (!cw.last_completed_at) continue;
      const elapsedMin = (nowMs - Date.parse(cw.last_completed_at)) / 60000;
      const remainingGap = Math.max(0, Number(cw.target_wave_gap_minutes) - elapsedMin);
      if (remainingGap > 0) {
        offsets.set(`${cw.order_id}::w${cw.course_wave}`, Number(remainingGap.toFixed(2)));
      }
    }
    return offsets;
  }

  applyPlannedAssignments(assignments: ScheduleAssignment[]): void {
    const updateOp = this.db.prepare(
      `UPDATE kitchen_operations
       SET assigned_station_id = ?, planned_start_minute = ?, planned_end_minute = ?,
           hold_until_minute = ?, table_sync_signal = ?, sequence_rank = ?
       WHERE id = ? AND status = 'pendiente'`
    );

    for (const a of assignments) {
      if (!a.isLockedInProgress) {
        updateOp.run(
          a.stationId,
          a.plannedStartMin,
          a.plannedEndMin,
          a.holdUntilMin,
          a.tableSyncSignal,
          a.sequenceRank,
          a.operationId
        );
      }
    }
  }

  saveScheduleSnapshot(kitchenVersion: number, comparison: ScheduleComparisonResult): void {
    this.db
      .prepare(
        `INSERT INTO schedule_snapshots (
          id, kitchen_version, trigger_event, fjssp_makespan_min, fifo_makespan_min,
          fjssp_avg_wait_min, fifo_avg_wait_min, fjssp_table_dispersion_min, fifo_table_dispersion_min,
          budget_exhausted, compute_time_ms, assignments_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        newId(),
        kitchenVersion,
        comparison.triggerEvent,
        comparison.fjsspMakespanMin,
        comparison.fifoMakespanMin,
        comparison.fjsspAvgWaitMin,
        comparison.fifoAvgWaitMin,
        comparison.fjsspTableDispersionMin,
        comparison.fifoTableDispersionMin,
        comparison.budgetExhausted ? 1 : 0,
        comparison.computeTimeMs,
        JSON.stringify({ fjssp: comparison.fjsspAssignments, fifo: comparison.fifoAssignments }),
        nowIso()
      );
  }
}
