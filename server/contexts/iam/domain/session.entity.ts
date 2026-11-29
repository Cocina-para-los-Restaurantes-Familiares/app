import { ActorContext, RoleCode } from '../../../shared/domain/actor.vo.js';
import { UserRoleInfo } from './user.entity.js';

export interface SessionWithRoles {
  actor: ActorContext;
  expiresAt: string;
  isActive: boolean;
  roles: UserRoleInfo[];
}

export function resolveStationForRole(
  roleCode: RoleCode,
  requestedStationId: string | null | undefined,
  assignedStationId: string | null,
  defaultStationId: string | null
): string | null {
  if (roleCode !== 'cocinero') return null;
  return requestedStationId ?? assignedStationId ?? defaultStationId ?? 'st-parrilla';
}
