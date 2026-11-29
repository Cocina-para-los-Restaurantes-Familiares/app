export interface QueuedMutation {
  id: string;
  url: string;
  method: string;
  body: unknown;
  createdAt: string;
  maxAgeMs?: number;
  label: string;
}

export interface FlushQueueReport {
  flushed: number;
  expiredLabels: string[];
  rejectedItems: Array<{ label: string; reason: string }>;
  stoppedOnNetworkError: boolean;
}

const QUEUE_KEY = 'cf_offline_queue_v1';
export const DEFAULT_OFFLINE_MAX_AGE_MS = 5 * 60 * 1000;

export function loadOfflineQueue(): QueuedMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: QueuedMutation[]): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      (data as { error?: string; reason?: string }).error ||
        (data as { reason?: string }).reason ||
        `HTTP ${res.status}`
    );
    (err as Error & { status?: number; payload?: unknown }).status = res.status;
    (err as Error & { status?: number; payload?: unknown }).payload = data;
    throw err;
  }
  return data as T;
}

export async function mutateWithOfflineSupport(params: {
  url: string;
  body?: unknown;
  queueableOffline: boolean;
  maxAgeMs?: number;
  label: string;
  onQueueChange?: (count: number) => void;
}): Promise<{ queued: boolean; data?: unknown }> {
  const clientMutationId = crypto.randomUUID();
  const payload = { ...(params.body as Record<string, unknown> | undefined), clientMutationId };

  try {
    const data = await apiFetch(params.url, {
      method: 'POST',
      headers: { 'Idempotency-Key': clientMutationId },
      body: JSON.stringify(payload),
    });
    return { queued: false, data };
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === undefined && params.queueableOffline) {
      const queue = loadOfflineQueue();
      queue.push({
        id: clientMutationId,
        url: params.url,
        method: 'POST',
        body: payload,
        createdAt: new Date().toISOString(),
        maxAgeMs: params.maxAgeMs ?? DEFAULT_OFFLINE_MAX_AGE_MS,
        label: params.label,
      });
      saveOfflineQueue(queue);
      params.onQueueChange?.(queue.length);
      return { queued: true };
    }
    throw err;
  }
}

export async function flushOfflineQueue(
  onQueueChange?: (count: number) => void
): Promise<FlushQueueReport> {
  const queue = loadOfflineQueue();
  if (queue.length === 0) {
    return { flushed: 0, expiredLabels: [], rejectedItems: [], stoppedOnNetworkError: false };
  }

  const now = Date.now();
  const remaining: QueuedMutation[] = [];
  const expiredLabels: string[] = [];
  const rejectedItems: Array<{ label: string; reason: string }> = [];
  let flushed = 0;
  let stoppedOnNetworkError = false;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    if (!item) continue;

    const ageMs = now - Date.parse(item.createdAt);
    const maxAge = item.maxAgeMs ?? DEFAULT_OFFLINE_MAX_AGE_MS;
    if (Number.isFinite(ageMs) && ageMs > maxAge) {
      expiredLabels.push(item.label);
      continue;
    }

    try {
      await apiFetch(item.url, {
        method: item.method,
        headers: { 'Idempotency-Key': item.id },
        body: JSON.stringify(item.body),
      });
      flushed++;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === undefined) {
        // Detener vaciado secuencial ante el primer error de red para preservar orden causal
        stoppedOnNetworkError = true;
        remaining.push(...queue.slice(i));
        break;
      }
      // 400 / 409: rechazada o en conflicto -> notificar y descartar de la cola
      rejectedItems.push({
        label: item.label,
        reason: (err as Error).message || `HTTP ${status}`,
      });
    }
  }

  saveOfflineQueue(remaining);
  onQueueChange?.(remaining.length);
  return { flushed, expiredLabels, rejectedItems, stoppedOnNetworkError };
}
