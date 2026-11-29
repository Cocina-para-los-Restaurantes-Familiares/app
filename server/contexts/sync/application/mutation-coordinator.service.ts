import { ActorContext } from '../../../shared/domain/actor.vo.js';
import { DomainError } from '../../../shared/domain/domain-error.js';
import { MutationAck } from '../../../types.js';

export interface MutationOutcome {
  httpStatus: number;
  ack: MutationAck;
  broadcast: boolean;
}

export interface SyncMutationPort {
  getSystemState(): { kitchen_version: number; event_seq: number };
  checkIdempotency(clientMutationId: string): MutationAck | null;
  saveIdempotency(
    clientMutationId: string,
    userId: string,
    endpoint: string,
    ack: MutationAck
  ): void;
}

export function runIdempotentCoordinator(
  port: SyncMutationPort,
  actor: ActorContext,
  endpoint: string,
  clientMutationId: string,
  nowIsoFn: () => string,
  fn: () => MutationOutcome
): MutationOutcome {
  const dup = port.checkIdempotency(clientMutationId);
  if (dup) {
    return { httpStatus: 200, ack: dup, broadcast: false };
  }

  let outcome: MutationOutcome;
  try {
    outcome = fn();
  } catch (err) {
    if (err instanceof DomainError) {
      const state = port.getSystemState();
      outcome = {
        httpStatus: err.httpStatus,
        ack: {
          clientMutationId,
          status: err.code === 'CONFLICT' ? 'conflict' : 'rejected',
          kitchenVersion: state.kitchen_version,
          eventSeq: state.event_seq,
          serverTime: nowIsoFn(),
          reason: err.message,
          ...(err.details !== undefined ? { currentEntity: err.details } : {}),
        },
        broadcast: false,
      };
    } else {
      throw err;
    }
  }

  if (outcome.ack.status === 'accepted' || outcome.ack.status === 'conflict') {
    port.saveIdempotency(clientMutationId, actor.userId, endpoint, outcome.ack);
  }
  return outcome;
}
