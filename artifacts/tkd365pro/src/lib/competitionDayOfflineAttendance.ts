import { offlineQueueKey, notifyOfflineQueueChanged, parseAccountOfflineQueue } from './offlineQueueIntegrity';
import type {
  CompetitionDayCheckinStatus,
  CompetitionDayDiscipline,
  CompetitionDayRegistrationSource,
} from './competitionDayExecution';

export type CompetitionDayOfflineAttendanceStatus =
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'failed'
  | 'conflict';

export interface CompetitionDayOfflineAttendanceAction {
  id: string;
  userId: string;
  competitionId: string;
  participantId: string;
  source: CompetitionDayRegistrationSource;
  discipline: CompetitionDayDiscipline;
  status: CompetitionDayCheckinStatus;
  baseExists: boolean;
  baseStatus: string | null;
  baseMarkedAt: string | null;
  createdAt: string;
  state: CompetitionDayOfflineAttendanceStatus;
  errorMessage?: string;
}

function attendanceQueueKey(userId: string): string {
  return offlineQueueKey('attendanceActions', userId);
}

export function readCompetitionDayAttendanceQueue(
  userId: string,
): CompetitionDayOfflineAttendanceAction[] {
  if (typeof window === 'undefined' || !userId) return [];

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(attendanceQueueKey(userId));
  } catch {
    throw new Error('La file locale de pointage est inaccessible; aucune action en attente n’a été supprimée.');
  }
  try {
    return parseAccountOfflineQueue<CompetitionDayOfflineAttendanceAction>(raw, userId, 'attendanceActions');
  } catch {
    throw new Error('La file locale de pointage est illisible; elle est conservée sur cet appareil.');
  }
}

export function writeCompetitionDayAttendanceQueue(
  userId: string,
  queue: CompetitionDayOfflineAttendanceAction[],
): void {
  if (typeof window === 'undefined' || !userId) {
    throw new Error('Connectez-vous pour conserver le pointage sur cet appareil.');
  }
  if (queue.some(action => action.userId !== userId)) {
    throw new Error('La file de pointage ne correspond pas au compte connecté.');
  }
  const key = attendanceQueueKey(userId);
  try {
    const existing = window.localStorage.getItem(key);
    parseAccountOfflineQueue(existing, userId, 'attendanceActions');
  } catch {
    throw new Error('La file locale de pointage est illisible et conservée; les nouvelles écritures sont suspendues.');
  }
  try {
    parseAccountOfflineQueue(JSON.stringify(queue), userId, 'attendanceActions');
  } catch {
    throw new Error('La nouvelle file de pointage est invalide; la file existante est conservée.');
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(queue));
    notifyOfflineQueueChanged(userId, 'attendanceActions');
  } catch {
    throw new Error('Le navigateur n’a pas pu conserver le pointage. Libérez de l’espace et réessayez.');
  }
}

export function appendCompetitionDayAttendanceActions(
  userId: string,
  actions: CompetitionDayOfflineAttendanceAction[],
): CompetitionDayOfflineAttendanceAction[] {
  if (actions.some(action => action.userId !== userId)) {
    throw new Error('La file de pointage ne correspond pas au compte connecté.');
  }
  const queue = readCompetitionDayAttendanceQueue(userId);
  const ids = new Set(queue.map(action => action.id));
  const additions = actions.filter(action => {
    if (ids.has(action.id)) return false;
    ids.add(action.id);
    return true;
  });
  const updated = [...queue, ...additions];
  writeCompetitionDayAttendanceQueue(userId, updated);
  return updated;
}

export function updateCompetitionDayAttendanceAction(
  userId: string,
  actionId: string,
  patch: Partial<Pick<CompetitionDayOfflineAttendanceAction, 'state' | 'errorMessage'>>,
): CompetitionDayOfflineAttendanceAction[] {
  const queue = readCompetitionDayAttendanceQueue(userId);
  if (!queue.some(action => action.id === actionId)) return queue;
  const updated = queue.map(action => action.id === actionId ? { ...action, ...patch } : action);
  writeCompetitionDayAttendanceQueue(userId, updated);
  return updated;
}
