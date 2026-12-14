import { AsyncLocalStorage } from 'node:async_hooks';

export interface LegacyRequestContext {
  /** Cookies sent with the incoming request. */
  cookies: { name: string; value: string }[];
  /** Supabase session token forwarded by the browser client in the x-sb-token header. */
  sbToken: string | null;
  /** Optional Bearer JWT from the Authorization header for non-cookie API callers. */
  bearerToken: string | null;
  /** Public origin of the incoming request, e.g. https://example.replit.app */
  origin: string;
}

export const requestContext = new AsyncLocalStorage<LegacyRequestContext>();

/** Base URL used in emails/links. SITE_URL wins; otherwise the request's own origin. */
export function getSiteUrl(): string {
  const configured = process.env.SITE_URL?.replace(/\/$/, '');
  if (configured) return configured;
  return requestContext.getStore()?.origin ?? '';
}
