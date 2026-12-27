import { commandTime, sameCommandScope, validTatamiNumber, type CommandScope, type CommandSnapshot } from './competitionCommandCenter';
import { competitionIntegrityVerdict, sameIntegrityScope, type LocalIntegrityState } from './competitionReleaseIntegrity';
import { readManualPssAttempt } from './manualPssJournal';

// Operational thresholds, not federation rules or equipment heartbeat SLAs.
export const SNAPSHOT_MAX_AGE_MS = 90_000;
export const RUNNING_SESSION_MAX_AGE_MS = 120_000;
export const LOCAL_CHECK_MAX_AGE_MS = 15_000;
export type JournalReading = {
  scope: CommandScope;
  checkedAt: number;
  status: 'clear' | 'pending' | 'other-pending' | 'unavailable';
  tatamiNumber?: number;
};
export function inspectSupervisionJournal(storage: Storage, scope: CommandScope, checkedAt: number): JournalReading {
  const base = { scope, checkedAt };
  try {
    const attempt = readManualPssAttempt(storage, scope.ownerId);
    if (!attempt || attempt.state !== 'pending') return { ...base, status: 'clear' };
    if (attempt.payload.competition_id !== scope.competitionId) return { ...base, status: 'other-pending' };
    return { ...base, status: 'pending', tatamiNumber: attempt.payload.tatami_number };
  } catch { return { ...base, status: 'unavailable' }; }
}

export type TechnicalSignal = {
  id: string; severity: 'critical' | 'warning'; title: string; detail: string; href: string;
};
type ReadingState = 'checking' | 'offline' | 'stale' | 'partial' | 'fresh';
const age = (now: number, at: number) => Number.isFinite(now) && Number.isFinite(at) && now >= at ? now - at : Infinity;

export function buildCompetitionSupervision(input: {
  scope: CommandScope; snapshot: CommandSnapshot | null; local: LocalIntegrityState | null;
  journal: JournalReading | null; online: boolean; realtime: boolean; readWarning?: string; now: number;
}) {
  const { scope, online, realtime, readWarning, now } = input;
  const snapshot = sameCommandScope(input.snapshot, scope) ? input.snapshot : null;
  const local = sameIntegrityScope(input.local, scope) && input.local && age(now, input.local.checkedAt) <= LOCAL_CHECK_MAX_AGE_MS
    ? input.local : null;
  const journal = input.journal && sameCommandScope(input.journal.scope, scope) && age(now, input.journal.checkedAt) <= LOCAL_CHECK_MAX_AGE_MS
    ? input.journal : null;
  const snapshotAge = snapshot ? age(now, commandTime(snapshot.observedAt)) : Infinity;
  const reading: ReadingState = !online ? 'offline' : !snapshot ? 'checking'
    : readWarning || snapshotAge > SNAPSHOT_MAX_AGE_MS ? 'stale'
    : !snapshot.sessions.ok || !snapshot.slots.ok
      || snapshot.sessions.data.some(row => row.competition_id !== scope.competitionId || !validTatamiNumber(row.tatami_number))
      || snapshot.slots.data.some(row => row.competition_id !== scope.competitionId) ? 'partial' : 'fresh';
  const signals: TechnicalSignal[] = [];
  const add = (id: string, severity: TechnicalSignal['severity'], title: string, detail: string, href: string) =>
    signals.push({ id, severity, title, detail, href });
  if (reading !== 'fresh') add('read-' + reading, 'warning', 'Relevé technique non confirmé',
    'Actualisez le relevé après rétablissement du réseau. Les rapprochements de sessions et créneaux sont suspendus.', '/competition-command-center');
  // The browser channel is not a hardware health check.
  const transport = !online ? 'offline' : realtime ? 'realtime' : 'polling';
  if (!online) add('network-offline', 'warning', 'Navigateur hors ligne', 'Préserver les files locales ; ne pas relancer un score incertain.', '/offline');

  const verdict = competitionIntegrityVerdict(scope, local, snapshot?.readStartedAt);
  if (verdict !== 'ready') add('local-' + verdict, verdict === 'open' || verdict === 'unavailable' ? 'critical' : 'warning',
    'Synchronisation locale à vérifier', 'Consulter les actions en attente, erreurs ou conflits dans le centre hors ligne.', '/offline');
  if (!journal || journal.status === 'unavailable') add('journal-unavailable', 'warning', 'Journal PSS non vérifiable',
    'Vérifier le stockage du compte dans l’interface PSS avant toute nouvelle saisie manuelle.', '/pss-interface');
  else if (journal.status === 'pending' || journal.status === 'other-pending') add('journal-pending', 'critical',
    journal.status === 'pending' ? 'Envoi PSS manuel à vérifier — Tatami ' + journal.tatamiNumber : 'Envoi PSS manuel non résolu sur ce compte',
    'Le journal bloque la prochaine saisie manuelle. Comparer le score serveur dans la compétition concernée ; ne pas renvoyer automatiquement.', '/pss-interface');

  // Use only current scoped sources, not historic rows. No cross-source
  // assertion of an official conflict: the reads are not transactional.
  const sessions = reading === 'fresh' && snapshot?.sessions.ok ? snapshot.sessions.data : null;
  const slots = reading === 'fresh' && snapshot?.slots.ok ? snapshot.slots.data : null;
  const rows: { number: number; state: string; observation: 'recent' | 'old-running' | 'unknown' | 'old'; ageSeconds: number | null }[] = [];
  if (sessions && slots) {
    const grouped = new Map<number, typeof sessions>();
    for (const s of sessions) {
      if (!validTatamiNumber(s.tatami_number) || s.competition_id !== scope.competitionId) continue;
      const group = grouped.get(s.tatami_number) ?? [];
      group.push(s);
      grouped.set(s.tatami_number, group);
    }
    const active = new Map<number, typeof slots>();
    for (const slot of slots) {
      if (slot.competition_id !== scope.competitionId || !validTatamiNumber(slot.tatami_number) || slot.slot_status !== 'in_progress') continue;
      const group = active.get(slot.tatami_number) ?? [];
      group.push(slot);
      active.set(slot.tatami_number, group);
    }
    for (const [num, group] of grouped) {
      if (group.length !== 1) {
        rows.push({ number: num, state: 'multiple', observation: 'unknown', ageSeconds: null });
        add('multiple-' + num, 'critical', 'Tatami ' + num + ' : sessions multiples', 'Identifier la session officielle avant de reprendre.', '/live-tatami-dashboard');
        continue;
      }
      const s = group[0];
      const elapsed = age(now, commandTime(s.updated_at));
      const running = s.tatami_status === 'active' && s.is_running;
      const observation = !Number.isFinite(elapsed) ? 'unknown' : elapsed <= RUNNING_SESSION_MAX_AGE_MS ? 'recent' : running ? 'old-running' : 'old';
      rows.push({ number: num, state: s.tatami_status, observation, ageSeconds: Number.isFinite(elapsed) ? Math.floor(elapsed / 1000) : null });
      if (observation === 'old-running' || (running && observation === 'unknown')) add('clock-' + num, 'warning',
        'Tatami ' + num + ' : état de chronomètre à vérifier',
        'Session déclarée en marche, mais dernière modification ancienne ou illisible. Vérifier le terrain ; aucune panne matérielle n’est déduite.', '/live-tatami-dashboard');
      const matches = active.get(num) ?? [];
      if (s.tatami_status === 'active' && matches.length === 1 && typeof matches[0].match_id === 'string' && matches[0].match_id.trim()
        && typeof s.current_match_id === 'string' && s.current_match_id.trim() && matches[0].match_id !== s.current_match_id && matches[0].id !== s.current_match_id) add('match-' + num, 'warning',
        'Tatami ' + num + ' : références du match divergentes',
        'Session et créneau en cours indiquent des matchs différents dans le relevé. Relire les modules officiels (lectures non simultanées).', '/live-tatami-dashboard');
    }
    rows.sort((a, b) => a.number - b.number);
  }
  signals.sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical') || a.id.localeCompare(b.id));
  return { reading, transport, verdict, journal: journal?.status ?? ('checking' as const), rows, signals,
    queueCounts: local && local.status !== 'unavailable' ? local.counts : null,
    snapshotAgeSeconds: Number.isFinite(snapshotAge) ? Math.floor(snapshotAge / 1000) : null };
}

export type SupervisionHistoryEntry = { at: number; kind: 'observation' | 'operator'; label: string };
export function appendSupervisionHistory(entries: SupervisionHistoryEntry[], event: SupervisionHistoryEntry): SupervisionHistoryEntry[] {
  // Suppress only identical successive observations; explicit operator notes
  // remain distinct. No scores, identities or persistent storage in this log.
  const previous = entries.find(entry => entry.kind === 'observation');
  if (event.kind === 'observation' && previous?.label === event.label) return entries;
  return [event, ...entries].slice(0, 30);
}
