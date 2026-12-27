import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const apiRequire = createRequire(new URL('../../artifacts/api-server/package.json', import.meta.url));
const express = apiRequire('express');

const originalFetch = globalThis.fetch;
const originalEnv = new Map(
  ['SUPABASE_URL', 'SUPABASE_ANON_KEY'].map((key) => [key, process.env[key]]),
);
process.env.SUPABASE_URL = 'https://tkd365-session-test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';

const [{ legacyRoutes }, { createLegacyRouter }] = await Promise.all([
  import('../../artifacts/api-server/src/legacy/routeTable.ts'),
  import('../../artifacts/api-server/src/legacy/router.ts'),
]);

const identities = new Map();
const supabaseRequests = [];
const PROJECT_URL = process.env.SUPABASE_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;

function jwt(label) {
  return `${label}.eyJzdWIiOiJ0ZXN0In0.signature`;
}

function registerIdentity(token, id, role, { expired = false } = {}) {
  identities.set(token, {
    expired,
    user: {
      id,
      aud: 'authenticated',
      role: 'authenticated',
      email: `${id}@example.test`,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      created_at: '2026-01-01T00:00:00.000Z',
    },
    profile: {
      id,
      role,
      is_active: true,
      account_locked: false,
      is_admin: false,
      is_super_admin: false,
    },
  });
}

const tokens = {
  cookieReferee: jwt('cookie-referee'),
  cookieAthlete: jwt('cookie-athlete'),
  cookieExpired: jwt('cookie-expired'),
  cookieMalformed: 'not-a-jwt',
  headerReferee: jwt('header-referee'),
  headerClub: jwt('header-club'),
  headerExpired: jwt('header-expired'),
  bearerReferee: jwt('bearer-referee'),
  bearerFederation: jwt('bearer-federation'),
  bearerAthlete: jwt('bearer-athlete'),
  bearerExpired: jwt('bearer-expired'),
};

registerIdentity(tokens.cookieReferee, 'cookie-referee-user', 'arbitre');
registerIdentity(tokens.cookieAthlete, 'cookie-athlete-user', 'athlete');
registerIdentity(tokens.cookieExpired, 'cookie-expired-user', 'arbitre', { expired: true });
registerIdentity(tokens.headerReferee, 'header-referee-user', 'arbitre');
registerIdentity(tokens.headerClub, 'header-club-user', 'club');
registerIdentity(tokens.headerExpired, 'header-expired-user', 'arbitre', { expired: true });
registerIdentity(tokens.bearerReferee, 'bearer-referee-user', 'arbitre');
registerIdentity(tokens.bearerFederation, 'bearer-federation-user', 'federation');
registerIdentity(tokens.bearerAthlete, 'bearer-athlete-user', 'athlete');
registerIdentity(tokens.bearerExpired, 'bearer-expired-user', 'arbitre', { expired: true });

function supabaseResponse(body, status = 200, headers = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function mockSupabaseFetch(url, init) {
  const parsedUrl = new URL(url);
  const headers = new Headers(init?.headers);
  const authorization = headers.get('authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
  supabaseRequests.push({
    path: parsedUrl.pathname,
    token,
    apiKey: headers.get('apikey'),
  });

  if (parsedUrl.pathname === '/auth/v1/user') {
    const identity = token ? identities.get(token) : null;
    if (!identity || identity.expired) {
      return supabaseResponse({ message: 'Invalid or expired token', code: 'invalid_token' }, 401);
    }
    return supabaseResponse(identity.user);
  }

  if (parsedUrl.pathname === '/rest/v1/user_profiles') {
    const identity = token ? identities.get(token) : null;
    const requestedId = parsedUrl.searchParams.get('id')?.replace(/^eq\./, '');
    if (!identity || identity.expired || requestedId !== identity.profile.id) {
      return supabaseResponse({ message: 'Profile not found' }, 404);
    }
    return supabaseResponse(identity.profile);
  }

  return supabaseResponse({ message: `Unexpected Supabase request: ${parsedUrl.pathname}` }, 404);
}

function makeSessionCookie(token, { expired = false } = {}) {
  const session = {
    access_token: token,
    refresh_token: 'test-refresh-token',
    token_type: 'bearer',
    expires_in: expired ? 1 : 3600,
    expires_at: expired ? 1 : Math.floor(Date.now() / 1000) + 3600,
    user: identities.get(token)?.user ?? null,
  };
  const encoded = Buffer.from(JSON.stringify(session)).toString('base64url');
  return `base64-${encoded}`;
}

function overrideRoute(path, method) {
  const route = legacyRoutes.find((entry) => entry.path === path);
  assert.ok(route, `Expected route ${path}`);
  const originalModule = route.mod;
  route.mod = {
    [method]: async () => new Response(JSON.stringify({ authorized: true, path }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  };
  return () => {
    route.mod = originalModule;
  };
}

test('real router and Supabase SSR client accept valid cookie, x-sb-token and Bearer sessions', async (t) => {
  const restoreRoutes = [
    overrideRoute('/competition/auto-advance-bracket', 'POST'),
    overrideRoute('/competition/auto-advance-status', 'POST'),
    overrideRoute('/pss/webhook', 'POST'),
  ];
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith(PROJECT_URL)) return mockSupabaseFetch(url, init);
    return originalFetch(input, init);
  };

  const app = express();
  app.use(express.json());
  app.use('/api', createLegacyRouter());
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    globalThis.fetch = originalFetch;
    restoreRoutes.reverse().forEach((restore) => restore());
    for (const [key, value] of originalEnv) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const request = (path, headers = {}) => originalFetch(`${baseUrl}/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: '{}',
  });

  const expectStatus = async (path, headers, status, token) => {
    supabaseRequests.length = 0;
    const response = await request(path, headers);
    assert.equal(response.status, status, `${path} should return ${status}`);
    if (token) {
      assert.ok(
        supabaseRequests.some((entry) => entry.path === '/auth/v1/user' && entry.token === token),
        `Supabase Auth should receive ${token}`,
      );
      assert.ok(supabaseRequests.every((entry) => entry.apiKey === ANON_KEY));
    }
    return response;
  };

  const scoreRoute = '/competition/auto-advance-bracket';
  const staffRoute = '/competition/auto-advance-status';
  const cookieName = 'sb-tkd365-session-test-auth-token';

  await t.test('valid cookie sessions reach Supabase and retain role restrictions', async () => {
    await expectStatus(
      scoreRoute,
      { cookie: `${cookieName}=${makeSessionCookie(tokens.cookieReferee)}` },
      200,
      tokens.cookieReferee,
    );
    await expectStatus(
      scoreRoute,
      { cookie: `${cookieName}=${makeSessionCookie(tokens.cookieAthlete)}` },
      403,
      tokens.cookieAthlete,
    );
    await expectStatus(
      staffRoute,
      { cookie: `${cookieName}=${makeSessionCookie(tokens.bearerFederation)}` },
      200,
      tokens.bearerFederation,
    );
  });

  await t.test('x-sb-token sessions are placed into the Supabase SSR cookie store', async () => {
    await expectStatus(
      scoreRoute,
      { 'x-sb-token': makeSessionCookie(tokens.headerReferee) },
      200,
      tokens.headerReferee,
    );
    await expectStatus(
      scoreRoute,
      { 'x-sb-token': makeSessionCookie(tokens.headerClub) },
      403,
      tokens.headerClub,
    );
    await expectStatus(scoreRoute, { 'x-sb-token': 'not-a-session' }, 401, null);
  });

  await t.test('Bearer sessions reach Supabase and retain role restrictions', async () => {
    await expectStatus(
      scoreRoute,
      { authorization: `Bearer ${tokens.bearerReferee}` },
      200,
      tokens.bearerReferee,
    );
    await expectStatus(
      scoreRoute,
      { authorization: `Bearer ${tokens.bearerAthlete}` },
      403,
      tokens.bearerAthlete,
    );
    await expectStatus(
      staffRoute,
      { authorization: `Bearer ${tokens.bearerFederation}` },
      200,
      tokens.bearerFederation,
    );
    await expectStatus(scoreRoute, { authorization: 'Bearer malformed' }, 401, null);
  });

  await t.test('PSS explicit Bearer identity wins over a competing cookie and cannot fall back', async () => {
    const pssRoute = '/pss/webhook';
    const refereeCookie = `${cookieName}=${makeSessionCookie(tokens.cookieReferee)}`;
    const athleteCookie = `${cookieName}=${makeSessionCookie(tokens.cookieAthlete)}`;
    const assertPinned = (token) => {
      assert.ok(supabaseRequests.length > 0);
      assert.ok(supabaseRequests.every((entry) => entry.token === token),
        'Every Supabase request must use only the explicit Bearer identity');
    };
    await expectStatus(pssRoute, {
      cookie: athleteCookie, authorization: `Bearer ${tokens.bearerReferee}`,
    }, 200, tokens.bearerReferee);
    assertPinned(tokens.bearerReferee);
    await expectStatus(pssRoute, {
      cookie: refereeCookie, authorization: `Bearer ${tokens.bearerAthlete}`,
    }, 403, tokens.bearerAthlete);
    assertPinned(tokens.bearerAthlete);
    await expectStatus(pssRoute, {
      cookie: refereeCookie, authorization: `Bearer ${tokens.bearerExpired}`,
    }, 401, tokens.bearerExpired);
    assertPinned(tokens.bearerExpired);
    await expectStatus(pssRoute, { cookie: refereeCookie }, 200, tokens.cookieReferee);
  });

  await t.test('expired cookie, x-sb-token and Bearer sessions return 401', async () => {
    await expectStatus(
      scoreRoute,
      { cookie: `${cookieName}=${makeSessionCookie(tokens.cookieExpired)}` },
      401,
      tokens.cookieExpired,
    );
    await expectStatus(
      scoreRoute,
      { 'x-sb-token': makeSessionCookie(tokens.headerExpired) },
      401,
      tokens.headerExpired,
    );
    await expectStatus(
      scoreRoute,
      { authorization: `Bearer ${tokens.bearerExpired}` },
      401,
      tokens.bearerExpired,
    );
  });

  await t.test('a malformed cookie token cannot satisfy a protected route', async () => {
    await expectStatus(
      scoreRoute,
      { cookie: `${cookieName}=${makeSessionCookie(tokens.cookieMalformed)}` },
      401,
      tokens.cookieMalformed,
    );
  });
});
