import { listCompetitionSnapshotsForUser, type OfflineSnapshotSummary } from './competitionOfflineStore';
import {
  inspectOfflineQueue, OFFLINE_QUEUE_KINDS,
  type OfflineQueueCounts, type OfflineQueueInspection, type OfflineQueueKind,
} from './offlineQueueIntegrity';

export type { OfflineQueueCounts, OfflineQueueKind } from './offlineQueueIntegrity';

export interface OfflineCompetitionStatus {
  snapshots: OfflineSnapshotSummary[];
  snapshotReadError: boolean;
  queues: Record<OfflineQueueKind, OfflineQueueInspection>;
  hasUnassignedLegacyScores: boolean;
  hasUnassignedLegacyCheckins: boolean;
  legacyTatamiSessions: number;
  warnings: string[];
}

function readLegacyCount(
  key: string, label: string, warnings: string[], count: (value: unknown) => number,
): number {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? 0 : count(JSON.parse(raw));
  } catch {
    warnings.push(`L’ancienne file « ${label} » ne peut pas être vérifiée; elle est conservée.`);
    return 0;
  }
}

function arrayCount(value: unknown): number {
  if (!Array.isArray(value)) throw new Error('Invalid legacy queue');
  return value.length;
}

export function countOpenActions(counts: OfflineQueueCounts): number {
  return counts.pending + counts.syncing + counts.failed + counts.conflict;
}

// An unreadable file comes first, then conflicts, failures, pending/syncing
// actions, and finally empty queues. Ordering is only a triage aid, never a
// competition authorization or a signal to replay a score.
export function offlineQueuePriority(queue: OfflineQueueInspection): number {
  if (!queue.readable) return 4;
  if (queue.counts.conflict > 0) return 3;
  if (queue.counts.failed > 0) return 2;
  if (countOpenActions(queue.counts) > 0) return 1;
  return 0;
}

export function summarizeOfflineInventory(inventory: OfflineCompetitionStatus) {
  let open = 0;
  let conflicts = 0;
  let unreadableQueues = 0;
  for (const kind of OFFLINE_QUEUE_KINDS) {
    const queue = inventory.queues[kind];
    if (!queue.readable) {
      unreadableQueues += 1;
      continue;
    }
    open += countOpenActions(queue.counts);
    conflicts += queue.counts.conflict;
  }
  return { open, conflicts, unreadableQueues };
}

export function readOfflineCompetitionStatus(userId: string): OfflineCompetitionStatus {
  const warnings: string[] = [];
  let snapshots: OfflineSnapshotSummary[] = [];
  let snapshotReadError = false;

  try {
    if (!userId || typeof window === 'undefined') throw new Error('Aucun compte local actif.');
    snapshots = listCompetitionSnapshotsForUser(userId);
  } catch (error) {
    snapshotReadError = true;
    warnings.push(error instanceof Error ? error.message : 'Les copies locales sont inaccessibles.');
  }

  const queues = {} as Record<OfflineQueueKind, OfflineQueueInspection>;
  for (const kind of OFFLINE_QUEUE_KINDS) {
    const inspection = inspectOfflineQueue(userId, kind);
    queues[kind] = inspection;
    if (inspection.warning) warnings.push(inspection.warning);
  }

  // An account change never exposes data from another account. These three
  // legacy stores have no account owner; only their presence/count is reported.
  const canReadLegacy = typeof window !== 'undefined' && Boolean(userId);
  const hasUnassignedLegacyScores = canReadLegacy
    && readLegacyCount('tkd365-offline-score-queue-v1', 'scores', warnings, arrayCount) > 0;
  const hasUnassignedLegacyCheckins = canReadLegacy
    && readLegacyCount('tkd365_unified_checkin_offline', 'check-in et pesées', warnings, value => {
      if (!Array.isArray(value)) throw new Error('Invalid legacy queue');
      return value.filter(item => item?.synced !== true).length;
    }) > 0;
  const legacyTatamiSessions = canReadLegacy
    ? readLegacyCount('tkd365_offline_sessions', 'tatamis', warnings, value => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid legacy queue');
      return Object.keys(value).length;
    })
    : 0;

  return { snapshots, snapshotReadError, queues, hasUnassignedLegacyScores, hasUnassignedLegacyCheckins, legacyTatamiSessions, warnings };
}
