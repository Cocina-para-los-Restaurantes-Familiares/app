import { DatabaseSync } from 'node:sqlite';
import { DemoRepository } from '../domain/demo.repository.js';

export class SqliteDemoRepository implements DemoRepository {
  constructor(private readonly db: DatabaseSync) {}

  clearOperationalOrdersAndStations(): void {
    this.db.prepare('DELETE FROM kitchen_operations').run();
    this.db.prepare('DELETE FROM order_units').run();
    this.db.prepare('DELETE FROM orders').run();
    this.db.prepare('DELETE FROM exception_requests').run();
    this.db.prepare("UPDATE dining_tables SET status = 'libre'").run();
    this.db.prepare("UPDATE stations SET status = 'operativa', out_of_service_reason = NULL").run();
  }

  clearAllDemoTablesAndReset(): void {
    this.clearOperationalOrdersAndStations();
    this.db.prepare('DELETE FROM schedule_snapshots').run();
    this.db.prepare('DELETE FROM sync_conflicts').run();
  }
}
