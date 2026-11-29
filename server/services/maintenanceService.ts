import { DatabaseSync } from 'node:sqlite';

let mutationCounter = 0;

/**
 * Purga acotada de tablas de control para evitar crecimiento ilimitado de SQLite.
 * Mantiene los registros más recientes necesarios para auditoría, idempotencia e historial.
 */
export function purgeControlTables(db: DatabaseSync): void {
  const now = new Date().toISOString();

  db.prepare(
    `DELETE FROM idempotency_keys
     WHERE client_mutation_id NOT IN (
       SELECT client_mutation_id FROM idempotency_keys ORDER BY created_at DESC LIMIT 500
     )`
  ).run();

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

export function maybePurgeControlTables(db: DatabaseSync): void {
  mutationCounter += 1;
  if (mutationCounter >= 50) {
    mutationCounter = 0;
    try {
      purgeControlTables(db);
    } catch {
      // Non-fatal maintenance error
    }
  }
}
