import type { SupabaseClient } from '@supabase/supabase-js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sources = ['daedo', 'kpnp', 'manual'] as const;
type Source = typeof sources[number];
type Payload = {
  competition_id: string; tatami_number: number; pss_source: Source;
  red_score: number; blue_score: number; red_gam_jeom: number; blue_gam_jeom: number;
  time_remaining_secs: number | null; round_number: number; is_active: boolean;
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
  return { ok: true, value: { competition_id: body.competition_id, tatami_number, pss_source: pss_source as Source, red_score, blue_score, red_gam_jeom, blue_gam_jeom, time_remaining_secs, round_number, is_active } };
}
export async function processPssFeed(supabase: SupabaseClient, feed: Payload) {
  const { data: sessions, error: lookupError } = await supabase.from('tatami_sessions')
    .select('id').eq('competition_id', feed.competition_id).eq('tatami_number', feed.tatami_number).limit(2);
  if (lookupError) return { status: 500, body: { error: 'Unable to validate the tatami session' } };
  if (sessions?.length !== 1) return { status: 409, body: { error: 'Expected exactly one accessible tatami session for this competition' } };
  const { data: recorded, error: insertError } = await supabase.from('pss_data_feeds')
    .insert({ ...feed, raw_payload: { ...feed } }).select('id').single();
  if (insertError || !recorded?.id) return { status: 500, body: { error: 'Unable to record PSS feed' } };
  if (!feed.is_active) return { status: 200, body: { success: true, feed_id: recorded.id, synchronized: false, message: 'Inactive feed recorded; scoreboard unchanged' } };
  const update: Record<string, unknown> = {
    red_score: feed.red_score, blue_score: feed.blue_score, red_gam_jeom: feed.red_gam_jeom, blue_gam_jeom: feed.blue_gam_jeom,
    tatami_status: 'active', updated_at: new Date().toISOString(),
  };
  if (feed.time_remaining_secs !== null) update.time_remaining_secs = feed.time_remaining_secs;
  const { data: updated, error: syncError } = await supabase.from('tatami_sessions').update(update)
    .eq('id', sessions[0].id).eq('competition_id', feed.competition_id).eq('tatami_number', feed.tatami_number).select('id');
  // Feed already exists; do not trigger duplicate inserts via blind retries.
  if (syncError || updated?.length !== 1) return { status: 200, body: { success: true, feed_id: recorded.id, synchronized: false, warning: 'Feed recorded but scoreboard synchronization not confirmed' } };
  return { status: 200, body: { success: true, feed_id: recorded.id, synchronized: true, message: 'PSS data received and synced to scoreboard' } };
}
