export type OfflineActionStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict' | 'archived';

export interface QueuedScore {
  id: string;
  userId: string;
  kind: 'kyorugi' | 'poomsae' | 'casse';
  competitionId: string;
  pairingId: string | null;
  createdAt: string;
  updatedAt: string;
  payload: unknown;
  pairing: unknown;
  status: OfflineActionStatus;
  attempts: number;
  errorMessage?: string;
  archivedAt?: string;
  archiveNote?: string;
  archiveAuditId?: string;
}

export interface OfflineScoreQueueSummary {
  pending: number;
  syncing: number;
  failed: number;
  conflict: number;
  synced: number;
  archived: number;
  retryable: number;
  unresolved: number;
}

export function summarizeOfflineScoreQueue(queue: QueuedScore[]): OfflineScoreQueueSummary {
  const summary: OfflineScoreQueueSummary = {
    pending: 0,
    syncing: 0,
    failed: 0,
    conflict: 0,
    synced: 0,
    archived: 0,
    retryable: 0,
    unresolved: 0,
  };

  for (const item of queue) summary[item.status] += 1;
  summary.retryable = summary.pending + summary.failed;
  summary.unresolved = summary.retryable + summary.syncing + summary.conflict;
  return summary;
}

export function createOfflineActionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

interface TimedCache<T> {
  savedAt: string;
  data: T;
}

const STORAGE_PREFIX = 'tkd365-offline-score-v2:';
const LEGACY_QUEUE_KEY = 'tkd365-offline-score-queue-v1';
const LEGACY_PAIRINGS_PREFIX = 'tkd365-pairings-cache-v1:';
const LEGACY_COMPETITIONS_KEY = 'tkd365-competitions-cache-v1';
const MAX_CACHE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const QUEUE_STATUSES = new Set<OfflineActionStatus>([
  'pending',
  'syncing',
  'synced',
  'failed',
  'conflict',
  'archived',
]);

function accountPrefix(userId: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(userId)}:`;
}

function queueKey(userId: string): string {
  return `${accountPrefix(userId)}queue`;
}

function pairingsKey(userId: string, competitionId: string, discipline: string): string {
  return `${accountPrefix(userId)}pairings:${encodeURIComponent(competitionId)}:${encodeURIComponent(discipline)}`;
}

function competitionsKey(userId: string): string {
  return `${accountPrefix(userId)}competitions`;
}

function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    throw new Error('Le stockage local est inaccessible; vérifiez les paramètres du navigateur.');
  }
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    try { window.localStorage.removeItem(key); } catch {}
    return fallback;
  }
}

function setStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined') throw new Error('Le stockage local est indisponible.');
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error('Le navigateur n’a pas pu conserver le score. Libérez de l’espace et réessayez.');
  }
}

export function getQueue(userId: string): QueuedScore[] {
  if (!userId) return [];
  if (typeof window === 'undefined') return [];
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(queueKey(userId));
  } catch {
    throw new Error('La file locale de scores est inaccessible; les actions ne sont pas supprimées.');
  }
  if (!raw) return [];
  let queue: QueuedScore[];
  try {
    const parsed = JSON.parse(raw);
    if (
      !Array.isArray(parsed)
      || parsed.some((item) =>
        !item
        || typeof item !== 'object'
        || Array.isArray(item)
        || item.userId !== userId
        || typeof item.id !== 'string'
        || !['kyorugi', 'poomsae', 'casse'].includes(item.kind)
        || typeof item.competitionId !== 'string'
        || !(item.pairingId === null || typeof item.pairingId === 'string')
        || !QUEUE_STATUSES.has(item.status)
        || !Number.isFinite(item.attempts)
        || !('payload' in item)
      )
    ) throw new Error('invalid queue');
    queue = parsed as QueuedScore[];
  } catch {
    throw new Error('La file locale de scores est illisible; elle est conservée sur cet appareil.');
  }
  return queue;
}

function saveQueue(userId: string, queue: QueuedScore[]): void {
  if (!userId || queue.some((item) => item.userId !== userId)) {
    throw new Error('La file contient une action associée à un autre compte.');
  }
  setStored(queueKey(userId), queue);
}

export function enqueueScore(item: Omit<QueuedScore, 'createdAt' | 'updatedAt' | 'status' | 'attempts' | 'errorMessage'>): QueuedScore {
  if (!item.userId || !item.competitionId) {
    throw new Error('Connectez-vous et sélectionnez une compétition avant de mettre un score en attente.');
  }
  const now = new Date().toISOString();
  const entry: QueuedScore = {
    ...item,
    id: item.id || createOfflineActionId(),
    createdAt: now,
    updatedAt: now,
    status: 'pending',
    attempts: 0,
  };
  const queue = getQueue(item.userId);
  saveQueue(item.userId, [...queue, entry]);
  return entry;
}

export function updateQueuedScore(
  userId: string,
  id: string,
  update: Partial<Pick<QueuedScore, 'status' | 'attempts' | 'errorMessage' | 'archivedAt' | 'archiveNote' | 'archiveAuditId'>>,
): QueuedScore | null {
  const queue = getQueue(userId);
  let result: QueuedScore | null = null;
  const updated = queue.map((item) => {
    if (item.id !== id) return item;
    result = { ...item, ...update, updatedAt: new Date().toISOString() };
    return result;
  });
  if (result) saveQueue(userId, updated);
  return result;
}

export function archiveQueuedScoreAfterConflictReview(
  userId: string,
  id: string,
  receipt: { auditId: string; archivedAt: string },
): QueuedScore | null {
  if (!receipt.auditId || !Number.isFinite(Date.parse(receipt.archivedAt))) {
    throw new Error('La confirmation du journal serveur est invalide.');
  }
  const queue = getQueue(userId);
  const item = queue.find((queued) => queued.id === id);
  if (!item || item.status !== 'conflict') return null;
  return updateQueuedScore(userId, id, {
    status: 'archived',
    archivedAt: receipt.archivedAt,
    archiveAuditId: receipt.auditId,
    archiveNote: 'Résultat officiel vérifié par l’arbitre; copie locale archivée sans synchronisation.',
  });
}

export function removeFromQueue(userId: string, id: string): void {
  saveQueue(userId, getQueue(userId).filter((item) => item.id !== id));
}

export function clearSyncedScores(userId: string): void {
  saveQueue(userId, getQueue(userId).filter((item) => item.status !== 'synced'));
}

export function cachePairings<T>(userId: string, competitionId: string, discipline: string, pairings: T[]): void {
  if (!userId) return;
  setStored(pairingsKey(userId, competitionId, discipline), { savedAt: new Date().toISOString(), data: pairings });
}

export function readCachedPairingsRecord<T>(
  userId: string,
  competitionId: string,
  discipline: string,
): { pairings: T[]; savedAt: string; stale: boolean } | null {
  if (!userId) return null;
  const record = getStored<TimedCache<T[]> | null>(pairingsKey(userId, competitionId, discipline), null);
  const savedAtMs = record?.savedAt ? Date.parse(record.savedAt) : NaN;
  if (!record || !Array.isArray(record.data) || !Number.isFinite(savedAtMs)) return null;
  if (Date.now() - savedAtMs > MAX_CACHE_AGE_MS) {
    try { window.localStorage.removeItem(pairingsKey(userId, competitionId, discipline)); } catch {}
    return null;
  }
  return {
    pairings: record.data,
    savedAt: record.savedAt,
    stale: Date.now() - savedAtMs > STALE_AFTER_MS,
  };
}

export function readCachedPairings<T>(userId: string, competitionId: string, discipline: string): T[] {
  return readCachedPairingsRecord<T>(userId, competitionId, discipline)?.pairings ?? [];
}

export function cacheCompetitions<T>(userId: string, competitions: T[]): void {
  if (!userId) return;
  setStored(competitionsKey(userId), { savedAt: new Date().toISOString(), data: competitions });
}

export function readCachedCompetitions<T>(userId: string): T[] {
  if (!userId) return [];
  const record = getStored<TimedCache<T[]> | null>(competitionsKey(userId), null);
  const savedAtMs = record?.savedAt ? Date.parse(record.savedAt) : NaN;
  if (!record || !Array.isArray(record.data) || !Number.isFinite(savedAtMs)) return [];
  if (Date.now() - savedAtMs > MAX_CACHE_AGE_MS) {
    try { window.localStorage.removeItem(competitionsKey(userId)); } catch {}
    return [];
  }
  return record.data;
}

export function clearOfflineScoreCachesForUser(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  const prefix = accountPrefix(userId);
  try {
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(prefix) && key !== queueKey(userId)) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Authentication teardown must continue even if browser storage is unavailable.
  }
}

export function hasUnassignedLegacyScoreQueue(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(LEGACY_QUEUE_KEY);
    return Boolean(raw && JSON.parse(raw)?.length);
  } catch {
    return false;
  }
}

export function adoptUnassignedLegacyScoreQueue(userId: string): number {
  if (typeof window === 'undefined' || !userId) return 0;
  try {
    const legacy = getStored<Array<{
      kind: QueuedScore['kind'];
      competitionId: string;
      pairingId: string | null;
      createdAt?: string;
      payload: unknown;
      pairing: unknown;
    }>>(LEGACY_QUEUE_KEY, []);
    if (!Array.isArray(legacy) || legacy.length === 0) return 0;
    const now = new Date().toISOString();
    const migrated = legacy.filter((item) =>
      ['kyorugi', 'poomsae', 'casse'].includes(item.kind)
      && typeof item.competitionId === 'string'
      && item.competitionId.length > 0
    ).map((item) => ({
      id: createOfflineActionId(),
      userId,
      kind: item.kind,
      competitionId: item.competitionId,
      pairingId: item.pairingId ?? null,
      createdAt: item.createdAt || now,
      updatedAt: now,
      payload: item.payload,
      pairing: item.pairing ?? null,
      status: 'pending' as const,
      attempts: 0,
    }));
    saveQueue(userId, [...getQueue(userId), ...migrated]);
    if (migrated.length === 0) return 0;
    window.localStorage.removeItem(LEGACY_QUEUE_KEY);
    window.localStorage.removeItem(LEGACY_COMPETITIONS_KEY);
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(LEGACY_PAIRINGS_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
    return migrated.length;
  } catch {
    throw new Error('L’ancienne file n’a pas pu être rattachée à ce compte; elle a été conservée.');
  }
  return 0;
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

export class OfflineScoreConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OfflineScoreConflictError';
  }
}
