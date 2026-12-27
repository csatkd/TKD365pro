import type { SupabaseClient } from '@supabase/supabase-js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sources = ['daedo', 'kpnp', 'manual'] as const;
type Source = typeof sources[number];
type Payload = {
  event_id?: string;
  competition_id: string; tatami_number: number; pss_source: Source; match_id: string | null;
  red_score: number; blue_score: number; red_gam_jeom: number; blue_gam_jeom: number;
  time_remaining_secs: number | null; round_number: number; is_active: boolean; expected_session_version: string | null;
};
type ParseResult = { ok: true; value: Payload } | { ok: false; error: string };
function integer(value: unknown, min: number): number | null {
  if (typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value)) value = Number(value);
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= 2147483647 ? value : null;
}
// Do not retain arbitrary raw_payload or authentication material, even nested.
export function parsePssScorePayload(input: unknown): ParseResult {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Invalid score payload' };
  const body = input as Record<string, unknown>;
  if (typeof body.competition_id !== 'string' || !UUID.test(body.competition_id)) return { ok: false, error: 'competition_id (UUID) is required' };
  const tatami_number = integer(body.tatami_number, 1);
  const red_score = integer(body.red_score, 0);
  const blue_score = integer(body.blue_score, 0);
  const red_gam_jeom = integer(body.red_gam_jeom, 0);
  const blue_gam_jeom = integer(body.blue_gam_jeom, 0);
  const round_number = integer(body.round_number === undefined ? 1 : body.round_number, 1);
  const time_remaining_secs = body.time_remaining_secs == null ? null : integer(body.time_remaining_secs, 0);
  const pss_source = body.pss_source === undefined ? 'daedo' : body.pss_source;
  const is_active = body.is_active === undefined ? true : body.is_active;
  if (tatami_number === null || red_score === null || blue_score === null || red_gam_jeom === null || blue_gam_jeom === null || round_number === null || (body.time_remaining_secs != null && time_remaining_secs === null)) return { ok: false, error: 'Tatami, scores, penalties and round must be valid integers' };
  if (typeof pss_source !== 'string' || !sources.includes(pss_source as Source) || typeof is_active !== 'boolean') return { ok: false, error: 'Invalid pss_source or is_active' };
  const match_id = typeof body.match_id === 'string' ? body.match_id.toLowerCase() : null;
  if ((body.match_id != null && (match_id === null || !UUID.test(match_id))) ||
      (is_active && (match_id === null || body.round_number === undefined))) {
    return { ok: false, error: 'Active score payload requires match_id (UUID) and round_number' };
  }
  const expected_session_version = typeof body.expected_session_version === 'string' ? body.expected_session_version : null;
  if ((body.expected_session_version != null &&
        (expected_session_version === null || expected_session_version.length > 64 || !Number.isFinite(Date.parse(expected_session_version)))) ||
      (is_active && pss_source === 'manual' && expected_session_version === null)) {
    return { ok: false, error: 'Manual score requires the verified session version' };
  }
  // Event IDs opt in to the new transaction; never fall back to the legacy
  // two-write path for an explicit event, even when the RPC is unavailable.
  const event_id = 'event_id' in body ? body.event_id : undefined;
  if ('event_id' in body && (typeof event_id !== 'string' || !UUID.test(event_id) ||
      !is_active || expected_session_version === null)) {
    return { ok: false, error: 'Transactional score requires event_id (UUID), active score and exact session version' };
  }
  return { ok: true, value: { ...(typeof event_id === 'string' ? { event_id: event_id.toLowerCase() } : {}), competition_id: body.competition_id.toLowerCase(), tatami_number, match_id, pss_source: pss_source as Source, red_score, blue_score, red_gam_jeom, blue_gam_jeom, time_remaining_secs, round_number, is_active, expected_session_version } };
}
/** The RPC owns both writes, idempotency and row-level authorization. */
async function processAtomicPssFeed(supabase: SupabaseClient, feed: Payload) {
  const { data, error } = await supabase.rpc('tkd365_submit_pss_v2', {
    p_event_id: feed.event_id, p_competition_id: feed.competition_id, p_tatami_number: feed.tatami_number,
    p_match_id: feed.match_id, p_round_number: feed.round_number, p_expected_version: feed.expected_session_version,
    p_source: feed.pss_source, p_red_score: feed.red_score, p_blue_score: feed.blue_score,
    p_red_gam_jeom: feed.red_gam_jeom, p_blue_gam_jeom: feed.blue_gam_jeom, p_time_remaining_secs: feed.time_remaining_secs,
  });
  // Missing RPC is a deployment mismatch, not permission to attempt legacy writes.
  if (error) return { status: 503, body: { error: 'Transactional score outcome not confirmed; reconcile using the same event ID' } };
  if (data?.outcome === 'denied') return { status: 403, body: { error: 'Score write denied' } };
  if (data?.outcome === 'invalid') return { status: 400, body: { error: 'Invalid transactional score' } };
  if (data?.outcome === 'conflict') return { status: 409, body: { error: 'Event or scoreboard version conflicts with verified state' } };
  if ((data?.outcome === 'applied' || data?.outcome === 'replayed') && data.feed_id === feed.event_id) {
    return { status: 200, body: { success: true, synchronized: true, feed_id: data.feed_id, replayed: data.outcome === 'replayed' } };
  }
  return { status: 503, body: { error: 'Transactional score outcome not confirmed; reconcile using the same event ID' } };
}
export async function processPssFeed(supabase: SupabaseClient, feed: Payload) {
  if (feed.event_id !== undefined) return processAtomicPssFeed(supabase, feed);
  const { data: sessions, error: lookupError } = await supabase.from('tatami_sessions')
    .select('id,current_match_id,round_number,updated_at,tatami_status').eq('competition_id', feed.competition_id).eq('tatami_number', feed.tatami_number).limit(2);
  if (lookupError) return { status: 500, body: { error: 'Unable to validate the tatami session' } };
  if (sessions?.length !== 1) return { status: 409, body: { error: 'Expected exactly one accessible tatami session for this competition' } };
  const session = sessions[0];
  // A feed must never reopen an idle, paused, closed or unknown scoreboard.
  const version = typeof session.updated_at === 'string' ? Date.parse(session.updated_at) : NaN;
  const nextVersion = new Date(Math.max(Date.now(), version + 1));
  if (feed.is_active && (session.tatami_status !== 'active' || !Number.isFinite(nextVersion.getTime()))) {
    return { status: 409, body: { error: 'Scoreboard must already be active with a valid version' } };
  }
  if ((feed.match_id !== null && session.current_match_id !== feed.match_id) ||
      (feed.is_active && (session.current_match_id !== feed.match_id ||
        session.round_number !== feed.round_number || typeof session.updated_at !== 'string' || !session.updated_at ||
        (feed.expected_session_version !== null && session.updated_at !== feed.expected_session_version)))) {
    return { status: 409, body: { error: 'Match, round or scoreboard version no longer matches the active session' } };
  }
  const { expected_session_version: _version, ...columns } = feed;
  const { data: recorded, error: insertError } = await supabase.from('pss_data_feeds')
    .insert({ ...columns, raw_payload: { ...feed } }).select('id').single();
  if (insertError || !recorded?.id) return { status: 500, body: { error: 'Unable to record PSS feed' } };
  if (!feed.is_active) return { status: 200, body: { success: true, feed_id: recorded.id, synchronized: false, message: 'Inactive feed recorded; scoreboard unchanged' } };
  const update: Record<string, unknown> = {
    red_score: feed.red_score, blue_score: feed.blue_score, red_gam_jeom: feed.red_gam_jeom, blue_gam_jeom: feed.blue_gam_jeom,
    tatami_status: 'active', updated_at: nextVersion.toISOString(),
  };
  if (feed.time_remaining_secs !== null) update.time_remaining_secs = feed.time_remaining_secs;
  const { data: updated, error: syncError } = await supabase.from('tatami_sessions').update(update)
    .eq('id', session.id).eq('competition_id', feed.competition_id).eq('tatami_number', feed.tatami_number)
    .eq('current_match_id', feed.match_id).eq('round_number', feed.round_number)
    .eq('updated_at', session.updated_at).eq('tatami_status', 'active').select('id');
  // Feed already exists; do not trigger duplicate inserts via blind retries.
  if (syncError || updated?.length !== 1) return { status: 200, body: { success: true, feed_id: recorded.id, synchronized: false, warning: 'Feed recorded but scoreboard synchronization not confirmed' } };
  return { status: 200, body: { success: true, feed_id: recorded.id, synchronized: true, message: 'PSS data received and synced to scoreboard' } };
}
