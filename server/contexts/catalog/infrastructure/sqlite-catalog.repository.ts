import { DatabaseSync } from 'node:sqlite';
import { CatalogRepository } from '../domain/catalog.repository.js';
import { RecipeStepUpdate } from '../domain/recipe-step.entity.js';
import { StationEntity, StationStatus } from '../domain/station.entity.js';

export class SqliteCatalogRepository implements CatalogRepository {
  constructor(private readonly db: DatabaseSync) {}

  findStationById(stationId: string): StationEntity | null {
    const row = this.db
      .prepare('SELECT id, code, name, parallel_capacity, status, out_of_service_reason, updated_at FROM stations WHERE id = ?')
      .get(stationId) as
      | {
          id: string;
          code: string;
          name: string;
          parallel_capacity: number;
          status: StationStatus;
          out_of_service_reason: string | null;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      parallelCapacity: Number(row.parallel_capacity),
      status: row.status,
      outOfServiceReason: row.out_of_service_reason,
      updatedAt: row.updated_at,
    };
  }

  updateStationStatus(
    stationId: string,
    status: StationStatus,
    reason: string | null,
    updatedAt: string
  ): void {
    this.db
      .prepare('UPDATE stations SET status = ?, out_of_service_reason = ?, updated_at = ? WHERE id = ?')
      .run(status, reason, updatedAt, stationId);
  }

  updateRecipeStep(update: RecipeStepUpdate): void {
    this.db
      .prepare(
        'UPDATE recipe_steps SET base_duration_minutes = ?, fallback_station_id = ?, instructions = COALESCE(?, instructions), updated_by = ?, updated_at = ? WHERE id = ?'
      )
      .run(
        update.baseDurationMinutes,
        update.fallbackStationId,
        update.instructions ?? null,
        update.updatedBy,
        update.updatedAt,
        update.stepId
      );
  }
}
