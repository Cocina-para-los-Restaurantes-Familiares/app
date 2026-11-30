PRAGMA foreign_keys = ON;

-- ============================================================================
-- 1. PERSONAL, CARGOS (6 ROLES) Y SESIONES LOCALES
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  pin_hash TEXT NOT NULL,
  password_hash TEXT,
  default_station_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (default_station_id) REFERENCES stations(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS user_roles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role_code TEXT NOT NULL CHECK (
    role_code IN (
      'dueno',
      'admin_local',
      'chef_ejecutivo',
      'jefe_cocina',
      'cocinero',
      'mozo'
    )
  ),
  assigned_station_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, role_code),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_station_id) REFERENCES stations(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  active_role TEXT NOT NULL CHECK (
    active_role IN (
      'dueno',
      'admin_local',
      'chef_ejecutivo',
      'jefe_cocina',
      'cocinero',
      'mozo'
    )
  ),
  active_station_id TEXT,
  device_label TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (active_station_id) REFERENCES stations(id) ON DELETE SET NULL
);

-- ============================================================================
-- 2. ESTACIONES, CATÁLOGO DE PLATOS Y RECETAS POR ETAPAS (DAG / STEP ORDER)
-- ============================================================================

CREATE TABLE IF NOT EXISTS stations (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  parallel_capacity INTEGER NOT NULL DEFAULT 2 CHECK (parallel_capacity >= 1),
  status TEXT NOT NULL DEFAULT 'operativa' CHECK (status IN ('operativa', 'fuera_servicio')),
  out_of_service_reason TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  default_course_wave INTEGER NOT NULL DEFAULT 2 CHECK (default_course_wave IN (1, 2, 3)),
  price_pen REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS recipe_steps (
  id TEXT PRIMARY KEY,
  dish_id TEXT NOT NULL,
  step_order INTEGER NOT NULL CHECK (step_order >= 1),
  operation_name TEXT NOT NULL,
  batch_key TEXT NOT NULL,
  primary_station_id TEXT NOT NULL,
  fallback_station_id TEXT,
  base_duration_minutes REAL NOT NULL CHECK (base_duration_minutes > 0),
  depends_on_step_ids_json TEXT,
  step_family TEXT NOT NULL DEFAULT 'coccion',
  is_advance_prep_allowed INTEGER NOT NULL DEFAULT 0 CHECK (is_advance_prep_allowed IN (0, 1)),
  max_pass_wait_minutes REAL NOT NULL DEFAULT 5,
  requires_cook INTEGER NOT NULL DEFAULT 1 CHECK (requires_cook IN (0, 1)),
  requires_pase INTEGER NOT NULL DEFAULT 0 CHECK (requires_pase IN (0, 1)),
  ingredients_summary TEXT NOT NULL,
  instructions TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
  FOREIGN KEY (primary_station_id) REFERENCES stations(id),
  FOREIGN KEY (fallback_station_id) REFERENCES stations(id),
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

-- ============================================================================
-- 3. MESAS, COMANDAS, UNIDADES INDIVIDUALES Y OPERACIONES DE COCINA
-- ============================================================================

CREATE TABLE IF NOT EXISTS dining_tables (
  id TEXT PRIMARY KEY,
  table_number INTEGER NOT NULL UNIQUE,
  label TEXT NOT NULL,
  seats INTEGER NOT NULL DEFAULT 4,
  status TEXT NOT NULL DEFAULT 'libre' CHECK (status IN ('libre', 'ocupada', 'por_entregar'))
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL,
  waiter_id TEXT NOT NULL,
  diners_count INTEGER NOT NULL DEFAULT 2 CHECK (diners_count >= 1),
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (
    status IN (
      'pendiente',
      'en_preparacion',
      'parcialmente_listo',
      'listo_despacho',
      'entregado',
      'cancelado'
    )
  ),
  priority_level INTEGER NOT NULL DEFAULT 1 CHECK (priority_level BETWEEN 1 AND 3),
  priority_reason TEXT,
  notes TEXT,
  target_wave_gap_minutes INTEGER NOT NULL DEFAULT 5,
  entity_version INTEGER NOT NULL DEFAULT 1,
  locked_by_user_id TEXT,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  delivered_at TEXT,
  FOREIGN KEY (table_id) REFERENCES dining_tables(id),
  FOREIGN KEY (waiter_id) REFERENCES users(id),
  FOREIGN KEY (locked_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS service_groups (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  diners_count INTEGER NOT NULL DEFAULT 1 CHECK (diners_count >= 1),
  status TEXT NOT NULL DEFAULT 'comiendo_entrada' CHECK (
    status IN ('comiendo_entrada', 'listo_para_fondos', 'parcialmente_entregado', 'entregado')
  ),
  ready_signal_at TEXT,
  target_wait_minutes INTEGER NOT NULL DEFAULT 5,
  serve_together_preference INTEGER NOT NULL DEFAULT 1 CHECK (serve_together_preference IN (0, 1)),
  override_reason TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (table_id) REFERENCES dining_tables(id)
);

CREATE TABLE IF NOT EXISTS order_units (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  service_group_id TEXT,
  dish_id TEXT NOT NULL,
  unit_index INTEGER NOT NULL CHECK (unit_index >= 1),
  course_wave INTEGER NOT NULL DEFAULT 2 CHECK (course_wave IN (1, 2, 3)),
  special_notes TEXT,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (
    status IN ('pendiente', 'en_preparacion', 'lista', 'entregada', 'cancelada')
  ),
  estimated_ready_at TEXT,
  actual_ready_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id) REFERENCES dishes(id)
);

CREATE TABLE IF NOT EXISTS kitchen_operations (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  order_unit_id TEXT NOT NULL,
  recipe_step_id TEXT NOT NULL,
  dish_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  step_order INTEGER NOT NULL,
  course_wave INTEGER NOT NULL DEFAULT 2,
  operation_name TEXT NOT NULL,
  batch_key TEXT NOT NULL,
  assigned_station_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (
    status IN ('pendiente', 'en_curso', 'completada', 'cancelada')
  ),
  is_locked_in_progress INTEGER NOT NULL DEFAULT 0 CHECK (is_locked_in_progress IN (0, 1)),
  table_sync_signal TEXT NOT NULL DEFAULT 'disparar_ahora' CHECK (
    table_sync_signal IN ('esperar_ritmo_mesa', 'disparar_ahora', 'urgente')
  ),
  hold_until_minute REAL NOT NULL DEFAULT 0,
  estimated_duration_minutes REAL NOT NULL,
  prediction_source TEXT NOT NULL DEFAULT 'base' CHECK (prediction_source IN ('fm_v1', 'base')),
  model_version TEXT NOT NULL DEFAULT 'base-1.0',
  prediction_context_json TEXT,
  planned_start_minute REAL NOT NULL DEFAULT 0,
  planned_end_minute REAL NOT NULL DEFAULT 0,
  sequence_rank INTEGER NOT NULL DEFAULT 0,
  started_by_user_id TEXT,
  started_at TEXT,
  completed_by_user_id TEXT,
  completed_at TEXT,
  actual_duration_minutes REAL,
  entity_version INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (order_unit_id) REFERENCES order_units(id) ON DELETE CASCADE,
  FOREIGN KEY (recipe_step_id) REFERENCES recipe_steps(id),
  FOREIGN KEY (dish_id) REFERENCES dishes(id),
  FOREIGN KEY (table_id) REFERENCES dining_tables(id),
  FOREIGN KEY (assigned_station_id) REFERENCES stations(id),
  FOREIGN KEY (started_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (completed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ============================================================================
-- 4. EXCEPCIONES, PLANIFICACIÓN FJSSP/FIFO Y ENTRENAMIENTO FM
-- ============================================================================

CREATE TABLE IF NOT EXISTS exception_requests (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  order_unit_id TEXT,
  requested_by_user_id TEXT NOT NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('modificar', 'cancelar', 'urgencia')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'aprobada', 'rechazada')),
  resolved_by_user_id TEXT,
  resolution_note TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (order_unit_id) REFERENCES order_units(id) ON DELETE SET NULL,
  FOREIGN KEY (requested_by_user_id) REFERENCES users(id),
  FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS schedule_snapshots (
  id TEXT PRIMARY KEY,
  kitchen_version INTEGER NOT NULL,
  trigger_event TEXT NOT NULL,
  fjssp_makespan_min REAL NOT NULL,
  fifo_makespan_min REAL NOT NULL,
  fjssp_avg_wait_min REAL NOT NULL,
  fifo_avg_wait_min REAL NOT NULL,
  fjssp_table_dispersion_min REAL NOT NULL,
  fifo_table_dispersion_min REAL NOT NULL,
  budget_exhausted INTEGER NOT NULL DEFAULT 0 CHECK (budget_exhausted IN (0, 1)),
  compute_time_ms REAL NOT NULL,
  assignments_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fm_training_records (
  id TEXT PRIMARY KEY,
  operation_id TEXT,
  dish_id TEXT NOT NULL,
  station_id TEXT NOT NULL,
  course_wave INTEGER NOT NULL,
  concurrent_station_load INTEGER NOT NULL,
  kitchen_saturation_ratio REAL NOT NULL,
  peak_period TEXT NOT NULL CHECK (peak_period IN ('valle', 'hora_punta')),
  actual_duration_minutes REAL NOT NULL,
  data_origin TEXT NOT NULL DEFAULT 'sintetico_reproducible' CHECK (
    data_origin IN ('sintetico_reproducible', 'operacion_turno')
  ),
  created_at TEXT NOT NULL,
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
  FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE
);

-- Filas importadas desde datasets externos; no dependen del catálogo local.
CREATE TABLE IF NOT EXISTS fm_external_training_records (
  source_key TEXT PRIMARY KEY,
  dish_id TEXT NOT NULL,
  station_id TEXT NOT NULL,
  step_family TEXT NOT NULL,
  course_wave INTEGER NOT NULL,
  quantity_or_batch REAL NOT NULL,
  concurrent_station_load INTEGER NOT NULL,
  kitchen_saturation_ratio REAL NOT NULL,
  peak_period TEXT NOT NULL CHECK (peak_period IN ('valle', 'hora_punta')),
  base_duration_minutes REAL NOT NULL,
  actual_duration_minutes REAL NOT NULL,
  data_origin TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fm_import_batches (
  dataset_version TEXT PRIMARY KEY,
  rows_count INTEGER NOT NULL,
  imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fm_model_states (
  id TEXT PRIMARY KEY,
  model_version TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  training_rows_count INTEGER NOT NULL,
  validation_mae_min REAL NOT NULL,
  validation_mape_pct REAL NOT NULL,
  validation_r2 REAL NOT NULL,
  baseline_mae_min REAL,
  epochs_trained INTEGER,
  beats_baseline INTEGER CHECK (beats_baseline IN (0, 1)),
  weights_json TEXT NOT NULL,
  trained_at TEXT NOT NULL
);

-- ============================================================================
-- 5. CONTROL DE SINCRONIZACIÓN, IDEMPOTENCIA, CONFLICTOS Y AUDITORÍA
-- ============================================================================

CREATE TABLE IF NOT EXISTS system_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  kitchen_version INTEGER NOT NULL DEFAULT 1,
  event_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  client_mutation_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('accepted', 'duplicate', 'conflict', 'rejected')),
  kitchen_version INTEGER NOT NULL,
  event_seq INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY,
  client_mutation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  active_role TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  attempted_action TEXT NOT NULL,
  expected_version INTEGER,
  actual_version INTEGER NOT NULL,
  conflict_reason TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'resuelto', 'descartado')),
  resolved_by_user_id TEXT,
  resolution_note TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  kitchen_version INTEGER NOT NULL,
  event_seq INTEGER NOT NULL,
  user_id TEXT,
  active_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ============================================================================
-- 6. ÍNDICES DE RENDIMIENTO PARA CONSULTAS EN TIEMPO REAL
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_recipe_steps_dish_order ON recipe_steps(dish_id, step_order);
CREATE INDEX IF NOT EXISTS idx_orders_status_table ON orders(status, table_id);
CREATE INDEX IF NOT EXISTS idx_order_units_order_wave ON order_units(order_id, course_wave);
CREATE INDEX IF NOT EXISTS idx_kitchen_ops_station_status ON kitchen_operations(assigned_station_id, status, sequence_rank);
CREATE INDEX IF NOT EXISTS idx_kitchen_ops_order_unit ON kitchen_operations(order_id, order_unit_id, step_order);
CREATE INDEX IF NOT EXISTS idx_sync_conflicts_status ON sync_conflicts(status, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_seq ON audit_logs(event_seq DESC);

INSERT OR IGNORE INTO system_state (id, kitchen_version, event_seq, updated_at)
VALUES (1, 1, 0, '2026-11-27T00:00:00.000Z');
