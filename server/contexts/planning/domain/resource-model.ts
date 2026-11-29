export type ResourceKind = 'station' | 'cook' | 'shared_pase' | 'equipment';

export interface ResourceAvailabilityWindow {
  startMin: number;
  endMin: number;
  capacity: number;
}

export interface ResourcePoolConfig {
  id: string;
  kind: ResourceKind;
  name: string;
  baseCapacity: number;
  windows?: ResourceAvailabilityWindow[];
}

export interface ResourceReservation {
  resourceId: string;
  startMin: number;
  endMin: number;
  units: number;
}

export type ServiceGroupStatus =
  | 'comiendo_entrada'
  | 'listo_para_fondos'
  | 'parcialmente_entregado'
  | 'entregado';

export interface ServiceGroup {
  id: string;
  tableId: string;
  orderId: string;
  dinersCount: number;
  status: ServiceGroupStatus;
  readySignalAtMin: number | null;
  targetWaitMinutes: number;
  serveTogetherPreference: boolean;
  overrideReason: string | null;
}

export interface MenuBatchPool {
  dishId: string;
  availablePortions: number;
  batchSize: number;
  batchPrepMinutes: number;
  shortageCount: number;
}

/**
 * Devuelve la capacidad efectiva de un recurso en el instante tMin,
 * considerando ventanas de disponibilidad o ausencias.
 */
export function getResourceCapacityAt(pool: ResourcePoolConfig, tMin: number): number {
  if (!pool.windows || pool.windows.length === 0) {
    return Math.max(0, pool.baseCapacity);
  }
  for (const w of pool.windows) {
    if (tMin >= w.startMin && tMin < w.endMin) {
      return Math.max(0, w.capacity);
    }
  }
  return Math.max(0, pool.baseCapacity);
}

/**
 * Verifica si un conjunto de recursos requeridos tiene capacidad disponible
 * durante todo el intervalo [startMin, endMin).
 */
export function canReserveAllResources(
  pools: Map<string, ResourcePoolConfig>,
  reservations: ResourceReservation[],
  requiredResourceIds: string[],
  startMin: number,
  endMin: number
): boolean {
  if (endMin <= startMin) return false;

  for (const resId of requiredResourceIds) {
    const pool = pools.get(resId);
    if (!pool) return false;

    // Puntos de cambio dentro de [startMin, endMin)
    const checkPoints = new Set<number>([startMin]);
    if (pool.windows) {
      for (const w of pool.windows) {
        if (w.startMin > startMin && w.startMin < endMin) checkPoints.add(w.startMin);
        if (w.endMin > startMin && w.endMin < endMin) checkPoints.add(w.endMin);
      }
    }
    for (const r of reservations) {
      if (r.resourceId !== resId) continue;
      if (r.startMin > startMin && r.startMin < endMin) checkPoints.add(r.startMin);
      if (r.endMin > startMin && r.endMin < endMin) checkPoints.add(r.endMin);
    }

    for (const t of checkPoints) {
      const cap = getResourceCapacityAt(pool, t);
      if (cap <= 0) return false;
      let used = 0;
      for (const r of reservations) {
        if (r.resourceId === resId && r.startMin <= t && r.endMin > t) {
          used += r.units;
        }
      }
      if (used + 1 > cap) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Encuentra el instante más temprano >= earliestMin donde todos los recursos
 * requeridos tienen capacidad simultánea durante durationMin.
 */
export function findEarliestMultiResourceSlot(
  pools: Map<string, ResourcePoolConfig>,
  reservations: ResourceReservation[],
  requiredResourceIds: string[],
  earliestMin: number,
  durationMin: number
): number {
  const candidates = new Set<number>([earliestMin]);
  for (const resId of requiredResourceIds) {
    const pool = pools.get(resId);
    if (pool?.windows) {
      for (const w of pool.windows) {
        if (w.startMin >= earliestMin) candidates.add(w.startMin);
        if (w.endMin >= earliestMin) candidates.add(w.endMin);
      }
    }
    for (const r of reservations) {
      if (r.resourceId === resId && r.endMin >= earliestMin) {
        candidates.add(r.endMin);
      }
    }
  }

  const sorted = [...candidates].sort((a, b) => a - b);
  for (const t of sorted) {
    if (canReserveAllResources(pools, reservations, requiredResourceIds, t, t + durationMin)) {
      return Number(t.toFixed(2));
    }
  }

  return Number(earliestMin.toFixed(2));
}
