import { DISH_IDS } from '../../catalog/domain/seed-menu.js';
import { CreateOrderUseCase } from '../../orders/application/create-order.use-case.js';
import { ReplanScheduleUseCase } from '../../planning/application/replan-schedule.use-case.js';
import { RetrainFmModelUseCase } from '../../planning/application/retrain-fm-model.use-case.js';
import { DemoRepository } from '../domain/demo.repository.js';

export class LoadRushHourDemoUseCase {
  constructor(
    private readonly demoRepo: DemoRepository,
    private readonly retrainFm: RetrainFmModelUseCase,
    private readonly createOrder: CreateOrderUseCase,
    private readonly replanSchedule: ReplanScheduleUseCase
  ) {}

  execute(now: string, kitchenVersionAfterBump: () => number) {
    const fmMetrics = this.retrainFm.execute(now);
    this.demoRepo.clearOperationalOrdersAndStations();

    const demoOrders = [
      {
        tableId: 'tbl-1',
        waiterId: 'usr-mozo-1',
        dinersCount: 4,
        priorityLevel: 2,
        notes: 'Familia Pérez — Entradas rápidas primero, fondos a 5 min',
        items: [
          { dishId: DISH_IDS.CEVICHE, quantity: 2, courseWave: 1 },
          { dishId: DISH_IDS.LOMO, quantity: 2, courseWave: 2 },
          { dishId: DISH_IDS.MILANESA, quantity: 1, courseWave: 2 },
          { dishId: DISH_IDS.POSTRE, quantity: 2, courseWave: 3 },
        ],
      },
      {
        tableId: 'tbl-2',
        waiterId: 'usr-mozo-2',
        dinersCount: 6,
        priorityLevel: 1,
        notes: 'Mesa familiar grande — Parrillada al centro',
        items: [
          { dishId: DISH_IDS.CAUSA, quantity: 2, courseWave: 1 },
          { dishId: DISH_IDS.PARRILLADA, quantity: 1, courseWave: 2 },
          { dishId: DISH_IDS.LOMO, quantity: 1, courseWave: 2 },
        ],
      },
      {
        tableId: 'tbl-3',
        waiterId: 'usr-mozo-1',
        dinersCount: 3,
        priorityLevel: 3,
        notes: 'Cumpleaños Mesa 3 — Prioridad alta',
        items: [
          { dishId: DISH_IDS.CEVICHE, quantity: 1, courseWave: 1 },
          { dishId: DISH_IDS.MILANESA, quantity: 2, courseWave: 2 },
          { dishId: DISH_IDS.POSTRE, quantity: 1, courseWave: 3 },
        ],
      },
      {
        tableId: 'tbl-4',
        waiterId: 'usr-mozo-2',
        dinersCount: 4,
        priorityLevel: 1,
        notes: 'Sin ají en el Lomo',
        items: [
          { dishId: DISH_IDS.LOMO, quantity: 2, courseWave: 2 },
          { dishId: DISH_IDS.PARRILLADA, quantity: 1, courseWave: 2 },
        ],
      },
    ];

    for (const order of demoOrders) {
      this.createOrder.execute(order, now);
    }

    const version = kitchenVersionAfterBump();
    const schedule = this.replanSchedule.execute(version, 'demo_turno_hora_punta');

    return {
      fmMetrics,
      scheduleSummary: {
        fjsspMakespanMin: schedule.fjsspMakespanMin,
        fifoMakespanMin: schedule.fifoMakespanMin,
        fjsspTableDispersionMin: schedule.fjsspTableDispersionMin,
        fifoTableDispersionMin: schedule.fifoTableDispersionMin,
      },
    };
  }
}

export class ResetDemoUseCase {
  constructor(private readonly demoRepo: DemoRepository) {}

  execute(): void {
    this.demoRepo.clearAllDemoTablesAndReset();
  }
}
