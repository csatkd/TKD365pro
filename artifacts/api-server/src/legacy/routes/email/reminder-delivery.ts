import { timingSafeEqual } from 'node:crypto';
import type { createClient } from '../../supabaseServer';
type Client = Awaited<ReturnType<typeof createClient>>;
type Claim = { p_kind: 'license'|'insurance'|'registration'; p_athlete: string; p_subject: string; p_deadline: string; p_window: number };
/** A durable batch claim precedes any external effect. A crash or unknown
 * response is intentionally non-retryable without operator reconciliation. */
export async function dispatchClaimedBatch(client: Pick<Client,'rpc'>, claim: Claim, send: () => Promise<void>) {
  const { data, error } = await client.rpc('phase376_claim_email', claim);
  if (error || !data || typeof data !== 'object') throw new Error('Réservation de livraison non confirmée.');
  if (data.state === 'confirmed') return;
  if (data.state !== 'acquired' || typeof data.id !== 'string') throw new Error('Livraison en attente de rapprochement ; aucun renvoi automatique.');
  let confirmed = false;
  try { await send(); confirmed = true; }
  finally {
    const final = await client.rpc('phase376_finish_email', { p_claim: data.id, p_confirmed: confirmed });
    if (final.error || final.data !== true) throw new Error('État de livraison non confirmé ; rapprochement requis.');
  }
}
export function configuredReminderOrigin(value = process.env.SITE_URL) {
  const url = new URL(value || 'https://tkd-365-pro.replit.app');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Origine de rappel invalide.');
  return url.origin;
}
export function validCronCredentials(headers: Headers, env: NodeJS.ProcessEnv) {
  const secret = env.CRON_SECRET?.trim();
  const supplied = headers.get('x-cron-secret')?.trim();
  const bearer = headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const userId = env.TKD365_CRON_USER_ID?.trim();
  if (!secret || !supplied || !bearer || bearer === secret || bearer.split('.').length !== 3 || !userId || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const a=Buffer.from(supplied), b=Buffer.from(secret);
  if(a.length!==b.length || !timingSafeEqual(a,b)) return null;
  return {bearer,userId};
}
