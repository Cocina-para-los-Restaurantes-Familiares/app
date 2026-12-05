import { ConflictError } from '../../../shared/domain/domain-error.js';
import { DatabaseSync } from 'node:sqlite';
import { RoleCode } from '../../../shared/domain/actor.vo.js';
import { newId } from '../../../utils/crypto.js';
import { IamRepository } from '../domain/iam.repository.js';
import { SessionWithRoles } from '../domain/session.entity.js';
import { UserCredentials, UserProfile, UserRoleInfo } from '../domain/user.entity.js';

export class SqliteIamRepository implements IamRepository {
  constructor(private readonly db: DatabaseSync) {}

  listActiveProfiles(): UserProfile[] {
    const users = this.db
      .prepare(
        'SELECT id, full_name, username, default_station_id FROM users WHERE is_active = 1 ORDER BY full_name ASC'
      )
      .all() as Array<{
      id: string;
      full_name: string;
      username: string;
      default_station_id: string | null;
    }>;

    const roles = this.db
      .prepare(
        `SELECT ur.user_id, ur.role_code, ur.assigned_station_id, s.name AS station_name
         FROM user_roles ur
         LEFT JOIN stations s ON s.id = ur.assigned_station_id`
      )
      .all() as Array<{
      user_id: string;
      role_code: RoleCode;
      assigned_station_id: string | null;
      station_name: string | null;
    }>;

    const rolesByUser = new Map<string, UserRoleInfo[]>();
    for (const r of roles) {
      let list = rolesByUser.get(r.user_id);
      if (!list) {
        list = [];
        rolesByUser.set(r.user_id, list);
      }
      list.push({
        roleCode: r.role_code,
        assignedStationId: r.assigned_station_id,
        stationName: r.station_name,
      });
    }

    return users.map((u) => ({
      id: u.id,
      fullName: u.full_name,
      username: u.username,
      defaultStationId: u.default_station_id,
      roles: rolesByUser.get(u.id) ?? [],
    }));
  }

  findActiveUserById(userId: string): UserCredentials | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ? AND is_active = 1')
      .get(userId) as
      | {
          id: string;
          full_name: string;
          username: string;
          pin_hash: string;
          password_hash: string | null;
          default_station_id: string | null;
        }
      | undefined;
    return row ? this.mapCredentials(row) : null;
  }

  findActiveUserByUsername(username: string): UserCredentials | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE username = ? AND is_active = 1')
      .get(username) as
      | {
          id: string;
          full_name: string;
          username: string;
          pin_hash: string;
          password_hash: string | null;
          default_station_id: string | null;
        }
      | undefined;
    return row ? this.mapCredentials(row) : null;
  }

  getUserRoles(userId: string): UserRoleInfo[] {
    const rows = this.db
      .prepare(
        `SELECT ur.role_code, ur.assigned_station_id, s.name AS station_name
         FROM user_roles ur
         LEFT JOIN stations s ON s.id = ur.assigned_station_id
         WHERE ur.user_id = ?`
      )
      .all(userId) as Array<{
      role_code: RoleCode;
      assigned_station_id: string | null;
      station_name: string | null;
    }>;

    return rows.map((r) => ({
      roleCode: r.role_code,
      assignedStationId: r.assigned_station_id,
      stationName: r.station_name,
    }));
  }

  getUserRole(userId: string, roleCode: RoleCode): UserRoleInfo | null {
    const row = this.db
      .prepare(
        `SELECT ur.role_code, ur.assigned_station_id, s.name AS station_name
         FROM user_roles ur
         LEFT JOIN stations s ON s.id = ur.assigned_station_id
         WHERE ur.user_id = ? AND ur.role_code = ?`
      )
      .get(userId, roleCode) as
      | {
          role_code: RoleCode;
          assigned_station_id: string | null;
          station_name: string | null;
        }
      | undefined;

    if (!row) return null;
    return {
      roleCode: row.role_code,
      assignedStationId: row.assigned_station_id,
      stationName: row.station_name,
    };
  }

  createSession(params: {
    sessionId: string;
    userId: string;
    activeRole: RoleCode;
    activeStationId: string | null;
    deviceLabel: string;
    expiresAt: string;
    now: string;
  }): void {
    this.db
      .prepare(
        'INSERT INTO sessions (id, user_id, active_role, active_station_id, device_label, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        params.sessionId,
        params.userId,
        params.activeRole,
        params.activeStationId,
        params.deviceLabel,
        params.expiresAt,
        params.now,
        params.now
      );
  }

  findSessionById(sessionId: string): SessionWithRoles | null {
    const row = this.db
      .prepare(
        `SELECT s.id AS session_id, s.user_id, s.active_role, s.active_station_id, s.expires_at,
                u.full_name, u.username, u.default_station_id, u.is_active
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(sessionId) as
      | {
          session_id: string;
          user_id: string;
          active_role: RoleCode;
          active_station_id: string | null;
          expires_at: string;
          full_name: string;
          username: string;
          default_station_id: string | null;
          is_active: number;
        }
      | undefined;

    if (!row) return null;
    return {
      actor: {
        sessionId: row.session_id,
        userId: row.user_id,
        fullName: row.full_name,
        username: row.username,
        activeRole: row.active_role,
        activeStationId: row.active_station_id,
        defaultStationId: row.default_station_id,
      },
      expiresAt: row.expires_at,
      isActive: Boolean(row.is_active),
      roles: this.getUserRoles(row.user_id),
    };
  }

  touchSession(sessionId: string, now: string): void {
    this.db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now, sessionId);
  }

  updateSessionProfile(
    sessionId: string,
    roleCode: RoleCode,
    stationId: string | null,
    now: string
  ): void {
    this.db
      .prepare('UPDATE sessions SET active_role = ?, active_station_id = ?, last_seen_at = ? WHERE id = ?')
      .run(roleCode, stationId, now, sessionId);
  }

  deleteSession(sessionId: string): void {
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
  }

  createUserWithRoles(params: {
    userId: string;
    fullName: string;
    username: string;
    pinHash: string;
    passwordHash: string;
    roles: Array<{ roleCode: RoleCode; stationId?: string | null }>;
    now: string;
  }): void {
    const inserted = this.db
      .prepare(
        'INSERT INTO users (id, full_name, username, pin_hash, password_hash, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT(username) DO NOTHING'
      )
      .run(
        params.userId,
        params.fullName,
        params.username,
        params.pinHash,
        params.passwordHash,
        params.now,
        params.now
      );

    if (inserted.changes === 0) throw new ConflictError('El nombre de usuario ya existe');

    const insRole = this.db.prepare(
      'INSERT INTO user_roles (id, user_id, role_code, assigned_station_id, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const r of params.roles) {
      insRole.run(newId(), params.userId, r.roleCode, r.stationId ?? null, params.now);
    }
  }

  private mapCredentials(row: {
    id: string;
    full_name: string;
    username: string;
    pin_hash: string;
    password_hash: string | null;
    default_station_id: string | null;
  }): UserCredentials {
    return {
      id: row.id,
      fullName: row.full_name,
      username: row.username,
      pinHash: row.pin_hash,
      passwordHash: row.password_hash,
      defaultStationId: row.default_station_id,
    };
  }
}
