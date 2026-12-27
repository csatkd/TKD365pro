import { offlineQueueKey, notifyOfflineQueueChanged, parseAccountOfflineQueue } from './offlineQueueIntegrity';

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
  current_match_id?: string | null;
  round_number?: number;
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

export type TatamiMatchContext = { matchId: string; roundNumber: number };

export interface TatamiOfflineAction {
  id: string;
  userId: string;
  competitionId: string;
  sessionId: string;
  /** Optional for existing records. Records without verified identity are never replayed. */
  matchContext?: TatamiMatchContext;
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

export function validTatamiMatchContext(value: unknown): value is TatamiMatchContext {
  if (!value || typeof value !== 'object') return false;
  const context = value as Partial<TatamiMatchContext>;
  return typeof context.matchId === 'string' && !!context.matchId.trim()
    && typeof context.roundNumber === 'number' && Number.isSafeInteger(context.roundNumber) && context.roundNumber > 0;
}

function sessionContext(session: Partial<TatamiOfflineSession>): TatamiMatchContext | undefined {
  const context = { matchId: session.current_match_id, roundNumber: session.round_number };
  return validTatamiMatchContext(context) ? context : undefined;
}

function sameMatch(a: unknown, b: unknown): boolean {
  return validTatamiMatchContext(a) && validTatamiMatchContext(b) && a.matchId === b.matchId && a.roundNumber === b.roundNumber;
}

function validFieldValue(field: TatamiOfflineField, value: unknown): boolean {
  if (field === 'is_running') return typeof value === 'boolean';
  if (field === 'tatami_status') return typeof value === 'string' && ['idle', 'active', 'break', 'closed'].includes(value);
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function changedFields(changes: TatamiOfflineChanges): TatamiOfflineField[] | null {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
  const fields = Object.keys(changes) as TatamiOfflineField[];
  return fields.length && fields.every(field => OFFLINE_FIELDS.includes(field) && validFieldValue(field, changes[field]))
    ? fields : null;
}

function queueKey(userId: string): string {
  return offlineQueueKey('tatamiActions', userId);
}

function createId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `tatami-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function readTatamiOfflineQueue(userId: string): TatamiOfflineQueueRead {
  if (typeof window === 'undefined' || !userId) return { actions: [] };
  try {
    const raw = window.localStorage.getItem(queueKey(userId));
    return { actions: parseAccountOfflineQueue<TatamiOfflineAction>(raw, userId, 'tatamiActions') };
  } catch {
    return { actions: [], error: 'La file hors ligne des tatamis est illisible; elle n’a pas été modifiée.' };
  }
}

function writeQueue(userId: string, actions: TatamiOfflineAction[]): boolean {
  if (typeof window === 'undefined' || !userId) return false;
  try {
    parseAccountOfflineQueue(window.localStorage.getItem(queueKey(userId)), userId, 'tatamiActions');
    const serialized = JSON.stringify(actions);
    parseAccountOfflineQueue(serialized, userId, 'tatamiActions');
    window.localStorage.setItem(queueKey(userId), serialized);
    notifyOfflineQueueChanged(userId, 'tatamiActions');
    return true;
  } catch {
    return false;
  }
}

export function queueTatamiOfflineUpdate(
  userId: string,
  session: TatamiOfflineSession,
  changes: TatamiOfflineChanges,
): { ok: boolean; error?: string; warning?: string } {
  const queue = readTatamiOfflineQueue(userId);
  if (queue.error) return { ok: false, error: queue.error };
  const fields = changedFields(changes);
  if (!userId || !session.id || !session.competition_id || !fields || !fields.every(field => validFieldValue(field, session[field]))) {
    return { ok: false, error: 'Modification locale invalide ou référence de session incomplète.' };
  }
  const context = sessionContext(session);
  const existingActions = queue.actions.filter(action =>
    action.sessionId === session.id && action.competitionId === session.competition_id,
  );
  const existing = existingActions[0];
  if (existingActions.length > 1 || (existing && (existing.state === 'conflict' || existing.state === 'syncing' || !sameMatch(existing.matchContext, context)))) {
    return { ok: false, error: 'Ce tatami a une action à résoudre ou un combat/round différent. Examinez la copie locale avant toute nouvelle modification.' };
  }

  // Capture each newly touched field's baseline exactly once. Never infer a
  // missing baseline for an already queued field from a locally edited view.
  const base = { ...existing?.base };
  for (const field of fields) {
    if (!existing || !Object.prototype.hasOwnProperty.call(existing.changes, field)) {
      Object.assign(base, { [field]: session[field] });
    }
  }
  const warning = context ? undefined : 'Combat ou round non identifié : copie conservée pour examen, sans synchronisation automatique.';
  const nextAction: TatamiOfflineAction = {
    ...existing,
    id: existing?.id ?? createId(),
    userId, competitionId: session.competition_id, sessionId: session.id,
    matchContext: context,
    base, changes: { ...existing?.changes, ...changes },
    state: warning ? 'conflict' : 'pending',
    savedAt: new Date().toISOString(),
    errorMessage: warning,
  };
  const actions = existing
    ? queue.actions.map(action => action.id === existing.id ? nextAction : action)
    : [...queue.actions, nextAction];
  return writeQueue(userId, actions)
    ? { ok: true, warning }
    : { ok: false, error: 'Impossible d’enregistrer l’action hors ligne sur cet appareil.' };
}

export function updateTatamiOfflineAction(
  userId: string,
  actionId: string,
  update: Partial<Pick<TatamiOfflineAction, 'state' | 'errorMessage' | 'serverSnapshot'>>,
): boolean {
  const queue = readTatamiOfflineQueue(userId);
  if (queue.error || !queue.actions.some(action => action.id === actionId)) return false;
  return writeQueue(userId, queue.actions.map(action =>
    action.id === actionId ? { ...action, ...update } : action,
  ));
}

/** Re-read storage before replay; an action edited/discarded elsewhere must
 * never be sent from a stale UI copy. This is a local check, not a global lock. */
export function isCurrentTatamiReplay(userId: string, expected: TatamiOfflineAction): boolean {
  const queue = readTatamiOfflineQueue(userId);
  const current = queue.actions.find(action => action.id === expected.id);
  return !queue.error && !!current && current.userId === userId && current.state !== 'conflict'
    && current.competitionId === expected.competitionId && current.sessionId === expected.sessionId
    && current.savedAt === expected.savedAt
    && JSON.stringify(current.matchContext) === JSON.stringify(expected.matchContext)
    && JSON.stringify(current.base) === JSON.stringify(expected.base)
    && JSON.stringify(current.changes) === JSON.stringify(expected.changes);
}

export type TatamiReplayPlan =
  | { decision: 'conflict'; reason: string }
  | { decision: 'already_applied' }
  | { decision: 'safe_to_apply'; matchContext: TatamiMatchContext; fields: TatamiOfflineField[] };

/** Check the match AND round before comparing any scoreboard values.
 * Use the returned context and baselines as atomic conditional-write filters. */
export function planTatamiOfflineReplay(
  serverSession: Partial<TatamiOfflineSession>,
  action: TatamiOfflineAction,
): TatamiReplayPlan {
  if (serverSession.id !== action.sessionId || serverSession.competition_id !== action.competitionId) {
    return { decision: 'conflict', reason: 'La session ou la compétition ne correspond plus à la copie locale.' };
  }
  if (!validTatamiMatchContext(action.matchContext)) {
    return { decision: 'conflict', reason: 'Combat ou round non identifié dans cette ancienne copie locale. Examen manuel requis.' };
  }
  if (!sameMatch(action.matchContext, sessionContext(serverSession))) {
    return { decision: 'conflict', reason: 'Le combat ou le round du tatami a changé. Aucun ancien score ne sera appliqué au nouveau combat.' };
  }
  const fields = changedFields(action.changes);
  if (!fields || !fields.every(field => Object.prototype.hasOwnProperty.call(action.base, field)
    && validFieldValue(field, action.base[field]) && validFieldValue(field, serverSession[field]))) {
    return { decision: 'conflict', reason: 'Valeurs ou référence locale incomplètes. Examen manuel requis.' };
  }
  if (fields.every(field => Object.is(serverSession[field], action.changes[field]))) return { decision: 'already_applied' };
  if (fields.every(field => Object.is(serverSession[field], action.base[field]))) {
    return { decision: 'safe_to_apply', matchContext: action.matchContext, fields };
  }
  return { decision: 'conflict', reason: 'Les données du serveur ont changé depuis la copie locale. Aucun score n’a été remplacé.' };
}

export function compareTatamiOfflineAction(
  serverSession: Partial<TatamiOfflineSession>,
  action: TatamiOfflineAction,
): TatamiOfflineDecision {
  return planTatamiOfflineReplay(serverSession, action).decision;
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

/** A conditional update may affect zero rows when another operator has already
 * applied the same score. Only a fresh successful read of the identical
 * competition/session/match/round with EVERY requested value confirms it.
 * Never issue a second conditional or unconditional write from this result. */
export function resolveTatamiReplayAfterConditionalMiss(
  latest: Partial<TatamiOfflineSession> | null | undefined,
  readSucceeded: boolean,
  action: TatamiOfflineAction,
): 'already_applied' | 'conflict' {
  return readSucceeded && latest && planTatamiOfflineReplay(latest, action).decision === 'already_applied'
    ? 'already_applied' : 'conflict';
}
