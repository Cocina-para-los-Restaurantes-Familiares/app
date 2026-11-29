import { CatalogRepository } from '../domain/catalog.repository.js';
import { resolveOutOfServiceReason, StationStatus } from '../domain/station.entity.js';

export class ToggleStationStatusUseCase {
  constructor(private readonly repo: CatalogRepository) {}

  execute(params: {
    stationId: string;
    status: StationStatus;
    reason?: string;
    now: string;
  }): { resolvedReason: string | null } {
    const resolvedReason = resolveOutOfServiceReason(params.status, params.reason);
    this.repo.updateStationStatus(params.stationId, params.status, resolvedReason, params.now);
    return { resolvedReason };
  }
}
