import type { ActiveFmModel } from '../../../server/contexts/planning/domain/fm.types';
import type { KitchenState } from '../../types';

export interface DemoTurnState extends KitchenState {
  predictionModel: ActiveFmModel | null;
}

export const DEMO_ORDER = {
  tableId: 'tbl-1',
  dinersCount: 3,
  items: [
    { dishId: 'dish-ceviche', quantity: 1, courseWave: 1 },
    { dishId: 'dish-lomo', quantity: 2, courseWave: 2 },
  ],
};

export function createDemoTurnState(): DemoTurnState {
  const now = new Date().toISOString();
  return {
    kitchenVersion: 1,
    eventSeq: 1,
    serverTime: now,
    stations: [
      { id: 'st-parrilla', code: 'PARRILLA', name: 'Parrilla', parallel_capacity: 2, status: 'operativa', out_of_service_reason: null },
      { id: 'st-freidora', code: 'FREIDORA', name: 'Freidora', parallel_capacity: 2, status: 'operativa', out_of_service_reason: null },
      { id: 'st-plancha', code: 'PLANCHA', name: 'Plancha', parallel_capacity: 2, status: 'operativa', out_of_service_reason: null },
      { id: 'st-frios', code: 'FRIOS', name: 'Fríos/Emplatado', parallel_capacity: 3, status: 'operativa', out_of_service_reason: null },
    ],
    dishes: [
      {
        id: 'dish-ceviche',
        code: 'CEVICHE',
        name: 'Ceviche Clásico',
        category: 'Entradas',
        default_course_wave: 1,
        price_pen: 38,
        is_active: 1,
        recipeSteps: [
          {
            id: 'rs-cev-1',
            dish_id: 'dish-ceviche',
            step_order: 1,
            operation_name: 'Corte y Leche de Tigre',
            batch_key: 'frios-ceviche',
            primary_station_id: 'st-frios',
            primary_station_name: 'Fríos/Emplatado',
            fallback_station_id: null,
            fallback_station_name: null,
            base_duration_minutes: 4,
            ingredients_summary: 'Pesca del día, limón, ají limo, cebolla',
            instructions: 'Cortar en cubos y emulsionar al instante.',
          },
        ],
      },
      {
        id: 'dish-lomo',
        code: 'LOMO',
        name: 'Lomo Saltado Familiar',
        category: 'Fondos',
        default_course_wave: 2,
        price_pen: 54,
        is_active: 1,
        recipeSteps: [
          {
            id: 'rs-lomo-1',
            dish_id: 'dish-lomo',
            step_order: 1,
            operation_name: 'Papas Fritas Crocantes',
            batch_key: 'freidora-papas',
            primary_station_id: 'st-freidora',
            primary_station_name: 'Freidora',
            fallback_station_id: 'st-plancha',
            fallback_station_name: 'Plancha',
            base_duration_minutes: 5,
            ingredients_summary: 'Papa amarilla, aceite vegetal',
            instructions: 'Freír a 180°C hasta dorar.',
          },
          {
            id: 'rs-lomo-2',
            dish_id: 'dish-lomo',
            step_order: 2,
            operation_name: 'Salteado de lomo',
            batch_key: 'lomo-salteado',
            primary_station_id: 'st-plancha',
            primary_station_name: 'Plancha',
            fallback_station_id: 'st-parrilla',
            fallback_station_name: 'Parrilla',
            base_duration_minutes: 6,
            ingredients_summary: 'Lomo fino, cebolla, tomate, sillao',
            instructions: 'Flambear a fuego alto manteniendo jugo.',
          },
        ],
      },
      {
        id: 'dish-suspiro',
        code: 'SUSPIRO',
        name: 'Suspiro Limeño',
        category: 'Postres',
        default_course_wave: 3,
        price_pen: 18,
        is_active: 1,
        recipeSteps: [
          {
            id: 'rs-suspiro-1',
            dish_id: 'dish-suspiro',
            step_order: 1,
            operation_name: 'Emplatado de suspiro',
            batch_key: 'frios-suspiro',
            primary_station_id: 'st-frios',
            primary_station_name: 'Fríos/Emplatado',
            fallback_station_id: null,
            fallback_station_name: null,
            base_duration_minutes: 3,
            ingredients_summary: 'Manjar, merengue, canela',
            instructions: 'Servir frío y terminar con merengue y canela.',
          },
        ],
      },
    ],
    tables: [
      { id: 'tbl-1', table_number: 1, label: 'Mesa 1', seats: 4, status: 'libre' },
      { id: 'tbl-2', table_number: 2, label: 'Mesa 2', seats: 4, status: 'libre' },
      { id: 'tbl-3', table_number: 3, label: 'Mesa 3', seats: 4, status: 'libre' },
      { id: 'tbl-4', table_number: 4, label: 'Mesa 4', seats: 4, status: 'libre' },
      { id: 'tbl-5', table_number: 5, label: 'Mesa 5', seats: 4, status: 'libre' },
      { id: 'tbl-6', table_number: 6, label: 'Mesa 6', seats: 6, status: 'libre' },
      { id: 'tbl-7', table_number: 7, label: 'Mesa 7', seats: 6, status: 'libre' },
      { id: 'tbl-8', table_number: 8, label: 'Mesa 8', seats: 6, status: 'libre' },
    ],
    orders: [],
    operations: [],
    exceptions: [],
    conflicts: [],
    latestSchedule: null,
    fmModel: null,
    predictionModel: null,
    auditLogs: [],
    users: [],
  };
}
