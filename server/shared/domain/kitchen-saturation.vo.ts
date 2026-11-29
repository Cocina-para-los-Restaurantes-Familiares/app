export type PeakPeriod = 'valle' | 'hora_punta';

/**
 * Calcula la razón de saturación de cocina y la etiqueta de periodo
 * a partir de las operaciones activas y la capacidad operativa total.
 */
export function computeKitchenSaturation(
  activeOpsCount: number,
  totalOperationalCapacity: number,
  peakThreshold: number
): { satRatio: number; peakPeriod: PeakPeriod } {
  const satRatio = Math.min(
    1.0,
    Number(((activeOpsCount + 2) / Math.max(1, totalOperationalCapacity * 2)).toFixed(2))
  );
  const peakPeriod: PeakPeriod = satRatio >= peakThreshold ? 'hora_punta' : 'valle';
  return { satRatio, peakPeriod };
}
