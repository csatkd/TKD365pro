import type { SupabaseClient } from '@supabase/supabase-js';
import type { TatamiOfflineChanges, TatamiOfflineSession, TatamiOfflineField } from './tatamiOfflineQueue';
type Snapshot = TatamiOfflineSession & { updated_at?: string | null };
type Result = { outcome: 'applied' | 'conflict' } | { outcome: 'error'; message: string };
const fields = new Set<TatamiOfflineField>(['red_score','blue_score','red_gam_jeom','blue_gam_jeom','time_remaining_secs','is_running','tatami_status']);

// Compatibility bridge until the dedicated mutation RPC is qualified. Scope and
// compare-and-set protect stale online operations; no direct write fallback on
// zero rows, invalid context or missing version. Server RLS remains mandatory.
export async function mutateTatamiOnline(supabase: SupabaseClient, session: Snapshot, changes: TatamiOfflineChanges): Promise<Result> {
  const keys = Object.keys(changes) as TatamiOfflineField[];
  const valid = (field: TatamiOfflineField, value: unknown) => field === 'is_running' ? typeof value === 'boolean'
    : field === 'tatami_status' ? ['idle','active','break','closed'].includes(String(value))
      : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 2147483647;
  if (!session.id || !session.competition_id || !session.updated_at || !Number.isFinite(Date.parse(session.updated_at)) ||
      (session.current_match_id !== null && (typeof session.current_match_id !== 'string' || !session.current_match_id)) ||
      typeof session.round_number !== 'number' || !Number.isSafeInteger(session.round_number) || session.round_number < 1 ||
      !keys.length || keys.some(k => !fields.has(k) || !valid(k, changes[k]) || !valid(k, session[k]))) return { outcome: 'conflict' };
  const { data, error } = await (() => {
    let query = supabase.from('tatami_sessions').update(changes)
      .eq('id', session.id).eq('competition_id', session.competition_id)
      .eq('updated_at', session.updated_at!).eq('round_number', session.round_number!);
    query = session.current_match_id === null ? query.is('current_match_id', null) : query.eq('current_match_id', session.current_match_id);
    for (const key of keys) query = query.eq(key, session[key]);
    return query.select('id').maybeSingle();
  })();
  if (error) return { outcome: 'error', message: error.message };
  return { outcome: data?.id === session.id ? 'applied' : 'conflict' };
}
