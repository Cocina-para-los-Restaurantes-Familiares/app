import { Dish, Station } from '../types';

export interface DishAvailabilityResult {
  available: boolean;
  reason: string | null;
  blockedStations: string[];
}

export function evaluateDishAvailability(
  dish: Dish,
  stations: Station[],
  stationStaffOff: Record<string, boolean> = {}
): DishAvailabilityResult {
  if (dish.is_active === 0) {
    return {
      available: false,
      reason: 'Plato desactivado en carta',
      blockedStations: [],
    };
  }

  const stationMap = new Map(stations.map((s) => [s.id, s]));
  const blockedStations: string[] = [];
  let hasStaffIssue = false;

  for (const step of dish.recipeSteps) {
    const primary = stationMap.get(step.primary_station_id);
    const primaryStaffOff = Boolean(stationStaffOff[step.primary_station_id]);
    const primaryOk = Boolean(primary && primary.status === 'operativa' && !primaryStaffOff);

    const fallback = step.fallback_station_id ? stationMap.get(step.fallback_station_id) : undefined;
    const fallbackStaffOff = step.fallback_station_id ? Boolean(stationStaffOff[step.fallback_station_id]) : false;
    const fallbackOk = Boolean(fallback && fallback.status === 'operativa' && !fallbackStaffOff);

    if (!primaryOk && !fallbackOk) {
      const stName = primary?.name ?? step.primary_station_name;
      if (!blockedStations.includes(stName)) {
        blockedStations.push(stName);
      }
      if (primaryStaffOff) {
        hasStaffIssue = true;
      }
    }
  }

  if (blockedStations.length > 0) {
    return {
      available: false,
      reason: hasStaffIssue
        ? `Sin personal en ${blockedStations.join(', ')}`
        : `Requiere ${blockedStations.join(', ')}`,
      blockedStations,
    };
  }

  return {
    available: true,
    reason: null,
    blockedStations: [],
  };
}
