import {
  BlockedOperation,
  SchedulableOperation,
  ScheduleAssignment,
  StationCapacityConfig,
} from './fjssp.types.js';
import {
  canReserveAllResources,
  ResourcePoolConfig,
  ResourceReservation,
} from './resource-model.js';

export interface ScheduleValidationResult {
  valid: boolean;
  violations: string[];
}

/**
 * Validador independiente común para FIFO, FJSSP y simulaciones por semilla.
 * Verifica precedencias, elegibilidad de estación, capacidad, disponibilidad de recursos,
 * ausencia de doble reserva y cobertura total (asignada o bloqueada con causa).
 */
export function validateSchedulePlan(params: {
  operations: SchedulableOperation[];
  stations: StationCapacityConfig[];
  assignments: ScheduleAssignment[];
  blocked: BlockedOperation[];
  extraResourcePools?: ResourcePoolConfig[];
}): ScheduleValidationResult {
  const violations: string[] = [];
  const stationMap = new Map(params.stations.map((s) => [s.id, s]));
  const opMap = new Map(params.operations.map((o) => [o.id, o]));
  const assignMap = new Map<string, ScheduleAssignment>();
  const blockedMap = new Map<string, BlockedOperation>();

  for (const b of params.blocked) {
    if (!b.reason || b.reason.trim().length === 0) {
      violations.push(`Operación bloqueada ${b.operationId} sin causa explícita`);
    }
    blockedMap.set(b.operationId, b);
  }

  for (const a of params.assignments) {
    if (assignMap.has(a.operationId)) {
      violations.push(`Doble asignación para operación ${a.operationId}`);
      continue;
    }
    assignMap.set(a.operationId, a);

    const op = opMap.get(a.operationId);
    if (!op) {
      violations.push(`Asignación para operación inexistente ${a.operationId}`);
      continue;
    }

    if (
      !Number.isFinite(a.plannedStartMin) ||
      !Number.isFinite(a.plannedEndMin) ||
      a.plannedEndMin <= a.plannedStartMin
    ) {
      violations.push(`Intervalo inválido en ${a.operationId}: [${a.plannedStartMin}, ${a.plannedEndMin}]`);
    }

    const st = stationMap.get(a.stationId);
    if (!st) {
      violations.push(`Estación inexistente ${a.stationId} en ${a.operationId}`);
    } else if (!op.isLockedInProgress && op.status === 'pendiente') {
      if (st.status !== 'operativa') {
        violations.push(`Asignación a estación fuera de servicio ${a.stationId} en ${a.operationId}`);
      }
      if (a.stationId !== op.primaryStationId && a.stationId !== op.fallbackStationId) {
        violations.push(`Estación no elegible ${a.stationId} para ${a.operationId}`);
      }
    }

    if (op.isLockedInProgress && a.stationId !== op.assignedStationId) {
      violations.push(`Operación en curso ${a.operationId} cambió de estación`);
    }
  }

  // Cobertura 100% de operaciones pendientes
  for (const op of params.operations) {
    if (op.status === 'pendiente' || op.status === 'en_curso') {
      const isAssigned = assignMap.has(op.id);
      const isBlocked = blockedMap.has(op.id);
      if (!isAssigned && !isBlocked) {
        violations.push(`Operación ${op.id} no fue asignada ni bloqueada con causa`);
      }
      if (isAssigned && isBlocked) {
        violations.push(`Operación ${op.id} aparece asignada y bloqueada simultáneamente`);
      }
    }
  }

  // Precedencias (DAG explícito o stepOrder heredado)
  for (const a of params.assignments) {
    const op = opMap.get(a.operationId);
    if (!op || op.isLockedInProgress) continue;

    if (op.dependsOnOpIds && op.dependsOnOpIds.length > 0) {
      for (const depId of op.dependsOnOpIds) {
        const depAssign = assignMap.get(depId);
        if (depAssign && a.plannedStartMin < depAssign.plannedEndMin - 1e-6) {
          violations.push(
            `Violación de precedencia DAG: ${a.operationId} (${a.plannedStartMin}) < ${depId} (${depAssign.plannedEndMin})`
          );
        }
      }
    } else if (op.stepOrder > 1) {
      for (const other of params.operations) {
        if (other.orderUnitId === op.orderUnitId && other.stepOrder < op.stepOrder) {
          const prevAssign = assignMap.get(other.id);
          if (prevAssign && a.plannedStartMin < prevAssign.plannedEndMin - 1e-6) {
            violations.push(
              `Violación de precedencia stepOrder: ${a.operationId} (${a.plannedStartMin}) < ${other.id} (${prevAssign.plannedEndMin})`
            );
          }
        }
      }
    }
  }

  // Capacidad de estaciones y recursos compartidos/personal sin solapamiento excesivo
  const pools = new Map<string, ResourcePoolConfig>();
  for (const s of params.stations) {
    pools.set(s.id, {
      id: s.id,
      kind: 'station',
      name: s.name,
      baseCapacity: s.status === 'operativa' ? s.parallelCapacity : 0,
    });
  }
  if (params.extraResourcePools) {
    for (const ep of params.extraResourcePools) {
      pools.set(ep.id, ep);
    }
  }

  const reservations: ResourceReservation[] = [];
  for (const a of params.assignments) {
    const op = opMap.get(a.operationId);
    if (!op) continue;
    // Operaciones ya en curso en estaciones operativas o con recursos
    const reqIds = [
      a.stationId,
      ...(op.requiredExtraResourceIds ?? []),
    ];
    if (!op.isLockedInProgress) {
      const ok = canReserveAllResources(
        pools,
        reservations,
        reqIds,
        a.plannedStartMin,
        a.plannedEndMin
      );
      if (!ok) {
        violations.push(
          `Solapamiento o falta de capacidad para ${a.operationId} en [${a.plannedStartMin}, ${a.plannedEndMin}]`
        );
      }
    }
    for (const rId of reqIds) {
      reservations.push({
        resourceId: rId,
        startMin: a.plannedStartMin,
        endMin: a.plannedEndMin,
        units: 1,
      });
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
