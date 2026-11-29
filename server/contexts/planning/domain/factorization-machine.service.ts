import {
  ActiveFmModel,
  FmMetrics,
  FmModelWeights,
  FmPredictionInput,
  FmPredictionResult,
  FmTrainingRow,
} from './fm.types.js';
import { FM_CONFIG } from './planning.config.js';

interface TrainingSample {
  dishId: string;
  stationId: string;
  features: Array<[string, number]>;
  y: number;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildFeatureVector(params: {
  dishId: string;
  recipeStepId?: string;
  stepFamily?: string;
  stationId: string;
  courseWave: number;
  quantityOrBatch?: number;
  isFallbackStation?: boolean;
  concurrentStationLoad: number;
  kitchenSaturationRatio: number;
  peakPeriod: 'valle' | 'hora_punta';
}): Array<[string, number]> {
  const features: Array<[string, number]> = [
    [`dish:${params.dishId}`, 1],
    [`station:${params.stationId}`, 1],
    [`wave:${params.courseWave}`, 1],
    ['load_norm', Math.min(2.0, params.concurrentStationLoad / 5)],
    ['sat_ratio', Math.min(1.5, Math.max(0, params.kitchenSaturationRatio))],
    [`peak:${params.peakPeriod}`, 1],
  ];
  if (params.recipeStepId) {
    features.push([`step:${params.recipeStepId}`, 1]);
  }
  if (params.stepFamily) {
    features.push([`family:${params.stepFamily}`, 1]);
  }
  if (params.quantityOrBatch !== undefined) {
    features.push(['qty_norm', Math.min(3.0, Math.max(0.2, params.quantityOrBatch / 3))]);
  }
  if (params.isFallbackStation) {
    features.push(['is_fallback', 1]);
  }
  return features;
}

export function predictRaw(features: Array<[string, number]>, weights: FmModelWeights): number {
  let linear = weights.w0;
  for (const [k, x] of features) {
    linear += (weights.w[k] ?? 0) * x;
  }

  let interaction = 0;
  for (let f = 0; f < weights.k; f++) {
    let sumVx = 0;
    let sumVxSq = 0;
    for (const [key, x] of features) {
      const vec = weights.v[key];
      if (!vec) continue;
      const vf = vec[f] ?? 0;
      const vx = vf * x;
      sumVx += vx;
      sumVxSq += vx * vx;
    }
    interaction += 0.5 * (sumVx * sumVx - sumVxSq);
  }

  return linear + interaction;
}

function cloneWeights(weights: FmModelWeights): FmModelWeights {
  const clonedV: Record<string, number[]> = {};
  for (const [key, vec] of Object.entries(weights.v)) {
    clonedV[key] = [...vec];
  }
  return {
    w0: weights.w0,
    w: { ...weights.w },
    v: clonedV,
    k: weights.k,
    meanY: weights.meanY,
    stdY: weights.stdY,
  };
}

function computeValidationMae(valSet: TrainingSample[], weights: FmModelWeights): number {
  let absErrSum = 0;
  for (const s of valSet) {
    const pred = Math.max(0.8, predictRaw(s.features, weights));
    absErrSum += Math.abs(s.y - pred);
  }
  return absErrSum / Math.max(1, valSet.length);
}

function computeBaselineValidationMae(
  trainSet: TrainingSample[],
  valSet: TrainingSample[],
  globalMeanY: number
): number {
  const sums = new Map<string, { sum: number; count: number }>();
  for (const s of trainSet) {
    const key = `${s.dishId}::${s.stationId}`;
    const entry = sums.get(key) ?? { sum: 0, count: 0 };
    entry.sum += s.y;
    entry.count += 1;
    sums.set(key, entry);
  }

  let absErrSum = 0;
  for (const s of valSet) {
    const entry = sums.get(`${s.dishId}::${s.stationId}`);
    const pred = entry && entry.count > 0 ? entry.sum / entry.count : globalMeanY;
    absErrSum += Math.abs(s.y - pred);
  }
  return Number((absErrSum / Math.max(1, valSet.length)).toFixed(3));
}

export function trainFactorizationMachine(
  rows: FmTrainingRow[],
  trainedAt: string
): { metrics: FmMetrics; weights: FmModelWeights } {
  const validRows = rows.filter(
    (r) => Number.isFinite(r.actualDurationMinutes) && r.actualDurationMinutes > 0
  );
  const samples: TrainingSample[] = validRows.map((r) => ({
    dishId: r.dishId,
    stationId: r.stationId,
    features: buildFeatureVector({
      dishId: r.dishId,
      recipeStepId: r.recipeStepId,
      stepFamily: r.stepFamily,
      stationId: r.stationId,
      courseWave: r.courseWave,
      quantityOrBatch: r.quantityOrBatch,
      isFallbackStation: r.isFallbackStation,
      concurrentStationLoad: r.concurrentStationLoad,
      kitchenSaturationRatio: r.kitchenSaturationRatio,
      peakPeriod: r.peakPeriod,
    }),
    y: r.actualDurationMinutes,
  }));

  const rng = createRng(1337);
  const shuffled = [...samples];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const itemI = shuffled[i];
    const itemJ = shuffled[j];
    if (itemI && itemJ) {
      shuffled[i] = itemJ;
      shuffled[j] = itemI;
    }
  }

  const splitIdx = Math.max(1, Math.floor(shuffled.length * 0.8));
  const trainSet = shuffled.slice(0, splitIdx);
  const valSet = shuffled.slice(splitIdx);

  const k = FM_CONFIG.latentDimK;
  const meanY = trainSet.reduce((acc, s) => acc + s.y, 0) / Math.max(1, trainSet.length);
  const varianceY =
    trainSet.reduce((acc, s) => acc + (s.y - meanY) ** 2, 0) / Math.max(1, trainSet.length);
  const stdY = Math.max(1, Math.sqrt(varianceY));

  const weights: FmModelWeights = {
    w0: meanY,
    w: {},
    v: {},
    k,
    meanY,
    stdY,
  };

  for (const s of trainSet) {
    for (const [key] of s.features) {
      if (weights.w[key] === undefined) {
        weights.w[key] = 0;
        weights.v[key] = Array.from({ length: k }, () => (rng() - 0.5) * 0.15);
      }
    }
  }

  let bestValMae = Infinity;
  let bestWeights = cloneWeights(weights);
  let noImproveCount = 0;
  let epochsTrained = 0;

  for (let epoch = 0; epoch < FM_CONFIG.maxEpochs; epoch++) {
    epochsTrained = epoch + 1;
    const stepLr = FM_CONFIG.learningRate / (1 + epoch * 0.015);
    for (const s of trainSet) {
      const pred = predictRaw(s.features, weights);
      const err = pred - s.y;

      weights.w0 -= stepLr * err;

      const sumVx = new Array<number>(k).fill(0);
      for (const [key, x] of s.features) {
        const vec = weights.v[key];
        if (!vec) continue;
        for (let f = 0; f < k; f++) {
          sumVx[f] = (sumVx[f] ?? 0) + (vec[f] ?? 0) * x;
        }
      }

      for (const [key, x] of s.features) {
        const currentW = weights.w[key];
        if (currentW === undefined) continue;
        weights.w[key] = currentW - stepLr * (err * x + FM_CONFIG.regW * currentW);

        const vec = weights.v[key];
        if (!vec) continue;
        for (let f = 0; f < k; f++) {
          const vf = vec[f] ?? 0;
          const sumF = sumVx[f] ?? 0;
          const gradV = err * x * (sumF - vf * x) + FM_CONFIG.regV * vf;
          vec[f] = vf - stepLr * gradV;
        }
      }
    }

    if (valSet.length > 0 && epoch >= 10) {
      const valMae = computeValidationMae(valSet, weights);
      if (valMae < bestValMae - FM_CONFIG.minImprovementDelta) {
        bestValMae = valMae;
        bestWeights = cloneWeights(weights);
        noImproveCount = 0;
      } else {
        noImproveCount += 1;
        if (noImproveCount >= FM_CONFIG.earlyStopPatience) {
          break;
        }
      }
    }
  }

  const finalWeights = bestValMae < Infinity ? bestWeights : weights;

  let absErrSum = 0;
  let apeSum = 0;
  let ssRes = 0;
  const valMean = valSet.reduce((acc, s) => acc + s.y, 0) / Math.max(1, valSet.length);
  let ssTot = 0;

  for (const s of valSet) {
    const pred = Math.max(0.8, predictRaw(s.features, finalWeights));
    const err = s.y - pred;
    absErrSum += Math.abs(err);
    apeSum += Math.abs(err) / Math.max(0.5, s.y);
    ssRes += err * err;
    ssTot += (s.y - valMean) ** 2;
  }

  const nVal = Math.max(1, valSet.length);
  const maeMin = Number((absErrSum / nVal).toFixed(3));
  const mapePct = Number(((apeSum / nVal) * 100).toFixed(2));
  const r2 = Number((ssTot > 0 ? 1 - ssRes / ssTot : 0).toFixed(4));
  const baselineMaeMin = computeBaselineValidationMae(trainSet, valSet, meanY);
  const beatsBaseline = maeMin <= baselineMaeMin;
  const modelVersion = 'fm-v1.0';

  return {
    metrics: {
      modelVersion,
      trainingRowsCount: samples.length,
      maeMin,
      mapePct,
      r2,
      trainedAt,
      baselineMaeMin,
      epochsTrained,
      beatsBaseline,
    },
    weights: finalWeights,
  };
}

export function predictDurationFromModel(
  activeModel: ActiveFmModel | null,
  params: FmPredictionInput
): FmPredictionResult {
  const safeBase =
    Number.isFinite(params.baseDurationMinutes) && params.baseDurationMinutes > 0
      ? params.baseDurationMinutes
      : 1.0;

  if (!activeModel) {
    return {
      durationMinutes: safeBase,
      source: 'base',
      modelVersion: 'base-v1',
      fallbackReason: 'modelo_ausente',
    };
  }

  if (activeModel.approvedByChef === false) {
    return {
      durationMinutes: safeBase,
      source: 'base',
      modelVersion: 'base-v1',
      fallbackReason: 'modelo_no_aprobado_chef',
    };
  }

  if (
    !Number.isFinite(activeModel.metrics.r2) ||
    activeModel.metrics.r2 < FM_CONFIG.minR2Threshold
  ) {
    return {
      durationMinutes: safeBase,
      source: 'base',
      modelVersion: 'base-v1',
      fallbackReason: 'r2_bajo_umbral',
    };
  }

  if (params.stepFamily && activeModel.fallbackFamilies?.includes(params.stepFamily)) {
    return {
      durationMinutes: safeBase,
      source: 'base',
      modelVersion: 'base-v1',
      fallbackReason: `familia_respaldo:${params.stepFamily}`,
    };
  }

  if (activeModel.coveredPairs && activeModel.coveredPairs.length > 0) {
    const pairKey = params.recipeStepId
      ? `${params.recipeStepId}::${params.stationId}`
      : `${params.dishId}::${params.stationId}`;
    if (!activeModel.coveredPairs.includes(pairKey)) {
      return {
        durationMinutes: safeBase,
        source: 'base',
        modelVersion: 'base-v1',
        fallbackReason: 'combinacion_sin_cobertura',
      };
    }
  }

  const fv = buildFeatureVector({
    dishId: params.dishId,
    recipeStepId: params.recipeStepId,
    stepFamily: params.stepFamily,
    stationId: params.stationId,
    courseWave: params.courseWave,
    quantityOrBatch: params.quantityOrBatch,
    isFallbackStation: params.isFallbackStation,
    concurrentStationLoad: params.concurrentStationLoad,
    kitchenSaturationRatio: params.kitchenSaturationRatio,
    peakPeriod: params.peakPeriod,
  });

  const raw = predictRaw(fv, activeModel.weights);
  if (!Number.isFinite(raw) || raw <= 0) {
    return {
      durationMinutes: safeBase,
      source: 'base',
      modelVersion: 'base-v1',
      fallbackReason: 'prediccion_invalida',
    };
  }

  const clamped = Math.max(0.8, Math.min(safeBase * 2.5, raw));
  return {
    durationMinutes: Number(clamped.toFixed(2)),
    source: 'fm_v1',
    modelVersion: activeModel.metrics.modelVersion,
  };
}
