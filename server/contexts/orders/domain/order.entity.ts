import { ConflictError, ValidationError } from '../../../shared/domain/domain-error.js';
export { computeKitchenSaturation } from '../../../shared/domain/kitchen-saturation.vo.js';

export type OrderStatus =
  | 'pendiente'
  | 'en_preparacion'
  | 'parcialmente_listo'
  | 'listo_despacho'
  | 'entregado'
  | 'cancelado';

export type ExceptionType = 'modificar' | 'cancelar' | 'urgencia';
export type ExceptionDecision = 'aprobada' | 'rechazada';

export interface OrderSummary {
  id: string;
  tableId: string;
  status: OrderStatus;
  priorityLevel: number;
}

export function assertOrderCanBeCancelledPreStart(
  order: OrderSummary,
  nonPendingOpsCount: number
): void {
  if (order.status === 'cancelado' || order.status === 'entregado') {
    throw new ConflictError(`El pedido ya está ${order.status}`);
  }
  if (nonPendingOpsCount > 0) {
    throw new ConflictError(
      'Cocina ya inició al menos un plato; solicita una excepción al Chef Ejecutivo'
    );
  }
}

export function clampPriorityLevel(level: number): number {
  return Math.max(1, Math.min(3, Number(level)));
}

export function assertValidExceptionRequest(orderId?: string, reason?: string): void {
  if (!orderId || !reason) {
    throw new ValidationError('orderId y reason requeridos');
  }
}
