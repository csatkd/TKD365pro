import type { SupabaseClient } from '@supabase/supabase-js';
import type { PasswordRecoveryRateLimitKeys } from './passwordRecovery';

export async function consumePasswordRecoveryRateLimits(
  client: SupabaseClient,
  keys: PasswordRecoveryRateLimitKeys,
): Promise<boolean> {
  const { data, error } = await client.rpc('consume_password_recovery_rate_limit', {
    p_ip_hash: keys.ip,
    p_identifier_hash: keys.identifier,
  });

  if (error) throw new Error('Password recovery rate limit could not be checked');
  if (typeof data !== 'boolean') throw new Error('Password recovery rate limit returned an invalid result');
  return data;
}
