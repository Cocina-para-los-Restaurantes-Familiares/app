import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATASET_VERSION = 'restaurant-kitchen-ticket-timings-v1';
const DATASET_FILENAME = 'restaurant-kitchen-ticket-timings-dataset-v1-sql-sqlite.sql';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface DatasetLine {
  line_id: number;
  dish: string;
  station: string;
  fired_at: string;
  quantity: number;
  target_seconds: number;
  cook_seconds: number;
}

const stationFamilies: Record<string, string> = {
  cold: 'frios',
  fryer: 'fritura',
  grill: 'coccion',
  oven: 'coccion',
  pastry: 'postre',
  saute: 'salteado',
};

function findDatasetPath(): string | undefined {
  const candidates = [
    path.resolve(process.cwd(), 'docs', DATASET_FILENAME),
    path.resolve(__dirname, '../../docs', DATASET_FILENAME),
    path.resolve(__dirname, '../docs', DATASET_FILENAME),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

/** Importa una vez las duraciones de cocción del dataset abierto incluido en docs/. */
export function importKitchenTimingsDataset(db: DatabaseSync): number {
  const alreadyImported = db
    .prepare('SELECT rows_count FROM fm_import_batches WHERE dataset_version = ?')
    .get(DATASET_VERSION) as { rows_count: number } | undefined;
  if (alreadyImported) return 0;

  const datasetPath = findDatasetPath();
  if (!datasetPath) return 0;

  const sourceDb = new DatabaseSync(':memory:');
  try {
    sourceDb.exec(fs.readFileSync(datasetPath, 'utf8'));
    const sourceRows = sourceDb
      .prepare(
        `SELECT l.id AS line_id, m.dish, l.station, l.fired_at, l.quantity,
                m.target_seconds, l.cook_seconds
         FROM ticket_lines l
         JOIN menu_items m ON m.id = l.menu_item_id
         WHERE l.cook_seconds > 0 AND l.quantity > 0
         ORDER BY l.fired_at, l.id`
      )
      .all() as unknown as DatasetLine[];

    const insertRow = db.prepare(
      `INSERT OR IGNORE INTO fm_external_training_records (
        source_key, dish_id, station_id, step_family, course_wave, quantity_or_batch,
        concurrent_station_load, kitchen_saturation_ratio, peak_period,
        base_duration_minutes, actual_duration_minutes, data_origin, created_at
      ) VALUES (?, ?, ?, ?, 2, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const stationIntervals = new Map<string, Array<{ start: number; end: number }>>();
    for (const row of sourceRows) {
      const start = Date.parse(row.fired_at.replace(' ', 'T'));
      const interval = { start, end: start + Number(row.cook_seconds) * 1000 };
      const intervals = stationIntervals.get(row.station) ?? [];
      intervals.push(interval);
      stationIntervals.set(row.station, intervals);
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const row of sourceRows) {
        const family = stationFamilies[row.station];
        if (!family) continue;
        const start = Date.parse(row.fired_at.replace(' ', 'T'));
        const load = (stationIntervals.get(row.station) ?? []).filter(
          (interval) => interval.start <= start && interval.end > start
        ).length;
        const hour = Number(row.fired_at.slice(11, 13));
        const peak = (hour >= 11 && hour < 15) || (hour >= 17 && hour < 22);
        insertRow.run(
          `${DATASET_VERSION}:${row.line_id}`,
          `external:${row.dish.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          `external:${row.station}`,
          family,
          Number(row.quantity),
          Math.max(0, load - 1),
          Math.min(1.5, load / 2),
          peak ? 'hora_punta' : 'valle',
          Number(row.target_seconds) / 60,
          Number(row.cook_seconds) / 60,
          DATASET_VERSION,
          new Date().toISOString()
        );
      }
      const importedCount = db
        .prepare('SELECT COUNT(*) AS count FROM fm_external_training_records WHERE data_origin = ?')
        .get(DATASET_VERSION) as { count: number };
      db.prepare('INSERT INTO fm_import_batches (dataset_version, rows_count, imported_at) VALUES (?, ?, ?)').run(
        DATASET_VERSION,
        Number(importedCount.count),
        new Date().toISOString()
      );
      db.exec('COMMIT');
      return Number(importedCount.count);
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    sourceDb.close();
  }
}
