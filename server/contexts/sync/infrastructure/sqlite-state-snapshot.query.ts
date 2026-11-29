import { DatabaseSync } from 'node:sqlite';
import { getSystemState } from '../../../db/connection.js';
import { SqlitePlanningRepository } from '../../planning/infrastructure/sqlite-planning.repository.js';

export function getFullStateSnapshot(db: DatabaseSync) {
  const sys = getSystemState(db);

  const stations = db
    .prepare('SELECT id, code, name, parallel_capacity, status, out_of_service_reason, updated_at FROM stations ORDER BY name ASC')
    .all();

  const dishes = db
    .prepare('SELECT id, code, name, category, default_course_wave, price_pen, is_active, updated_at FROM dishes ORDER BY default_course_wave ASC, name ASC')
    .all() as Array<Record<string, unknown>>;

  const recipeSteps = db
    .prepare(
      `SELECT rs.*, s1.name AS primary_station_name, s2.name AS fallback_station_name
       FROM recipe_steps rs
       JOIN stations s1 ON s1.id = rs.primary_station_id
       LEFT JOIN stations s2 ON s2.id = rs.fallback_station_id
       ORDER BY rs.dish_id, rs.step_order ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const stepsByDish = new Map<string, Array<Record<string, unknown>>>();
  for (const st of recipeSteps) {
    const dId = String(st.dish_id);
    if (!stepsByDish.has(dId)) stepsByDish.set(dId, []);
    stepsByDish.get(dId)!.push(st);
  }
  const enrichedDishes = dishes.map((d) => ({
    ...d,
    recipeSteps: stepsByDish.get(String(d.id)) ?? [],
  }));

  const tables = db
    .prepare('SELECT id, table_number, label, seats, status FROM dining_tables ORDER BY table_number ASC')
    .all();

  const orders = db
    .prepare(
      `SELECT o.*, dt.label AS table_label, dt.table_number, u.full_name AS waiter_name
       FROM orders o
       JOIN dining_tables dt ON dt.id = o.table_id
       JOIN users u ON u.id = o.waiter_id
       WHERE o.status != 'cancelado'
       ORDER BY o.created_at DESC
       LIMIT 60`
    )
    .all() as Array<Record<string, unknown>>;

  const orderUnits = db
    .prepare(
      `SELECT ou.*, d.name AS dish_name, d.code AS dish_code
       FROM order_units ou
       JOIN dishes d ON d.id = ou.dish_id
       ORDER BY ou.course_wave ASC, ou.unit_index ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const unitsByOrder = new Map<string, Array<Record<string, unknown>>>();
  for (const u of orderUnits) {
    const oId = String(u.order_id);
    if (!unitsByOrder.has(oId)) unitsByOrder.set(oId, []);
    unitsByOrder.get(oId)!.push(u);
  }

  const operations = db
    .prepare(
      `SELECT ko.*, d.name AS dish_name, dt.label AS table_label, dt.table_number,
              s.name AS station_name, o.priority_level, o.priority_reason,
              rs.ingredients_summary, rs.instructions,
              u1.full_name AS started_by_name, u2.full_name AS completed_by_name
       FROM kitchen_operations ko
       JOIN orders o ON o.id = ko.order_id
       JOIN dishes d ON d.id = ko.dish_id
       JOIN dining_tables dt ON dt.id = ko.table_id
       JOIN stations s ON s.id = ko.assigned_station_id
       JOIN recipe_steps rs ON rs.id = ko.recipe_step_id
       LEFT JOIN users u1 ON u1.id = ko.started_by_user_id
       LEFT JOIN users u2 ON u2.id = ko.completed_by_user_id
       WHERE ko.status != 'cancelada' AND o.status != 'cancelado'
       ORDER BY ko.sequence_rank ASC, ko.planned_start_minute ASC`
    )
    .all();

  const enrichedOrders = orders.map((o) => ({
    ...o,
    units: unitsByOrder.get(String(o.id)) ?? [],
  }));

  const exceptions = db
    .prepare(
      `SELECT er.*, o.table_id, dt.label AS table_label,
              u1.full_name AS requested_by_name, u2.full_name AS resolved_by_name
       FROM exception_requests er
       JOIN orders o ON o.id = er.order_id
       JOIN dining_tables dt ON dt.id = o.table_id
       JOIN users u1 ON u1.id = er.requested_by_user_id
       LEFT JOIN users u2 ON u2.id = er.resolved_by_user_id
       ORDER BY er.created_at DESC
       LIMIT 30`
    )
    .all();

  const conflicts = db
    .prepare(
      `SELECT sc.*, u1.full_name AS user_name, u2.full_name AS resolved_by_name
       FROM sync_conflicts sc
       JOIN users u1 ON u1.id = sc.user_id
       LEFT JOIN users u2 ON u2.id = sc.resolved_by_user_id
       ORDER BY sc.created_at DESC
       LIMIT 30`
    )
    .all();

  const latestSnapshotRow = db
    .prepare('SELECT * FROM schedule_snapshots ORDER BY created_at DESC LIMIT 1')
    .get() as Record<string, unknown> | undefined;

  let latestSchedule = null;
  if (latestSnapshotRow) {
    const parsed = JSON.parse(String(latestSnapshotRow.assignments_json)) as {
      fjssp: unknown[];
      fifo: unknown[];
    };
    latestSchedule = {
      id: latestSnapshotRow.id,
      kitchenVersion: Number(latestSnapshotRow.kitchen_version),
      triggerEvent: String(latestSnapshotRow.trigger_event),
      fjsspMakespanMin: Number(latestSnapshotRow.fjssp_makespan_min),
      fifoMakespanMin: Number(latestSnapshotRow.fifo_makespan_min),
      fjsspAvgWaitMin: Number(latestSnapshotRow.fjssp_avg_wait_min),
      fifoAvgWaitMin: Number(latestSnapshotRow.fifo_avg_wait_min),
      fjsspTableDispersionMin: Number(latestSnapshotRow.fjssp_table_dispersion_min),
      fifoTableDispersionMin: Number(latestSnapshotRow.fifo_table_dispersion_min),
      budgetExhausted: Boolean(latestSnapshotRow.budget_exhausted),
      computeTimeMs: Number(latestSnapshotRow.compute_time_ms),
      fjsspAssignments: parsed.fjssp,
      fifoAssignments: parsed.fifo,
      createdAt: String(latestSnapshotRow.created_at),
    };
  }

  const fmModel = new SqlitePlanningRepository(db).getActiveFmModel()?.metrics ?? null;

  const auditLogs = db
    .prepare(
      `SELECT al.*, u.full_name AS user_name
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ORDER BY al.event_seq DESC
       LIMIT 40`
    )
    .all();

  const usersRaw = db
    .prepare('SELECT id, full_name, username, default_station_id, is_active, created_at FROM users ORDER BY full_name ASC')
    .all() as Array<Record<string, unknown>>;
  const rolesRaw = db
    .prepare(
      `SELECT ur.*, s.name AS station_name
       FROM user_roles ur
       LEFT JOIN stations s ON s.id = ur.assigned_station_id`
    )
    .all() as Array<Record<string, unknown>>;

  const rolesByUser = new Map<string, Array<Record<string, unknown>>>();
  for (const r of rolesRaw) {
    const uid = String(r.user_id);
    if (!rolesByUser.has(uid)) rolesByUser.set(uid, []);
    rolesByUser.get(uid)!.push(r);
  }
  const users = usersRaw.map((u) => ({
    ...u,
    roles: rolesByUser.get(String(u.id)) ?? [],
  }));

  return {
    kitchenVersion: sys.kitchen_version,
    eventSeq: sys.event_seq,
    serverTime: new Date().toISOString(),
    stations,
    dishes: enrichedDishes,
    tables,
    orders: enrichedOrders,
    operations,
    exceptions,
    conflicts,
    latestSchedule,
    fmModel,
    auditLogs,
    users,
  };
}
