import { listCompetitionSnapshotsForUser, type OfflineSnapshotSummary } from '@/lib/competitionOfflineStore';
import { getQueue, hasUnassignedLegacyScoreQueue } from '@/lib/offlineScoreQueue';
import { getQueuedSlotScores } from '@/lib/offlineSlotScoreQueue';
import { countLegacyTatamiSessions } from '@/lib/tatamiOfflineQueue';

export interface OfflineQueueCounts {
  pending: number;
  syncing: number;
  failed: number;
  conflict: number;
}

export interface OfflineCompetitionStatus {
  snapshots: OfflineSnapshotSummary[];
  scoreActions: OfflineQueueCounts;
  slotScoreActions: OfflineQueueCounts;
  tatamiActions: OfflineQueueCounts;
  attendanceActions: OfflineQueueCounts;
  checkinActions: OfflineQueueCounts;
  hasUnassignedLegacyScores: boolean;
  legacyTatamiSessions: number;
  warnings: string[];
}

const emptyCounts = (): OfflineQueueCounts => ({
  pending: 0,
  syncing: 0,
  failed: 0,
  conflict: 0,
});

function addStatus(counts: OfflineQueueCounts, status: unknown): void {
  if (status === 'pending') counts.pending += 1;
  else if (status === 'syncing') counts.syncing += 1;
  else if (status === 'failed') counts.failed += 1;
  else if (status === 'conflict') counts.conflict += 1;
}

function readAccountQueue(
  userId: string,
  prefix: string,
  statusField: 'status' | 'state',
): { counts: OfflineQueueCounts; warning?: string } {
  const counts = emptyCounts();
  if (typeof window === 'undefined' || !userId) return { counts };

  try {
    const raw = window.localStorage.getItem(`${prefix}${encodeURIComponent(userId)}`);
    if (!raw) return { counts };

    const queue: unknown = JSON.parse(raw);
    if (!Array.isArray(queue)) throw new Error('invalid queue');
    for (const item of queue) {
      if (item?.userId === userId) addStatus(counts, item[statusField]);
    }
    return { counts };
  } catch {
    return {
      counts,
      warning: 'Une file locale est illisible ou inaccessible; aucune action n’a été supprimée.',
    };
  }
}

export function readOfflineCompetitionStatus(userId: string): OfflineCompetitionStatus {
  const warnings: string[] = [];
  let snapshots: OfflineSnapshotSummary[] = [];
  let scoreActions = emptyCounts();
  let slotScoreActions = emptyCounts();
  let tatamiActions = emptyCounts();
  let hasUnassignedLegacyScores = false;

  try {
    snapshots = listCompetitionSnapshotsForUser(userId);
  } catch (error) {
    warnings.push(error instanceof Error ? error.message : 'Les copies locales sont inaccessibles.');
  }

  try {
    for (const item of getQueue(userId)) addStatus(scoreActions, item.status);
  } catch {
    warnings.push('La file locale des scores est inaccessible; les actions sont conservées.');
  }

  try {
    for (const item of getQueuedSlotScores(userId)) addStatus(slotScoreActions, item.status);
  } catch {
    warnings.push('La file des scores par créneau est inaccessible; les actions sont conservées.');
  }

  const tatami = readAccountQueue(userId, 'tkd365-tatami-session-outbox-v1:', 'state');
  if (tatami.warning) warnings.push(tatami.warning);

  const attendance = readAccountQueue(userId, 'tkd365-competition-day-attendance-v1:', 'state');
  const checkin = readAccountQueue(userId, 'tkd365-unified-checkin-offline-v2:', 'status');
  if (attendance.warning) warnings.push(attendance.warning);
  if (checkin.warning) warnings.push(checkin.warning);

  try {
    hasUnassignedLegacyScores = hasUnassignedLegacyScoreQueue();
  } catch {
    warnings.push('Une ancienne file de scores ne peut pas être vérifiée.');
  }

  return {
    snapshots,
    scoreActions,
    slotScoreActions,
    tatamiActions: tatami.counts,
    attendanceActions: attendance.counts,
    checkinActions: checkin.counts,
    hasUnassignedLegacyScores,
    legacyTatamiSessions: countLegacyTatamiSessions(),
    warnings: [...new Set(warnings)],
  };
}
