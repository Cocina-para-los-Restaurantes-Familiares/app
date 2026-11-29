import { ValidationError } from '../../../shared/domain/domain-error.js';
import { MenuBatchPool, ServiceGroup } from './resource-model.js';

/**
 * Divide un grupo de servicio cuando solo una parte de los comensales está lista para fondos
 * (por ejemplo, 3 comensales avanzan mientras 1 sigue en su entrada).
 */
export function splitServiceGroupForReadyDiners(
  group: ServiceGroup,
  readyDinersCount: number,
  newGroupId: string,
  readySignalAtMin: number
): { readyGroup: ServiceGroup; waitingGroup: ServiceGroup | null } {
  if (readyDinersCount <= 0 || readyDinersCount > group.dinersCount) {
    throw new ValidationError('Cantidad de comensales listos fuera de rango');
  }

  if (readyDinersCount === group.dinersCount) {
    return {
      readyGroup: {
        ...group,
        status: 'listo_para_fondos',
        readySignalAtMin,
      },
      waitingGroup: null,
    };
  }

  const remaining = group.dinersCount - readyDinersCount;
  return {
    readyGroup: {
      ...group,
      id: newGroupId,
      dinersCount: readyDinersCount,
      status: 'listo_para_fondos',
      readySignalAtMin,
    },
    waitingGroup: {
      ...group,
      dinersCount: remaining,
      status: 'comiendo_entrada',
      readySignalAtMin: null,
    },
  };
}

/**
 * Consume una porción de un lote preparado del menú del día.
 * Si no quedan porciones disponibles, registra la falta o indica que requiere nuevo lote.
 */
export function consumeMenuBatchPortion(
  pool: MenuBatchPool,
  autoReplenishBatch: boolean
): {
  pool: MenuBatchPool;
  outcome: 'from_batch' | 'new_batch_required' | 'shortage_recorded';
} {
  if (pool.availablePortions > 0) {
    return {
      pool: { ...pool, availablePortions: pool.availablePortions - 1 },
      outcome: 'from_batch',
    };
  }

  if (autoReplenishBatch) {
    return {
      pool: { ...pool, availablePortions: Math.max(0, pool.batchSize - 1) },
      outcome: 'new_batch_required',
    };
  }

  return {
    pool: { ...pool, shortageCount: pool.shortageCount + 1 },
    outcome: 'shortage_recorded',
  };
}
