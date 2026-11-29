import {
  predictDurationFromModel,
  trainFactorizationMachine,
} from '../../planning/domain/factorization-machine.service.js';
import { computeScheduleComparison } from '../../planning/domain/fjssp-planner.service.js';
import { SchedulableOperation, StationCapacityConfig } from '../../planning/domain/fjssp.types.js';
import { ActiveFmModel, FmTrainingRow } from '../../planning/domain/fm.types.js';
import { SCHEDULER_CONFIG } from '../../planning/domain/planning.config.js';
import { validateSchedulePlan } from '../../planning/domain/schedule-validator.service.js';
import { computeKitchenSaturation } from '../../../shared/domain/kitchen-saturation.vo.js';
import {
  ALL_SHIFT_SCENARIOS,
  buildSanMiguelCatalog,
  createDeterministicRng,
  getDefaultPartitionSeeds,
  generateSimulatedShift,
  ShiftScenarioId,
  SIMULATOR_VERSIONS,
  simulateTrueOperationDuration,
} from './shift-simulator.service.js';

export type ExperimentVariantId =
  | 'receta_fifo'
  | 'receta_fjssp'
  | 'fm_fifo'
  | 'fm_fjssp';

export interface OperationTrace {
  operationId: string;
  orderId: string;
  tableId: string;
  dishName: string;
  operationName: string;
  stationPredictions: Record<string, { durationMin: number; source: 'fm_v1' | 'base' }>;
  chosenStationId: string;
  plannedStartMin: number;
  plannedEndMin: number;
  realizedStartMin: number;
  realizedEndMin: number;
  realizedDurationMin: number;
}

export interface VariantShiftOutcome {
  scenario: ShiftScenarioId;
  seed: number;
  variant: ExperimentVariantId;
  planValid: boolean;
  violations: string[];
  blockedCount: number;
  readyGroupsTotal: number;
  readyGroupsDeliveredWithin5Min: number;
  within5MinPct: number;
  medianGroupWaitMin: number;
  p90GroupWaitMin: number;
  makespanMin: number;
  computeTimeMs: number;
  traces: OperationTrace[];
}

export interface ScenarioVariantAggregate {
  scenario: ShiftScenarioId;
  variant: ExperimentVariantId;
  seedsCount: number;
  validPlansCount: number;
  readyGroupsTotal: number;
  within5MinPct: number;
  meanMedianGroupWaitMin: number;
  meanP90GroupWaitMin: number;
  meanMakespanMin: number;
  meanComputeTimeMs: number;
}

export function trainSimulatorFmModel(trainSeeds: number[]): ActiveFmModel {
  const catalog = buildSanMiguelCatalog();
  const rows: FmTrainingRow[] = [];

  for (const seed of trainSeeds) {
    const rng = createDeterministicRng(seed * 997 + 17);
    for (const scenario of ALL_SHIFT_SCENARIOS) {
      const shift = generateSimulatedShift(scenario, 'train', seed);
      const isPeak = scenario !== 'valle_completo';
      for (const order of shift.orderArrivals) {
        for (const item of order.items) {
          const dish = catalog.find((d) => d.id === item.dishId);
          if (!dish) continue;
          for (const step of dish.steps) {
            const useFallback = Boolean(step.fallbackStationId) && rng() < 0.3;
            const stationId = useFallback ? step.fallbackStationId! : step.primaryStationId;
            const load = isPeak ? 2 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 2);
            const sat = isPeak
              ? Number((0.6 + rng() * 0.35).toFixed(2))
              : Number((0.2 + rng() * 0.3).toFixed(2));
            const peakPeriod = sat >= SCHEDULER_CONFIG.peakSaturationThreshold ? 'hora_punta' : 'valle';
            const actualDurationMinutes = simulateTrueOperationDuration({
              dishId: dish.id,
              stepId: step.id,
              stepFamily: step.stepFamily,
              stationId,
              baseDurationMinutes: step.baseDurationMinutes,
              courseWave: item.courseWave,
              quantityOrBatch: item.quantity,
              concurrentStationLoad: load,
              kitchenSaturationRatio: sat,
              peakPeriod,
              isFallbackStation: useFallback,
              cookCapacityRatio: scenario === 'ausencia_y_emplatado_compartido' ? 2 / 3 : 1,
              rng,
            });
            rows.push({
              dishId: dish.id,
              recipeStepId: step.id,
              stepFamily: step.stepFamily,
              stationId,
              courseWave: item.courseWave,
              quantityOrBatch: item.quantity,
              isFallbackStation: useFallback,
              concurrentStationLoad: load,
              kitchenSaturationRatio: sat,
              peakPeriod,
              baseDurationMinutes: step.baseDurationMinutes,
              actualDurationMinutes,
            });
          }
        }
      }
    }
  }

  const trained = trainFactorizationMachine(rows, '2026-11-28T12:00:00.000Z');
  return {
    metrics: trained.metrics,
    weights: trained.weights,
    approvedByChef: true,
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[idx] ?? 0;
}

export function runControlledShiftVariant(params: {
  scenario: ShiftScenarioId;
  seed: number;
  variant: ExperimentVariantId;
  fmModel: ActiveFmModel;
}): VariantShiftOutcome {
  const { scenario, seed, variant, fmModel } = params;
  const shift = generateSimulatedShift(scenario, 'eval', seed);
  const catalog = buildSanMiguelCatalog();
  const useFm = variant === 'fm_fifo' || variant === 'fm_fjssp';
  const useFjssp = variant === 'receta_fjssp' || variant === 'fm_fjssp';

  const stations: StationCapacityConfig[] = shift.stations.map((s) => {
    const outage = shift.resourceIncidents.find(
      (inc) => inc.resourceId === s.id && inc.newCapacity === 0 && inc.startMin <= 5
    );
    return {
      id: s.id,
      name: s.name,
      parallelCapacity: s.baseCapacity,
      status: outage ? 'fuera_servicio' : 'operativa',
    };
  });

  const extraPools = [shift.cookPool, shift.sharedPasePool];
  const ops: SchedulableOperation[] = [];
  const stepMetaByOpId = new Map<
    string,
    { stepFamily: ReturnType<typeof buildSanMiguelCatalog>[number]['steps'][number]['stepFamily']; stepId: string; baseDur: number; qty: number }
  >();

  let totalOpsEstimate = 0;
  for (const ord of shift.orderArrivals) {
    for (const item of ord.items) {
      const dish = catalog.find((d) => d.id === item.dishId);
      if (dish) totalOpsEstimate += dish.steps.length * item.quantity;
    }
  }
  const totalCap = stations.reduce((acc, s) => acc + (s.status === 'operativa' ? s.parallelCapacity : 0), 0);
  const { satRatio, peakPeriod } = computeKitchenSaturation(
    totalOpsEstimate,
    totalCap,
    SCHEDULER_CONFIG.peakSaturationThreshold
  );

  for (const ord of shift.orderArrivals) {
    const signal = shift.tableReadySignals.find(
      (s) => s.orderId === ord.orderId && s.groupTag === 'principal'
    );
    for (let itemIdx = 0; itemIdx < ord.items.length; itemIdx++) {
      const item = ord.items[itemIdx]!;
      const dish = catalog.find((d) => d.id === item.dishId);
      if (!dish) continue;

      for (let q = 1; q <= item.quantity; q++) {
        const unitId = `${ord.orderId}-u-${itemIdx}-${q}`;
        const opIdByStepId = new Map<string, string>();
        for (const step of dish.steps) {
          opIdByStepId.set(step.id, `${unitId}-${step.id}`);
        }

        for (const step of dish.steps) {
          const opId = opIdByStepId.get(step.id)!;
          const candidateStations = [step.primaryStationId];
          if (step.fallbackStationId) candidateStations.push(step.fallbackStationId);

          const stationDurations: Record<
            string,
            { durationMinutes: number; predictionSource: 'fm_v1' | 'base' }
          > = {};

          for (const stId of candidateStations) {
            if (useFm) {
              const pred = predictDurationFromModel(fmModel, {
                dishId: dish.id,
                recipeStepId: step.id,
                stepFamily: step.stepFamily,
                stationId: stId,
                courseWave: item.courseWave,
                quantityOrBatch: item.quantity,
                isFallbackStation: stId !== step.primaryStationId,
                concurrentStationLoad: Math.max(1, Math.round(totalOpsEstimate / Math.max(1, stations.length))),
                kitchenSaturationRatio: satRatio,
                peakPeriod,
                baseDurationMinutes: step.baseDurationMinutes,
              });
              stationDurations[stId] = {
                durationMinutes: pred.durationMinutes,
                predictionSource: pred.source,
              };
            } else {
              stationDurations[stId] = {
                durationMinutes: step.baseDurationMinutes,
                predictionSource: 'base',
              };
            }
          }

          const primaryEst = stationDurations[step.primaryStationId]!;
          const extraIds: string[] = ['cook-pool'];
          if (step.requiresPase) extraIds.push('shared-pase');

          ops.push({
            id: opId,
            orderId: ord.orderId,
            orderUnitId: unitId,
            recipeStepId: step.id,
            dishId: dish.id,
            dishName: dish.name,
            tableId: ord.tableId,
            tableLabel: ord.tableLabel,
            stepOrder: step.stepOrder,
            courseWave: item.courseWave,
            operationName: step.operationName,
            batchKey: step.batchKey,
            assignedStationId: step.primaryStationId,
            primaryStationId: step.primaryStationId,
            fallbackStationId: step.fallbackStationId,
            status: 'pendiente',
            isLockedInProgress: false,
            estimatedDurationMinutes: primaryEst.durationMinutes,
            predictionSource: primaryEst.predictionSource,
            startedAt: null,
            priorityLevel: ord.priorityLevel,
            targetWaveGapMinutes: 0,
            orderCreatedAt: new Date(
              Date.parse('2026-11-28T12:00:00.000Z') + ord.arrivalMin * 60000
            ).toISOString(),
            dependsOnOpIds: step.dependsOnStepIds.map((d) => opIdByStepId.get(d)!),
            stationDurations,
            requiredExtraResourceIds: extraIds,
            readySignalAtMin: signal ? signal.signalAtMin : null,
            targetWaitMinutes: shift.targetWaitMinutes,
          });

          stepMetaByOpId.set(opId, {
            stepFamily: step.stepFamily,
            stepId: step.id,
            baseDur: step.baseDurationMinutes,
            qty: item.quantity,
          });
        }
      }
    }
  }

  const comparison = computeScheduleComparison({
    triggerEvent: `sim_${scenario}_${variant}`,
    stations,
    operations: ops,
    completedPrevWaveOffset: new Map(),
    extraResourcePools: extraPools,
  });

  const chosenAssignments = useFjssp ? comparison.fjsspAssignments : comparison.fifoAssignments;
  const chosenBlocked = useFjssp ? comparison.fjsspBlocked : comparison.fifoBlocked;
  const validation = validateSchedulePlan({
    operations: ops,
    stations,
    assignments: chosenAssignments,
    blocked: chosenBlocked,
    extraResourcePools: extraPools,
  });

  // Simular ejecución real con la duración verdadera independiente para la estación elegida
  const truthRng = createDeterministicRng(seed * 131 + scenario.length * 17);
  const realizedEndByOp = new Map<string, number>();
  const stationSlotFreeAt = new Map<string, number[]>(
    stations.map((s) => [s.id, new Array<number>(Math.max(1, s.parallelCapacity)).fill(0)])
  );
  const traces: OperationTrace[] = [];

  const orderedAssignments = [...chosenAssignments].sort(
    (a, b) => a.plannedStartMin - b.plannedStartMin || a.sequenceRank - b.sequenceRank
  );

  for (const a of orderedAssignments) {
    const op = ops.find((o) => o.id === a.operationId)!;
    const meta = stepMetaByOpId.get(a.operationId)!;
    let depEnd = 0;
    for (const depId of op.dependsOnOpIds ?? []) {
      depEnd = Math.max(depEnd, realizedEndByOp.get(depId) ?? 0);
    }
    const slots = stationSlotFreeAt.get(a.stationId) ?? [0];
    let bestSlotIdx = 0;
    let stFree = slots[0] ?? 0;
    for (let idx = 1; idx < slots.length; idx++) {
      if ((slots[idx] ?? 0) < stFree) {
        stFree = slots[idx] ?? 0;
        bestSlotIdx = idx;
      }
    }
    const arrivalOffset =
      (Date.parse(op.orderCreatedAt) - Date.parse('2026-11-28T12:00:00.000Z')) / 60000;
    const realizedStart = Number(Math.max(depEnd, stFree, Math.max(0, arrivalOffset)).toFixed(2));
    const realizedDur = simulateTrueOperationDuration({
      dishId: op.dishId,
      stepId: meta.stepId,
      stepFamily: meta.stepFamily,
      stationId: a.stationId,
      baseDurationMinutes: meta.baseDur,
      courseWave: op.courseWave,
      quantityOrBatch: meta.qty,
      concurrentStationLoad: Math.max(1, Math.round(totalOpsEstimate / Math.max(1, stations.length))),
      kitchenSaturationRatio: satRatio,
      peakPeriod,
      isFallbackStation: a.stationId !== op.primaryStationId,
      cookCapacityRatio: scenario === 'ausencia_y_emplatado_compartido' ? 2 / 3 : 1,
      rng: truthRng,
    });
    const realizedEnd = Number((realizedStart + realizedDur).toFixed(2));
    realizedEndByOp.set(a.operationId, realizedEnd);
    slots[bestSlotIdx] = realizedEnd;

    traces.push({
      operationId: a.operationId,
      orderId: a.orderId,
      tableId: a.tableId,
      dishName: a.dishName,
      operationName: a.operationName,
      stationPredictions: Object.fromEntries(
        Object.entries(op.stationDurations ?? {}).map(([k, v]) => [
          k,
          { durationMin: v.durationMinutes, source: v.predictionSource },
        ])
      ),
      chosenStationId: a.stationId,
      plannedStartMin: a.plannedStartMin,
      plannedEndMin: a.plannedEndMin,
      realizedStartMin: realizedStart,
      realizedEndMin: realizedEnd,
      realizedDurationMin: realizedDur,
    });
  }

  // Calcular espera realizada por grupo listo (último fondo - señal)
  const groupWaits: number[] = [];
  for (const sig of shift.tableReadySignals) {
    const orderTraces = traces.filter((t) => t.orderId === sig.orderId);
    if (orderTraces.length === 0) continue;
    const lastFinish = Math.max(...orderTraces.map((t) => t.realizedEndMin));
    const waitMin = Math.max(0, Number((lastFinish - sig.signalAtMin).toFixed(2)));
    groupWaits.push(waitMin);
  }

  const sortedWaits = [...groupWaits].sort((a, b) => a - b);
  const within5 = groupWaits.filter((w) => w <= shift.targetWaitMinutes).length;
  const makespanMin =
    traces.length > 0 ? Math.max(...traces.map((t) => t.realizedEndMin)) : 0;

  return {
    scenario,
    seed,
    variant,
    planValid: validation.valid,
    violations: validation.violations,
    blockedCount: chosenBlocked.length,
    readyGroupsTotal: groupWaits.length,
    readyGroupsDeliveredWithin5Min: within5,
    within5MinPct:
      groupWaits.length > 0 ? Number(((within5 / groupWaits.length) * 100).toFixed(2)) : 0,
    medianGroupWaitMin: Number(percentile(sortedWaits, 0.5).toFixed(2)),
    p90GroupWaitMin: Number(percentile(sortedWaits, 0.9).toFixed(2)),
    makespanMin: Number(makespanMin.toFixed(2)),
    computeTimeMs: comparison.computeTimeMs,
    traces,
  };
}

export function runFullControlledExperiment(): {
  catalogVersion: string;
  simulatorVersion: string;
  fmModelVersion: string;
  evalSeedsPerScenario: number;
  aggregates: ScenarioVariantAggregate[];
  allPlansValid: boolean;
} {
  const partitions = getDefaultPartitionSeeds();
  const fmModel = trainSimulatorFmModel(partitions.train);
  const variants: ExperimentVariantId[] = [
    'receta_fifo',
    'receta_fjssp',
    'fm_fifo',
    'fm_fjssp',
  ];

  const aggregates: ScenarioVariantAggregate[] = [];
  let allPlansValid = true;

  for (const scenario of ALL_SHIFT_SCENARIOS) {
    for (const variant of variants) {
      const outcomes: VariantShiftOutcome[] = [];
      for (const seed of partitions.eval) {
        const res = runControlledShiftVariant({ scenario, seed, variant, fmModel });
        if (!res.planValid) allPlansValid = false;
        outcomes.push(res);
      }

      const n = outcomes.length;
      const readyTotal = outcomes.reduce((a, b) => a + b.readyGroupsTotal, 0);
      const within5Total = outcomes.reduce((a, b) => a + b.readyGroupsDeliveredWithin5Min, 0);

      aggregates.push({
        scenario,
        variant,
        seedsCount: n,
        validPlansCount: outcomes.filter((o) => o.planValid).length,
        readyGroupsTotal: readyTotal,
        within5MinPct: readyTotal > 0 ? Number(((within5Total / readyTotal) * 100).toFixed(2)) : 0,
        meanMedianGroupWaitMin: Number(
          (outcomes.reduce((a, b) => a + b.medianGroupWaitMin, 0) / n).toFixed(2)
        ),
        meanP90GroupWaitMin: Number(
          (outcomes.reduce((a, b) => a + b.p90GroupWaitMin, 0) / n).toFixed(2)
        ),
        meanMakespanMin: Number(
          (outcomes.reduce((a, b) => a + b.makespanMin, 0) / n).toFixed(2)
        ),
        meanComputeTimeMs: Number(
          (outcomes.reduce((a, b) => a + b.computeTimeMs, 0) / n).toFixed(2)
        ),
      });
    }
  }

  return {
    catalogVersion: SIMULATOR_VERSIONS.catalogVersion,
    simulatorVersion: SIMULATOR_VERSIONS.simulatorVersion,
    fmModelVersion: fmModel.metrics.modelVersion,
    evalSeedsPerScenario: partitions.eval.length,
    aggregates,
    allPlansValid,
  };
}
