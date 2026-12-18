export interface OfflineSnapshot<T> {
  data: T;
  savedAt: string;
  stale: boolean;
}

export interface OfflineSnapshotSummary {
  scope: string;
  competitionId: string;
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

export function listCompetitionSnapshotsForUser(userId: string): OfflineSnapshotSummary[] {
  if (typeof window === 'undefined' || !userId) return [];

  const prefix = userPrefix(userId);
  const summaries: OfflineSnapshotSummary[] = [];
  let keys: string[] = [];

  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
  } catch {
    throw new Error('Les copies locales sont inaccessibles; vérifiez les paramètres du navigateur.');
  }

  for (const key of keys) {
    const encodedIdentity = key.slice(prefix.length);
    const separatorIndex = encodedIdentity.indexOf(':');
    if (separatorIndex < 0) continue;

    try {
      const scope = decodeURIComponent(encodedIdentity.slice(0, separatorIndex));
      const competitionId = decodeURIComponent(encodedIdentity.slice(separatorIndex + 1));
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;

      const record = JSON.parse(raw) as {
        version?: number;
        userId?: string;
        competitionId?: string;
        savedAt?: string;
        data?: unknown;
      };
      const savedAtMs = record.savedAt ? Date.parse(record.savedAt) : NaN;
      if (
        record.version !== 1
        || record.userId !== userId
        || record.competitionId !== competitionId
        || !Number.isFinite(savedAtMs)
        || !('data' in record)
        || Date.now() - savedAtMs > MAX_AGE_MS
      ) {
        continue;
      }

      summaries.push({
        scope,
        competitionId,
        savedAt: record.savedAt as string,
        stale: Date.now() - savedAtMs > STALE_AFTER_MS,
      });
    } catch {
      // Keep malformed or unreadable records untouched; this is only an inventory view.
    }
  }

  return summaries.sort((left, right) => Date.parse(right.savedAt) - Date.parse(left.savedAt));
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
