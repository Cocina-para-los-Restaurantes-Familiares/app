import { computeScheduleComparison } from '../domain/fjssp-planner.service.js';
import { ScheduleComparisonResult } from '../domain/fjssp.types.js';
import { SCHEDULER_CONFIG } from '../domain/planning.config.js';
import { PlanningRepository } from '../domain/planning.repository.js';

export class ReplanScheduleUseCase {
  constructor(private readonly repo: PlanningRepository) {}

  execute(
    kitchenVersion: number,
    triggerEvent: string,
    getLatestKitchenVersion?: () => number
  ): ScheduleComparisonResult & { discardedDueToStaleVersion?: boolean } {
    const nowMs = Date.now();
    const stations = this.repo.getStationCapacities();
    const operations = this.repo.getSchedulableOperations();
    const completedPrevWaveOffset = this.repo.getCompletedWaveOffsets(nowMs);

    const comparison = computeScheduleComparison({
      triggerEvent,
      stations,
      operations,
      completedPrevWaveOffset,
      nowMs,
      budgetMs: SCHEDULER_CONFIG.defaultReplanBudgetMs,
    });

    if (getLatestKitchenVersion && getLatestKitchenVersion() !== kitchenVersion) {
      return { ...comparison, discardedDueToStaleVersion: true };
    }

    if (!comparison.fjsspValid && !comparison.fifoValid) {
      return comparison;
    }

    const toApply = comparison.fjsspValid ? comparison.fjsspAssignments : comparison.fifoAssignments;
    this.repo.applyPlannedAssignments(toApply);

    if (
      comparison.budgetExhausted ||
      comparison.computeTimeMs > SCHEDULER_CONFIG.defaultReplanBudgetMs * 0.8
    ) {
      console.warn(
        `[FJSSP] Replan '${triggerEvent}' v${kitchenVersion}: computeTimeMs=${comparison.computeTimeMs}ms, budgetExhausted=${comparison.budgetExhausted}`
      );
    }

    this.repo.saveScheduleSnapshot(kitchenVersion, comparison);
    return comparison;
  }
}
