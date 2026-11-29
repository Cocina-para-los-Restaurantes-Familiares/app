import { ValidationError } from '../../../shared/domain/domain-error.js';
import { RecipeStepNode, StepFamily, validateRecipeGraph } from '../../planning/domain/recipe-graph.js';
import { MenuBatchPool, ResourcePoolConfig } from '../../planning/domain/resource-model.js';

export type ShiftScenarioId =
  | 'valle_completo'
  | 'hora_punta_carta_menu'
  | 'ausencia_y_emplatado_compartido'
  | 'averia_con_y_sin_respaldo'
  | 'mesa_parcial_tardia_urgencia'
  | 'preparaciones_paralelas_y_lotes'
  | 'incidencias_ejecucion_y_reconexion';

export type DatasetPartition = 'train' | 'tune' | 'eval';

export const SIMULATOR_VERSIONS = {
  catalogVersion: 'carta-sm-2026.1',
  simulatorVersion: 'sim-v1.0',
} as const;

export const ALL_SHIFT_SCENARIOS: readonly ShiftScenarioId[] = [
  'valle_completo',
  'hora_punta_carta_menu',
  'ausencia_y_emplatado_compartido',
  'averia_con_y_sin_respaldo',
  'mesa_parcial_tardia_urgencia',
  'preparaciones_paralelas_y_lotes',
  'incidencias_ejecucion_y_reconexion',
] as const;

/** PRNG determinístico Mulberry32 */
export function createDeterministicRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimulatedDishSpec {
  id: string;
  name: string;
  defaultCourseWave: 1 | 2 | 3;
  isMenuDelDia: boolean;
  steps: RecipeStepNode[];
}

export interface SimulatedOrderArrival {
  orderId: string;
  tableId: string;
  tableLabel: string;
  arrivalMin: number;
  dinersCount: number;
  priorityLevel: 1 | 2 | 3;
  isUrgent: boolean;
  isLateAddition: boolean;
  items: Array<{
    dishId: string;
    quantity: number;
    courseWave: 1 | 2 | 3;
    groupTag: 'principal' | 'rezagado';
  }>;
}

export interface SimulatedTableReadySignal {
  tableId: string;
  orderId: string;
  groupTag: 'principal' | 'rezagado';
  readyDinersCount: number;
  signalAtMin: number;
}

export interface SimulatedResourceIncident {
  id: string;
  resourceId: string;
  kind: 'averia_con_respaldo' | 'averia_sin_respaldo' | 'ausencia_cocinero' | 'reconexion';
  startMin: number;
  endMin: number;
  newCapacity: number;
  reason: string;
}

export interface SimulatedShift {
  shiftId: string;
  scenario: ShiftScenarioId;
  partition: DatasetPartition;
  seed: number;
  catalogVersion: string;
  simulatorVersion: string;
  targetWaitMinutes: number;
  stations: ResourcePoolConfig[];
  cookPool: ResourcePoolConfig;
  sharedPasePool: ResourcePoolConfig;
  menuBatchPools: MenuBatchPool[];
  orderArrivals: SimulatedOrderArrival[];
  tableReadySignals: SimulatedTableReadySignal[];
  resourceIncidents: SimulatedResourceIncident[];
}

export interface GroundTruthDurationInput {
  dishId: string;
  stepId: string;
  stepFamily: StepFamily;
  stationId: string;
  baseDurationMinutes: number;
  courseWave: number;
  quantityOrBatch: number;
  concurrentStationLoad: number;
  kitchenSaturationRatio: number;
  peakPeriod: 'valle' | 'hora_punta';
  isFallbackStation: boolean;
  cookCapacityRatio: number;
  rng: () => number;
}

/**
 * Catálogo sintético contextualizado para restaurante familiar en San Miguel, Lima.
 * Incluye ramas paralelas (Lomo Saltado: carne + papas -> emplatado) y menú del día.
 */
export function buildSanMiguelCatalog(): SimulatedDishSpec[] {
  const mkStep = (
    id: string,
    dishId: string,
    stepOrder: number,
    operationName: string,
    batchKey: string,
    stepFamily: StepFamily,
    primaryStationId: string,
    fallbackStationId: string | null,
    baseDurationMinutes: number,
    dependsOnStepIds: string[],
    opts?: { isAdvancePrepAllowed?: boolean; maxPassWaitMinutes?: number; requiresPase?: boolean }
  ): RecipeStepNode => ({
    id,
    dishId,
    stepOrder,
    operationName,
    batchKey,
    stepFamily,
    primaryStationId,
    fallbackStationId,
    baseDurationMinutes,
    dependsOnStepIds,
    isAdvancePrepAllowed: opts?.isAdvancePrepAllowed ?? false,
    maxPassWaitMinutes: opts?.maxPassWaitMinutes ?? 4,
    requiresCook: true,
    requiresPase: opts?.requiresPase ?? false,
  });

  const raw: SimulatedDishSpec[] = [
    {
      id: 'dish-causa',
      name: 'Causa Limeña',
      defaultCourseWave: 1,
      isMenuDelDia: false,
      steps: [
        mkStep('st-causa-1', 'dish-causa', 1, 'Armar causa fría', 'frios-causa', 'frios', 'st-frios', null, 3.5, [], {
          isAdvancePrepAllowed: true,
          maxPassWaitMinutes: 8,
          requiresPase: true,
        }),
      ],
    },
    {
      id: 'dish-ceviche',
      name: 'Ceviche Clásico',
      defaultCourseWave: 1,
      isMenuDelDia: false,
      steps: [
        mkStep('st-cev-1', 'dish-ceviche', 1, 'Cortar y marinar pescado', 'frios-ceviche', 'frios', 'st-frios', null, 4.5, [], {
          maxPassWaitMinutes: 3,
          requiresPase: true,
        }),
      ],
    },
    {
      id: 'dish-lomo',
      name: 'Lomo Saltado',
      defaultCourseWave: 2,
      isMenuDelDia: false,
      steps: [
        mkStep('st-lomo-carne', 'dish-lomo', 1, 'Saltear lomo al wok/plancha', 'lomo-carne', 'salteado', 'st-plancha', 'st-parrilla', 5.0, []),
        mkStep('st-lomo-papas', 'dish-lomo', 1, 'Freír papas bastón', 'papas-fritas', 'fritura', 'st-freidora', null, 4.2, [], {
          isAdvancePrepAllowed: true,
        }),
        mkStep('st-lomo-emplatar', 'dish-lomo', 2, 'Emplatar lomo saltado', 'emplatar-fondo', 'emplatado', 'st-frios', null, 1.8, ['st-lomo-carne', 'st-lomo-papas'], {
          maxPassWaitMinutes: 3,
          requiresPase: true,
        }),
      ],
    },
    {
      id: 'dish-milanesa',
      name: 'Milanesa con Papas',
      defaultCourseWave: 2,
      isMenuDelDia: false,
      steps: [
        mkStep('st-mil-1', 'dish-milanesa', 1, 'Freír milanesa y papas', 'fritura-milanesa', 'fritura', 'st-freidora', 'st-plancha', 5.5, []),
        mkStep('st-mil-2', 'dish-milanesa', 2, 'Emplatar milanesa', 'emplatar-fondo', 'emplatado', 'st-frios', null, 1.5, ['st-mil-1'], {
          maxPassWaitMinutes: 4,
          requiresPase: true,
        }),
      ],
    },
    {
      id: 'dish-parrillada',
      name: 'Parrillada Familiar',
      defaultCourseWave: 2,
      isMenuDelDia: false,
      steps: [
        mkStep('st-parr-1', 'dish-parrillada', 1, 'Asar cortes en parrilla', 'parrilla-cortes', 'coccion', 'st-parrilla', 'st-plancha', 8.5, []),
        mkStep('st-parr-2', 'dish-parrillada', 2, 'Trinchar y emplatar parrillada', 'emplatar-parrilla', 'emplatado', 'st-frios', null, 2.2, ['st-parr-1'], {
          maxPassWaitMinutes: 4,
          requiresPase: true,
        }),
      ],
    },
    {
      id: 'dish-menu-seco',
      name: 'Seco de Pollo (Menú)',
      defaultCourseWave: 2,
      isMenuDelDia: true,
      steps: [
        mkStep('st-menu-1', 'dish-menu-seco', 1, 'Porcionar y calentar menú', 'lote-menu', 'lote', 'st-plancha', null, 2.2, [], {
          maxPassWaitMinutes: 5,
          requiresPase: true,
        }),
      ],
    },
    {
      id: 'dish-postre',
      name: 'Suspiro a la Limeña',
      defaultCourseWave: 3,
      isMenuDelDia: false,
      steps: [
        mkStep('st-pos-1', 'dish-postre', 1, 'Servir y decorar postre', 'frios-postre', 'postre', 'st-frios', null, 2.0, [], {
          isAdvancePrepAllowed: true,
          maxPassWaitMinutes: 8,
          requiresPase: true,
        }),
      ],
    },
  ];

  for (const dish of raw) {
    validateRecipeGraph(dish.steps);
  }
  return raw;
}

/**
 * Genera la duración verdadera (ground truth) en simulación de forma completamente
 * independiente de las predicciones FM.
 */
export function simulateTrueOperationDuration(input: GroundTruthDurationInput): number {
  let dur = input.baseDurationMinutes;

  // Efecto de estación alternativa (respaldo suele ser ligeramente más lento)
  if (input.isFallbackStation) {
    dur *= 1.18;
  }

  // Efecto de lote / cantidad
  if (input.quantityOrBatch > 1) {
    dur += (input.quantityOrBatch - 1) * (input.stepFamily === 'lote' ? 0.55 : 0.35);
  }

  // Efecto no lineal de carga concurrente y saturación
  dur += input.concurrentStationLoad * 0.38;
  dur += input.kitchenSaturationRatio * (input.peakPeriod === 'hora_punta' ? 2.1 : 0.7);

  if (input.stationId === 'st-parrilla' && input.peakPeriod === 'hora_punta') {
    dur += 1.4;
  }
  if (input.stationId === 'st-freidora' && input.concurrentStationLoad >= 3) {
    dur += 1.05;
  }
  if (input.courseWave === 2 && input.kitchenSaturationRatio > 0.72) {
    dur += 0.85;
  }

  // Menor dotación de cocineros aumenta la demora por coordinación
  if (input.cookCapacityRatio < 1) {
    dur *= 1 + (1 - input.cookCapacityRatio) * 0.25;
  }

  const noise = (input.rng() - 0.5) * 0.65;
  return Math.max(0.8, Number((dur + noise).toFixed(2)));
}

/**
 * Verifica que las particiones train / tune / eval no compartan ninguna semilla ni turno.
 */
export function assertDisjointPartitions(
  partitions: Record<DatasetPartition, number[]>
): void {
  const seen = new Map<number, DatasetPartition>();
  for (const part of ['train', 'tune', 'eval'] as const) {
    for (const seed of partitions[part]) {
      const prev = seen.get(seed);
      if (prev && prev !== part) {
        throw new ValidationError(
          `Semilla ${seed} duplicada entre particiones '${prev}' y '${part}'`
        );
      }
      seen.set(seed, part);
    }
  }
}

export function getDefaultPartitionSeeds(): Record<DatasetPartition, number[]> {
  const train = Array.from({ length: 24 }, (_, i) => 1000 + i);
  const tune = Array.from({ length: 10 }, (_, i) => 2000 + i);
  const evalSeeds = Array.from({ length: 30 }, (_, i) => 3000 + i);
  const partitions = { train, tune, eval: evalSeeds };
  assertDisjointPartitions(partitions);
  return partitions;
}

/**
 * Genera un turno reproducible completo para un escenario y semilla dados.
 */
export function generateSimulatedShift(
  scenario: ShiftScenarioId,
  partition: DatasetPartition,
  seed: number
): SimulatedShift {
  const rng = createDeterministicRng(seed * 7919 + scenario.length * 31);
  const isPeak = scenario !== 'valle_completo';
  const orderCount = isPeak ? 6 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 2);

  const stations: ResourcePoolConfig[] = [
    { id: 'st-parrilla', kind: 'station', name: 'Parrilla', baseCapacity: 2 },
    { id: 'st-freidora', kind: 'station', name: 'Freidora', baseCapacity: 2 },
    { id: 'st-plancha', kind: 'station', name: 'Plancha', baseCapacity: 2 },
    { id: 'st-frios', kind: 'station', name: 'Fríos/Emplatado', baseCapacity: 3 },
  ];

  const cookPool: ResourcePoolConfig = {
    id: 'cook-pool',
    kind: 'cook',
    name: 'Cocineros',
    baseCapacity: 3,
    windows:
      scenario === 'ausencia_y_emplatado_compartido'
        ? [{ startMin: 5, endMin: 35, capacity: 2 }]
        : undefined,
  };

  const sharedPasePool: ResourcePoolConfig = {
    id: 'shared-pase',
    kind: 'shared_pase',
    name: 'Pase Compartido',
    baseCapacity: scenario === 'ausencia_y_emplatado_compartido' ? 1 : 2,
  };

  const resourceIncidents: SimulatedResourceIncident[] = [];
  if (scenario === 'averia_con_y_sin_respaldo') {
    // Avería de Parrilla (con respaldo en Plancha) y luego avería temporal de Freidora (sin respaldo)
    resourceIncidents.push({
      id: `inc-${seed}-1`,
      resourceId: 'st-parrilla',
      kind: 'averia_con_respaldo',
      startMin: 4,
      endMin: 18,
      newCapacity: 0,
      reason: 'Falla de quemador en Parrilla (respaldo Plancha)',
    });
    resourceIncidents.push({
      id: `inc-${seed}-2`,
      resourceId: 'st-freidora',
      kind: 'averia_sin_respaldo',
      startMin: 10,
      endMin: 16,
      newCapacity: 0,
      reason: 'Termostato de Freidora sin respaldo',
    });
  } else if (scenario === 'ausencia_y_emplatado_compartido') {
    resourceIncidents.push({
      id: `inc-${seed}-aus`,
      resourceId: 'cook-pool',
      kind: 'ausencia_cocinero',
      startMin: 5,
      endMin: 35,
      newCapacity: 2,
      reason: 'Ausencia temporal de 1 cocinero',
    });
  }

  const orderArrivals: SimulatedOrderArrival[] = [];
  const tableReadySignals: SimulatedTableReadySignal[] = [];

  for (let i = 0; i < orderCount; i++) {
    const tableNum = (i % 8) + 1;
    const tableId = `tbl-${tableNum}`;
    const orderId = `sim-ord-${seed}-${i + 1}`;
    const arrivalMin = i === 0 ? 0 : Number((i * (isPeak ? 2.2 : 4.5) + rng() * 1.5).toFixed(2));
    const dinersCount = 2 + Math.floor(rng() * 4);
    const isUrgent =
      scenario === 'mesa_parcial_tardia_urgencia' && i === orderCount - 1;
    const priorityLevel = isUrgent ? 3 : rng() > 0.75 ? 2 : 1;

    const items: SimulatedOrderArrival['items'] = [];
    if (scenario === 'hora_punta_carta_menu' || scenario === 'preparaciones_paralelas_y_lotes') {
      items.push({ dishId: 'dish-menu-seco', quantity: 1 + Math.floor(rng() * 2), courseWave: 2, groupTag: 'principal' });
      items.push({ dishId: 'dish-lomo', quantity: 1 + Math.floor(rng() * 2), courseWave: 2, groupTag: 'principal' });
    } else {
      items.push({ dishId: rng() > 0.5 ? 'dish-ceviche' : 'dish-causa', quantity: 1, courseWave: 1, groupTag: 'principal' });
      items.push({ dishId: rng() > 0.5 ? 'dish-lomo' : 'dish-parrillada', quantity: 1 + Math.floor(rng() * 2), courseWave: 2, groupTag: 'principal' });
    }

    if (scenario === 'mesa_parcial_tardia_urgencia' && i === 1 && dinersCount >= 3) {
      items.push({ dishId: 'dish-milanesa', quantity: 1, courseWave: 2, groupTag: 'rezagado' });
      tableReadySignals.push({
        tableId,
        orderId,
        groupTag: 'principal',
        readyDinersCount: dinersCount - 1,
        signalAtMin: Number((arrivalMin + 4).toFixed(2)),
      });
      tableReadySignals.push({
        tableId,
        orderId,
        groupTag: 'rezagado',
        readyDinersCount: 1,
        signalAtMin: Number((arrivalMin + 10).toFixed(2)),
      });
    } else {
      tableReadySignals.push({
        tableId,
        orderId,
        groupTag: 'principal',
        readyDinersCount: dinersCount,
        signalAtMin: Number((arrivalMin + 3.5).toFixed(2)),
      });
    }

    orderArrivals.push({
      orderId,
      tableId,
      tableLabel: `Mesa ${tableNum}`,
      arrivalMin,
      dinersCount,
      priorityLevel,
      isUrgent,
      isLateAddition: scenario === 'mesa_parcial_tardia_urgencia' && i === 2,
      items,
    });
  }

  return {
    shiftId: `${scenario}-${partition}-${seed}`,
    scenario,
    partition,
    seed,
    catalogVersion: SIMULATOR_VERSIONS.catalogVersion,
    simulatorVersion: SIMULATOR_VERSIONS.simulatorVersion,
    targetWaitMinutes: 5,
    stations,
    cookPool,
    sharedPasePool,
    menuBatchPools: [
      {
        dishId: 'dish-menu-seco',
        availablePortions: scenario === 'preparaciones_paralelas_y_lotes' ? 2 : 6,
        batchSize: 6,
        batchPrepMinutes: 10,
        shortageCount: 0,
      },
    ],
    orderArrivals,
    tableReadySignals,
    resourceIncidents,
  };
}
