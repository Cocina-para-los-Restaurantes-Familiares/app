import { CatalogRepository } from '../domain/catalog.repository.js';
import { validateRecipeDuration } from '../domain/recipe-step.entity.js';

export class UpdateRecipeStepUseCase {
  constructor(private readonly repo: CatalogRepository) {}

  execute(params: {
    stepId: string;
    baseDurationMinutes: number;
    fallbackStationId?: string | null;
    instructions?: string;
    updatedBy: string;
    now: string;
  }): { durationMinutes: number } {
    const durationMinutes = validateRecipeDuration(params.baseDurationMinutes);
    this.repo.updateRecipeStep({
      stepId: params.stepId,
      baseDurationMinutes: durationMinutes,
      fallbackStationId: params.fallbackStationId ?? null,
      instructions: params.instructions,
      updatedBy: params.updatedBy,
      updatedAt: params.now,
    });
    return { durationMinutes };
  }
}
