import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  shouldFormatPersonNamesForRequest,
  uppercasePersonNamesForDisplay,
  uppercasePersonNamesInPayload,
} from '@/lib/normalizePersonName';

const PFX = 'sb_';
const STALE_FLAG_KEY = '__sb_session_stale__';

// ─── Singleton client instance ───────────────────────────────────────────────
let _client: SupabaseClient | null = null;

// ─── Session-stale flag ───────────────────────────────────────────────────────
export function markSessionStale() {
  try { sessionStorage.setItem(STALE_FLAG_KEY, '1'); } catch {}
}

export function clearStaleFlag() {
  try { sessionStorage.removeItem(STALE_FLAG_KEY); } catch {}
}

// ─── Token validation ─────────────────────────────────────────────────────────
export function hasValidStoredTokens(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if ((k.startsWith('sb-') || k.startsWith('sb_') || k.includes('supabase')) && k.includes('auth-token')) {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.refresh_token) return true;
        } catch {}
      }
    }
  } catch {}
  return false;
}

// ─── Clear all auth storage ───────────────────────────────────────────────────
export function clearAllAuthStorage() {
  // Clear localStorage keys
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('sb-') || k.startsWith('sb_') || k.includes('supabase'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {}

  // Clear sessionStorage keys
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith('sb-') || k.startsWith('sb_') || k.includes('supabase'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {}

  // Clear auth-related cookies
  if (typeof document !== 'undefined') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const domains = ['', host, host ? `.${host}` : ''].filter(Boolean);
    const variants = [
      'Path=/; SameSite=Lax',
      'Path=/; SameSite=None; Secure',
      'Path=/; SameSite=None; Secure; Partitioned',
    ];
    document.cookie.split(';').forEach((c) => {
      const name = c.trim().split('=')[0];
      if (name && (name.startsWith('sb-') || name.startsWith('sb_') || name.includes('supabase'))) {
        variants.forEach((attrs) => {
          document.cookie = `${name}=; Max-Age=0; ${attrs}`;
          domains.forEach((domain) => {
            document.cookie = `${name}=; Max-Age=0; Domain=${domain}; ${attrs}`;
          });
        });
      }
    });
  }
}

// ─── Reset singleton client ───────────────────────────────────────────────────
export function resetClient() {
  _client = null;
}

const canUseCookies = (() => {
  let cache: boolean | null = null;
  return () => {
    if (typeof document === 'undefined') return false;
    if (cache !== null) return cache;
    const k = '__sb_test__';
    document.cookie = `${k}=1; Path=/; SameSite=None; Secure; Partitioned`;
    cache = document.cookie.includes(k);
    document.cookie = `${k}=; Path=/; Max-Age=0; SameSite=None; Secure`;
    return cache;
  };
})();

const fromCookies = () =>
  typeof document === 'undefined' ? [] :
  document.cookie.split(';').filter(Boolean).map((c) => {
    const eqIdx = c.trim().indexOf('=');
    const name = eqIdx >= 0 ? c.trim().slice(0, eqIdx) : c.trim();
    const value = eqIdx >= 0 ? decodeURIComponent(c.trim().slice(eqIdx + 1)) : '';
    return { name: name.trim(), value };
  }).filter((c) => c.name);

const fromStorage = () => {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PFX))
      .map((k) => ({ name: k.slice(PFX.length), value: localStorage.getItem(k) || '' }));
  } catch { return []; }
};

const setCookie = (name: string, value: string, options?: any) => {
  let s = `${name}=${encodeURIComponent(value)}; Path=${options?.path || '/'}; SameSite=None; Secure; Partitioned`;
  if (options?.maxAge) s += `; Max-Age=${options.maxAge}`;
  if (options?.domain) s += `; Domain=${options.domain}`;
  if (options?.expires) s += `; Expires=${new Date(options.expires).toUTCString()}`;
  document.cookie = s;
};
const deleteCookie = (name: string) => {
  if (typeof document === 'undefined') return;

  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const domains = ['', host, host ? `.${host}` : ''].filter(Boolean);

  const variants = [
    'Path=/; SameSite=Lax',
    'Path=/; SameSite=None; Secure',
    'Path=/; SameSite=None; Secure; Partitioned',
  ];

  variants.forEach((attrs) => {
    document.cookie = `${name}=; Max-Age=0; ${attrs}`;
    domains.forEach((domain) => {
      document.cookie = `${name}=; Max-Age=0; Domain=${domain}; ${attrs}`;
    });
  });
};

const getToken = () =>
  (canUseCookies() ? fromCookies() : fromStorage())
    .find((c) => c.name.includes('auth-token'))?.value ?? null;

// Moved inside createClient to avoid top-level side effects that break webpack module caching
function patchFetch() {
  if (typeof window === 'undefined') return;
  if ((window as any).__sb_patched__) return;
  (window as any).__sb_patched__ = true;
  const orig = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input
      : input instanceof URL ? input.href
      : (input as Request).url;
    const target=new URL(url,window.location.origin);
    if(target.origin===window.location.origin&&target.pathname==='/api/public/verify-document'){
      const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));
      for(const key of ['authorization','x-sb-token','cookie'])headers.delete(key);
      return orig(input,{...init,headers,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'});
    }
    const token = getToken();
    if (token && (url.startsWith('/') || url.startsWith(window.location.origin))) {
      init = { ...(init || {}), headers: { ...(init?.headers || {}), 'x-sb-token': token } };
    }
    if (typeof init?.body === 'string') {
      try {
        const payload = JSON.parse(init.body);
        init = { ...init, body: JSON.stringify(uppercasePersonNamesInPayload(payload, url)) };
      } catch {
        // Leave non-JSON request bodies unchanged.
      }
    }
    return orig(input, init).then(async (response) => {
      try {
        const requestUrl = new URL(url, window.location.origin);
        const isSupabaseRest = /\/rest\/v1\//i.test(requestUrl.pathname);
        const isAppApi = requestUrl.origin === window.location.origin && /\/api\//i.test(requestUrl.pathname);
        const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
        if (
          (!isSupabaseRest && !isAppApi) ||
          !contentType.includes('json') ||
          !shouldFormatPersonNamesForRequest(url)
        ) {
          return response;
        }

        const payload = await response.clone().json();
        const formattedPayload = uppercasePersonNamesForDisplay(payload, url);
        const formattedJson = JSON.stringify(formattedPayload);
        if (formattedJson === JSON.stringify(payload)) return response;

        const headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');
        headers.delete('transfer-encoding');
        return new Response(formattedJson, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      } catch {
        // Preserve the original response if it is not a JSON payload we can normalize.
        return response;
      }
    });
  };
}

export function createClient(): SupabaseClient {
  patchFetch();
  if (_client) return _client;
  _client = createBrowserClient(
    import.meta.env.VITE_SUPABASE_URL!,
    import.meta.env.VITE_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => canUseCookies() ? fromCookies() : fromStorage(),
        setAll(cookiesToSet) {
          if (typeof document === 'undefined') return;
          if (canUseCookies()) {
            cookiesToSet.forEach(({ name, value, options }) =>
              value ? setCookie(name, value, options)
                    : deleteCookie(name)
            );
          } else {
            cookiesToSet.forEach(({ name, value, options }) => {
              try {
                value ? localStorage.setItem(`${PFX}${name}`, value)
                      : localStorage.removeItem(`${PFX}${name}`);
              } catch {}
              if (value) setCookie(name, value, options);
            });
          }
        },
      },
    }
  );
  return _client;
}
