export type RoleCode =
  | 'dueno'
  | 'admin_local'
  | 'chef_ejecutivo'
  | 'jefe_cocina'
  | 'cocinero'
  | 'mozo';

export interface ActorContext {
  sessionId: string;
  userId: string;
  fullName: string;
  username: string;
  activeRole: RoleCode;
  activeStationId: string | null;
  defaultStationId: string | null;
}
