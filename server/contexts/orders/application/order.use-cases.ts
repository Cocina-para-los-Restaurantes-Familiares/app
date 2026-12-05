import { ConflictError, NotFoundError, ValidationError } from '../../../shared/domain/domain-error.js';
import {
  assertOrderCanBeCancelledPreStart,
  assertValidExceptionRequest,
  clampPriorityLevel,
  ExceptionDecision,
  ExceptionType,
} from '../domain/order.entity.js';
import { OrderRepository } from '../domain/order.repository.js';

export class DeliverOrderUseCase {
  constructor(private readonly repo: OrderRepository) {}

  execute(orderId: string, now: string): void {
    const order = this.repo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError('Pedido no encontrado');
    }
    this.repo.markOrderDelivered(orderId, now);
    this.repo.releaseTableIfNoOpenOrders(order.tableId);
  }
}

export class CancelOrderUseCase {
  constructor(private readonly repo: OrderRepository) {}

  execute(orderId: string, reason: string | undefined, now: string): { auditDetail: string } {
    const order = this.repo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError('Pedido no encontrado');
    }
    const nonPending = this.repo.countNonPendingOperations(orderId);
    assertOrderCanBeCancelledPreStart(order, nonPending);

    this.repo.markOrderCancelledPreStart(orderId, now);
    this.repo.releaseTableIfNoOpenOrders(order.tableId);

    return {
      auditDetail: reason?.trim() || 'Cancelado antes de iniciar cocina',
    };
  }
}

export class ChangeOrderPriorityUseCase {
  constructor(private readonly repo: OrderRepository) {}

  execute(orderId: string, priorityLevel: number, reason: string, now: string): { level: number } {
    if (!this.repo.findOrderById(orderId)) throw new NotFoundError('Pedido no encontrado');
    if (!Number.isFinite(priorityLevel)) throw new ValidationError('Prioridad inválida');
    const clamped = clampPriorityLevel(priorityLevel);
    this.repo.updateOrderPriority(orderId, clamped, reason.trim(), now);
    return { level: clamped };
  }
}

export class RequestExceptionUseCase {
  constructor(
    private readonly repo: OrderRepository,
    private readonly idGen: () => string
  ) {}

  execute(params: {
    orderId: string;
    requestedByUserId: string;
    requestType: ExceptionType;
    reason: string;
    now: string;
  }): string {
    assertValidExceptionRequest(params.orderId, params.reason);
    if (!this.repo.findOrderById(params.orderId)) throw new NotFoundError('Pedido no encontrado');
    if (!['modificar', 'cancelar', 'urgencia'].includes(params.requestType)) {
      throw new ValidationError('Tipo de excepción inválido');
    }
    const id = this.idGen();
    this.repo.insertExceptionRequest({
      id,
      orderId: params.orderId,
      requestedByUserId: params.requestedByUserId,
      requestType: params.requestType,
      reason: params.reason,
      now: params.now,
    });
    return id;
  }
}

export class ResolveExceptionUseCase {
  constructor(private readonly repo: OrderRepository) {}

  execute(params: {
    exceptionId: string;
    decision: ExceptionDecision;
    resolvedByUserId: string;
    resolutionNote?: string;
    now: string;
  }): void {
    const ex = this.repo.findExceptionById(params.exceptionId);
    if (!ex) {
      throw new NotFoundError('Excepción no encontrada');
    }
    if (ex.status !== 'pendiente') throw new ConflictError('La excepción ya fue resuelta');
    if (params.decision !== 'aprobada' && params.decision !== 'rechazada') {
      throw new ValidationError('Decisión inválida');
    }
    this.repo.resolveExceptionRequest({
      exceptionId: params.exceptionId,
      decision: params.decision,
      resolvedByUserId: params.resolvedByUserId,
      resolutionNote: params.resolutionNote ?? null,
      now: params.now,
    });
    if (params.decision === 'aprobada') {
      this.repo.applyApprovedExceptionToOrder(ex.orderId, ex.requestType, params.now);
    }
  }
}
