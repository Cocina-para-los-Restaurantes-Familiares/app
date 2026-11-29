import { RoleCode } from '../../../shared/domain/actor.vo.js';
import { SessionWithRoles } from './session.entity.js';
import { UserCredentials, UserProfile, UserRoleInfo } from './user.entity.js';

export interface PasswordHasher {
  hash(secret: string): Promise<string>;
  verify(secret: string, storedHash: string): Promise<boolean>;
}

export interface IamRepository {
  listActiveProfiles(): UserProfile[];
  findActiveUserById(userId: string): UserCredentials | null;
  findActiveUserByUsername(username: string): UserCredentials | null;
  getUserRoles(userId: string): UserRoleInfo[];
  getUserRole(userId: string, roleCode: RoleCode): UserRoleInfo | null;

  createSession(params: {
    sessionId: string;
    userId: string;
    activeRole: RoleCode;
    activeStationId: string | null;
    deviceLabel: string;
    expiresAt: string;
    now: string;
  }): void;

  findSessionById(sessionId: string): SessionWithRoles | null;
  touchSession(sessionId: string, now: string): void;
  updateSessionProfile(
    sessionId: string,
    roleCode: RoleCode,
    stationId: string | null,
    now: string
  ): void;
  deleteSession(sessionId: string): void;

  createUserWithRoles(params: {
    userId: string;
    fullName: string;
    username: string;
    pinHash: string;
    passwordHash: string;
    roles: Array<{ roleCode: RoleCode; stationId?: string | null }>;
    now: string;
  }): void;
}
