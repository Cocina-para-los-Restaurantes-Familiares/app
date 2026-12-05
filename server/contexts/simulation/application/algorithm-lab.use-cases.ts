import { ValidationError } from '../../../shared/domain/domain-error.js';
import { computeKitchenSaturation } from '../../../shared/domain/kitchen-saturation.vo.js';
import {
  explainFmPrediction,
  predictDurationFromModel,
  trainFactorizationMachine,
} from '../../planning/domain/factorization-machine.service.js';
import { computeScheduleComparison } from '../../planning/domain/fjssp-planner.service.js';
import {
  SchedulableOperation,
  ScheduleComparisonResult,
  StationCapacityConfig,
} from '../../planning/domain/fjssp.types.js';
import {
  ActiveFmModel,
  FmInferenceExplanation,
  FmMetrics,
  FmPredictionInput,
  FmTrainingDataBreakdown,
} from '../../planning/domain/fm.types.js';
import { FM_CONFIG, SCHEDULER_CONFIG } from '../../planning/domain/planning.config.js';
import { PlanningRepository } from '../../planning/domain/planning.repository.js';
import {
  ExperimentVariantId,
  runControlledShiftVariant,
  trainSimulatorFmModel,
  VariantShiftOutcome,
} from '../domain/controlled-experiment.service.js';
import {
  ALL_SHIFT_SCENARIOS,
  buildSanMiguelCatalog,
  getDefaultPartitionSeeds,
  ShiftScenarioId,
} from '../domain/shift-simulator.service.js';

export interface FmSamplePrediction {
  label: string;
  input: FmPredictionInput;
  explanation: FmInferenceExplanation;
}

export interface FmTrainingPreviewResult {
  metrics: FmMetrics;
  dataBreakdown: FmTrainingDataBreakdown;
  featureKeysCount: number;
  config: typeof FM_CONFIG;
  samplePredictions: FmSamplePrediction[];
}

export interface PlanningLabCompareResult {
  sourceMode: 'live' | 'demo_rush_hour';
  stations: StationCapacityConfig[];
  comparison: ScheduleComparisonResult;
  budgetLimitMs: number;
  targetWaveGapMinutes: number;
  summary: {
    totalOperations: number;
    lockedCount: number;
    batchGroupsCount: number;
    fallbackAssignedCount: number;
    waitingSyncCount: number;
  };
  recipeDags: Array<{
    dishId: string;
    dishName: string;
    steps: Array<{
      id: string;
      stepOrder: number;
      operationName: string;
      primaryStationId: string;
      fallbackStationId: string | null;
      dependsOnStepIds: string[];
      baseDurationMinutes: number;
    }>;
  }>;
}

export interface SimulationLabRunResult {
  scenario: ShiftScenarioId;
  seed: number;
  fmModelVersion: string;
  budgetLimitMs: number;
  allValid: boolean;
  variants: Array<Omit<VariantShiftOutcome, 'traces'> & { tracesCount: number }>;
}

let cachedSimulatorFmModel: ActiveFmModel | null = null;

function getSimulatorFmModel(): ActiveFmModel {
  if (!cachedSimulatorFmModel) {
    const partitions = getDefaultPartitionSeeds();
    cachedSimulatorFmModel = trainSimulatorFmModel(partitions.train);
  }
  return cachedSimulatorFmModel;
}

function buildDemoLabOperations(nowMs: number, fmModel: ActiveFmModel | null): SchedulableOperation[] {
  const catalog = buildSanMiguelCatalog();
  const baseCreated = new Date(nowMs - 4 * 60000).toISOString();
  const demoOrders = [
    {
      orderId: 'lab-ord-1',
      tableId: 'tbl-1',
      tableLabel: 'Mesa 1',
      priorityLevel: 2,
      createdOffsetMin: 0,
      items: [
        { dishId: 'dish-ceviche', qty: 2, wave: 1, lockFirst: true },
        { dishId: 'dish-lomo', qty: 2, wave: 2, lockFirst: false },
        { dishId: 'dish-postre', qty: 2, wave: 3, lockFirst: false },
      ],
    },
    {
      orderId: 'lab-ord-2',
      tableId: 'tbl-2',
      tableLabel: 'Mesa 2',
      priorityLevel: 1,
      createdOffsetMin: 1,
      items: [
        { dishId: 'dish-causa', qty: 2, wave: 1, lockFirst: true },
        { dishId: 'dish-parrillada', qty: 1, wave: 2, lockFirst: false },
        { dishId: 'dish-lomo', qty: 1, wave: 2, lockFirst: false },
      ],
    },
    {
      orderId: 'lab-ord-3',
      tableId: 'tbl-3',
      tableLabel: 'Mesa 3',
      priorityLevel: 3,
      createdOffsetMin: 2,
      items: [
        { dishId: 'dish-ceviche', qty: 1, wave: 1, lockFirst: false },
        { dishId: 'dish-milanesa', qty: 2, wave: 2, lockFirst: false },
        { dishId: 'dish-postre', qty: 1, wave: 3, lockFirst: false },
      ],
    },
    {
      orderId: 'lab-ord-4',
      tableId: 'tbl-4',
      tableLabel: 'Mesa 4',
      priorityLevel: 1,
      createdOffsetMin: 3,
      items: [
        { dishId: 'dish-lomo', qty: 2, wave: 2, lockFirst: false },
        { dishId: 'dish-milanesa', qty: 1, wave: 2, lockFirst: false },
      ],
    },
  ];

  const ops: SchedulableOperation[] = [];
  for (const ord of demoOrders) {
    const orderCreatedAt = new Date(Date.parse(baseCreated) + ord.createdOffsetMin * 60000).toISOString();
    for (let i = 0; i < ord.items.length; i++) {
      const item = ord.items[i]!;
      const dish = catalog.find((d) => d.id === item.dishId);
      if (!dish) continue;
      for (let q = 1; q <= item.qty; q++) {
        const unitId = `${ord.orderId}-u-${i}-${q}`;
        const opIdByStep = new Map<string, string>();
        for (const step of dish.steps) {
          opIdByStep.set(step.id, `${unitId}-${step.id}`);
        }
        for (const step of dish.steps) {
          const isLocked = item.lockFirst && q === 1 && step.stepOrder === 1;
          const candidates = [step.primaryStationId];
          if (step.fallbackStationId) candidates.push(step.fallbackStationId);

          const stationDurations: Record<
            string,
            { durationMinutes: number; predictionSource: 'fm_v1' | 'base' }
          > = {};
          for (const stId of candidates) {
            const pred = predictDurationFromModel(fmModel, {
              dishId: dish.id,
              recipeStepId: step.id,
              stepFamily: step.stepFamily,
              stationId: stId,
              courseWave: item.wave,
              quantityOrBatch: item.qty,
              isFallbackStation: stId !== step.primaryStationId,
              concurrentStationLoad: 3,
              kitchenSaturationRatio: 0.72,
              peakPeriod: 'hora_punta',
              baseDurationMinutes: step.baseDurationMinutes,
            });
            stationDurations[stId] = {
              durationMinutes: pred.durationMinutes,
              predictionSource: pred.source,
            };
          }
          const primaryEst = stationDurations[step.primaryStationId]!;

          ops.push({
            id: opIdByStep.get(step.id)!,
            orderId: ord.orderId,
            orderUnitId: unitId,
            recipeStepId: step.id,
            dishId: dish.id,
            dishName: dish.name,
            tableId: ord.tableId,
            tableLabel: ord.tableLabel,
            stepOrder: step.stepOrder,
            courseWave: item.wave,
            operationName: step.operationName,
            batchKey: step.batchKey,
            assignedStationId: step.primaryStationId,
            primaryStationId: step.primaryStationId,
            fallbackStationId: step.fallbackStationId,
            status: isLocked ? 'en_curso' : 'pendiente',
            isLockedInProgress: isLocked,
            estimatedDurationMinutes: primaryEst.durationMinutes,
            predictionSource: primaryEst.predictionSource,
            startedAt: isLocked ? new Date(nowMs - 90000).toISOString() : null,
            priorityLevel: ord.priorityLevel,
            targetWaveGapMinutes: SCHEDULER_CONFIG.targetWaveGapMinutes,
            orderCreatedAt,
            dependsOnOpIds: step.dependsOnStepIds.map((dep) => opIdByStep.get(dep)!),
            stationDurations,
          });
        }
      }
    }
  }
  return ops;
}

export class PreviewFmTrainingUseCase {
  constructor(private readonly repo: PlanningRepository) {}

  execute(nowIso: string = new Date().toISOString()): FmTrainingPreviewResult {
    const rows = this.repo.getTrainingRows();
    const dataBreakdown = this.repo.getTrainingDataBreakdown?.() ?? {
      localSeedCount: rows.length,
      externalDatasetCount: 0,
      shiftCapturedCount: 0,
      totalCount: rows.length,
    };

    const trained = trainFactorizationMachine(rows, nowIso);
    const activeModel: ActiveFmModel = {
      metrics: trained.metrics,
      weights: trained.weights,
      approvedByChef: true,
    };

    const sampleInputs: Array<{ label: string; input: FmPredictionInput }> = [
      {
        label: 'Lomo Saltado — Saltear carne (Plancha, Hora Punta)',
        input: {
          dishId: 'dish-lomo',
          recipeStepId: 'st-lomo-carne',
          stepFamily: 'salteado',
          stationId: 'st-plancha',
          courseWave: 2,
          quantityOrBatch: 2,
          isFallbackStation: false,
          concurrentStationLoad: 3,
          kitchenSaturationRatio: 0.78,
          peakPeriod: 'hora_punta',
          baseDurationMinutes: 5.0,
        },
      },
      {
        label: 'Lomo Saltado — Saltear carne (Respaldo Parrilla)',
        input: {
          dishId: 'dish-lomo',
          recipeStepId: 'st-lomo-carne',
          stepFamily: 'salteado',
          stationId: 'st-parrilla',
          courseWave: 2,
          quantityOrBatch: 2,
          isFallbackStation: true,
          concurrentStationLoad: 3,
          kitchenSaturationRatio: 0.78,
          peakPeriod: 'hora_punta',
          baseDurationMinutes: 5.0,
        },
      },
      {
        label: 'Ceviche Clásico — Fríos (Valle)',
        input: {
          dishId: 'dish-ceviche',
          recipeStepId: 'st-cev-1',
          stepFamily: 'frios',
          stationId: 'st-frios',
          courseWave: 1,
          quantityOrBatch: 1,
          isFallbackStation: false,
          concurrentStationLoad: 1,
          kitchenSaturationRatio: 0.35,
          peakPeriod: 'valle',
          baseDurationMinutes: 4.5,
        },
      },
      {
        label: 'Milanesa con Papas — Freidora (Hora Punta)',
        input: {
          dishId: 'dish-milanesa',
          recipeStepId: 'st-mil-1',
          stepFamily: 'fritura',
          stationId: 'st-freidora',
          courseWave: 2,
          quantityOrBatch: 2,
          isFallbackStation: false,
          concurrentStationLoad: 4,
          kitchenSaturationRatio: 0.85,
          peakPeriod: 'hora_punta',
          baseDurationMinutes: 5.5,
        },
      },
      {
        label: 'Parrillada Familiar — Parrilla (Hora Punta)',
        input: {
          dishId: 'dish-parrillada',
          recipeStepId: 'st-parr-1',
          stepFamily: 'coccion',
          stationId: 'st-parrilla',
          courseWave: 2,
          quantityOrBatch: 1,
          isFallbackStation: false,
          concurrentStationLoad: 2,
          kitchenSaturationRatio: 0.7,
          peakPeriod: 'hora_punta',
          baseDurationMinutes: 8.5,
        },
      },
    ];

    const samplePredictions: FmSamplePrediction[] = sampleInputs.map((s) => ({
      label: s.label,
      input: s.input,
      explanation: explainFmPrediction(activeModel, s.input),
    }));

    return {
      metrics: trained.metrics,
      dataBreakdown,
      featureKeysCount: Object.keys(trained.weights.w).length,
      config: FM_CONFIG,
      samplePredictions,
    };
  }
}

export class ExplainFmInferenceUseCase {
  constructor(private readonly repo: PlanningRepository) {}

  execute(
    input: FmPredictionInput,
    opts?: { simulateLowR2?: boolean; nowIso?: string }
  ): FmInferenceExplanation {
    let model = this.repo.getActiveFmModel();
    if (!model) {
      const trained = trainFactorizationMachine(
        this.repo.getTrainingRows(),
        opts?.nowIso ?? new Date().toISOString()
      );
      model = {
        metrics: trained.metrics,
        weights: trained.weights,
        approvedByChef: true,
      };
    } else {
      model = { ...model, approvedByChef: true };
    }

    if (opts?.simulateLowR2) {
      model = {
        ...model,
        metrics: { ...model.metrics, r2: 0.31 },
      };
    }

    return explainFmPrediction(model, input);
  }
}

export class ComparePlanningLabUseCase {
  constructor(private readonly repo: PlanningRepository) {}

  execute(params?: {
    outOfServiceStationIds?: string[];
    useFreshFm?: boolean;
    sourceMode?: 'live' | 'demo_rush_hour';
  }): PlanningLabCompareResult {
    const nowMs = Date.now();
    const outSet = new Set(params?.outOfServiceStationIds ?? []);
    const stations: StationCapacityConfig[] = this.repo.getStationCapacities().map((s) => ({
      ...s,
      status: outSet.has(s.id) ? 'fuera_servicio' : 'operativa',
    }));

    let fmModel = this.repo.getActiveFmModel();
    if (params?.useFreshFm !== false || !fmModel) {
      const trained = trainFactorizationMachine(
        this.repo.getTrainingRows(),
        new Date(nowMs).toISOString()
      );
      fmModel = {
        metrics: trained.metrics,
        weights: trained.weights,
        approvedByChef: true,
      };
    } else {
      fmModel = { ...fmModel, approvedByChef: true };
    }

    const liveOps = this.repo.getSchedulableOperations();
    const useDemo = params?.sourceMode === 'demo_rush_hour' || liveOps.length === 0;
    const sourceMode: 'live' | 'demo_rush_hour' = useDemo ? 'demo_rush_hour' : 'live';

    const operations = useDemo
      ? buildDemoLabOperations(nowMs, fmModel)
      : liveOps.map((op) => {
          if (op.isLockedInProgress || params?.useFreshFm === false) return op;
          const totalCap = stations.reduce(
            (acc, s) => acc + (s.status === 'operativa' ? s.parallelCapacity : 0),
            0
          );
          const { satRatio, peakPeriod } = computeKitchenSaturation(
            liveOps.length,
            totalCap,
            SCHEDULER_CONFIG.peakSaturationThreshold
          );
          const pred = predictDurationFromModel(fmModel, {
            dishId: op.dishId,
            recipeStepId: op.recipeStepId,
            stationId: op.primaryStationId,
            courseWave: op.courseWave,
            concurrentStationLoad: Math.max(1, Math.round(liveOps.length / Math.max(1, stations.length))),
            kitchenSaturationRatio: satRatio,
            peakPeriod,
            baseDurationMinutes: op.estimatedDurationMinutes,
          });
          return {
            ...op,
            estimatedDurationMinutes: pred.durationMinutes,
            predictionSource: pred.source,
          };
        });

    const completedPrevWaveOffset = useDemo ? new Map<string, number>() : this.repo.getCompletedWaveOffsets(nowMs);
    const comparison = computeScheduleComparison({
      triggerEvent: useDemo ? 'lab_demo_hora_punta' : 'lab_live_snapshot',
      stations,
      operations,
      completedPrevWaveOffset,
      nowMs,
      budgetMs: SCHEDULER_CONFIG.defaultReplanBudgetMs,
    });

    const opById = new Map(operations.map((o) => [o.id, o]));
    const batchKeys = new Set(comparison.fjsspAssignments.map((a) => a.batchKey));
    const fallbackAssignedCount = comparison.fjsspAssignments.filter((a) => {
      const op = opById.get(a.operationId);
      return op && !op.isLockedInProgress && a.stationId !== op.primaryStationId;
    }).length;

    const catalog = buildSanMiguelCatalog();

    return {
      sourceMode,
      stations,
      comparison,
      budgetLimitMs: SCHEDULER_CONFIG.defaultReplanBudgetMs,
      targetWaveGapMinutes: SCHEDULER_CONFIG.targetWaveGapMinutes,
      summary: {
        totalOperations: operations.length,
        lockedCount: comparison.fjsspAssignments.filter((a) => a.isLockedInProgress).length,
        batchGroupsCount: batchKeys.size,
        fallbackAssignedCount,
        waitingSyncCount: comparison.fjsspAssignments.filter(
          (a) => a.tableSyncSignal === 'esperar_ritmo_mesa'
        ).length,
      },
      recipeDags: catalog.map((d) => ({
        dishId: d.id,
        dishName: d.name,
        steps: d.steps.map((s) => ({
          id: s.id,
          stepOrder: s.stepOrder,
          operationName: s.operationName,
          primaryStationId: s.primaryStationId,
          fallbackStationId: s.fallbackStationId,
          dependsOnStepIds: s.dependsOnStepIds,
          baseDurationMinutes: s.baseDurationMinutes,
        })),
      })),
    };
  }
}

export class RunSimulationLabUseCase {
  execute(params: { scenario: ShiftScenarioId; seed: number }): SimulationLabRunResult {
    if (!ALL_SHIFT_SCENARIOS.includes(params.scenario)) {
      throw new ValidationError(`Escenario no válido: ${params.scenario}`);
    }
    const seed = Math.trunc(params.seed);
    if (!Number.isFinite(seed) || seed < 3000 || seed > 3029) {
      throw new ValidationError('La semilla debe estar entre 3000 y 3029');
    }

    const fmModel = getSimulatorFmModel();
    const variantIds: ExperimentVariantId[] = [
      'receta_fifo',
      'receta_fjssp',
      'fm_fifo',
      'fm_fjssp',
    ];

    const variants = variantIds.map((variant) => {
      const outcome = runControlledShiftVariant({
        scenario: params.scenario,
        seed,
        variant,
        fmModel,
      });
      const { traces, ...rest } = outcome;
      return {
        ...rest,
        tracesCount: traces.length,
      };
    });

    return {
      scenario: params.scenario,
      seed,
      fmModelVersion: fmModel.metrics.modelVersion,
      budgetLimitMs: SCHEDULER_CONFIG.defaultReplanBudgetMs,
      allValid: variants.every((v) => v.planValid),
      variants,
    };
  }
}
