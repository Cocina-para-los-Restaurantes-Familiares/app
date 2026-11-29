import {
  BlockedOperation,
  SchedulableOperation,
  ScheduleAssignment,
  ScheduleComparisonResult,
  StationCapacityConfig,
} from './fjssp.types.js';
import { SCHEDULER_CONFIG } from './planning.config.js';
import {
  findEarliestMultiResourceSlot,
  ResourcePoolConfig,
  ResourceReservation,
} from './resource-model.js';
import { validateSchedulePlan } from './schedule-validator.service.js';

interface StationSlotState {
  id: string;
  name: string;
  capacity: number;
  status: 'operativa' | 'fuera_servicio';
  slotFreeAt: number[];
  lastBatchKeyBySlot: (string | null)[];
}

function createBaseStations(configs: StationCapacityConfig[]): StationSlotState[] {
  return configs.map((s) => ({
    id: s.id,
    name: s.name,
    capacity: s.parallelCapacity,
    status: s.status,
    slotFreeAt: new Array<number>(s.parallelCapacity).fill(0),
    lastBatchKeyBySlot: new Array<string | null>(s.parallelCapacity).fill(null),
  }));
}

function cloneStations(stations: StationSlotState[]): Map<string, StationSlotState> {
  const map = new Map<string, StationSlotState>();
  for (const s of stations) {
    map.set(s.id, {
      ...s,
      slotFreeAt: [...s.slotFreeAt],
      lastBatchKeyBySlot: [...s.lastBatchKeyBySlot],
    });
  }
  return map;
}

function buildResourcePoolsMap(
  stations: Map<string, StationSlotState>,
  extraResourcePools?: ResourcePoolConfig[]
): Map<string, ResourcePoolConfig> {
  const pools = new Map<string, ResourcePoolConfig>();
  for (const s of stations.values()) {
    pools.set(s.id, {
      id: s.id,
      kind: 'station',
      name: s.name,
      baseCapacity: s.status === 'operativa' ? s.capacity : 0,
    });
  }
  if (extraResourcePools) {
    for (const ep of extraResourcePools) {
      pools.set(ep.id, ep);
    }
  }
  return pools;
}

function getDurationForStation(
  op: SchedulableOperation,
  stationId: string
): { durationMinutes: number; predictionSource: 'fm_v1' | 'base' } {
  const alt = op.stationDurations?.[stationId];
  if (alt && Number.isFinite(alt.durationMinutes) && alt.durationMinutes > 0) {
    return alt;
  }
  return {
    durationMinutes: op.estimatedDurationMinutes,
    predictionSource: op.predictionSource,
  };
}

function findEarliestSlot(
  station: StationSlotState,
  minStart: number,
  batchKey: string
): { slotIdx: number; startAt: number } {
  let bestIdx = 0;
  let bestStart = Infinity;
  for (let i = 0; i < station.slotFreeAt.length; i++) {
    const slotFree = station.slotFreeAt[i] ?? 0;
    const candidateStart = Math.max(minStart, slotFree);
    const batchMatch =
      station.lastBatchKeyBySlot[i] === batchKey ? SCHEDULER_CONFIG.batchTieBreakerBonusMin : 0;
    if (candidateStart + batchMatch < bestStart) {
      bestStart = candidateStart + batchMatch;
      bestIdx = i;
    }
  }
  return {
    slotIdx: bestIdx,
    startAt: Math.max(minStart, station.slotFreeAt[bestIdx] ?? 0),
  };
}

/**
 * Coloca primero las operaciones ya iniciadas (`en_curso` / bloqueadas) para ambos algoritmos
 * sin alterar su estación ni estado.
 */
function placeLockedOperations(
  ops: SchedulableOperation[],
  stations: Map<string, StationSlotState>,
  reservations: ResourceReservation[],
  opEndById: Map<string, number>,
  unitStepEnd: Map<string, number>,
  orderWaveEnd: Map<string, number>,
  nowMs: number
): ScheduleAssignment[] {
  const assignments: ScheduleAssignment[] = [];
  const locked = ops.filter((o) => o.status === 'en_curso' || o.isLockedInProgress);

  for (const op of locked) {
    const st = stations.get(op.assignedStationId);
    const elapsedMin = op.startedAt ? Math.max(0, (nowMs - Date.parse(op.startedAt)) / 60000) : 0;
    const remaining = Math.max(
      0.5,
      Number((op.estimatedDurationMinutes - elapsedMin).toFixed(2))
    );

    if (st) {
      const { slotIdx } = findEarliestSlot(st, 0, op.batchKey);
      st.slotFreeAt[slotIdx] = remaining;
      st.lastBatchKeyBySlot[slotIdx] = op.batchKey;
    }

    reservations.push({
      resourceId: op.assignedStationId,
      startMin: 0,
      endMin: remaining,
      units: 1,
    });
    for (const extraId of op.requiredExtraResourceIds ?? []) {
      reservations.push({
        resourceId: extraId,
        startMin: 0,
        endMin: remaining,
        units: 1,
      });
    }

    opEndById.set(op.id, remaining);
    unitStepEnd.set(`${op.orderUnitId}:${op.stepOrder}`, remaining);
    const waveKey = `${op.orderId}::w${op.courseWave}`;
    orderWaveEnd.set(waveKey, Math.max(orderWaveEnd.get(waveKey) ?? 0, remaining));

    assignments.push({
      operationId: op.id,
      orderId: op.orderId,
      orderUnitId: op.orderUnitId,
      tableId: op.tableId,
      tableLabel: op.tableLabel,
      dishId: op.dishId,
      dishName: op.dishName,
      operationName: op.operationName,
      batchKey: op.batchKey,
      stepOrder: op.stepOrder,
      courseWave: op.courseWave,
      stationId: op.assignedStationId,
      stationName: st?.name ?? op.assignedStationId,
      status: op.status,
      isLockedInProgress: true,
      priorityLevel: op.priorityLevel,
      estimatedDurationMin: op.estimatedDurationMinutes,
      predictionSource: op.predictionSource,
      plannedStartMin: 0,
      plannedEndMin: remaining,
      holdUntilMin: 0,
      tableSyncSignal: op.priorityLevel >= 3 ? 'urgente' : 'disparar_ahora',
      sequenceRank: 0,
    });
  }

  return assignments;
}

function computeHoldUntil(
  op: SchedulableOperation,
  orderWaveEnd: Map<string, number>,
  completedPrevWaveOffset: Map<string, number>
): number {
  if (op.courseWave <= 1) return 0;
  const prevWaveKey = `${op.orderId}::w${op.courseWave - 1}`;
  const prevWaveEnd = orderWaveEnd.get(prevWaveKey);
  if (prevWaveEnd !== undefined) {
    return prevWaveEnd + op.targetWaveGapMinutes;
  }
  return completedPrevWaveOffset.get(prevWaveKey) ?? 0;
}

function getPredecessorEndMin(
  op: SchedulableOperation,
  opEndById: Map<string, number>,
  unitStepEnd: Map<string, number>,
  blockedIds: Set<string>
): { readyMin: number; blockedByDep: boolean } {
  if (op.dependsOnOpIds && op.dependsOnOpIds.length > 0) {
    let maxEnd = 0;
    for (const depId of op.dependsOnOpIds) {
      if (blockedIds.has(depId)) {
        return { readyMin: 0, blockedByDep: true };
      }
      const depEnd = opEndById.get(depId);
      if (depEnd !== undefined && depEnd > maxEnd) {
        maxEnd = depEnd;
      }
    }
    return { readyMin: maxEnd, blockedByDep: false };
  }

  if (op.stepOrder > 1) {
    return {
      readyMin: unitStepEnd.get(`${op.orderUnitId}:${op.stepOrder - 1}`) ?? 0,
      blockedByDep: false,
    };
  }
  return { readyMin: 0, blockedByDep: false };
}

function resolveSyncSignal(
  priorityLevel: number,
  holdUntil: number,
  startAt: number
): ScheduleAssignment['tableSyncSignal'] {
  if (priorityLevel >= 3) return 'urgente';
  if (holdUntil > 0.25 && startAt >= holdUntil - 0.1) return 'esperar_ritmo_mesa';
  return 'disparar_ahora';
}

export function computeScheduleMetrics(assignments: ScheduleAssignment[]): {
  makespanMin: number;
  avgWaitMin: number;
  tableDispersionMin: number;
} {
  if (assignments.length === 0) {
    return { makespanMin: 0, avgWaitMin: 0, tableDispersionMin: 0 };
  }

  let makespan = 0;
  let waitSum = 0;
  const waveRanges = new Map<string, { minEnd: number; maxEnd: number }>();

  for (const a of assignments) {
    if (a.plannedEndMin > makespan) makespan = a.plannedEndMin;
    waitSum += a.plannedStartMin;

    const key = `${a.orderId}::w${a.courseWave}`;
    const existing = waveRanges.get(key);
    if (!existing) {
      waveRanges.set(key, { minEnd: a.plannedEndMin, maxEnd: a.plannedEndMin });
    } else {
      existing.minEnd = Math.min(existing.minEnd, a.plannedEndMin);
      existing.maxEnd = Math.max(existing.maxEnd, a.plannedEndMin);
    }
  }

  let dispSum = 0;
  for (const range of waveRanges.values()) {
    dispSum += range.maxEnd - range.minEnd;
  }

  return {
    makespanMin: Number(makespan.toFixed(2)),
    avgWaitMin: Number((waitSum / assignments.length).toFixed(2)),
    tableDispersionMin: Number((dispSum / Math.max(1, waveRanges.size)).toFixed(2)),
  };
}

function getOperationalCandidates(
  op: SchedulableOperation,
  stations: Map<string, StationSlotState>
): StationSlotState[] {
  const candidates: StationSlotState[] = [];
  const pSt = stations.get(op.primaryStationId);
  if (pSt && pSt.status === 'operativa' && pSt.capacity > 0) {
    candidates.push(pSt);
  }
  if (op.fallbackStationId) {
    const fSt = stations.get(op.fallbackStationId);
    if (fSt && fSt.status === 'operativa' && fSt.capacity > 0) {
      candidates.push(fSt);
    }
  }
  return candidates;
}

function runFifoSimulation(
  ops: SchedulableOperation[],
  baseStations: StationSlotState[],
  completedPrevWaveOffset: Map<string, number>,
  nowMs: number,
  extraResourcePools?: ResourcePoolConfig[]
): { assignments: ScheduleAssignment[]; blocked: BlockedOperation[] } {
  const stations = cloneStations(baseStations);
  const pools = buildResourcePoolsMap(stations, extraResourcePools);
  const reservations: ResourceReservation[] = [];
  const opEndById = new Map<string, number>();
  const unitStepEnd = new Map<string, number>();
  const orderWaveEnd = new Map<string, number>();
  const blocked: BlockedOperation[] = [];
  const blockedIds = new Set<string>();

  const assignments = placeLockedOperations(
    ops,
    stations,
    reservations,
    opEndById,
    unitStepEnd,
    orderWaveEnd,
    nowMs
  );

  const pending = ops
    .filter((o) => o.status === 'pendiente' && !o.isLockedInProgress)
    .sort((a, b) => {
      if (a.orderCreatedAt !== b.orderCreatedAt) return a.orderCreatedAt.localeCompare(b.orderCreatedAt);
      if (a.stepOrder !== b.stepOrder) return a.stepOrder - b.stepOrder;
      return a.id.localeCompare(b.id);
    });

  let rank = 1;
  for (const op of pending) {
    const { readyMin: prevStepEnd, blockedByDep } = getPredecessorEndMin(
      op,
      opEndById,
      unitStepEnd,
      blockedIds
    );
    if (blockedByDep) {
      blockedIds.add(op.id);
      blocked.push({
        operationId: op.id,
        orderId: op.orderId,
        orderUnitId: op.orderUnitId,
        tableId: op.tableId,
        operationName: op.operationName,
        reason: 'dependencia_bloqueada',
      });
      continue;
    }

    const candidates = getOperationalCandidates(op, stations);
    const chosenStation = candidates[0];
    if (!chosenStation) {
      blockedIds.add(op.id);
      blocked.push({
        operationId: op.id,
        orderId: op.orderId,
        orderUnitId: op.orderUnitId,
        tableId: op.tableId,
        operationName: op.operationName,
        reason: 'sin_estacion_operativa',
      });
      continue;
    }

    const { durationMinutes, predictionSource } = getDurationForStation(op, chosenStation.id);
    const holdUntil = computeHoldUntil(op, orderWaveEnd, completedPrevWaveOffset);
    const earliestReady = Math.max(prevStepEnd, holdUntil);
    const reqResourceIds = [chosenStation.id, ...(op.requiredExtraResourceIds ?? [])];

    const startAt = findEarliestMultiResourceSlot(
      pools,
      reservations,
      reqResourceIds,
      earliestReady,
      durationMinutes
    );
    const endAt = Number((startAt + durationMinutes).toFixed(2));

    const { slotIdx } = findEarliestSlot(chosenStation, startAt, op.batchKey);
    chosenStation.slotFreeAt[slotIdx] = endAt;
    chosenStation.lastBatchKeyBySlot[slotIdx] = op.batchKey;
    for (const rId of reqResourceIds) {
      reservations.push({ resourceId: rId, startMin: startAt, endMin: endAt, units: 1 });
    }

    opEndById.set(op.id, endAt);
    unitStepEnd.set(
      `${op.orderUnitId}:${op.stepOrder}`,
      Math.max(unitStepEnd.get(`${op.orderUnitId}:${op.stepOrder}`) ?? 0, endAt)
    );
    const waveKey = `${op.orderId}::w${op.courseWave}`;
    orderWaveEnd.set(waveKey, Math.max(orderWaveEnd.get(waveKey) ?? 0, endAt));

    assignments.push({
      operationId: op.id,
      orderId: op.orderId,
      orderUnitId: op.orderUnitId,
      tableId: op.tableId,
      tableLabel: op.tableLabel,
      dishId: op.dishId,
      dishName: op.dishName,
      operationName: op.operationName,
      batchKey: op.batchKey,
      stepOrder: op.stepOrder,
      courseWave: op.courseWave,
      stationId: chosenStation.id,
      stationName: chosenStation.name,
      status: op.status,
      isLockedInProgress: false,
      priorityLevel: op.priorityLevel,
      estimatedDurationMin: durationMinutes,
      predictionSource,
      plannedStartMin: Number(startAt.toFixed(2)),
      plannedEndMin: endAt,
      holdUntilMin: Number(holdUntil.toFixed(2)),
      tableSyncSignal: resolveSyncSignal(op.priorityLevel, holdUntil, startAt),
      sequenceRank: rank++,
    });
  }

  return { assignments, blocked };
}

function isOperationEligible(
  op: SchedulableOperation,
  remainingOps: SchedulableOperation[],
  scheduledIds: Set<string>,
  blockedIds: Set<string>
): boolean {
  if (scheduledIds.has(op.id) || blockedIds.has(op.id)) return false;

  if (op.dependsOnOpIds && op.dependsOnOpIds.length > 0) {
    return op.dependsOnOpIds.every(
      (depId) =>
        !remainingOps.some((r) => r.id === depId) || scheduledIds.has(depId)
    );
  }

  if (op.stepOrder === 1) return true;
  return !remainingOps.some(
    (other) =>
      other.orderUnitId === op.orderUnitId &&
      other.stepOrder < op.stepOrder &&
      !scheduledIds.has(other.id)
  );
}

function runFjsspOptimization(
  ops: SchedulableOperation[],
  baseStations: StationSlotState[],
  completedPrevWaveOffset: Map<string, number>,
  nowMs: number,
  budgetMs: number,
  nowFn: () => number,
  extraResourcePools?: ResourcePoolConfig[]
): { assignments: ScheduleAssignment[]; blocked: BlockedOperation[]; budgetExhausted: boolean } {
  const startTime = nowFn();
  const stations = cloneStations(baseStations);
  const pools = buildResourcePoolsMap(stations, extraResourcePools);
  const reservations: ResourceReservation[] = [];
  const opEndById = new Map<string, number>();
  const unitStepEnd = new Map<string, number>();
  const orderWaveEnd = new Map<string, number>();
  const blocked: BlockedOperation[] = [];
  const blockedIds = new Set<string>();

  const assignments = placeLockedOperations(
    ops,
    stations,
    reservations,
    opEndById,
    unitStepEnd,
    orderWaveEnd,
    nowMs
  );

  const unitRemainingWork = new Map<string, number>();
  let earliestOrderMs = Infinity;
  for (const op of ops) {
    if (op.status === 'pendiente') {
      unitRemainingWork.set(
        op.orderUnitId,
        (unitRemainingWork.get(op.orderUnitId) ?? 0) + op.estimatedDurationMinutes
      );
      const tMs = Date.parse(op.orderCreatedAt);
      if (Number.isFinite(tMs) && tMs < earliestOrderMs) {
        earliestOrderMs = tMs;
      }
    }
  }

  const remainingOps = ops.filter((o) => o.status === 'pendiente' && !o.isLockedInProgress);
  const scheduledIds = new Set<string>();
  let rank = 1;
  let budgetExhausted = false;

  while (scheduledIds.size + blockedIds.size < remainingOps.length) {
    if (nowFn() - startTime > budgetMs) {
      budgetExhausted = true;
      break;
    }

    // Marcar operaciones cuyas dependencias quedaron bloqueadas
    let newlyBlocked = false;
    for (const op of remainingOps) {
      if (scheduledIds.has(op.id) || blockedIds.has(op.id)) continue;
      const { blockedByDep } = getPredecessorEndMin(op, opEndById, unitStepEnd, blockedIds);
      const hasBlockedStepOrder =
        !op.dependsOnOpIds?.length &&
        op.stepOrder > 1 &&
        remainingOps.some(
          (other) =>
            other.orderUnitId === op.orderUnitId &&
            other.stepOrder < op.stepOrder &&
            blockedIds.has(other.id)
        );
      if (blockedByDep || hasBlockedStepOrder) {
        blockedIds.add(op.id);
        blocked.push({
          operationId: op.id,
          orderId: op.orderId,
          orderUnitId: op.orderUnitId,
          tableId: op.tableId,
          operationName: op.operationName,
          reason: 'dependencia_bloqueada',
        });
        newlyBlocked = true;
      }
    }
    if (newlyBlocked) continue;

    const eligible = remainingOps.filter((op) =>
      isOperationEligible(op, remainingOps, scheduledIds, blockedIds)
    );
    if (eligible.length === 0) break;

    let bestOp: SchedulableOperation | null = null;
    let bestStation: StationSlotState | null = null;
    let bestSlotIdx = 0;
    let bestStartAt = 0;
    let bestDuration = 0;
    let bestPredSource: 'fm_v1' | 'base' = 'base';
    let bestHoldUntil = 0;
    let bestScore = Infinity;

    for (const op of eligible) {
      const candidateStations = getOperationalCandidates(op, stations);
      if (candidateStations.length === 0) {
        blockedIds.add(op.id);
        blocked.push({
          operationId: op.id,
          orderId: op.orderId,
          orderUnitId: op.orderUnitId,
          tableId: op.tableId,
          operationName: op.operationName,
          reason: 'sin_estacion_operativa',
        });
        continue;
      }

      const { readyMin: prevStepEnd } = getPredecessorEndMin(op, opEndById, unitStepEnd, blockedIds);
      const holdUntil = computeHoldUntil(op, orderWaveEnd, completedPrevWaveOffset);
      const orderAgeMin = Number.isFinite(earliestOrderMs)
        ? Math.max(0, (Date.parse(op.orderCreatedAt) - earliestOrderMs) / 60000)
        : 0;

      for (const st of candidateStations) {
        const { durationMinutes, predictionSource } = getDurationForStation(op, st.id);
        const minReady = Math.max(prevStepEnd, holdUntil);
        const reqResourceIds = [st.id, ...(op.requiredExtraResourceIds ?? [])];
        const startAt = findEarliestMultiResourceSlot(
          pools,
          reservations,
          reqResourceIds,
          minReady,
          durationMinutes
        );
        const { slotIdx } = findEarliestSlot(st, startAt, op.batchKey);

        const isFallback =
          st.id !== op.primaryStationId ? SCHEDULER_CONFIG.fallbackStationPenalty : 0;
        const batchBonus =
          st.lastBatchKeyBySlot[slotIdx] === op.batchKey ? SCHEDULER_CONFIG.fjsspBatchScoreBonus : 0;

        // Protección prioritaria a grupos listos vencidos o próximos al límite (5 min)
        const targetWait = op.targetWaitMinutes ?? SCHEDULER_CONFIG.targetWaveGapMinutes;
        const isOverdueReadyGroup =
          op.readySignalAtMin !== undefined &&
          op.readySignalAtMin !== null &&
          startAt + durationMinutes - op.readySignalAtMin >= targetWait;
        const overdueBonus = isOverdueReadyGroup ? -1000 : 0;

        const remWork = unitRemainingWork.get(op.orderUnitId) ?? durationMinutes;
        const waveKey = `${op.orderId}::w${op.courseWave}`;
        const currentWaveTargetEnd = orderWaveEnd.get(waveKey) ?? startAt + remWork;
        const slack = currentWaveTargetEnd - (startAt + durationMinutes);

        const score =
          overdueBonus +
          startAt * 1.0 +
          op.courseWave * 4.5 -
          (op.priorityLevel - 1) * 14.0 +
          orderAgeMin * 0.6 -
          remWork * 0.45 +
          slack * 0.25 +
          batchBonus +
          isFallback;

        if (score < bestScore) {
          bestScore = score;
          bestOp = op;
          bestStation = st;
          bestSlotIdx = slotIdx;
          bestStartAt = startAt;
          bestDuration = durationMinutes;
          bestPredSource = predictionSource;
          bestHoldUntil = holdUntil;
        }
      }
    }

    if (!bestOp || !bestStation) {
      continue;
    }

    const endAt = Number((bestStartAt + bestDuration).toFixed(2));
    bestStation.slotFreeAt[bestSlotIdx] = endAt;
    bestStation.lastBatchKeyBySlot[bestSlotIdx] = bestOp.batchKey;
    const reqResourceIds = [bestStation.id, ...(bestOp.requiredExtraResourceIds ?? [])];
    for (const rId of reqResourceIds) {
      reservations.push({ resourceId: rId, startMin: bestStartAt, endMin: endAt, units: 1 });
    }
    scheduledIds.add(bestOp.id);

    opEndById.set(bestOp.id, endAt);
    unitStepEnd.set(
      `${bestOp.orderUnitId}:${bestOp.stepOrder}`,
      Math.max(unitStepEnd.get(`${bestOp.orderUnitId}:${bestOp.stepOrder}`) ?? 0, endAt)
    );
    const waveKey = `${bestOp.orderId}::w${bestOp.courseWave}`;
    orderWaveEnd.set(waveKey, Math.max(orderWaveEnd.get(waveKey) ?? 0, endAt));

    assignments.push({
      operationId: bestOp.id,
      orderId: bestOp.orderId,
      orderUnitId: bestOp.orderUnitId,
      tableId: bestOp.tableId,
      tableLabel: bestOp.tableLabel,
      dishId: bestOp.dishId,
      dishName: bestOp.dishName,
      operationName: bestOp.operationName,
      batchKey: bestOp.batchKey,
      stepOrder: bestOp.stepOrder,
      courseWave: bestOp.courseWave,
      stationId: bestStation.id,
      stationName: bestStation.name,
      status: bestOp.status,
      isLockedInProgress: false,
      priorityLevel: bestOp.priorityLevel,
      estimatedDurationMin: bestDuration,
      predictionSource: bestPredSource,
      plannedStartMin: Number(bestStartAt.toFixed(2)),
      plannedEndMin: endAt,
      holdUntilMin: Number(bestHoldUntil.toFixed(2)),
      tableSyncSignal: resolveSyncSignal(bestOp.priorityLevel, bestHoldUntil, bestStartAt),
      sequenceRank: rank++,
    });
  }

  return { assignments, blocked, budgetExhausted };
}

export function computeScheduleComparison(params: {
  triggerEvent: string;
  stations: StationCapacityConfig[];
  operations: SchedulableOperation[];
  completedPrevWaveOffset: Map<string, number>;
  nowMs?: number;
  budgetMs?: number;
  nowFn?: () => number;
  extraResourcePools?: ResourcePoolConfig[];
}): ScheduleComparisonResult {
  const nowFn = params.nowFn ?? (() => performance.now());
  const t0 = nowFn();
  const nowMs = params.nowMs ?? Date.now();
  const baseStations = createBaseStations(params.stations);

  const fifoRes = runFifoSimulation(
    params.operations,
    baseStations,
    params.completedPrevWaveOffset,
    nowMs,
    params.extraResourcePools
  );
  const fifoVal = validateSchedulePlan({
    operations: params.operations,
    stations: params.stations,
    assignments: fifoRes.assignments,
    blocked: fifoRes.blocked,
    extraResourcePools: params.extraResourcePools,
  });

  const fjsspRes = runFjsspOptimization(
    params.operations,
    baseStations,
    params.completedPrevWaveOffset,
    nowMs,
    params.budgetMs ?? SCHEDULER_CONFIG.defaultReplanBudgetMs,
    nowFn,
    params.extraResourcePools
  );

  let finalFjsspAssignments = fjsspRes.assignments;
  let finalFjsspBlocked = fjsspRes.blocked;
  let usedFifoFallback = false;

  let fjsspVal = fjsspRes.budgetExhausted
    ? { valid: false, violations: ['presupuesto_agotado'] }
    : validateSchedulePlan({
        operations: params.operations,
        stations: params.stations,
        assignments: fjsspRes.assignments,
        blocked: fjsspRes.blocked,
        extraResourcePools: params.extraResourcePools,
      });

  // Fallback seguro a FIFO validado si se agota el presupuesto o el plan FJSSP no es válido
  if (!fjsspVal.valid && fifoVal.valid) {
    finalFjsspAssignments = fifoRes.assignments;
    finalFjsspBlocked = fifoRes.blocked;
    fjsspVal = fifoVal;
    usedFifoFallback = true;
  }

  const fjsspMetrics = computeScheduleMetrics(finalFjsspAssignments);
  const fifoMetrics = computeScheduleMetrics(fifoRes.assignments);
  const computeTimeMs = Number(Math.max(0, nowFn() - t0).toFixed(2));

  return {
    triggerEvent: params.triggerEvent,
    fjsspMakespanMin: fjsspMetrics.makespanMin,
    fifoMakespanMin: fifoMetrics.makespanMin,
    fjsspAvgWaitMin: fjsspMetrics.avgWaitMin,
    fifoAvgWaitMin: fifoMetrics.avgWaitMin,
    fjsspTableDispersionMin: fjsspMetrics.tableDispersionMin,
    fifoTableDispersionMin: fifoMetrics.tableDispersionMin,
    budgetExhausted: fjsspRes.budgetExhausted,
    computeTimeMs,
    fjsspAssignments: finalFjsspAssignments,
    fifoAssignments: fifoRes.assignments,
    fjsspBlocked: finalFjsspBlocked,
    fifoBlocked: fifoRes.blocked,
    fjsspValid: fjsspVal.valid,
    fifoValid: fifoVal.valid,
    usedFifoFallback,
  };
}
