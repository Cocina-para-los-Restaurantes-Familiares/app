import { trainFactorizationMachine } from '../domain/factorization-machine.service.js';
import { FmMetrics } from '../domain/fm.types.js';
import { PlanningRepository } from '../domain/planning.repository.js';

export class RetrainFmModelUseCase {
  constructor(private readonly repo: PlanningRepository) {}

  execute(nowIso: string = new Date().toISOString()): FmMetrics {
    const rows = this.repo.getTrainingRows();
    const { metrics, weights } = trainFactorizationMachine(rows, nowIso);
    this.repo.saveTrainedFmModel(metrics, weights);
    return metrics;
  }
}
