// Shared read-only envelope validation for the five existing competition outboxes.
// The storage keys and serialized records are intentionally unchanged.
export const OFFLINE_QUEUE_KINDS = [
  'scoreActions', 'slotScoreActions', 'tatamiActions', 'attendanceActions', 'checkinActions',
] as const;

export type OfflineQueueKind = typeof OFFLINE_QUEUE_KINDS[number];
export type OfflineOpenState = 'pending' | 'syncing' | 'failed' | 'conflict';

const OPEN_STATES: readonly string[] = ['pending', 'syncing', 'failed', 'conflict'];
const CONFIG = {
  scoreActions: { prefix: 'tkd365-offline-score-v2:', suffix: ':queue', state: 'status', time: 'createdAt', closed: ['synced', 'archived'], label: 'scores de match' },
  slotScoreActions: { prefix: 'tkd365-offline-slot-score-v1:', suffix: '', state: 'status', time: 'createdAt', closed: ['synced'], label: 'scores par créneau' },
  tatamiActions: { prefix: 'tkd365-tatami-session-outbox-v1:', suffix: '', state: 'state', time: 'savedAt', closed: [], label: 'sessions tatami' },
  attendanceActions: { prefix: 'tkd365-competition-day-attendance-v1:', suffix: '', state: 'state', time: 'createdAt', closed: ['synced'], label: 'présences' },
  checkinActions: { prefix: 'tkd365-unified-checkin-offline-v2:', suffix: '', state: 'status', time: 'timestamp', closed: ['synced'], label: 'check-in et pesées' },
} as const;

export function offlineQueueKey(kind: OfflineQueueKind, userId: string): string {
  const config = CONFIG[kind];
  return `${config.prefix}${encodeURIComponent(userId)}${config.suffix}`;
}

// StorageEvent only reaches other documents. Notify this document after a
// successful queue write too; this event contains scope, never score payloads.
export const OFFLINE_QUEUE_CHANGED_EVENT = 'tkd365:offline-queue-changed';
export type OfflineQueueChangedDetail = { ownerId: string; kind: OfflineQueueKind };

export function notifyOfflineQueueChanged(ownerId: string, kind: OfflineQueueKind): void {
  if (typeof window === 'undefined' || !ownerId || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent<OfflineQueueChangedDetail>(OFFLINE_QUEUE_CHANGED_EVENT, { detail: { ownerId, kind } }));
  } catch {
    // The queued data was already persisted. Event delivery must never turn
    // a successful save into a failure; polling is retained as fallback.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasExpectedFields(kind: OfflineQueueKind, item: Record<string, unknown>): boolean {
  switch (kind) {
    case 'scoreActions':
      return ['kyorugi', 'poomsae', 'casse'].includes(String(item.kind))
        && (item.pairingId === null || nonEmptyString(item.pairingId))
        && Number.isFinite(item.attempts) && 'payload' in item;
    case 'slotScoreActions':
      return nonEmptyString(item.slotId) && 'slot' in item && 'payload' in item;
    case 'tatamiActions':
      return nonEmptyString(item.sessionId) && isRecord(item.base) && isRecord(item.changes);
    case 'attendanceActions':
      return nonEmptyString(item.participantId)
        && ['athlete_competition_entries', 'kyorugi_registrations'].includes(String(item.source))
        && ['kyorugi', 'poomsae', 'casse'].includes(String(item.discipline))
        && ['checked_in', 'absent', 'pending', 'withdrawn'].includes(String(item.status))
        && typeof item.baseExists === 'boolean'
        && typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt));
    case 'checkinActions':
      return nonEmptyString(item.entryId) && ['checkin', 'weighin'].includes(String(item.type))
        && Number.isFinite(item.attempts) && isRecord(item.payload) && isRecord(item.base);
  }
}

/**
 * Fail closed instead of silently filtering malformed or foreign-account entries.
 * A caller must not save a filtered array over the original raw value.
 * Attendance retains the stricter date requirement already present on main.
 * For other queues, an unreadable date makes the oldest-action metric unknown.
 */
export function parseAccountOfflineQueue<T = Record<string, unknown>>(
  raw: string | null, userId: string, kind: OfflineQueueKind,
): T[] {
  if (raw === null) return [];
  const config = CONFIG[kind];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Format de file locale invalide.');
  const seen = new Set<string>();
  const allowed = [...OPEN_STATES, ...config.closed];
  for (const item of parsed) {
    if (!isRecord(item) || item.userId !== userId || !nonEmptyString(item.id)
      || !nonEmptyString(item.competitionId) || !allowed.includes(String(item[config.state]))
      || typeof item[config.state] !== 'string' || seen.has(item.id)
      || !hasExpectedFields(kind, item)) {
      throw new Error('Une action locale est invalide ou ne correspond pas au compte.');
    }
    seen.add(item.id);
  }
  return parsed as T[];
}

export function readAccountOfflineQueue<T = Record<string, unknown>>(
  userId: string, kind: OfflineQueueKind,
): T[] {
  if (typeof window === 'undefined' || !userId) return [];
  return parseAccountOfflineQueue<T>(window.localStorage.getItem(offlineQueueKey(kind, userId)), userId, kind);
}

export interface OfflineQueueCounts {
  pending: number;
  syncing: number;
  failed: number;
  conflict: number;
}

export interface OfflineQueueInspection {
  readable: boolean;
  counts: OfflineQueueCounts;
  oldestUnresolvedAt: string | null;
  affectedCompetitions: number;
  warning?: string;
}

export function inspectOfflineQueue(userId: string, kind: OfflineQueueKind): OfflineQueueInspection {
  const counts = { pending: 0, syncing: 0, failed: 0, conflict: 0 };
  const config = CONFIG[kind];
  const competitions = new Set<string>();
  let oldest = Infinity;
  let unknownDate = false;
  try {
    if (!userId || typeof window === 'undefined') throw new Error('No active local account');
    for (const item of readAccountOfflineQueue(userId, kind)) {
      const state = item[config.state] as OfflineOpenState;
      if (!OPEN_STATES.includes(state)) continue;
      counts[state] += 1;
      competitions.add(item.competitionId as string);
      const date = typeof item[config.time] === 'string' ? Date.parse(item[config.time] as string) : NaN;
      if (!Number.isFinite(date)) unknownDate = true;
      else oldest = Math.min(oldest, date);
    }
    return {
      readable: true, counts,
      oldestUnresolvedAt: !unknownDate && Number.isFinite(oldest) ? new Date(oldest).toISOString() : null,
      affectedCompetitions: competitions.size,
    };
  } catch {
    return {
      readable: false,
      counts: { pending: 0, syncing: 0, failed: 0, conflict: 0 },
      oldestUnresolvedAt: null,
      affectedCompetitions: 0,
      warning: `File « ${config.label} » illisible ou inaccessible; les données sont conservées.`,
    };
  }
}

export function isOfflineInventoryStorageKey(key: string | null, userId: string): boolean {
  if (!userId) return false;
  if (key === null) return true; // localStorage.clear() dans une autre fenêtre
  if (OFFLINE_QUEUE_KINDS.some(kind => offlineQueueKey(kind, userId) === key)) return true;
  return key.startsWith(`tkd365-field-snapshot-v1:${encodeURIComponent(userId)}:`)
    || ['tkd365-offline-score-queue-v1', 'tkd365_offline_sessions', 'tkd365_unified_checkin_offline'].includes(key);
}

export type CompetitionLocalQueueInspection = {
  ownerId: string;
  competitionId: string;
  counts: OfflineQueueCounts;
  unreadableKinds: OfflineQueueKind[];
  status: 'clear' | 'open' | 'unavailable';
};

/** Read only the current account's queues; aggregate open actions for one
 * competition. An unreadable account queue cannot safely be treated as empty,
 * since the affected competition cannot be determined. */
export function inspectCompetitionLocalQueues(ownerId: string, competitionId: string): CompetitionLocalQueueInspection {
  const counts = { pending: 0, syncing: 0, failed: 0, conflict: 0 };
  const unreadableKinds: OfflineQueueKind[] = [];
  for (const kind of OFFLINE_QUEUE_KINDS) {
    try {
      if (!ownerId || !competitionId || typeof window === 'undefined') throw new Error('No scoped account');
      for (const item of readAccountOfflineQueue(ownerId, kind)) {
        if (item.competitionId !== competitionId) continue;
        const state = item[CONFIG[kind].state] as OfflineOpenState;
        if (OPEN_STATES.includes(state)) counts[state]++;
      }
    } catch {
      unreadableKinds.push(kind);
    }
  }
  return {
    ownerId, competitionId, counts, unreadableKinds,
    status: unreadableKinds.length ? 'unavailable' : Object.values(counts).some(n => n > 0) ? 'open' : 'clear',
  };
}
