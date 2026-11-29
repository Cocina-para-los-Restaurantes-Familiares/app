import { ForbiddenError } from '../../../shared/domain/domain-error.js';
import { RoleCode } from '../../../shared/domain/actor.vo.js';

export interface UserRoleInfo {
  roleCode: RoleCode;
  assignedStationId: string | null;
  stationName: string | null;
}

export interface UserProfile {
  id: string;
  fullName: string;
  username: string;
  defaultStationId: string | null;
  roles: UserRoleInfo[];
}

export interface UserCredentials {
  id: string;
  fullName: string;
  username: string;
  pinHash: string;
  passwordHash: string | null;
  defaultStationId: string | null;
}

export const RolePolicy = {
  assertCanGrantRoles(actorRole: RoleCode, targetRoles: Array<{ roleCode: RoleCode }>): void {
    const grantsElevated = targetRoles.some(
      (r) => r.roleCode === 'admin_local' || r.roleCode === 'dueno'
    );
    if (grantsElevated && actorRole !== 'dueno') {
      throw new ForbiddenError(
        'Solo el Dueño puede otorgar o revocar el cargo de Administrador o Dueño'
      );
    }
  },
};
