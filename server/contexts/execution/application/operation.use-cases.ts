import { ConflictError, ForbiddenError, NotFoundError } from '../../../shared/domain/domain-error.js';
import { computeKitchenSaturation } from '../../../shared/domain/kitchen-saturation.vo.js';
import { SCHEDULER_CONFIG } from '../../planning/domain/planning.config.js';
import {
  assertOperationCanComplete,
  assertOperationCanStart,
  computeActualDurationMinutes,
  computeRemainingStationSlots,
} from '../domain/kitchen-operation.entity.js';
import { OperationRepository } from '../domain/operation.repository.js';

function assertStationAccess(stationId: string, allowedStationId?: string | null): void {
  if (allowedStationId !== undefined && stationId !== allowedStationId) {
    throw new ForbiddenError('La operación pertenece a otra estación');
  }
}

export class StartOperationUseCase {
  constructor(private readonly repo: OperationRepository) {}

  execute(opId: string, userId: string, now: string, allowedStationId?: string | null): {
    operationName: string;
    updatedEntity: Record<string, unknown> | null;
  } {
    const op = this.repo.findOperationById(opId);
    if (!op) {
      throw new NotFoundError('Operación no encontrada');
    }

    assertStationAccess(op.assignedStationId, allowedStationId);
    const prevIncomplete =
      op.stepOrder > 1 ? this.repo.countIncompletePreviousSteps(op.orderUnitId, op.stepOrder) : 0;
    assertOperationCanStart(op, prevIncomplete);
    const { parallelCapacity, activeInProgressCount } = this.repo.getStationCapacityAndActiveLoad(op.assignedStationId);
    if (computeRemainingStationSlots(parallelCapacity, activeInProgressCount) === 0) {
      throw new ConflictError('La estación no tiene capacidad disponible');
    }

    this.repo.markOperationInProgress(opId, userId, now);
    this.repo.markUnitAndOrderInProgress(op.orderUnitId, op.orderId, now);

    return {
      operationName: op.operationName,
      updatedEntity: this.repo.findRawOperationRow(opId),
    };
  }
}

export class BatchStartOperationsUseCase {
  constructor(private readonly repo: OperationRepository) {}

  execute(
    stationId: string,
    batchKey: string,
    userId: string,
    now: string,
    allowedStationId?: string | null
  ): string[] {
    assertStationAccess(stationId, allowedStationId);
    const candidates = this.repo.listPendingBatchCandidates(stationId, batchKey);
    const { parallelCapacity, activeInProgressCount } =
      this.repo.getStationCapacityAndActiveLoad(stationId);
    const remainingSlots = computeRemainingStationSlots(parallelCapacity, activeInProgressCount);

    const startedIds: string[] = [];
    for (const c of candidates) {
      if (startedIds.length >= remainingSlots) break;
      if (c.stepOrder > 1 && this.repo.countIncompletePreviousSteps(c.orderUnitId, c.stepOrder) > 0) {
        continue;
      }
      startedIds.push(c.id);
      this.repo.markOperationInProgress(c.id, userId, now);
      this.repo.markUnitAndOrderInProgress(c.orderUnitId, c.orderId, now);
    }

    return startedIds;
  }
}

export class CompleteOperationUseCase {
  constructor(private readonly repo: OperationRepository) {}

  execute(opId: string, userId: string, now: string, allowedStationId?: string | null): { actualMinutes: number } {
    const op = this.repo.findOperationById(opId);
    if (!op) {
      throw new NotFoundError('Operación no encontrada');
    }

    assertStationAccess(op.assignedStationId, allowedStationId);
    assertOperationCanComplete(op);

    const nowMs = Date.parse(now);
    const actualMinutes = computeActualDurationMinutes(
      op.startedAt,
      Number.isFinite(nowMs) ? nowMs : Date.now()
    );
    const { activeInProgressCount } = this.repo.getStationCapacityAndActiveLoad(op.assignedStationId);
    const { activeOpsCount, totalOperationalCapacity } = this.repo.getKitchenLoadSnapshot();
    const { satRatio, peakPeriod } = computeKitchenSaturation(
      activeOpsCount,
      totalOperationalCapacity,
      SCHEDULER_CONFIG.peakSaturationThreshold
    );

    this.repo.markOperationCompleted(opId, userId, actualMinutes, now);

    this.repo.recordFmTrainingSample({
      operationId: opId,
      dishId: op.dishId,
      stationId: op.assignedStationId,
      courseWave: op.courseWave,
      concurrentStationLoad: Math.max(1, activeInProgressCount),
      kitchenSaturationRatio: satRatio,
      peakPeriod,
      actualMinutes,
      now,
    });

    this.repo.syncOrderAndTableProgressOnCompletion(op.orderUnitId, op.orderId, op.tableId, now);
    return { actualMinutes };
  }
}
