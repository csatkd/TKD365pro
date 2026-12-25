export type UnifiedCheckinOfflineActionStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict';

export interface UnifiedCheckinOfflineAction {
  id: string;
  userId: string;
  type: 'checkin' | 'weighin';
  entryId: string;
  athleteName: string;
  athleteLicense: string;
  competitionId: string;
  payload: Record<string, unknown>;
  timestamp: string;
  status: UnifiedCheckinOfflineActionStatus;
  attempts: number;
  errorMessage?: string;
  base: {
    attendanceStatus?: string | null;
    attendanceCheckedAt?: string | null;
    weighInExists?: boolean;
    weighInStatus?: string | null;
    measuredWeight?: number | null;
    categoryConfirmed?: boolean | null;
  };
}

const OFFLINE_KEY_PREFIX = 'tkd365-unified-checkin-offline-v2:';
const ACTION_STATUSES = new Set<UnifiedCheckinOfflineActionStatus>([
  'pending',
  'syncing',
  'synced',
  'failed',
  'conflict',
]);

function queueKey(userId: string): string {
  return `${OFFLINE_KEY_PREFIX}${encodeURIComponent(userId)}`;
}

export function readUnifiedCheckinOfflineQueue(userId: string): UnifiedCheckinOfflineAction[] {
  if (typeof window === 'undefined' || !userId) return [];

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(queueKey(userId));
  } catch {
    throw new Error('La file locale est inaccessible; aucune action en attente n’a été supprimée.');
  }
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !Array.isArray(parsed)
      || parsed.some((item) =>
        !item
        || typeof item !== 'object'
        || Array.isArray(item)
        || (item as UnifiedCheckinOfflineAction).userId !== userId
        || typeof (item as UnifiedCheckinOfflineAction).id !== 'string'
        || !['checkin', 'weighin'].includes((item as UnifiedCheckinOfflineAction).type)
        || typeof (item as UnifiedCheckinOfflineAction).entryId !== 'string'
        || typeof (item as UnifiedCheckinOfflineAction).competitionId !== 'string'
        || !ACTION_STATUSES.has((item as UnifiedCheckinOfflineAction).status)
        || !Number.isFinite((item as UnifiedCheckinOfflineAction).attempts)
        || !(item as UnifiedCheckinOfflineAction).payload
        || typeof (item as UnifiedCheckinOfflineAction).payload !== 'object'
        || Array.isArray((item as UnifiedCheckinOfflineAction).payload)
        || !(item as UnifiedCheckinOfflineAction).base
        || typeof (item as UnifiedCheckinOfflineAction).base !== 'object'
        || Array.isArray((item as UnifiedCheckinOfflineAction).base)
      )
    ) throw new Error('Invalid queue');
    return parsed as UnifiedCheckinOfflineAction[];
  } catch {
    throw new Error('La file locale est illisible; elle est conservée sur cet appareil.');
  }
}

export function writeUnifiedCheckinOfflineQueue(
  userId: string,
  queue: UnifiedCheckinOfflineAction[],
): void {
  if (typeof window === 'undefined' || !userId) {
    throw new Error('Connectez-vous pour conserver les actions sur cet appareil.');
  }
  if (queue.some(action => action.userId !== userId)) {
    throw new Error('La file locale ne correspond pas au compte connecté.');
  }

  // Read first so replacing queue state can never erase a corrupt, unrecovered queue.
  readUnifiedCheckinOfflineQueue(userId);
  try {
    window.localStorage.setItem(queueKey(userId), JSON.stringify(queue));
  } catch {
    throw new Error('Le navigateur n’a pas pu enregistrer l’action hors ligne. Libérez de l’espace et réessayez.');
  }
}

export function appendUnifiedCheckinOfflineActions(
  userId: string,
  actions: UnifiedCheckinOfflineAction[],
): UnifiedCheckinOfflineAction[] {
  if (actions.some(action => action.userId !== userId)) {
    throw new Error('La file locale ne correspond pas au compte connecté.');
  }
  const queue = readUnifiedCheckinOfflineQueue(userId);
  const ids = new Set(queue.map(action => action.id));
  const additions = actions.filter(action => {
    if (ids.has(action.id)) return false;
    ids.add(action.id);
    return true;
  });
  const updated = [...queue, ...additions];
  writeUnifiedCheckinOfflineQueue(userId, updated);
  return updated;
}

export function updateUnifiedCheckinOfflineAction(
  userId: string,
  actionId: string,
  patch: Partial<Pick<UnifiedCheckinOfflineAction, 'status' | 'attempts' | 'errorMessage'>>,
): UnifiedCheckinOfflineAction[] {
  const queue = readUnifiedCheckinOfflineQueue(userId);
  if (!queue.some(action => action.id === actionId)) return queue;
  const updated = queue.map(action => action.id === actionId ? { ...action, ...patch } : action);
  writeUnifiedCheckinOfflineQueue(userId, updated);
  return updated;
}

export function clearSyncedUnifiedCheckinOfflineActions(userId: string): UnifiedCheckinOfflineAction[] {
  const queue = readUnifiedCheckinOfflineQueue(userId);
  const updated = queue.filter(action => action.status !== 'synced');
  writeUnifiedCheckinOfflineQueue(userId, updated);
  return updated;
}
