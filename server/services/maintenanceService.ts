import { DatabaseSync } from 'node:sqlite';
import { runImmediateTx } from '../db/connection.js';

let mutationCounter = 0;

/**
 * Purga acotada de tablas de control para evitar crecimiento ilimitado de SQLite.
 * Mantiene los registros más recientes necesarios para auditoría, idempotencia e historial.
 */
export function purgeControlTables(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const offlineReplayCutoff = new Date(Date.parse(now) - 5 * 60 * 1000).toISOString();
  db.prepare(
    `DELETE FROM idempotency_keys
     WHERE created_at < ? AND client_mutation_id NOT IN (
       SELECT client_mutation_id FROM idempotency_keys ORDER BY created_at DESC LIMIT 500
     )`
  ).run(offlineReplayCutoff);

  db.prepare(
    `DELETE FROM audit_logs
     WHERE id NOT IN (
       SELECT id FROM audit_logs ORDER BY event_seq DESC LIMIT 1000
     )`
  ).run();

  db.prepare(
    `DELETE FROM schedule_snapshots
     WHERE id NOT IN (
       SELECT id FROM schedule_snapshots ORDER BY created_at DESC LIMIT 50
     )`
  ).run();

  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
}

export function maybePurgeControlTables(): void {
  mutationCounter += 1;
  if (mutationCounter >= 50) {
    mutationCounter = 0;
    try {
      runImmediateTx(purgeControlTables);
    } catch {
      // Non-fatal maintenance error
    }
  }
}
