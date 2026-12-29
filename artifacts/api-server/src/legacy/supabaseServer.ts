import { createServerClient } from '@supabase/ssr';
import { requestContext } from './requestContext';

function projectRef(url: string): string {
  return url.match(/https:\/\/([^.]+)\./)?.[1] ?? '';
}

function isSupabaseJwt(token: string | null | undefined): token is string {
  if (!token) return false;
  if (process.env.CRON_SECRET && token === process.env.CRON_SECRET.trim()) return false;
  if (process.env.PSS_WEBHOOK_API_KEY && token === process.env.PSS_WEBHOOK_API_KEY.trim()) return false;
  return token.split('.').length === 3;
}

/**
 * Indirection point for the server-side Supabase client factory.
 * Tests can swap the implementation without relying on module mocking
 * (`--experimental-test-module-mocks` requires Node >= 22.3 and breaks
 * under loaders such as tsx). Production keeps the default factory below.
 */
// Preserve the production client's inferred type at every call site. The
// injectable factory must not erase query result inference in API handlers.
export type SupabaseClientFactory = (explicitBearerToken?: string | null, requestFetch?: typeof fetch) => ReturnType<typeof defaultCreateClient>;

async function defaultCreateClient(explicitBearerToken?: string | null, requestFetch?: typeof fetch) {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set');
  }

  const ctx = requestContext.getStore();
  const cookies = [...(ctx?.cookies ?? [])];
  if (ctx?.sbToken && !cookies.some((c) => c.name.includes('auth-token'))) {
    cookies.push({ name: `sb-${projectRef(url)}-auth-token`, value: ctx.sbToken });
  }

  const hasAuthCookie = cookies.some((c) => c.name.includes('auth-token'));
  const candidateBearer = explicitBearerToken ?? (!hasAuthCookie ? ctx?.bearerToken ?? null : null);
  const bearerToken = isSupabaseJwt(candidateBearer) ? candidateBearer : null;

  return createServerClient(url, anonKey, {
    ...((bearerToken || requestFetch) ? {
      global: {
        ...(bearerToken ? {headers:{Authorization:`Bearer ${bearerToken}`}} : {}),
        ...(requestFetch ? {fetch:requestFetch} : {}),
      },
    } : {}),
    cookies: {
      getAll() {
        // An explicit validated Bearer identity must never inherit another
        // account's cookie session. Cookie-only requests retain existing behavior.
        return explicitBearerToken && bearerToken ? [] : cookies;
      },
      setAll() {
        // API responses don't write auth cookies; the browser client owns the session.
      },
    },
  });
}

let clientFactory: SupabaseClientFactory = defaultCreateClient;

/**
 * Server-side Supabase client acting as the signed-in user of the current request.
 * Reads the auth cookies (or the x-sb-token / Bearer JWT headers).
 */
export async function createClient(explicitBearerToken?: string | null, requestFetch?: typeof fetch) {
  return clientFactory(explicitBearerToken,requestFetch);
}

/** Replace the client factory (tests only); returns a restore function. */
export function setSupabaseClientFactory(factory: SupabaseClientFactory | null): () => void {
  const previous = clientFactory;
  clientFactory = factory ?? defaultCreateClient;
  return () => {
    clientFactory = previous;
  };
}
