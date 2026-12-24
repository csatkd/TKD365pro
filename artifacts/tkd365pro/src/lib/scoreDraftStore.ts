export type ScoreDraftDiscipline = 'kyorugi' | 'poomsae' | 'casse';

export interface ScoreDraftScope {
  userId: string;
  competitionId: string;
  slotId: string;
  discipline: ScoreDraftDiscipline;
  tatamiNumber: number | null;
  tatamiLabel?: string | null;
  judgeNumber?: number | null;
  categoryName: string;
  roundName: string;
  matchId: string;
}

export interface StoredScoreDraft<T = unknown> extends ScoreDraftScope {
  version: 1;
  savedAt: string;
  value: T;
}

const PREFIX = 'tkd365-unsent-score-draft-v1:';
const draftListeners = new Map<string, Set<() => void>>();

const encode = (value: string) => encodeURIComponent(value);
const accountPrefix = (userId: string) => `${PREFIX}${encode(userId)}:`;
const keyFor = (scope: ScoreDraftScope) =>
  `${accountPrefix(scope.userId)}${encode(scope.competitionId)}:${encode(scope.slotId)}:${scope.discipline}`;

function storage(): Storage {
  if (typeof window === 'undefined') throw new Error('Le stockage local des brouillons est indisponible.');
  try {
    return window.localStorage;
  } catch {
    throw new Error('Le stockage local des brouillons est inaccessible.');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function validateDraft(value: unknown, userId: string): StoredScoreDraft {
  if (
    !isRecord(value)
    || value.version !== 1
    || value.userId !== userId
    || typeof value.competitionId !== 'string'
    || typeof value.slotId !== 'string'
    || !['kyorugi', 'poomsae', 'casse'].includes(String(value.discipline))
    || !(value.tatamiNumber === null || Number.isFinite(value.tatamiNumber))
    || !(value.tatamiLabel === undefined || value.tatamiLabel === null || typeof value.tatamiLabel === 'string')
    || !(value.judgeNumber === undefined || value.judgeNumber === null || Number.isFinite(value.judgeNumber))
    || typeof value.categoryName !== 'string'
    || typeof value.roundName !== 'string'
    || typeof value.matchId !== 'string'
    || typeof value.savedAt !== 'string'
    || !Number.isFinite(Date.parse(value.savedAt))
    || !isRecord(value.value) && !Array.isArray(value.value)
  ) {
    throw new Error('Un brouillon de score est illisible; il a été conservé sans modification.');
  }
  return value as unknown as StoredScoreDraft;
}

function matchesScope(draft: StoredScoreDraft, scope: ScoreDraftScope): boolean {
  return draft.userId === scope.userId
    && draft.competitionId === scope.competitionId
    && draft.slotId === scope.slotId
    && draft.discipline === scope.discipline;
}

function notifyDraftChange(userId: string): void {
  draftListeners.get(userId)?.forEach((listener) => listener());
}

export function readScoreDraft<T>(scope: ScoreDraftScope): StoredScoreDraft<T> | null {
  let raw: string | null;
  try {
    raw = storage().getItem(keyFor(scope));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Le stockage local')) throw error;
    throw new Error('Impossible de lire le brouillon local.');
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Le brouillon de score est illisible; il a été conservé sans modification.');
  }
  const draft = validateDraft(parsed, scope.userId);
  if (!matchesScope(draft, scope)) {
    throw new Error('Le brouillon ne correspond pas à ce compte, cette compétition et ce créneau.');
  }
  return draft as StoredScoreDraft<T>;
}

export function saveScoreDraft<T>(scope: ScoreDraftScope, value: T): StoredScoreDraft<T> {
  const localStorage = storage();
  const key = keyFor(scope);
  let existing: string | null;
  try {
    existing = localStorage.getItem(key);
  } catch {
    throw new Error('Impossible de vérifier le brouillon déjà conservé.');
  }
  if (existing) readScoreDraft(scope);
  const draft: StoredScoreDraft<T> = {
    ...scope,
    version: 1,
    savedAt: new Date().toISOString(),
    value,
  };
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    throw new Error('Le navigateur n’a pas pu enregistrer le brouillon sur cet appareil.');
  }
  notifyDraftChange(scope.userId);
  return draft;
}

export function deleteScoreDraft(scope: ScoreDraftScope): void {
  try {
    storage().removeItem(keyFor(scope));
  } catch {
    throw new Error('Le brouillon local n’a pas pu être supprimé.');
  }
  notifyDraftChange(scope.userId);
}

export function listScoreDrafts(userId: string): {
  drafts: StoredScoreDraft[];
  unreadableCount: number;
} {
  if (!userId) return { drafts: [], unreadableCount: 0 };
  const localStorage = storage();
  const prefix = accountPrefix(userId);
  const drafts: StoredScoreDraft[] = [];
  let unreadableCount = 0;
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      drafts.push(validateDraft(JSON.parse(raw), userId));
    } catch {
      unreadableCount += 1;
    }
  }
  drafts.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return { drafts, unreadableCount };
}

export function subscribeToScoreDrafts(userId: string, listener: () => void): () => void {
  const listeners = draftListeners.get(userId) ?? new Set<() => void>();
  listeners.add(listener);
  draftListeners.set(userId, listeners);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) draftListeners.delete(userId);
  };
}
