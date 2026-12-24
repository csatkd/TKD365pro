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
    if (!Array.isArray(parsed)) throw new Error('Invalid queue');
    return parsed.filter((item): item is CompetitionDayOfflineAttendanceAction =>
      item?.userId === userId && typeof item.id === 'string',
    );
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
