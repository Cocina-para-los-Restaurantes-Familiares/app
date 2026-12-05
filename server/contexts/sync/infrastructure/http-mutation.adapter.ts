import { Request, Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { bumpSystemState, getDb, getSystemState, runImmediateTx } from '../../../db/connection.js';
import { maybePurgeControlTables } from '../../../services/maintenanceService.js';
import { getFullStateSnapshot } from './sqlite-state-snapshot.query.js';
import { ActorContext } from '../../../shared/domain/actor.vo.js';
import { ValidationError } from '../../../shared/domain/domain-error.js';
import { MutationAck } from '../../../types.js';
import { newId, nowIso } from '../../../utils/crypto.js';
import { broadcastStateSnapshot } from './websocket-hub.adapter.js';
import {
  MutationOutcome,
  RecordedVersionConflict,
  runIdempotentCoordinator,
  SyncMutationPort,
} from '../application/mutation-coordinator.service.js';

export type { MutationOutcome };

export function getMutationId(req: Request): string {
  const headerKey = req.header('Idempotency-Key');
  const bodyKey = (req.body as { clientMutationId?: string } | undefined)?.clientMutationId;
  return headerKey || (typeof bodyKey === 'string' && bodyKey) || newId();
}

function createSqliteSyncPort(db: DatabaseSync): SyncMutationPort {
  return {
    getSystemState: () => getSystemState(db),
    checkIdempotency: (clientMutationId, userId, endpoint) => {
      const existing = db
        .prepare('SELECT user_id, endpoint, response_json FROM idempotency_keys WHERE client_mutation_id = ?')
        .get(clientMutationId) as { user_id: string; endpoint: string; response_json: string } | undefined;
      if (!existing) return null;
      if (existing.user_id !== userId || existing.endpoint !== endpoint) {
        throw new ValidationError('Clave de idempotencia ya utilizada');
      }
      return JSON.parse(existing.response_json) as MutationAck;
    },
    saveIdempotency: (clientMutationId, userId, endpoint, ack) => {
      db.prepare(
        'INSERT OR IGNORE INTO idempotency_keys (client_mutation_id, user_id, endpoint, status, kitchen_version, event_seq, response_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        clientMutationId,
        userId,
        endpoint,
        ack.status,
        ack.kitchenVersion,
        ack.eventSeq,
        JSON.stringify(ack),
        ack.serverTime
      );
    },
  };
}

export function recordAuditEntry(
  db: DatabaseSync,
  kitchenVersion: number,
  eventSeq: number,
  actor: ActorContext,
  action: string,
  entityType: string,
  entityId: string,
  detail: string
): void {
  db.prepare(
    'INSERT INTO audit_logs (id, kitchen_version, event_seq, user_id, active_role, action, entity_type, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    newId(),
    kitchenVersion,
    eventSeq,
    actor.userId,
    actor.activeRole,
    action,
    entityType,
    entityId,
    detail,
    nowIso()
  );
}

export function assertExpectedKitchenVersion(
  db: DatabaseSync,
  expectedKitchenVersion: number | undefined,
  options: {
    conflictReason?: string;
    currentEntity?: unknown;
    recordConflict: {
      clientMutationId: string;
      actor: ActorContext;
      entityType: string;
      entityId: string;
      attemptedAction: string;
      rawBody: unknown;
    };
  }
): void {
  if (typeof expectedKitchenVersion !== 'number' || !Number.isSafeInteger(expectedKitchenVersion) || expectedKitchenVersion < 0) {
    throw new ValidationError('expectedKitchenVersion debe ser un entero no negativo');
  }
  const state = getSystemState(db);
  if (expectedKitchenVersion === state.kitchen_version) return;

  const c = options.recordConflict;
  db.prepare(
    'INSERT INTO sync_conflicts (id, client_mutation_id, user_id, active_role, entity_type, entity_id, attempted_action, expected_version, actual_version, conflict_reason, payload_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    newId(),
    c.clientMutationId,
    c.actor.userId,
    c.actor.activeRole,
    c.entityType,
    c.entityId,
    c.attemptedAction,
    expectedKitchenVersion,
    state.kitchen_version,
    options.conflictReason ?? 'Versión de cocina desactualizada',
    JSON.stringify(c.rawBody),
    'pendiente',
    nowIso()
  );

  bumpSystemState(db, false);
  throw new RecordedVersionConflict(
    options.conflictReason ??
      `Conflicto de versión: esperaba ${expectedKitchenVersion}, actual ${state.kitchen_version}`,
    options.currentEntity
  );
}

export function buildAcceptedOutcome(
  db: DatabaseSync,
  clientMutationId: string,
  actor: ActorContext,
  params: {
    httpStatus?: number;
    incrementKitchenVersion?: boolean;
    broadcast?: boolean;
    currentEntity?: unknown;
    audit?: { action: string; entityType: string; entityId: string; detail: string };
  }
): MutationOutcome {
  const sys = bumpSystemState(db, params.incrementKitchenVersion ?? true);
  if (params.audit) {
    recordAuditEntry(
      db,
      sys.kitchenVersion,
      sys.eventSeq,
      actor,
      params.audit.action,
      params.audit.entityType,
      params.audit.entityId,
      params.audit.detail
    );
  }
  return {
    httpStatus: params.httpStatus ?? 200,
    ack: {
      clientMutationId,
      status: 'accepted',
      kitchenVersion: sys.kitchenVersion,
      eventSeq: sys.eventSeq,
      serverTime: sys.serverTime,
      ...(params.currentEntity !== undefined ? { currentEntity: params.currentEntity } : {}),
    },
    broadcast: params.broadcast ?? true,
  };
}

export function executeIdempotentMutation(
  req: Request,
  res: Response,
  actor: ActorContext,
  endpoint: string,
  fn: (db: DatabaseSync, clientMutationId: string) => MutationOutcome
): void {
  const clientMutationId = getMutationId(req);

  const result = runImmediateTx((db) =>
    runIdempotentCoordinator(createSqliteSyncPort(db), actor, endpoint, clientMutationId, nowIso, () =>
      fn(db, clientMutationId)
    )
  );

  if (result.broadcast) {
    const db = getDb();
    const snapshot = getFullStateSnapshot(db);
    broadcastStateSnapshot(snapshot, result.ack.eventSeq, result.ack.kitchenVersion);
    maybePurgeControlTables();
  }

  res.status(result.httpStatus).json(result.ack);
}
