import { ValidationError } from '../../../shared/domain/domain-error.js';

export type StationStatus = 'operativa' | 'fuera_servicio';

export interface StationEntity {
  id: string;
  code: string;
  name: string;
  parallelCapacity: number;
  status: StationStatus;
  outOfServiceReason: string | null;
  updatedAt: string;
}

export function resolveOutOfServiceReason(status: StationStatus, reason?: string): string | null {
  if (status !== 'operativa' && status !== 'fuera_servicio') {
    throw new ValidationError(`Estado de estación inválido: ${status}`);
  }
  return status === 'fuera_servicio' ? reason ?? 'Mantenimiento / contingencia' : null;
}
