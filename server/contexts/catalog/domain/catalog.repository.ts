import { RecipeStepUpdate } from './recipe-step.entity.js';
import { StationEntity, StationStatus } from './station.entity.js';

export interface CatalogRepository {
  findStationById(stationId: string): StationEntity | null;
  updateStationStatus(
    stationId: string,
    status: StationStatus,
    reason: string | null,
    updatedAt: string
  ): void;
  updateRecipeStep(update: RecipeStepUpdate): void;
}
