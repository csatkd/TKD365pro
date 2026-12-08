export interface QueuedScore {
  id: string;
  kind: 'kyorugi' | 'poomsae' | 'casse';
  competitionId: string;
  pairingId: string | null;
  createdAt: string;
  payload: unknown;
  pairing: unknown;
}

const QUEUE_KEY = 'tkd365-offline-score-queue-v1';
const PAIRINGS_KEY_PREFIX = 'tkd365-pairings-cache-v1:';

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getQueue(): QueuedScore[] {
  if (typeof window === 'undefined') return [];
  return safeParse<QueuedScore[]>(window.localStorage.getItem(QUEUE_KEY), []);
}

function saveQueue(queue: QueuedScore[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // storage full or unavailable
  }
}

export function enqueueScore(item: Omit<QueuedScore, 'id' | 'createdAt'>): QueuedScore {
  const entry: QueuedScore = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    createdAt: new Date().toISOString(),
  };
  const queue = getQueue();
  queue.push(entry);
  saveQueue(queue);
  return entry;
}

export function removeFromQueue(id: string): void {
  saveQueue(getQueue().filter(q => q.id !== id));
}

export function cachePairings<T>(competitionId: string, discipline: string, pairings: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${PAIRINGS_KEY_PREFIX}${competitionId}:${discipline}`,
      JSON.stringify({ savedAt: new Date().toISOString(), pairings })
    );
  } catch {
    // ignore
  }
}

export function readCachedPairings<T>(competitionId: string, discipline: string): T[] {
  if (typeof window === 'undefined') return [];
  const parsed = safeParse<{ pairings?: T[] } | null>(
    window.localStorage.getItem(`${PAIRINGS_KEY_PREFIX}${competitionId}:${discipline}`),
    null
  );
  return parsed?.pairings ?? [];
}

export function cacheCompetitions<T>(competitions: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem('tkd365-competitions-cache-v1', JSON.stringify(competitions));
  } catch {
    // ignore
  }
}

export function readCachedCompetitions<T>(): T[] {
  if (typeof window === 'undefined') return [];
  return safeParse<T[]>(window.localStorage.getItem('tkd365-competitions-cache-v1'), []);
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = (err instanceof Error ? err.message : (err as { message?: string })?.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed')
  );
}
