import { ActiveFmModel, FmMetrics, FmModelWeights, FmTrainingRow } from './fm.types.js';
import {
  SchedulableOperation,
  ScheduleAssignment,
  ScheduleComparisonResult,
  StationCapacityConfig,
} from './fjssp.types.js';

export interface PlanningRepository {
  getTrainingRows(): FmTrainingRow[];
  saveTrainedFmModel(metrics: FmMetrics, weights: FmModelWeights): void;
  getActiveFmModel(): ActiveFmModel | null;

  getStationCapacities(): StationCapacityConfig[];
  getSchedulableOperations(): SchedulableOperation[];
  getCompletedWaveOffsets(nowMs: number): Map<string, number>;
  applyPlannedAssignments(assignments: ScheduleAssignment[]): void;
  saveScheduleSnapshot(kitchenVersion: number, comparison: ScheduleComparisonResult): void;
}
