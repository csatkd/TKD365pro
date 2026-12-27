// A verified session is bound to the operator's current selection and a match.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const integer = (n: unknown, min: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= 2147483647;
export type PssTarget = {
  owner: string; competition_id: string; tatami_number: number; match_id: string;
  round_number: number; session_id: string; session_version: string; red_athlete: string; blue_athlete: string;
};
type Scope = { owner: string; competition_id: string; tatami_number: number | null | undefined };
type ScoreInput = {
  red_score?: number; blue_score?: number; red_gam_jeom?: number; blue_gam_jeom?: number;
  time_remaining_secs?: number | null;
};
export function selectPssTarget(scope: Scope, rows: unknown): PssTarget | null {
  if (!scope.owner || !uuid.test(scope.competition_id) || !integer(scope.tatami_number, 1) ||
      !Array.isArray(rows) || rows.length !== 1) return null;
  const r = rows[0];
  if (!r || typeof r.id !== 'string' || !uuid.test(r.id) ||
      r.competition_id !== scope.competition_id || r.tatami_number !== scope.tatami_number ||
      typeof r.current_match_id !== 'string' || !uuid.test(r.current_match_id) ||
      (!integer(r.round_number, 1) || typeof r.updated_at !== 'string' || !Number.isFinite(Date.parse(r.updated_at)))) return null;
  return {
    owner: scope.owner, competition_id: scope.competition_id, tatami_number: scope.tatami_number,
    match_id: r.current_match_id, round_number: r.round_number, session_id: r.id, session_version: r.updated_at,
    red_athlete: typeof r.red_athlete === 'string' ? r.red_athlete : '',
    blue_athlete: typeof r.blue_athlete === 'string' ? r.blue_athlete : '',
  };
}
export function buildManualPssPayload(scope: Scope, target: PssTarget | null, input: ScoreInput) {
  if (!target || scope.owner !== target.owner || scope.competition_id !== target.competition_id ||
      scope.tatami_number !== target.tatami_number) return null;
  const red_score = input.red_score === undefined ? 0 : input.red_score;
  const blue_score = input.blue_score === undefined ? 0 : input.blue_score;
  const red_gam_jeom = input.red_gam_jeom === undefined ? 0 : input.red_gam_jeom;
  const blue_gam_jeom = input.blue_gam_jeom === undefined ? 0 : input.blue_gam_jeom;
  const time_remaining_secs = input.time_remaining_secs ?? null;
  if (![red_score, blue_score, red_gam_jeom, blue_gam_jeom].every(n => integer(n, 0)) ||
      (time_remaining_secs !== null && !integer(time_remaining_secs, 0))) return null;
  return {
    competition_id: target.competition_id, tatami_number: target.tatami_number, match_id: target.match_id,
    round_number: target.round_number, expected_session_version: target.session_version, pss_source: 'manual', is_active: true,
    red_score, blue_score, red_gam_jeom, blue_gam_jeom, time_remaining_secs,
  };
}
export type PssOutcome = 'synchronized' | 'recorded' | 'denied' | 'conflict' | 'uncertain';
/** A timeout, malformed success or 5xx can follow insertion; never retry blindly. */
export function classifyManualPssOutcome(status: number, body: unknown): PssOutcome {
  if (status === 401 || status === 403 || status === 400) return 'denied';
  if (status === 409) return 'conflict';
  if (status !== 200 || !body || typeof body !== 'object') return 'uncertain';
  const r = body as Record<string, unknown>;
  if (r.success !== true || typeof r.feed_id !== 'string' || !r.feed_id || typeof r.synchronized !== 'boolean') return 'uncertain';
  return r.synchronized ? 'synchronized' : 'recorded';
}
