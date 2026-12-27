import { offlineQueueKey, notifyOfflineQueueChanged, parseAccountOfflineQueue } from './offlineQueueIntegrity';

export type SlotScoreStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict';

export interface QueuedSlotScore<TSlot = unknown, TPayload = unknown> {
  id: string;
  userId: string;
  competitionId: string;
  slotId: string;
  slot: TSlot;
  payload: TPayload;
  createdAt: string;
  updatedAt: string;
  status: SlotScoreStatus;
  attempts: number;
  errorMessage?: string;
}

const keyForUser = (userId: string) => offlineQueueKey('slotScoreActions', userId);

function readQueue<T>(userId: string): QueuedSlotScore<T>[] {
  if (typeof window === 'undefined' || !userId) return [];
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(keyForUser(userId));
  } catch {
    throw new Error('La file locale de scores est inaccessible.');
  }
  try {
    return parseAccountOfflineQueue<QueuedSlotScore<T>>(raw, userId, 'slotScoreActions');
  } catch {
    throw new Error('La file locale de scores est illisible; elle n’a pas été supprimée.');
  }
}

function saveQueue<T>(userId: string, queue: QueuedSlotScore<T>[]): void {
  if (typeof window === 'undefined' || !userId || queue.some((item) => item.userId !== userId)) {
    throw new Error('La file locale ne correspond pas au compte connecté.');
  }
  readQueue(userId);
  try {
    parseAccountOfflineQueue(JSON.stringify(queue), userId, 'slotScoreActions');
  } catch {
    throw new Error('La nouvelle file locale de scores est invalide; la file existante est conservée.');
  }
  try {
    window.localStorage.setItem(keyForUser(userId), JSON.stringify(queue));
    notifyOfflineQueueChanged(userId, 'slotScoreActions');
  } catch {
    throw new Error('Le navigateur n’a pas pu conserver le score. Libérez de l’espace et réessayez.');
  }
}

export function getQueuedSlotScores<TSlot, TPayload>(userId: string): QueuedSlotScore<TSlot, TPayload>[] {
  return readQueue<TSlot>(userId) as QueuedSlotScore<TSlot, TPayload>[];
}

export function enqueueSlotScore<TSlot, TPayload>(
  item: Omit<QueuedSlotScore<TSlot, TPayload>, 'updatedAt' | 'status' | 'attempts' | 'errorMessage'>,
): QueuedSlotScore<TSlot, TPayload> {
  const existing = getQueuedSlotScores<TSlot, TPayload>(item.userId).find((queued) => queued.slotId === item.slotId);
  if (existing) {
    throw new Error(existing.status === 'synced'
      ? 'Un score a déjà été synchronisé pour ce créneau.'
      : 'Un score pour ce créneau est déjà en attente. Synchronisez-le ou vérifiez le conflit avant toute nouvelle saisie.');
  }
  const queued: QueuedSlotScore<TSlot, TPayload> = {
    ...item,
    updatedAt: new Date().toISOString(),
    status: 'pending',
    attempts: 0,
  };
  saveQueue(item.userId, [...getQueuedSlotScores<TSlot, TPayload>(item.userId), queued]);
  return queued;
}

export function updateQueuedSlotScore<TSlot, TPayload>(
  userId: string,
  slotId: string,
  patch: Partial<Pick<QueuedSlotScore<TSlot, TPayload>, 'status' | 'attempts' | 'errorMessage'>>,
): QueuedSlotScore<TSlot, TPayload> | null {
  const queue = getQueuedSlotScores<TSlot, TPayload>(userId);
  let updatedItem: QueuedSlotScore<TSlot, TPayload> | null = null;
  const updated = queue.map((item) => {
    if (item.slotId !== slotId) return item;
    updatedItem = { ...item, ...patch, updatedAt: new Date().toISOString() };
    return updatedItem;
  });
  if (updatedItem) saveQueue(userId, updated);
  return updatedItem;
}

export function clearSyncedSlotScores(userId: string): void {
  const queue = getQueuedSlotScores(userId);
  saveQueue(userId, queue.filter((item) => item.status !== 'synced'));
}
