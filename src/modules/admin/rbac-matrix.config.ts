import { RoleCode } from '../../types';

export interface RbacCapabilityRow {
  capability: string;
  roles: Record<RoleCode, boolean>;
  duenoOnly?: boolean;
}

export const RBAC_MATRIX: RbacCapabilityRow[] = [
  {
    capability: 'Toma de comandas y entrega en mesa',
    roles: { dueno: true, admin_local: true, chef_ejecutivo: false, jefe_cocina: false, cocinero: false, mozo: true },
  },
  {
    capability: 'Ejecución de operaciones y lotes en estación',
    roles: { dueno: false, admin_local: false, chef_ejecutivo: true, jefe_cocina: true, cocinero: true, mozo: false },
  },
  {
    capability: 'Priorización FJSSP, excepciones y parada de estación',
    roles: { dueno: true, admin_local: true, chef_ejecutivo: true, jefe_cocina: true, cocinero: false, mozo: false },
  },
  {
    capability: 'Edición de carta, recetas y reentrenamiento FM',
    roles: { dueno: true, admin_local: true, chef_ejecutivo: true, jefe_cocina: false, cocinero: false, mozo: false },
  },
  {
    capability: 'Alta de personal operativo (Mozo / Cocinero / Jefe)',
    roles: { dueno: true, admin_local: true, chef_ejecutivo: false, jefe_cocina: false, cocinero: false, mozo: false },
  },
  {
    capability: 'Otorgar/revocar rol Administrador y auditoría ROI',
    roles: { dueno: true, admin_local: false, chef_ejecutivo: false, jefe_cocina: false, cocinero: false, mozo: false },
    duenoOnly: true,
  },
];
