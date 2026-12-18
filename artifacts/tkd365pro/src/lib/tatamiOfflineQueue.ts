export type TatamiOfflineField =
  | 'red_score'
  | 'red_gam_jeom'
  | 'blue_score'
  | 'blue_gam_jeom'
  | 'time_remaining_secs'
  | 'is_running'
  | 'tatami_status';

export interface TatamiOfflineSession {
  id: string;
  competition_id: string;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
  red_score: number;
  red_gam_jeom: number;
  blue_score: number;
  blue_gam_jeom: number;
  time_remaining_secs: number;
  is_running: boolean;
}

export type TatamiOfflineChanges = Partial<Pick<TatamiOfflineSession, TatamiOfflineField>>;
export type TatamiOfflineActionState = 'pending' | 'syncing' | 'failed' | 'conflict';

export interface TatamiOfflineAction {
  id: string;
  userId: string;
  competitionId: string;
  sessionId: string;
  base: TatamiOfflineChanges;
  changes: TatamiOfflineChanges;
  serverSnapshot?: TatamiOfflineChanges;
  state: TatamiOfflineActionState;
  savedAt: string;
  errorMessage?: string;
}

export interface TatamiOfflineQueueRead {
  actions: TatamiOfflineAction[];
  error?: string;
}

export type TatamiOfflineDecision = 'already_applied' | 'safe_to_apply' | 'conflict';

const QUEUE_KEY_PREFIX = 'tkd365-tatami-session-outbox-v1:';
const LEGACY_QUEUE_KEY = 'tkd365_offline_sessions';
const OFFLINE_FIELDS: TatamiOfflineField[] = [
  'red_score',
  'red_gam_jeom',
  'blue_score',
  'blue_gam_jeom',
  'time_remaining_secs',
  'is_running',
  'tatami_status',
];

function queueKey(userId: string): string {
  return `${QUEUE_KEY_PREFIX}${encodeURIComponent(userId)}`;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `tatami-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function readTatamiOfflineQueue(userId: string): TatamiOfflineQueueRead {
  if (typeof window === 'undefined' || !userId) return { actions: [] };
  try {
    const raw = window.localStorage.getItem(queueKey(userId));
    if (!raw) return { actions: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Invalid queue');
    return {
      actions: parsed.filter((action): action is TatamiOfflineAction =>
        action?.userId === userId
        && typeof action.sessionId === 'string'
        && typeof action.competitionId === 'string'
        && typeof action.id === 'string'
        && ['pending', 'syncing', 'failed', 'conflict'].includes(action.state)
        && action.base
        && action.changes
      ),
    };
  } catch {
    return { actions: [], error: 'La file hors ligne des tatamis est illisible; elle n’a pas été modifiée.' };
  }
}

function writeQueue(userId: string, actions: TatamiOfflineAction[]): boolean {
  if (typeof window === 'undefined' || !userId) return false;
  try {
    window.localStorage.setItem(queueKey(userId), JSON.stringify(actions));
    return true;
  } catch {
    return false;
  }
}

export function queueTatamiOfflineUpdate(
  userId: string,
  session: TatamiOfflineSession,
  changes: TatamiOfflineChanges,
): { ok: boolean; error?: string } {
  const queue = readTatamiOfflineQueue(userId);
  if (queue.error) return { ok: false, error: queue.error };

  const existing = queue.actions.find(action =>
    action.sessionId === session.id && action.competitionId === session.competition_id,
  );
  if (existing?.state === 'conflict' || existing?.state === 'syncing') {
    return { ok: false, error: 'Ce tatami a une action à résoudre avant de recevoir une autre modification.' };
  }

  const nextAction: TatamiOfflineAction = existing
    ? {
      ...existing,
      changes: { ...existing.changes, ...changes },
      state: 'pending',
      savedAt: new Date().toISOString(),
      errorMessage: undefined,
    }
    : {
      id: createId(),
      userId,
      competitionId: session.competition_id,
      sessionId: session.id,
      base: Object.fromEntries(
        OFFLINE_FIELDS.filter(field => field in changes).map(field => [field, session[field]]),
      ) as TatamiOfflineChanges,
      changes,
      state: 'pending',
      savedAt: new Date().toISOString(),
    };

  const actions = existing
    ? queue.actions.map(action => action.id === existing.id ? nextAction : action)
    : [...queue.actions, nextAction];
  return writeQueue(userId, actions)
    ? { ok: true }
    : { ok: false, error: 'Impossible d’enregistrer l’action hors ligne sur cet appareil.' };
}

export function updateTatamiOfflineAction(
  userId: string,
  actionId: string,
  update: Partial<Pick<TatamiOfflineAction, 'state' | 'errorMessage' | 'serverSnapshot'>>,
): boolean {
  const queue = readTatamiOfflineQueue(userId);
  if (queue.error) return false;
  return writeQueue(userId, queue.actions.map(action =>
    action.id === actionId ? { ...action, ...update } : action,
  ));
}

export function compareTatamiOfflineAction(
  serverSession: Partial<TatamiOfflineSession>,
  action: TatamiOfflineAction,
): TatamiOfflineDecision {
  const fields = Object.keys(action.changes) as TatamiOfflineField[];
  if (fields.length === 0) return 'conflict';
  if (fields.every(field => Object.is(serverSession[field], action.changes[field]))) {
    return 'already_applied';
  }
  if (fields.every(field => Object.is(serverSession[field], action.base[field]))) {
    return 'safe_to_apply';
  }
  return 'conflict';
}

export function removeTatamiOfflineAction(userId: string, actionId: string): boolean {
  const queue = readTatamiOfflineQueue(userId);
  if (queue.error) return false;
  return writeQueue(userId, queue.actions.filter(action => action.id !== actionId));
}

export function countLegacyTatamiSessions(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(LEGACY_QUEUE_KEY);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.keys(parsed).length
      : 0;
  } catch {
    return 0;
  }
}
