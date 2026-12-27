import type { SupabaseClient } from '@supabase/supabase-js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Recipient = { id: string; email: string | null; full_name: string | null };
type Resolution = { status: 'verified'; recipient: Recipient } |
  { status: 'no_verified_recipient' | 'lookup_failed'; recipient: null };

/**
 * The legacy phase notification was a global role-based lookup of the
 * unverified "profiles" relation. The competition creator is an explicit
 * persisted relationship; do not infer other recipients from roles, club names,
 * request fields, or a successful but empty query. Participant/club notifications
 * are handled separately by workflow-step-notify.
 * This caller uses the existing RLS-bound client, never a service-role client.
 */
export async function resolvePhaseStaffRecipient(client: SupabaseClient, competitionCreator: unknown): Promise<Resolution> {
  const none = (): Resolution => ({ status: 'no_verified_recipient', recipient: null });
  if (typeof competitionCreator !== 'string' || !UUID.test(competitionCreator)) return none();
  try {
    const { data: profile, error } = await client.from('user_profiles')
      .select('id, email, full_name, role, is_active, account_locked, is_admin, is_super_admin, is_independent_organizer')
      .eq('id', competitionCreator).maybeSingle();
    if (error) return { status: 'lookup_failed', recipient: null };
    if (!profile || profile.id !== competitionCreator || profile.is_active !== true ||
        profile.account_locked !== false || profile.is_independent_organizer !== false ||
        !(profile.role === 'federation' || profile.role === 'ligue' ||
          profile.is_admin === true || profile.is_super_admin === true)) return none();
    const email = typeof profile.email === 'string' ? profile.email.trim() : '';
    return { status: 'verified', recipient: {
      id: profile.id,
      email: email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
      full_name: typeof profile.full_name === 'string' ? profile.full_name : null,
    }};
  } catch {
    return { status: 'lookup_failed', recipient: null };
  }
}
