import type { SupabaseClient } from '@supabase/supabase-js';

export type BoutEventType =
  | 'point' |'point_removed' |'gam_jeom' |'gam_jeom_late_special' |'gam_jeom_removed' |'bout_started' |'bout_saved' |'result_confirmed' |'bout_reopened';

export interface BoutEvent {
  id: string;
  bout_id: string | null;
  pairing_id?: string | null;
  event_type: BoutEventType;
  side: 'red' | 'blue' | null;
  athlete_id: string | null;
  athlete_name: string | null;
  delta: number;
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  round_clock_secs: number | null;
  note: string | null;
  recorded_by_name: string | null;
  occurred_at: string;
}

export const BOUT_EVENT_LABELS: Record<BoutEventType, string> = {
  point: 'Point marqué',
  point_removed: 'Point retiré',
  gam_jeom: 'Gam-Jeom (pénalité)',
  gam_jeom_late_special: 'Gam-Jeom tardif (+2 points)',
  gam_jeom_removed: 'Gam-Jeom retiré',
  bout_started: 'Match démarré',
  bout_saved: 'Match sauvegardé',
  result_confirmed: 'Résultat validé',
  bout_reopened: 'Match rouvert',
};

export interface BoutEventSnapshot {
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
}

export interface BoutEventInput extends BoutEventSnapshot {
  event_type: BoutEventType;
  side?: 'red' | 'blue' | null;
  delta?: number;
  round_clock_secs?: number | null;
  note?: string | null;
}

export interface BoutEventTarget {
  boutId?: string | null;
  pairingId?: string | null;
  competitionId: string | null;
  redAthleteId?: string | null;
  redAthleteName: string | null;
  blueAthleteId?: string | null;
  blueAthleteName: string | null;
}

export interface BoutEventActor {
  id?: string | null;
  name?: string | null;
}

/** Links an athlete by exact (case-insensitive) name. Returns null unless exactly one athlete matches. */
export async function findAthleteIdByName(
  supabase: SupabaseClient,
  name: string | null | undefined,
): Promise<string | null> {
  const trimmed = (name || '').trim();
  if (!trimmed) return null;
  const { data } = await supabase.from('athletes').select('id').ilike('name', trimmed).limit(2);
  return data && data.length === 1 ? (data[0].id as string) : null;
}

/** Inserts one journal entry with timestamp, actor and athlete tracking. Returns an error message or null. */
export async function insertBoutEvent(
  supabase: SupabaseClient,
  target: BoutEventTarget,
  ev: BoutEventInput,
  actor: BoutEventActor,
): Promise<string | null> {
  if (Boolean(target.boutId) === Boolean(target.pairingId) || !target.competitionId) return 'Combat ou pairing unique requis.';
  const side = ev.side ?? null;
  let athleteId: string | null = null;
  const athleteName = side === 'red' ? target.redAthleteName : side === 'blue' ? target.blueAthleteName : null;
  if (side === 'red') athleteId = target.redAthleteId ?? null;
  if (side === 'blue') athleteId = target.blueAthleteId ?? null;
  // No cross-club identity resolution by name in the journal.
  const { error } = await supabase.from('bout_events').insert({
    bout_id: target.boutId ?? null,
    pairing_id: target.pairingId ?? null,
    competition_id: target.competitionId,
    event_type: ev.event_type,
    side,
    athlete_id: athleteId,
    athlete_name: athleteName,
    delta: ev.delta ?? 0,
    red_score: ev.red_score,
    blue_score: ev.blue_score,
    red_gam_jeom: ev.red_gam_jeom,
    blue_gam_jeom: ev.blue_gam_jeom,
    round_clock_secs: ev.round_clock_secs ?? null,
    note: ev.note ?? null,
    recorded_by: actor.id ?? null,
    recorded_by_name: actor.name ?? null,
    occurred_at: new Date().toISOString(),
  });
  return error ? error.message : null;
}

/** Loads the journal of a referee bout or a Kyorugi pairing, oldest first. */
export async function loadBoutEvents(
  supabase: SupabaseClient,
  key: { boutId?: string; pairingId?: string },
): Promise<BoutEvent[]> {
  if (Boolean(key.boutId) === Boolean(key.pairingId)) return [];
  let query = supabase.from('bout_events').select('*').order('occurred_at', { ascending: true });
  if (key.boutId) query = query.eq('bout_id', key.boutId);
  else if (key.pairingId) query = query.eq('pairing_id', key.pairingId);
  else return [];
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []) as BoutEvent[];
}
