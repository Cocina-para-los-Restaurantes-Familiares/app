import { ConflictError, ValidationError } from '../../../shared/domain/domain-error.js';

export type OperationStatus = 'pendiente' | 'en_curso' | 'completada' | 'cancelada';

export interface KitchenOperationEntity {
  id: string;
  orderId: string;
  orderUnitId: string;
  dishId: string;
  tableId: string;
  stepOrder: number;
  courseWave: number;
  operationName: string;
  assignedStationId: string;
  status: OperationStatus;
  estimatedDurationMinutes: number;
  startedAt: string | null;
}

export function assertOperationCanStart(
  op: KitchenOperationEntity,
  incompletePrevStepsCount: number
): void {
  if (op.status !== 'pendiente') {
    throw new ConflictError(`La operación ya está en estado '${op.status}'`);
  }
  if (op.stepOrder > 1 && incompletePrevStepsCount > 0) {
    throw new ValidationError('Etapa previa aún no completada');
  }
}

export function assertOperationCanComplete(op: KitchenOperationEntity): void {
  if (op.status === 'completada') {
    throw new ConflictError('Operación ya completada por otro usuario');
  }
  if (op.status !== 'en_curso' || !op.startedAt) {
    throw new ValidationError('La operación debe estar en curso antes de completarse');
  }
}

export function computeActualDurationMinutes(
  startedAt: string | null,
  nowMs: number = Date.now()
): number {
  if (!startedAt) {
    throw new ValidationError('No se puede calcular duración observada sin marca de inicio');
  }
  const startedMs = Date.parse(startedAt);
  if (!Number.isFinite(startedMs) || !Number.isFinite(nowMs)) {
    throw new ValidationError('Marca temporal inválida para calcular duración observada');
  }
  const elapsedMin = (nowMs - startedMs) / 60000;
  return Math.max(0.5, Number(elapsedMin.toFixed(2)));
}

export function computeRemainingStationSlots(
  parallelCapacity: number,
  activeInProgressCount: number
): number {
  return Math.max(0, parallelCapacity - activeInProgressCount);
}
