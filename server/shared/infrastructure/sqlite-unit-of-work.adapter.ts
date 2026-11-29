import { DatabaseSync } from 'node:sqlite';
import { UnitOfWork } from '../domain/unit-of-work.port.js';

export class SqliteUnitOfWork implements UnitOfWork {
  constructor(private readonly db: DatabaseSync) {}

  runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors if already rolled back
      }
      throw err;
    }
  }
}
