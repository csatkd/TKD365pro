import { mapCompetitionDaySlots, type CompetitionDayDiscipline } from './competitionDayExecution';
import { buildTatamiQueues, type TatamiQueue, type TatamiQueueEntry } from './tatamiQueue';

export type CommandScope = { ownerId: string; competitionId: string };
export type CommandRead<T> = { ok: true; data: T } | { ok: false; reason: string };

export interface CommandSession {
  id: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string | null;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
  current_match_id: string | null;
  red_athlete: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  round_number: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string | null;
  round_name: string | null;
  referee_name: string | null;
  updated_at: string;
}

export type CommandSlot = Omit<TatamiQueueEntry, 'tatami_number'> & {
  competition_id: string;
  tatami_number: number | null;
  duration_minutes?: number;
};

export interface CommandCategory {
  id: string;
  competition_id: string;
  name: string | null;
  comp_type: string | null;
}

export interface CommandSnapshot extends CommandScope {
  readStartedAt?: number;
  observedAt: string;
  sessions: CommandRead<CommandSession[]>;
  slots: CommandRead<CommandSlot[]>;
  categories: CommandRead<CommandCategory[]>;
  medicalOpen: CommandRead<number>;
  protestsOpen: CommandRead<number>;
}

export function sameCommandScope(a: CommandScope | null, b: CommandScope | null): boolean {
  return Boolean(a && b && a.ownerId && a.competitionId && a.ownerId === b.ownerId && a.competitionId === b.competitionId);
}

/** Do not display a cached catalogue after a change of authenticated account. */
export function commandCatalogueForOwner<T>(
  ownerId: string | null | undefined,
  catalogue: { ownerId: string; result: CommandRead<T[]> } | null,
): CommandRead<T[]> | null {
  return ownerId && catalogue && catalogue.ownerId === ownerId ? catalogue.result : null;
}

export const unavailable = <T>(reason: string): CommandRead<T> => ({ ok: false, reason });

function exactCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

type PageResponse<T> = { data: T[] | null; count: number | null; error: unknown };

/**
 * Read all rows of a scoped table, ordered by a stable id by the caller.
 * A changed count, duplicate id, short page or safety-limit breach means the
 * source is NOT verified. Partial rows must never be used as a complete KPI.
 */
export async function readCommandRows<T extends { id: string }>(
  request: (from: number, to: number) => PromiseLike<PageResponse<T>>,
  validate: (row: T) => boolean,
  pageSize = 500,
  maxRows = 10000,
): Promise<CommandRead<T[]>> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || !Number.isSafeInteger(maxRows) || maxRows < 1) {
    return unavailable('Paramètres de lecture invalides.');
  }
  try {
    const rows: T[] = [];
    const seen = new Set<string>();
    let expected: number | null = null;
    for (let offset = 0; expected === null || offset < expected; offset += pageSize) {
      const response = await request(offset, offset + pageSize - 1);
      if (response.error || !exactCount(response.count) || !Array.isArray(response.data)) {
        return unavailable('Lecture serveur indisponible.');
      }
      if (expected === null) expected = response.count;
      if (response.count !== expected || expected > maxRows || response.data.length !== Math.min(pageSize, expected - offset)) {
        return unavailable('Lecture incomplète ou données modifiées pendant la lecture.');
      }
      for (const row of response.data) {
        if (!row || typeof row.id !== 'string' || !row.id || seen.has(row.id) || !validate(row)) {
          return unavailable('Données incohérentes ou hors du périmètre demandé.');
        }
        rows.push(row);
        seen.add(row.id);
      }
      if (expected === 0) break;
    }
    return { ok: true, data: rows };
  } catch {
    return unavailable('Lecture serveur indisponible.');
  }
}

export async function readCommandCount(
  request: () => PromiseLike<{ error: unknown; count: number | null }>,
): Promise<CommandRead<number>> {
  try {
    const { error, count } = await request();
    return !error && exactCount(count) ? { ok: true, data: count } : unavailable('Compteur non vérifiable.');
  } catch {
    return unavailable('Compteur non vérifiable.');
  }
}

export function validTatamiNumber(number: unknown): number is number {
  return typeof number === 'number' && Number.isSafeInteger(number) && number > 0;
}

export function validCommandSession(row: CommandSession, competitionId: string): boolean {
  return row.competition_id === competitionId && validTatamiNumber(row.tatami_number)
    && ['idle', 'active', 'break', 'closed'].includes(row.tatami_status)
    && typeof row.is_running === 'boolean';
}

export function validCommandSlot(row: CommandSlot, competitionId: string): boolean {
  // A missing tatami or scheduled time is itself an operational alert, not a
  // reason to discard a legitimate slot when computing the overall total.
  return row.competition_id === competitionId
    && ['scheduled', 'in_progress', 'completed', 'cancelled'].includes(row.slot_status);
}

export function validCommandCategory(row: CommandCategory, competitionId: string): boolean {
  return row.competition_id === competitionId;
}

export interface ProgressCounts {
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  cancelled: number;
}
export interface DisciplineCounts extends ProgressCounts {
  discipline: CompetitionDayDiscipline | 'unknown';
}

const emptyCounts = (): ProgressCounts => ({ total: 0, completed: 0, inProgress: 0, pending: 0, cancelled: 0 });

function increment(counts: ProgressCounts, slot: CommandSlot) {
  if (slot.slot_status === 'cancelled') { counts.cancelled++; return; }
  counts.total++;
  if (slot.slot_status === 'completed') counts.completed++;
  if (slot.slot_status === 'in_progress') counts.inProgress++;
  if (slot.slot_status === 'scheduled') counts.pending++;
}

export function commandProgress(slots: CommandSlot[], categories: CommandCategory[] | null) {
  const total = emptyCounts();
  const disciplines: DisciplineCounts[] = (['kyorugi', 'poomsae', 'casse', 'unknown'] as const)
    .map(discipline => ({ discipline, ...emptyCounts() }));
  // Use the same exact category-name mapping as the competition-day roster.
  // Do not guess from a category's spelling or default to Kyorugi.
  const mapped = categories ? mapCompetitionDaySlots(slots, categories) : null;
  slots.forEach((slot, index) => {
    increment(total, slot);
    const discipline = mapped?.[index]?.discipline ?? 'unknown';
    increment(disciplines.find(row => row.discipline === discipline)!, slot);
  });
  return { total, disciplines, completionPercent: total.total ? Math.round(100 * total.completed / total.total) : null };
}

/** The competition is in Côte d’Ivoire: timezone-less scheduled timestamps are UTC. */
export function commandTime(value: unknown): number {
  if (typeof value !== 'string' || !value.trim()) return NaN;
  const timestamp = value.trim().replace(' ', 'T');
  return Date.parse(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(timestamp) ? timestamp + 'Z' : timestamp);
}

/** null means explicitly not called; missing or malformed values are unknown. */
export function commandCallVerified(slot: CommandSlot): boolean {
  return Object.prototype.hasOwnProperty.call(slot, 'called_at')
    && (slot.called_at === null || Number.isFinite(commandTime(slot.called_at)));
}

export type CommandAlert = {
  id: string;
  severity: 'critical' | 'warning';
  title: string;
  detail: string;
  href: string;
  tatamiNumber?: number;
};

export interface CommandTatamiQueue extends TatamiQueue {
  delayed: number;
  invalidTime: number;
  callDataKnown: boolean;
}

export function commandSchedule(slots: CommandSlot[], sessions: CommandSession[] | null, observedAt: string, delayMinutes: number) {
  const now = commandTime(observedAt);
  const threshold = Number.isFinite(delayMinutes) && delayMinutes > 0 ? delayMinutes : 10;
  const scheduled: CommandSlot[] = [];
  const delayed: CommandSlot[] = [];
  const invalidTime: CommandSlot[] = [];
  const unassigned: CommandSlot[] = [];
  const times = new Map<CommandSlot, number>();
  const counts = new Map<number, { delayed: number; invalidTime: number; callDataKnown: boolean }>();
  const eligible: TatamiQueueEntry[] = [];
  let callDataKnown = true;
  for (const slot of slots) {
    const time = commandTime(slot.scheduled_time);
    times.set(slot, Number.isFinite(time) ? time : Infinity);
    const pending = slot.slot_status === 'scheduled';
    const assigned = validTatamiNumber(slot.tatami_number) ? slot.tatami_number : null;
    const validTime = Number.isFinite(time);
    const late = pending && Number.isFinite(now) && validTime && now - time >= threshold * 60000;
    const known = !pending || commandCallVerified(slot);
    if (pending) {
      scheduled.push(slot);
      if (late) delayed.push(slot);
      if (!validTime) invalidTime.push(slot);
      if (!known) callDataKnown = false;
    }
    if (assigned === null) {
      if (pending || slot.slot_status === 'in_progress') unassigned.push(slot);
      continue;
    }
    let count = counts.get(assigned);
    if (!count) {
      count = { delayed: 0, invalidTime: 0, callDataKnown: true };
      counts.set(assigned, count);
    }
    if (late) count.delayed++;
    if (pending && !validTime) count.invalidTime++;
    if (!known) count.callDataKnown = false;
    eligible.push({
      ...slot, tatami_number: assigned,
      match_id: String(slot.match_id ?? slot.id), category_name: String(slot.category_name ?? ''),
      scheduled_time: validTime ? new Date(time).toISOString() : '',
      called_at: known ? slot.called_at : undefined,
      red_athlete: String(slot.red_athlete ?? ''), blue_athlete: String(slot.blue_athlete ?? ''),
      round_name: String(slot.round_name ?? ''),
    });
  }
  const queues: CommandTatamiQueue[] = buildTatamiQueues(eligible).map(queue => ({
    ...queue,
    ...(counts.get(queue.tatamiNumber) ?? { delayed: 0, invalidTime: 0, callDataKnown: true }),
  }));
  const nonClosedTatamis = new Set(sessions?.filter(session => session.tatami_status !== 'closed').map(session => session.tatami_number));
  const alerts: CommandAlert[] = [];
  for (const queue of queues) {
    if (queue.conflict) alerts.push({
      id: `conflict-${queue.tatamiNumber}`, severity: 'critical', tatamiNumber: queue.tatamiNumber,
      title: `Conflit de file — Tatami ${queue.tatamiNumber}`,
      detail: 'Plusieurs créneaux en cours ou appels incompatibles sont visibles. Vérifiez la file officielle.',
      href: '/live-tatami-dashboard',
    });
    if (queue.delayed) alerts.push({
      id: `delay-${queue.tatamiNumber}`, severity: 'warning', tatamiNumber: queue.tatamiNumber,
      title: `Retard de planning — Tatami ${queue.tatamiNumber}`,
      detail: `${queue.delayed} créneau(x) encore planifié(s) au moins ${threshold} min après l’heure prévue.`,
      href: '/tatami-scheduling',
    });
    if (sessions && (queue.active || queue.called) && !nonClosedTatamis.has(queue.tatamiNumber)) {
      alerts.push({ id: `missing-session-${queue.tatamiNumber}`, severity: 'warning', tatamiNumber: queue.tatamiNumber,
        title: `Session non disponible — Tatami ${queue.tatamiNumber}`,
        detail: 'Un appel ou un match en cours est visible, sans session tatami non fermée. Vérifiez le terrain.',
        href: '/live-tatami-dashboard' });
    }
  }
  if (unassigned.length) alerts.push({
    id: 'unassigned', severity: 'critical', title: 'Créneaux sans tatami',
    detail: `${unassigned.length} créneau(x) planifié(s) ou en cours sans numéro de tatami valide.`, href: '/tatami-scheduling',
  });
  if (invalidTime.length) alerts.push({
    id: 'invalid-time', severity: 'warning', title: 'Horaire non vérifiable',
    detail: `${invalidTime.length} créneau(x) sans horaire lisible; leur retard ne peut pas être évalué.`, href: '/tatami-scheduling',
  });
  if (!callDataKnown) alerts.push({
    id: 'call-data', severity: 'warning', title: 'Appels non vérifiables',
    detail: 'Des informations d’appel de créneaux planifiés sont absentes ou invalides; certains conflits ne sont pas détectables.', href: '/live-tatami-dashboard',
  });
  if (sessions) {
    const counts = new Map<number, number>();
    for (const session of sessions) counts.set(session.tatami_number, (counts.get(session.tatami_number) ?? 0) + 1);
    for (const [number, count] of counts) if (count > 1) alerts.push({
      id: `duplicate-session-${number}`, severity: 'critical', tatamiNumber: number,
      title: `Sessions multiples — Tatami ${number}`, detail: `${count} sessions sont visibles pour ce même numéro. Vérifiez leur état.`, href: '/live-tatami-dashboard',
    });
  }
  const upcoming = [...scheduled].sort((a, b) =>
    (times.get(a) ?? Infinity) - (times.get(b) ?? Infinity) || a.id.localeCompare(b.id));
  alerts.sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical') || a.title.localeCompare(b.title, 'fr'));
  return { queues, alerts, delayed, invalidTime, unassigned, upcoming, callDataKnown };
}
