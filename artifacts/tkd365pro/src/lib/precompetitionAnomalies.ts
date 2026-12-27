/** Personal pre-competition triage. Server checks remain the source of truth. */
export const CHECK_CATALOG = {
  payments: { title: 'Paiements des inscriptions publiques', href: '/staff-competition-payment-review', action: 'Examiner les paiements en attente dans le module de validation.' },
  brackets: { title: 'Publication des tirages', href: '/staff-bracket-generator', action: 'Vérifier les sessions et publier les tirages conformes.' },
  tatami: { title: 'Planification des tatamis', href: '/tatami-scheduling', action: 'Planifier les matchs et attribuer un tatami à chaque créneau.' },
  referees: { title: 'Couverture arbitrale', href: '/arbiter-tatami-assignment', action: 'Vérifier la disponibilité des arbitres sur les tatamis utilisés.' },
  weighIn: { title: 'Pesées Kyorugi', href: '/unified-checkin', action: 'Vérifier les pesées des inscriptions Kyorugi approuvées.' },
  medical: { title: 'Certificats médicaux', href: '/staff-registration-review', action: 'Examiner les pièces et la conformité des inscriptions approuvées.' },
} as const;

export type PrecompetitionCheckId = keyof typeof CHECK_CATALOG;
export const PRECOMPETITION_CHECK_IDS = Object.keys(CHECK_CATALOG) as PrecompetitionCheckId[];
export type CheckObservation = {
  id: PrecompetitionCheckId;
  status: 'idle' | 'loading' | 'ok' | 'warning' | 'error';
  source?: 'verified' | 'unavailable';
  detail: string;
};
export type AnomalyState = 'blocking' | 'warning' | 'unavailable' | 'cleared';
export type AnomalyFilter = 'all' | 'mine' | 'blocking' | 'warning' | 'unavailable';
export type AnomalySort = 'priority' | 'oldest-change' | 'oldest-open';
export type ValidationScope = { ownerId: string; competitionId: string };
export type ValidationObservation = ValidationScope & { checkedAt: string; checks: CheckObservation[] };

export interface AnomalyRecord {
  id: PrecompetitionCheckId;
  state: AnomalyState;
  openedAt: string;
  lastObservedAt: string;
  lastChangedAt: string;
  followed: boolean;
}
export interface AnomalyBook extends ValidationScope {
  version: 1;
  checkedAt: string | null;
  records: AnomalyRecord[];
}

const STATES: readonly string[] = ['blocking', 'warning', 'unavailable', 'cleared'];
const PREFIX = 'tkd365-precompetition-anomalies-v1:';

export const anomalyBookKey = (scope: ValidationScope) =>
  `${PREFIX}${encodeURIComponent(scope.ownerId)}:${encodeURIComponent(scope.competitionId)}`;

export function sameValidationScope(a: ValidationScope | null, b: ValidationScope | null): boolean {
  return Boolean(a && b && a.ownerId && a.competitionId && a.ownerId === b.ownerId && a.competitionId === b.competitionId);
}

function dateMs(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

export function emptyAnomalyBook(scope: ValidationScope): AnomalyBook {
  return { ownerId: scope.ownerId, competitionId: scope.competitionId, version: 1, checkedAt: null, records: [] };
}

export function classifyCheck(check: CheckObservation): AnomalyState | null {
  if (check.status === 'idle' || check.status === 'loading') return null;
  if (check.source !== 'verified') return 'unavailable';
  if (check.status === 'ok') return 'cleared';
  if (check.status === 'warning') return 'warning';
  return 'blocking';
}

/** Refuse incomplete or duplicate check sets; a missing result can never clear a dossier. */
export function completeObservation(checks: readonly CheckObservation[]): boolean {
  return checks.length === PRECOMPETITION_CHECK_IDS.length
    && PRECOMPETITION_CHECK_IDS.every(id => checks.filter(check => check.id === id).length === 1)
    && checks.every(check => classifyCheck(check) !== null);
}

export function precompetitionDecision(checks: readonly CheckObservation[]): 'go' | 'no-go' | null {
  if (!completeObservation(checks)) return null;
  return checks.some(check => ['blocking', 'unavailable'].includes(classifyCheck(check)!)) ? 'no-go' : 'go';
}

/** Exact-count reads which failed, or were truncated, cannot be interpreted as empty. */
export function completeCount(count: number | null | undefined): count is number {
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0;
}
export function completeRows<T>(rows: T[] | null | undefined, count: number | null | undefined): rows is T[] {
  return Array.isArray(rows) && completeCount(count) && rows.length === count;
}

export function reconcileAnomalyBook(book: AnomalyBook, observation: ValidationObservation): AnomalyBook {
  if (!sameValidationScope(book, observation) || !completeObservation(observation.checks)
      || !Number.isFinite(dateMs(observation.checkedAt))) {
    throw new Error('Observation incomplète ou associée à un autre compte ou une autre compétition.');
  }
  // An old tab must not replace a more recent scan.
  if (book.checkedAt && dateMs(observation.checkedAt) <= dateMs(book.checkedAt)) return book;
  const previous = new Map(book.records.map(record => [record.id, record]));
  const records: AnomalyRecord[] = [];
  for (const check of observation.checks) {
    const state = classifyCheck(check)!;
    const old = previous.get(check.id);
    if (!old && state === 'cleared') continue;
    const reopening = old?.state === 'cleared' && state !== 'cleared';
    records.push({
      id: check.id,
      state,
      openedAt: !old || reopening ? observation.checkedAt : old.openedAt,
      lastObservedAt: observation.checkedAt,
      lastChangedAt: !old || old.state !== state ? observation.checkedAt : old.lastChangedAt,
      followed: state !== 'cleared' && !reopening && Boolean(old?.followed),
    });
  }
  return { ...book, records, checkedAt: observation.checkedAt };
}

export function setFollowed(book: AnomalyBook, id: PrecompetitionCheckId, followed: boolean): AnomalyBook {
  return { ...book, records: book.records.map(record =>
    record.id === id && record.state !== 'cleared' ? { ...record, followed } : record,
  ) };
}

export function activeAnomalies(book: AnomalyBook): AnomalyRecord[] {
  return book.records.filter(record => record.state !== 'cleared');
}

const PRIORITY: Record<AnomalyState, number> = { unavailable: 0, blocking: 1, warning: 2, cleared: 3 };
export function filterAnomalies(book: AnomalyBook, filter: AnomalyFilter, sort: AnomalySort): AnomalyRecord[] {
  return activeAnomalies(book).filter(record => filter === 'all'
    || (filter === 'mine' ? record.followed : record.state === filter))
    .sort((a, b) => {
      if (sort === 'oldest-change') return dateMs(a.lastChangedAt) - dateMs(b.lastChangedAt) || PRIORITY[a.state] - PRIORITY[b.state] || a.id.localeCompare(b.id);
      if (sort === 'oldest-open') return dateMs(a.openedAt) - dateMs(b.openedAt) || PRIORITY[a.state] - PRIORITY[b.state] || a.id.localeCompare(b.id);
      return PRIORITY[a.state] - PRIORITY[b.state] || dateMs(a.openedAt) - dateMs(b.openedAt) || a.id.localeCompare(b.id);
    });
}

/** Storage contains only check identifiers, statuses, timestamps and personal follow flags. */
export function parseAnomalyBook(raw: string | null, scope: ValidationScope): AnomalyBook {
  if (!scope.ownerId || !scope.competitionId) throw new Error('Aucun compte ou compétition active.');
  if (raw === null) return emptyAnomalyBook(scope);
  const value = JSON.parse(raw) as AnomalyBook;
  if (!value || value.version !== 1 || !sameValidationScope(value, scope)
      || !Array.isArray(value.records) || !Number.isFinite(dateMs(value.checkedAt))
      || value.records.length > PRECOMPETITION_CHECK_IDS.length) throw new Error('Suivi local invalide.');
  const seen = new Set<string>();
  for (const record of value.records) {
    if (!record || typeof record !== 'object' || !PRECOMPETITION_CHECK_IDS.includes(record.id)
      || seen.has(record.id) || !STATES.includes(record.state) || typeof record.followed !== 'boolean'
      || ![record.openedAt, record.lastObservedAt, record.lastChangedAt].every(date => Number.isFinite(dateMs(date)))
      || dateMs(record.openedAt) > dateMs(record.lastChangedAt)
      || dateMs(record.lastChangedAt) > dateMs(record.lastObservedAt)
      || record.lastObservedAt !== value.checkedAt
      || (record.state === 'cleared' && record.followed)) throw new Error('Suivi local invalide.');
    seen.add(record.id);
  }
  return {
    ...emptyAnomalyBook(scope),
    checkedAt: value.checkedAt,
    records: value.records.map(({ id, state, openedAt, lastObservedAt, lastChangedAt, followed }) =>
      ({ id, state, openedAt, lastObservedAt, lastChangedAt, followed })),
  };
}

export function readAnomalyBook(scope: ValidationScope): AnomalyBook {
  if (!scope.ownerId || !scope.competitionId) throw new Error('Aucun compte ou compétition active.');
  try {
    return parseAnomalyBook(window.localStorage.getItem(anomalyBookKey(scope)), scope);
  } catch {
    throw new Error('Le suivi local est inaccessible ou illisible; il est conservé sur cet appareil.');
  }
}

export function recordAnomalyObservation(observation: ValidationObservation): AnomalyBook {
  const book = readAnomalyBook(observation);
  const updated = reconcileAnomalyBook(book, observation);
  if (updated !== book) {
    try { window.localStorage.setItem(anomalyBookKey(observation), JSON.stringify(updated)); }
    catch { throw new Error('Le suivi local n’a pas pu être enregistré. Les résultats de la vérification restent visibles.'); }
  }
  return updated;
}

export function persistFollowed(scope: ValidationScope, id: PrecompetitionCheckId, followed: boolean): AnomalyBook {
  const book = readAnomalyBook(scope);
  if (!book.records.some(record => record.id === id && record.state !== 'cleared')) return book;
  const updated = setFollowed(book, id, followed);
  try { window.localStorage.setItem(anomalyBookKey(scope), JSON.stringify(updated)); }
  catch { throw new Error('La modification du suivi personnel n’a pas pu être enregistrée.'); }
  return updated;
}
