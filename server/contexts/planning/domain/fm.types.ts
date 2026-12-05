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

export interface FmEpochTrace {
  epoch: number;
  trainMae: number;
  valMae: number;
  valR2: number;
  isBest: boolean;
}

export interface FmSplitInfo {
  totalRows: number;
  trainCount: number;
  valCount: number;
}

export interface FmTrainingDataBreakdown {
  localSeedCount: number;
  externalDatasetCount: number;
  shiftCapturedCount: number;
  totalCount: number;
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
  epochHistory?: FmEpochTrace[];
  splitInfo?: FmSplitInfo;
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

export interface FmFeatureBreakdownItem {
  key: string;
  value: number;
  weight: number;
  linearContribution: number;
  latentVector: number[];
}

export interface FmFactorInteraction {
  factor: number;
  sumVx: number;
  sumVxSq: number;
  contribution: number;
}

export interface FmInferenceExplanation {
  durationMinutes: number;
  source: 'fm_v1' | 'base';
  modelVersion: string;
  fallbackReason?: string;
  w0: number;
  linearSum: number;
  interactionSum: number;
  rawMinutes: number;
  clampedMinutes: number;
  baseDurationMinutes: number;
  features: FmFeatureBreakdownItem[];
  factorInteractions: FmFactorInteraction[];
}
