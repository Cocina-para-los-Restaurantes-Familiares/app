import { ValidationError } from '../../../shared/domain/domain-error.js';

export type StepFamily =
  | 'frios'
  | 'coccion'
  | 'fritura'
  | 'salteado'
  | 'emplatado'
  | 'postre'
  | 'lote';

export interface RecipeStepNode {
  id: string;
  dishId: string;
  stepOrder: number;
  operationName: string;
  batchKey: string;
  stepFamily: StepFamily;
  primaryStationId: string;
  fallbackStationId: string | null;
  baseDurationMinutes: number;
  dependsOnStepIds: string[];
  isAdvancePrepAllowed: boolean;
  maxPassWaitMinutes: number;
  requiresCook: boolean;
  requiresPase: boolean;
}

/**
 * Migra pasos secuenciales heredados (sin dependsOnStepIds explícito)
 * a un grafo DAG equivalente donde cada stepOrder > 1 depende del paso anterior.
 */
export function normalizeRecipeDependencies(steps: RecipeStepNode[]): RecipeStepNode[] {
  const sorted = [...steps].sort((a, b) => a.stepOrder - b.stepOrder);
  const hasExplicitDeps = sorted.some((s) => s.dependsOnStepIds.length > 0);
  if (hasExplicitDeps) {
    return sorted;
  }

  return sorted.map((step, idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : undefined;
    return {
      ...step,
      dependsOnStepIds: prev ? [prev.id] : [],
    };
  });
}

/**
 * Valida que el grafo de pasos de una receta sea un DAG válido (sin ciclos ni referencias rotas).
 */
export function validateRecipeGraph(steps: RecipeStepNode[]): RecipeStepNode[] {
  const normalized = normalizeRecipeDependencies(steps);
  const byId = new Map<string, RecipeStepNode>();
  for (const s of normalized) {
    if (byId.has(s.id)) {
      throw new ValidationError(`Paso de receta duplicado: ${s.id}`);
    }
    byId.set(s.id, s);
  }

  for (const s of normalized) {
    for (const depId of s.dependsOnStepIds) {
      if (depId === s.id) {
        throw new ValidationError(`Dependencia cíclica directa en paso ${s.id}`);
      }
      if (!byId.has(depId)) {
        throw new ValidationError(`Dependencia inexistente '${depId}' en paso ${s.id}`);
      }
    }
  }

  // Detección de ciclos con DFS (0 = unvisited, 1 = visiting, 2 = visited)
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (id: string): void => {
    const cur = state.get(id) ?? 0;
    if (cur === 1) {
      throw new ValidationError(`Dependencia cíclica detectada en receta (paso ${id})`);
    }
    if (cur === 2) return;

    state.set(id, 1);
    const node = byId.get(id);
    if (node) {
      for (const depId of node.dependsOnStepIds) {
        visit(depId);
      }
    }
    state.set(id, 2);
  };

  for (const s of normalized) {
    visit(s.id);
  }

  return normalized;
}
