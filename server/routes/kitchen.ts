import { Router } from 'express';
import { createCatalogRouter } from '../contexts/catalog/infrastructure/catalog.router.js';
import { createOperationsRouter } from '../contexts/execution/infrastructure/operations.router.js';
import { createUsersRouter } from '../contexts/iam/infrastructure/users.router.js';
import { createOrdersRouter } from '../contexts/orders/infrastructure/orders.router.js';
import { createPlanningRouter } from '../contexts/planning/infrastructure/planning.router.js';
import { createDemoRouter } from '../contexts/simulation/infrastructure/demo.router.js';
import { createLabRouter } from '../contexts/simulation/infrastructure/lab.router.js';
import { createSyncRouter } from '../contexts/sync/infrastructure/sync.router.js';

export function createKitchenRouter(): Router {
  const router = Router();
  router.use(createSyncRouter());
  router.use(createOrdersRouter());
  router.use(createOperationsRouter());
  router.use(createCatalogRouter());
  router.use(createUsersRouter());
  router.use(createPlanningRouter());
  router.use(createDemoRouter());
  router.use(createLabRouter());
  return router;
}
