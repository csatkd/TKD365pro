import { createServerClient } from '@supabase/ssr';
import { requestContext } from './requestContext';

function projectRef(url: string): string {
  return url.match(/https:\/\/([^.]+)\./)?.[1] ?? '';
}

/**
 * Server-side Supabase client acting as the signed-in user of the current request.
 * Reads the auth cookies (or the x-sb-token header sent by the browser client).
 */
export async function createClient() {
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

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookies;
      },
      setAll() {
        // API responses don't write auth cookies; the browser client owns the session.
      },
    },
  });
}
