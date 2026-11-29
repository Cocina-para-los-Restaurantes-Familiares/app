import { predictDurationFromModel } from './factorization-machine.service.js';
import { ActiveFmModel, FmTrainingRow } from './fm.types.js';
import { StepFamily } from './recipe-graph.js';

export const DEFAULT_FAMILY_P90_TOLERANCES: Record<StepFamily, number> = {
  frios: 1.5,
  emplatado: 1.2,
  postre: 1.5,
  lote: 1.5,
  salteado: 2.0,
  fritura: 2.0,
  coccion: 2.5,
};

export interface FamilyErrorSummary {
  family: StepFamily;
  count: number;
  maeMin: number;
  p90AbsErrMin: number;
  signedBiasMin: number;
  toleranceMin: number;
  passesTolerance: boolean;
}

export interface FmEvaluationReport {
  modelVersion: string;
  evalCount: number;
  fmMaeMin: number;
  recipeMaeMin: number;
  historicalMeanMaeMin: number;
  bestReferenceMaeMin: number;
  maeReductionPct: number;
  passesTenPercentRule: boolean;
  fmCoveragePct: number;
  baseFallbackPct: number;
  familySummaries: FamilyErrorSummary[];
  recommendedFallbackFamilies: StepFamily[];
}

export function canChefApproveFmModel(actorRole: string): boolean {
  return actorRole === 'chef_ejecutivo' || actorRole === 'admin_local' || actorRole === 'dueno';
}

function percentile90(sortedValues: number[]): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(sortedValues.length - 1, Math.floor(0.9 * (sortedValues.length - 1)));
  return sortedValues[idx] ?? 0;
}

/**
 * Evalúa un modelo FM sobre un conjunto reservado (evalRows) comparándolo
 * contra la duración base de receta y el promedio histórico por paso y estación (trainRows).
 */
export function evaluateFmAgainstReferences(
  model: ActiveFmModel,
  trainRows: FmTrainingRow[],
  evalRows: FmTrainingRow[],
  familyTolerances: Partial<Record<StepFamily, number>> = {}
): FmEvaluationReport {
  const histSums = new Map<string, { sum: number; count: number }>();
  let globalSum = 0;
  for (const r of trainRows) {
    const key = `${r.recipeStepId ?? r.dishId}::${r.stationId}`;
    const entry = histSums.get(key) ?? { sum: 0, count: 0 };
    entry.sum += r.actualDurationMinutes;
    entry.count += 1;
    histSums.set(key, entry);
    globalSum += r.actualDurationMinutes;
  }
  const globalMean = globalSum / Math.max(1, trainRows.length);

  let fmAbsErr = 0;
  let recipeAbsErr = 0;
  let histAbsErr = 0;
  let fmCount = 0;
  let baseCount = 0;

  const byFamily = new Map<StepFamily, Array<{ absErr: number; signedErr: number }>>();

  for (const row of evalRows) {
    const baseDur = row.baseDurationMinutes ?? row.actualDurationMinutes;
    const pred = predictDurationFromModel(model, {
      dishId: row.dishId,
      recipeStepId: row.recipeStepId,
      stepFamily: row.stepFamily,
      stationId: row.stationId,
      courseWave: row.courseWave,
      quantityOrBatch: row.quantityOrBatch,
      isFallbackStation: row.isFallbackStation,
      concurrentStationLoad: row.concurrentStationLoad,
      kitchenSaturationRatio: row.kitchenSaturationRatio,
      peakPeriod: row.peakPeriod,
      baseDurationMinutes: baseDur,
    });

    if (pred.source === 'fm_v1') fmCount += 1;
    else baseCount += 1;

    const signedErr = pred.durationMinutes - row.actualDurationMinutes;
    const absErr = Math.abs(signedErr);
    fmAbsErr += absErr;
    recipeAbsErr += Math.abs(baseDur - row.actualDurationMinutes);

    const histKey = `${row.recipeStepId ?? row.dishId}::${row.stationId}`;
    const histEntry = histSums.get(histKey);
    const histPred = histEntry && histEntry.count > 0 ? histEntry.sum / histEntry.count : globalMean;
    histAbsErr += Math.abs(histPred - row.actualDurationMinutes);

    const fam: StepFamily = row.stepFamily ?? 'coccion';
    const list = byFamily.get(fam) ?? [];
    list.push({ absErr, signedErr });
    byFamily.set(fam, list);
  }

  const n = Math.max(1, evalRows.length);
  const fmMaeMin = Number((fmAbsErr / n).toFixed(3));
  const recipeMaeMin = Number((recipeAbsErr / n).toFixed(3));
  const historicalMeanMaeMin = Number((histAbsErr / n).toFixed(3));
  const bestReferenceMaeMin = Math.min(recipeMaeMin, historicalMeanMaeMin);
  const maeReductionPct =
    bestReferenceMaeMin > 0
      ? Number((((bestReferenceMaeMin - fmMaeMin) / bestReferenceMaeMin) * 100).toFixed(2))
      : 0;

  const familySummaries: FamilyErrorSummary[] = [];
  const recommendedFallbackFamilies: StepFamily[] = [];

  for (const [family, errs] of byFamily.entries()) {
    const sortedAbs = errs.map((e) => e.absErr).sort((a, b) => a - b);
    const mae = errs.reduce((a, b) => a + b.absErr, 0) / errs.length;
    const bias = errs.reduce((a, b) => a + b.signedErr, 0) / errs.length;
    const p90 = percentile90(sortedAbs);
    const toleranceMin = familyTolerances[family] ?? DEFAULT_FAMILY_P90_TOLERANCES[family];
    const passesTolerance = p90 <= toleranceMin;
    if (!passesTolerance) {
      recommendedFallbackFamilies.push(family);
    }
    familySummaries.push({
      family,
      count: errs.length,
      maeMin: Number(mae.toFixed(3)),
      p90AbsErrMin: Number(p90.toFixed(3)),
      signedBiasMin: Number(bias.toFixed(3)),
      toleranceMin,
      passesTolerance,
    });
  }

  return {
    modelVersion: model.metrics.modelVersion,
    evalCount: evalRows.length,
    fmMaeMin,
    recipeMaeMin,
    historicalMeanMaeMin,
    bestReferenceMaeMin,
    maeReductionPct,
    passesTenPercentRule: maeReductionPct >= 10,
    fmCoveragePct: Number(((fmCount / n) * 100).toFixed(2)),
    baseFallbackPct: Number(((baseCount / n) * 100).toFixed(2)),
    familySummaries,
    recommendedFallbackFamilies,
  };
}
