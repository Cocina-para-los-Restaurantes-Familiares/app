import { KitchenOperationEntity } from './kitchen-operation.entity.js';

export interface BatchCandidateOperation {
  id: string;
  orderId: string;
  orderUnitId: string;
  stepOrder: number;
}

export interface OperationRepository {
  findOperationById(opId: string): KitchenOperationEntity | null;
  findRawOperationRow(opId: string): Record<string, unknown> | null;
  countIncompletePreviousSteps(orderUnitId: string, stepOrder: number): number;

  markOperationInProgress(opId: string, userId: string, now: string): void;
  markUnitAndOrderInProgress(orderUnitId: string, orderId: string, now: string): void;

  listPendingBatchCandidates(stationId: string, batchKey: string): BatchCandidateOperation[];
  getStationCapacityAndActiveLoad(stationId: string): {
    parallelCapacity: number;
    activeInProgressCount: number;
  };
  getKitchenLoadSnapshot(): {
    activeOpsCount: number;
    totalOperationalCapacity: number;
  };

  markOperationCompleted(opId: string, userId: string, actualMinutes: number, now: string): void;
  recordFmTrainingSample(params: {
    operationId: string;
    dishId: string;
    stationId: string;
    courseWave: number;
    concurrentStationLoad: number;
    kitchenSaturationRatio: number;
    peakPeriod: 'valle' | 'hora_punta';
    actualMinutes: number;
    now: string;
  }): void;

  syncOrderAndTableProgressOnCompletion(
    orderUnitId: string,
    orderId: string,
    tableId: string,
    now: string
  ): void;
}
