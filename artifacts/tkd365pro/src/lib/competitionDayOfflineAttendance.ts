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

const ATTENDANCE_QUEUE_PREFIX = 'tkd365-competition-day-attendance-v1:';
const ATTENDANCE_ACTION_STATES = new Set<CompetitionDayOfflineAttendanceStatus>([
  'pending',
  'syncing',
  'synced',
  'failed',
  'conflict',
]);

function attendanceQueueKey(userId: string): string {
  return `${ATTENDANCE_QUEUE_PREFIX}${encodeURIComponent(userId)}`;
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
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !Array.isArray(parsed)
      || parsed.some((item) =>
        !item
        || typeof item !== 'object'
        || Array.isArray(item)
        || (item as CompetitionDayOfflineAttendanceAction).userId !== userId
        || typeof (item as CompetitionDayOfflineAttendanceAction).id !== 'string'
        || typeof (item as CompetitionDayOfflineAttendanceAction).competitionId !== 'string'
        || typeof (item as CompetitionDayOfflineAttendanceAction).participantId !== 'string'
        || typeof (item as CompetitionDayOfflineAttendanceAction).status !== 'string'
        || !ATTENDANCE_ACTION_STATES.has((item as CompetitionDayOfflineAttendanceAction).state)
        || typeof (item as CompetitionDayOfflineAttendanceAction).baseExists !== 'boolean'
        || !Number.isFinite(Date.parse((item as CompetitionDayOfflineAttendanceAction).createdAt))
      )
    ) throw new Error('Invalid queue');
    return parsed as CompetitionDayOfflineAttendanceAction[];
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
    if (existing) {
      const parsed: unknown = JSON.parse(existing);
      if (!Array.isArray(parsed)) throw new Error('Invalid queue');
    }
  } catch {
    throw new Error('La file locale de pointage est illisible et conservée; les nouvelles écritures sont suspendues.');
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(queue));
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
