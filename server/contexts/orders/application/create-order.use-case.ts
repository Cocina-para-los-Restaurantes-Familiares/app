import { ValidationError } from '../../../shared/domain/domain-error.js';
import { FmPredictionInput, FmPredictionResult } from '../../planning/domain/fm.types.js';
import { SCHEDULER_CONFIG } from '../../planning/domain/planning.config.js';
import { computeKitchenSaturation } from '../domain/order.entity.js';
import { OrderRepository } from '../domain/order.repository.js';

export interface CreateOrderInput {
  tableId: string;
  waiterId: string;
  dinersCount: number;
  priorityLevel: number;
  notes?: string;
  items: Array<{ dishId: string; quantity: number; courseWave?: number; specialNotes?: string }>;
}

export class CreateOrderUseCase {
  constructor(
    private readonly repo: OrderRepository,
    private readonly predictDuration: (input: FmPredictionInput) => FmPredictionResult,
    private readonly idGen: () => string
  ) {}

  execute(input: CreateOrderInput, now: string): string {
    const dishMap = this.repo.getDishCatalogMap();
    const stepsByDish = this.repo.getRecipeStepsByDishMap();
    const items = input.items.map((item) => {
      const dish = item && dishMap.get(item.dishId);
      const steps = item && stepsByDish.get(item.dishId);
      if (!dish || !steps?.length) {
        throw new ValidationError('La comanda contiene un plato sin receta disponible');
      }
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
        throw new ValidationError('La cantidad del plato debe ser un entero positivo');
      }
      if (item.courseWave !== undefined && ![1, 2, 3].includes(item.courseWave)) {
        throw new ValidationError('Oleada de servicio inválida');
      }
      return { item, dish, steps };
    });
    const orderId = this.idGen();

    this.repo.insertOrder({
      orderId,
      tableId: input.tableId,
      waiterId: input.waiterId,
      dinersCount: input.dinersCount,
      priorityLevel: input.priorityLevel,
      notes: input.notes ?? null,
      targetWaveGapMinutes: SCHEDULER_CONFIG.targetWaveGapMinutes,
      now,
    });
    this.repo.markTableOccupied(input.tableId);

    const stations = this.repo.getStationsLoadSnapshot();
    const stationStatusMap = new Map<string, string>();
    const stationLoadMap = new Map<string, number>();
    let totalCapacity = 0;
    let activeOpsCount = 0;

    for (const st of stations) {
      stationStatusMap.set(st.id, st.status);
      stationLoadMap.set(st.id, st.activeLoad);
      activeOpsCount += st.activeLoad;
      if (st.status === 'operativa') {
        totalCapacity += st.parallelCapacity;
      }
    }

    const { satRatio, peakPeriod } = computeKitchenSaturation(
      activeOpsCount,
      totalCapacity,
      SCHEDULER_CONFIG.peakSaturationThreshold
    );

    for (const { item, dish, steps } of items) {
      const courseWave = item.courseWave ?? dish.defaultCourseWave;
      const qty = Math.max(1, Math.min(20, Number(item.quantity)));

      for (let uIdx = 1; uIdx <= qty; uIdx++) {
        const unitId = this.idGen();
        this.repo.insertOrderUnit({
          unitId,
          orderId,
          dishId: item.dishId,
          unitIndex: uIdx,
          courseWave,
          specialNotes: item.specialNotes ?? null,
          now,
        });

        for (const st of steps) {
          const primaryStatus = stationStatusMap.get(st.primaryStationId);
          const chosenStationId =
            primaryStatus === 'operativa' || !st.fallbackStationId
              ? st.primaryStationId
              : st.fallbackStationId;

          const currentLoad = stationLoadMap.get(chosenStationId) ?? 0;
          stationLoadMap.set(chosenStationId, currentLoad + 1);

          const predInput: FmPredictionInput = {
            dishId: item.dishId,
            stationId: chosenStationId,
            courseWave,
            concurrentStationLoad: currentLoad + 1,
            kitchenSaturationRatio: satRatio,
            peakPeriod,
            baseDurationMinutes: st.baseDurationMinutes,
          };
          const pred = this.predictDuration(predInput);

          this.repo.insertKitchenOperation({
            id: this.idGen(),
            orderId,
            orderUnitId: unitId,
            recipeStepId: st.id,
            dishId: item.dishId,
            tableId: input.tableId,
            stepOrder: st.stepOrder,
            courseWave,
            operationName: st.operationName,
            batchKey: st.batchKey,
            assignedStationId: chosenStationId,
            estimatedDurationMinutes: pred.durationMinutes,
            predictionSource: pred.source,
            modelVersion: pred.modelVersion,
            predictionContextJson: JSON.stringify({
              ...predInput,
              predictedAt: now,
            }),
          });
        }
      }
    }

    return orderId;
  }
}
