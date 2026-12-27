import {
  commandProgress, commandTime, validTatamiNumber, commandCallVerified,
  type CommandSnapshot, type CommandSession, type CommandSlot,
} from './competitionCommandCenter';

export const ASSISTANT_MAX_AGE_MS = 90_000;
export const BUFFER_OPTIONS = [0, 2, 5, 10] as const;
export type BufferMinutes = typeof BUFFER_OPTIONS[number];
export type Forecast = {
  slotId: string;
  tatamiNumber: number;
  redAthlete: string;
  blueAthlete: string;
  category: string;
  scheduledAt: number;
  estimatedAt: number;
  estimatedEnd: number;
  baselineAt: number;
  delayMinutes: number;
  called: boolean;
};
export type AssistantTatami = {
  tatamiNumber: number;
  pending: number;
  active: number;
  plannedMinutes: number | null;
  overlaps: number;
  reason: string | null;
  projectedFinish: number | null;
  baselineFinish: number | null;
  freeForReview: boolean;
  forecasts: Forecast[];
};
export type AssistantResult = {
  observedAt: string;
  buffer: BufferMinutes;
  progress: ReturnType<typeof commandProgress> | null;
  tatamis: AssistantTatami[];
  forecasts: Forecast[];
  unassigned: number;
  missingDuration: number;
  missingTime: number;
  overlaps: number;
  blockedTatamis: number;
  projectedFinish: number | null;
  baselineFinish: number | null;
  loadReview: { busyTatami: number; lightTatami: number; pendingGap: number } | null;
  status: 'unavailable' | 'partial' | 'forecast' | 'no_remaining';
  reasons: string[];
};

export function assistantSnapshotFresh(observedAt: string, now: number, online: boolean) {
  const age = now - commandTime(observedAt);
  return online && Number.isFinite(age) && age >= 0 && age <= ASSISTANT_MAX_AGE_MS;
}

export function assistantDuration(value: unknown): number | null {
  // No invented default: a duration is usable only when explicitly recorded.
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1440
    ? value : null;
}

function called(slot: CommandSlot): boolean {
  return typeof slot.called_at === 'string' && !!slot.called_at.trim();
}
function identityMatches(session: CommandSession, slot: CommandSlot) {
  return !!session.current_match_id
    && (session.current_match_id === slot.id || session.current_match_id === slot.match_id);
}
function orderPending(a: CommandSlot, b: CommandSlot) {
  return Number(called(b)) - Number(called(a))
    || commandTime(a.scheduled_time) - commandTime(b.scheduled_time)
    || a.id.localeCompare(b.id);
}

function projection(pending: CommandSlot[], active: CommandSlot | undefined, at: number, buffer: BufferMinutes) {
  const gap = buffer * 60000;
  // The timer is a round timer, not the remaining duration of the match.
  // For a started match reserve its entire recorded slot duration from the
  // observation instant: a transparent planning assumption, not a guarantee.
  let finish: number | null = active ? at + assistantDuration(active.duration_minutes)! * 60000 : null;
  let cursor = finish === null ? at : finish + gap;
  const entries = pending.map(slot => {
    const start = Math.max(cursor, commandTime(slot.scheduled_time));
    const end = start + assistantDuration(slot.duration_minutes)! * 60000;
    cursor = end + gap;
    finish = end;
    return { start, end };
  });
  return { entries, finish };
}

function overlapCount(entries: CommandSlot[]) {
  // Count later intervals overlapping a previous planned open interval.
  const valid = entries.filter(s => Number.isFinite(commandTime(s.scheduled_time)) && assistantDuration(s.duration_minutes) !== null)
    .sort((a, b) => commandTime(a.scheduled_time) - commandTime(b.scheduled_time) || a.id.localeCompare(b.id));
  let latestEnd = -Infinity;
  let overlaps = 0;
  for (const slot of valid) {
    const start = commandTime(slot.scheduled_time);
    if (start < latestEnd) overlaps++;
    latestEnd = Math.max(latestEnd, start + assistantDuration(slot.duration_minutes)! * 60000);
  }
  return overlaps;
}

export function buildCompetitionAssistant(snapshot: CommandSnapshot, selectedBuffer: number): AssistantResult {
  const buffer: BufferMinutes = BUFFER_OPTIONS.includes(selectedBuffer as BufferMinutes) ? selectedBuffer as BufferMinutes : 0;
  const result: AssistantResult = {
    observedAt: snapshot.observedAt, buffer, progress: null, tatamis: [], forecasts: [],
    unassigned: 0, missingDuration: 0, missingTime: 0, overlaps: 0, blockedTatamis: 0,
    projectedFinish: null, baselineFinish: null, loadReview: null, status: 'unavailable', reasons: [],
  };
  const at = commandTime(snapshot.observedAt);
  if (!snapshot.slots.ok || !Number.isFinite(at)) {
    result.reasons.push('Créneaux ou heure du relevé non vérifiables.');
    return result;
  }

  const allSlots = snapshot.slots.data;
  const openSlots = allSlots.filter(slot => slot.slot_status === 'scheduled' || slot.slot_status === 'in_progress');
  result.progress = commandProgress(allSlots, snapshot.categories.ok ? snapshot.categories.data : null);
  result.unassigned = openSlots.filter(slot => !validTatamiNumber(slot.tatami_number)).length;
  result.missingDuration = openSlots.filter(slot => assistantDuration(slot.duration_minutes) === null).length;
  result.missingTime = openSlots.filter(slot => !Number.isFinite(commandTime(slot.scheduled_time))).length;
  if (result.unassigned) result.reasons.push(result.unassigned + ' créneau(x) ouvert(s) sans tatami valide.');
  if (result.missingDuration) result.reasons.push(result.missingDuration + ' créneau(x) ouvert(s) sans durée exploitable.');
  if (result.missingTime) result.reasons.push(result.missingTime + ' créneau(x) ouvert(s) sans horaire exploitable.');

  // Ignore completed/cancelled slots for projections; keep completed identities
  // to distinguish a harmless retained match ID from an unexplained session.
  const byTatami = new Map<number, CommandSlot[]>();
  for (const slot of allSlots) {
    if (!validTatamiNumber(slot.tatami_number)) continue;
    const rows = byTatami.get(slot.tatami_number) ?? [];
    rows.push(slot);
    byTatami.set(slot.tatami_number, rows);
  }
  const sessionGroups = new Map<number, CommandSession[]>();
  if (snapshot.sessions.ok) for (const session of snapshot.sessions.data) {
    const records = sessionGroups.get(session.tatami_number) ?? [];
    records.push(session);
    sessionGroups.set(session.tatami_number, records);
  }
  if (!snapshot.sessions.ok) result.reasons.push('Sessions tatamis non vérifiables.');
  const numbers = [...new Set([...byTatami.keys(), ...sessionGroups.keys()])].sort((a,b) => a-b);
  for (const tatamiNumber of numbers) {
    const rows = byTatami.get(tatamiNumber) ?? [];
    const active = rows.filter(s => s.slot_status === 'in_progress');
    const pending = rows.filter(s => s.slot_status === 'scheduled');
    const open = [...active, ...pending];
    const sessionRows = sessionGroups.get(tatamiNumber) ?? [];
    const session = sessionRows[0];
    const durations = open.map(s => assistantDuration(s.duration_minutes));
    const tatami: AssistantTatami = {
      tatamiNumber, pending: pending.length, active: active.length,
      plannedMinutes: durations.some(v => v === null) ? null : durations.reduce<number>((sum, n) => sum + (n ?? 0), 0),
      overlaps: overlapCount(open), reason: null, projectedFinish: null, baselineFinish: null, freeForReview: false, forecasts: [],
    };

    // Closed/paused tatamis with no remaining slots are not potential capacity;
    // no projection is necessary and no false alert should be generated.
    const sessionAvailable = sessionRows.length === 1 && (session.tatami_status === 'idle' || session.tatami_status === 'active');
    if (!snapshot.sessions.ok) tatami.reason = 'Source des sessions indisponible.';
    else if (sessionRows.length > 1) tatami.reason = 'Plusieurs sessions pour ce tatami.';
    else if (open.length && !sessionAvailable) tatami.reason = 'Session absente, en pause ou fermée.';
    else if (active.length > 1 || pending.filter(called).length > 1 || (active.length > 0 && pending.some(called))) tatami.reason = 'Conflit dans la file officielle.';
    else if (pending.some(s => !commandCallVerified(s))) tatami.reason = 'État des appels non vérifiable.';
    else if (durations.some(v => v === null) || open.some(s => !Number.isFinite(commandTime(s.scheduled_time)))) tatami.reason = 'Horaire ou durée manquant(e) dans la file.';
    else if (active.length && (!session || session.tatami_status !== 'active' || !identityMatches(session, active[0]))) tatami.reason = 'Identité du match en cours non concordante.';
    else if (session && !active.length && (session.is_running
      || (session.current_match_id && !rows.some(s => s.slot_status === 'completed' && identityMatches(session, s))))) {
      tatami.reason = 'État de session non concordant avec les créneaux.';
    }

    if (!tatami.reason) {
      tatami.freeForReview = sessionAvailable && !session.is_running && !active.length && !pending.some(called);
      if (open.length) {
        const ordered = [...pending].sort(orderPending);
        const baseline = projection(ordered, active[0], at, 0);
        const scenario = projection(ordered, active[0], at, buffer);
        tatami.projectedFinish = scenario.finish;
        tatami.baselineFinish = baseline.finish;
        tatami.forecasts = ordered.map((slot, i) => ({
          slotId: slot.id, tatamiNumber,
          redAthlete: String(slot.red_athlete ?? ''), blueAthlete: String(slot.blue_athlete ?? ''),
          category: String(slot.category_name ?? ''), scheduledAt: commandTime(slot.scheduled_time),
          estimatedAt: scenario.entries[i].start, estimatedEnd: scenario.entries[i].end,
          baselineAt: baseline.entries[i].start,
          delayMinutes: Math.ceil((scenario.entries[i].start - commandTime(slot.scheduled_time)) / 60000),
          called: called(slot),
        }));
      }
    }
    // Keep sessions and remaining tatamis in the analysis; do not list archived-only
    // numbers which have no live session.
    if (open.length || sessionRows.length) result.tatamis.push(tatami);
    result.forecasts.push(...tatami.forecasts);
    result.overlaps += tatami.overlaps;
  }

  result.forecasts.sort((a, b) => a.estimatedAt - b.estimatedAt || a.tatamiNumber - b.tatamiNumber || a.slotId.localeCompare(b.slotId));
  result.blockedTatamis = result.tatamis.filter(t => t.reason !== null).length;
  if (result.blockedTatamis) result.reasons.push(result.blockedTatamis + ' tatami(s) nécessitent une vérification avant projection.');
  // An overall finish is meaningful only if every open slot is accounted for,
  // and all session readings are usable. Partial forecasts remain explicitly local.
  const complete = snapshot.sessions.ok && result.unassigned === 0 && result.blockedTatamis === 0
    && result.forecasts.length === openSlots.filter(s => s.slot_status === 'scheduled').length;
  if (!complete) result.status = 'partial';
  else if (!openSlots.length) result.status = 'no_remaining';
  else {
    result.status = 'forecast';
    const finishes = result.tatamis.flatMap(t => t.projectedFinish === null ? [] : [t.projectedFinish]);
    const baselines = result.tatamis.flatMap(t => t.baselineFinish === null ? [] : [t.baselineFinish]);
    result.projectedFinish = finishes.length ? Math.max(...finishes) : null;
    result.baselineFinish = baselines.length ? Math.max(...baselines) : null;
  }

  // Load review is not a transfer recommendation; discipline, referee, bracket
  // dependencies and athlete availability are not established by the slot table.
  if (complete) {
    const usable = result.tatamis.filter(t => !t.reason && (t.pending > 0 || t.freeForReview));
    const busy = [...usable].sort((a,b) => b.pending - a.pending || a.tatamiNumber - b.tatamiNumber)[0];
    const light = [...usable].filter(t => t.freeForReview && t.tatamiNumber !== busy?.tatamiNumber)
      .sort((a,b) => a.pending - b.pending || a.tatamiNumber - b.tatamiNumber)[0];
    if (busy && light && busy.pending - light.pending >= 3) {
      result.loadReview = { busyTatami: busy.tatamiNumber, lightTatami: light.tatamiNumber, pendingGap: busy.pending - light.pending };
    }
  }
  return result;
}

export type AssistantScenario = {
  buffer: BufferMinutes;
  projectedFinish: number;
  shiftMinutes: number;
  delayedAtLeast10: number;
};

/** Compare operational scenarios from the very same verified snapshot.
 * Do not show overall projections when any tatami or open slot is unverified.
 * Intervals are planning assumptions, not regulatory rest periods. */
export function compareAssistantScenarios(snapshot: CommandSnapshot): AssistantScenario[] | null {
  const baseline = buildCompetitionAssistant(snapshot, 0);
  if (baseline.status !== 'forecast' || baseline.projectedFinish === null) return null;
  const scenarios: AssistantScenario[] = [];
  for (const buffer of BUFFER_OPTIONS) {
    const model = buffer === 0 ? baseline : buildCompetitionAssistant(snapshot, buffer);
    if (model.status !== 'forecast' || model.projectedFinish === null
      || model.forecasts.length !== baseline.forecasts.length) return null;
    scenarios.push({
      buffer, projectedFinish: model.projectedFinish,
      shiftMinutes: Math.ceil((model.projectedFinish - baseline.projectedFinish) / 60000),
      delayedAtLeast10: model.forecasts.filter(p => p.estimatedAt - p.scheduledAt >= 10 * 60000).length,
    });
  }
  return scenarios;
}

export function assistantDateTime(timestamp: number | null) {
  if (timestamp === null || !Number.isFinite(timestamp)) return '—';
  return new Intl.DateTimeFormat('fr-CI', {
    timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date(timestamp));
}

/** Aggregate text only: never include athlete names, scores or sensitive incident details. */
export function assistantBrief(result: AssistantResult, competitionName: string, kind: 'report' | 'coordination'): string {
  const progress = result.progress?.total;
  if (!progress) return 'Relevé indisponible : aucun bilan exploitable.';
  const title = kind === 'report' ? 'TKD365 Pro — Bilan opérationnel indicatif' : 'TKD365 Pro — Information de coordination (brouillon à valider)';
  const parts = [
    title,
    'Compétition : ' + competitionName.replace(/[\r\n\t]/g, ' ').trim(),
    'Relevé : ' + assistantDateTime(commandTime(result.observedAt)) + ' (Abidjan)',
    'Créneaux visibles : ' + progress.completed + ' terminés, ' + progress.inProgress + ' en cours, ' + progress.pending + ' planifiés, ' + progress.cancelled + ' annulés.',
    'Scénario : ' + result.buffer + ' min entre créneaux ; durée restante d’un match en cours estimée par sa durée planifiée entière.',
    'Estimations disponibles : ' + result.forecasts.length + ' / ' + progress.pending + ' créneaux planifiés.',
    'Fin projetée des créneaux restants : ' + (result.status === 'forecast' && result.projectedFinish !== null ? assistantDateTime(result.projectedFinish) : result.status === 'no_remaining' ? 'aucun créneau ouvert visible' : 'non vérifiable'),
    'Contrôles : ' + result.overlaps + ' recouvrement(s) horaire(s) détecté(s), ' + result.unassigned + ' sans tatami, ' + result.blockedTatamis + ' tatami(s) à vérifier.',
  ];
  if (result.loadReview) parts.push('Charge : examiner les tatamis ' + result.loadReview.busyTatami + ' et ' + result.loadReview.lightTatami + ' ; toute réaffectation dépend des contraintes sportives et de la validation du responsable.');
  if (result.reasons.length) parts.push('Limites : ' + result.reasons.join(' '));
  parts.push('Estimations non officielles, limitées aux données visibles au relevé. Ordre officiel, appel et résultats inchangés. Confirmer le planning et les appels auprès des responsables.');
  return parts.join('\n');
}
