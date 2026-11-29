import { predictDurationFromModel } from '../domain/factorization-machine.service.js';
import { FmPredictionInput, FmPredictionResult } from '../domain/fm.types.js';
import { PlanningRepository } from '../domain/planning.repository.js';

export class PredictOperationDurationUseCase {
  constructor(private readonly repo: PlanningRepository) {}

  execute(input: FmPredictionInput): FmPredictionResult {
    const activeModel = this.repo.getActiveFmModel();
    return predictDurationFromModel(activeModel, input);
  }
}
