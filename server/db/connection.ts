import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let dbInstance: DatabaseSync | null = null;

function migrateExecutiveChefRole(db: DatabaseSync, schemaSql: string): void {
  const legacyRole = 'jefe_cocina';
  db.exec('BEGIN IMMEDIATE;');
  try {
    const legacyTables = db.prepare(
      "SELECT 1 FROM sqlite_schema WHERE name IN ('user_roles', 'sessions') AND instr(sql, ?) > 0"
    ).get(legacyRole);

    if (legacyTables) {
      db.exec(`
        ALTER TABLE user_roles RENAME TO legacy_user_roles;
        ALTER TABLE sessions RENAME TO legacy_sessions;
        DROP INDEX IF EXISTS idx_user_roles_user;
        DROP INDEX IF EXISTS idx_sessions_user;
      `);
      db.exec(schemaSql);
      db.prepare(`
        INSERT INTO user_roles (id, user_id, role_code, assigned_station_id, created_at)
        SELECT id, user_id, CASE WHEN role_code = ? THEN 'chef_ejecutivo' ELSE role_code END,
               assigned_station_id, created_at
        FROM legacy_user_roles AS role
        WHERE role_code <> ? OR NOT EXISTS (
          SELECT 1 FROM legacy_user_roles AS existing
          WHERE existing.user_id = role.user_id AND existing.role_code = 'chef_ejecutivo'
        )
      `).run(legacyRole, legacyRole);
      db.prepare(`
        INSERT INTO sessions (id, user_id, active_role, active_station_id, device_label, expires_at, created_at, last_seen_at)
        SELECT id, user_id, CASE WHEN active_role = ? THEN 'chef_ejecutivo' ELSE active_role END,
               active_station_id, device_label, expires_at, created_at, last_seen_at
        FROM legacy_sessions
      `).run(legacyRole);
      db.exec('DROP TABLE legacy_sessions; DROP TABLE legacy_user_roles;');

      for (const table of ['audit_logs', 'sync_conflicts']) {
        db.prepare(`UPDATE ${table} SET active_role = 'chef_ejecutivo' WHERE active_role = ?`).run(legacyRole);
      }
      db.prepare(`
        UPDATE stations SET out_of_service_reason = 'Contingencia declarada por Chef Ejecutivo'
        WHERE out_of_service_reason = ?
      `).run('Contingencia declarada por Jefe de Cocina');
    }

    // El identificador interno anterior se conserva en instalaciones existentes
    // para que sesiones, auditoría y operaciones sigan apuntando a la misma cuenta.
    db.exec(`
      UPDATE users SET username = 'carlos.chef'
      WHERE id = 'usr-jefe' AND username = 'carlos.jefe'
        AND NOT EXISTS (SELECT 1 FROM users WHERE username = 'carlos.chef');
    `);
    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

export function getDbPath(): string {
  if (process.env.DB_PATH) return process.env.DB_PATH;
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'cocina-flujo.sqlite');
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = getDbPath();
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  const candidatePaths = [
    path.join(__dirname, 'schema.sql'),
    path.resolve(process.cwd(), 'server/db/schema.sql'),
  ];
  const schemaPath = candidatePaths.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error('No se encontró schema.sql en server/db/schema.sql');
  }
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schemaSql);
  migrateExecutiveChefRole(db, schemaSql);

  // Migración segura para bases SQLite existentes sin las columnas extendidas de FM
  const fmCols = db.prepare('PRAGMA table_info(fm_model_states)').all() as Array<{ name: string }>;
  const fmColNames = new Set(fmCols.map((c) => c.name));
  if (!fmColNames.has('baseline_mae_min')) {
    db.exec('ALTER TABLE fm_model_states ADD COLUMN baseline_mae_min REAL;');
  }
  if (!fmColNames.has('epochs_trained')) {
    db.exec('ALTER TABLE fm_model_states ADD COLUMN epochs_trained INTEGER;');
  }
  if (!fmColNames.has('beats_baseline')) {
    db.exec('ALTER TABLE fm_model_states ADD COLUMN beats_baseline INTEGER;');
  }

  const koCols = db.prepare('PRAGMA table_info(kitchen_operations)').all() as Array<{ name: string }>;
  const koColNames = new Set(koCols.map((c) => c.name));
  if (!koColNames.has('prediction_context_json')) {
    db.exec('ALTER TABLE kitchen_operations ADD COLUMN prediction_context_json TEXT;');
  }

  const fmRecCols = db.prepare('PRAGMA table_info(fm_training_records)').all() as Array<{ name: string }>;
  const fmRecColNames = new Set(fmRecCols.map((c) => c.name));
  if (!fmRecColNames.has('operation_id')) {
    db.exec('ALTER TABLE fm_training_records ADD COLUMN operation_id TEXT;');
  }
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_fm_training_operation ON fm_training_records(operation_id) WHERE operation_id IS NOT NULL;'
  );

  const rsCols = db.prepare('PRAGMA table_info(recipe_steps)').all() as Array<{ name: string }>;
  const rsColNames = new Set(rsCols.map((c) => c.name));
  if (!rsColNames.has('depends_on_step_ids_json')) {
    db.exec('ALTER TABLE recipe_steps ADD COLUMN depends_on_step_ids_json TEXT;');
  }
  if (!rsColNames.has('step_family')) {
    db.exec("ALTER TABLE recipe_steps ADD COLUMN step_family TEXT NOT NULL DEFAULT 'coccion';");
  }
  if (!rsColNames.has('is_advance_prep_allowed')) {
    db.exec('ALTER TABLE recipe_steps ADD COLUMN is_advance_prep_allowed INTEGER NOT NULL DEFAULT 0;');
  }
  if (!rsColNames.has('max_pass_wait_minutes')) {
    db.exec('ALTER TABLE recipe_steps ADD COLUMN max_pass_wait_minutes REAL NOT NULL DEFAULT 5;');
  }
  if (!rsColNames.has('requires_cook')) {
    db.exec('ALTER TABLE recipe_steps ADD COLUMN requires_cook INTEGER NOT NULL DEFAULT 1;');
  }
  if (!rsColNames.has('requires_pase')) {
    db.exec('ALTER TABLE recipe_steps ADD COLUMN requires_pase INTEGER NOT NULL DEFAULT 0;');
  }

  const ouCols = db.prepare('PRAGMA table_info(order_units)').all() as Array<{ name: string }>;
  const ouColNames = new Set(ouCols.map((c) => c.name));
  if (!ouColNames.has('service_group_id')) {
    db.exec('ALTER TABLE order_units ADD COLUMN service_group_id TEXT;');
  }

  dbInstance = db;
  return dbInstance;
}

/**
 * Ejecuta una función dentro de una transacción `BEGIN IMMEDIATE`
 * garantizando serialización estricta de escrituras ("primera escritura gana").
 */
export function runImmediateTx<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if already rolled back
    }
    throw err;
  }
}

export function getSystemState(db: DatabaseSync): { kitchen_version: number; event_seq: number } {
  const row = db.prepare('SELECT kitchen_version, event_seq FROM system_state WHERE id = 1').get() as
    | { kitchen_version: number; event_seq: number }
    | undefined;
  return row ? { kitchen_version: Number(row.kitchen_version), event_seq: Number(row.event_seq) } : { kitchen_version: 1, event_seq: 0 };
}

export function bumpSystemState(
  db: DatabaseSync,
  incrementKitchenVersion = true
): { kitchenVersion: number; eventSeq: number; serverTime: string } {
  const now = new Date().toISOString();
  if (incrementKitchenVersion) {
    db.prepare(
      'UPDATE system_state SET kitchen_version = kitchen_version + 1, event_seq = event_seq + 1, updated_at = ? WHERE id = 1'
    ).run(now);
  } else {
    db.prepare('UPDATE system_state SET event_seq = event_seq + 1, updated_at = ? WHERE id = 1').run(now);
  }
  const state = getSystemState(db);
  return {
    kitchenVersion: state.kitchen_version,
    eventSeq: state.event_seq,
    serverTime: now,
  };
}
