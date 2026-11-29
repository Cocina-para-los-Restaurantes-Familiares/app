import { StepFamily } from './recipe-graph.js';

export interface FmTrainingRow {
  dishId: string;
  recipeStepId?: string;
  stepFamily?: StepFamily;
  stationId: string;
  courseWave: number;
  quantityOrBatch?: number;
  isFallbackStation?: boolean;
  concurrentStationLoad: number;
  kitchenSaturationRatio: number;
  peakPeriod: 'valle' | 'hora_punta';
  baseDurationMinutes?: number;
  actualDurationMinutes: number;
}

export interface FmModelWeights {
  w0: number;
  w: Record<string, number>;
  v: Record<string, number[]>;
  k: number;
  meanY: number;
  stdY: number;
}

export interface FmMetrics {
  modelVersion: string;
  trainingRowsCount: number;
  maeMin: number;
  mapePct: number;
  r2: number;
  trainedAt: string;
  baselineMaeMin?: number;
  epochsTrained?: number;
  beatsBaseline?: boolean;
}

export interface ActiveFmModel {
  metrics: FmMetrics;
  weights: FmModelWeights;
  approvedByChef?: boolean;
  fallbackFamilies?: StepFamily[];
  coveredPairs?: string[];
}

export interface FmPredictionInput {
  dishId: string;
  recipeStepId?: string;
  stepFamily?: StepFamily;
  stationId: string;
  courseWave: number;
  quantityOrBatch?: number;
  isFallbackStation?: boolean;
  concurrentStationLoad: number;
  kitchenSaturationRatio: number;
  peakPeriod: 'valle' | 'hora_punta';
  baseDurationMinutes: number;
}

export interface FmPredictionResult {
  durationMinutes: number;
  source: 'fm_v1' | 'base';
  modelVersion: string;
  fallbackReason?: string;
}
