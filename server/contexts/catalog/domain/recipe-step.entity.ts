import { ValidationError } from '../../../shared/domain/domain-error.js';

export interface RecipeStepUpdate {
  stepId: string;
  baseDurationMinutes: number;
  fallbackStationId: string | null;
  instructions?: string;
  updatedBy: string;
  updatedAt: string;
}

export function validateRecipeDuration(minutes: number): number {
  const num = Number(minutes);
  if (!Number.isFinite(num) || num <= 0) {
    throw new ValidationError('La duración base de la receta debe ser mayor a 0 minutos');
  }
  return num;
}
