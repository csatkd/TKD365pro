export interface OfflineSnapshot<T> {
  data: T;
  savedAt: string;
  stale: boolean;
}

const STORAGE_PREFIX = 'tkd365-field-snapshot-v1:';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

function userPrefix(userId: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(userId)}:`;
}

function snapshotKey(userId: string, scope: string, competitionId: string): string {
  return `${userPrefix(userId)}${encodeURIComponent(scope)}:${encodeURIComponent(competitionId)}`;
}

export function writeCompetitionSnapshot<T>(
  userId: string,
  scope: string,
  competitionId: string,
  data: T,
): string {
  if (typeof window === 'undefined' || !userId) {
    throw new Error('Impossible de conserver ces données hors ligne sans compte actif.');
  }

  const savedAt = new Date().toISOString();
  try {
    window.localStorage.setItem(
      snapshotKey(userId, scope, competitionId),
      JSON.stringify({ version: 1, userId, competitionId, savedAt, data }),
    );
  } catch {
    throw new Error('Le navigateur n’a pas pu conserver la copie hors ligne. Libérez de l’espace et réessayez.');
  }
  return savedAt;
}

export function readCompetitionSnapshot<T>(
  userId: string,
  scope: string,
  competitionId: string,
): OfflineSnapshot<T> | null {
  if (typeof window === 'undefined' || !userId) return null;

  const key = snapshotKey(userId, scope, competitionId);
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const record = JSON.parse(raw) as {
      version?: number;
      userId?: string;
      competitionId?: string;
      savedAt?: string;
      data?: T;
    };
    const savedAtMs = record.savedAt ? Date.parse(record.savedAt) : NaN;
    if (
      record.version !== 1
      || record.userId !== userId
      || record.competitionId !== competitionId
      || !Number.isFinite(savedAtMs)
      || !('data' in record)
    ) {
      window.localStorage.removeItem(key);
      return null;
    }
    if (Date.now() - savedAtMs > MAX_AGE_MS) {
      window.localStorage.removeItem(key);
      return null;
    }

    return {
      data: record.data as T,
      savedAt: record.savedAt as string,
      stale: Date.now() - savedAtMs > STALE_AFTER_MS,
    };
  } catch {
    try { window.localStorage.removeItem(key); } catch {}
    return null;
  }
}

export function setLastCompetitionForUser(userId: string, competitionId: string): void {
  writeCompetitionSnapshot(userId, 'selection', 'active', competitionId);
}

export function getLastCompetitionForUser(userId: string): string | null {
  return readCompetitionSnapshot<string>(userId, 'selection', 'active')?.data ?? null;
}

export function clearCompetitionSnapshotsForUser(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  const prefix = userPrefix(userId);
  try {
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Logout must continue if browser storage is unavailable.
  }
}
