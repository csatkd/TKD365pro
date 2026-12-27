import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { posix as posixPath, relative, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const apiRequire = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const express = apiRequire("express");
const originalCronSecret = process.env.CRON_SECRET;
const originalPssSecret = process.env.PSS_WEBHOOK_API_KEY;
process.env.CRON_SECRET = "test-cron-secret";
process.env.PSS_WEBHOOK_API_KEY = "test-pss-secret";

let authState = {
  cookieUser: null,
  bearerUser: null,
  profile: null,
  profileError: null,
};
const clientCreations = [];

// The server module exposes an explicit factory seam instead of relying on
// `--experimental-test-module-mocks`, which requires Node >= 22.3 and does not
// compose with the tsx loader used to run this suite.
const [{ setSupabaseClientFactory }, { enforceRoutePolicy, resolvePolicy, authorizePssScoreWrite }, { legacyRoutes }, { createLegacyRouter }] =
  await Promise.all([
    import("../../artifacts/api-server/src/legacy/supabaseServer.ts"),
    import("../../artifacts/api-server/src/legacy/routeAuth.ts"),
    import("../../artifacts/api-server/src/legacy/routeTable.ts"),
    import("../../artifacts/api-server/src/legacy/router.ts"),
  ]);

setSupabaseClientFactory(async (explicitBearerToken) => {
  clientCreations.push(explicitBearerToken ?? null);
  const user = explicitBearerToken ? authState.bearerUser : authState.cookieUser;
  return {
    auth: {
      getUser: async () => ({
        data: { user },
        error: user ? null : { message: "No test session" },
      }),
    },
    from(table) {
      assert.equal(table, "user_profiles");
      return {
        select() {
          return {
            eq(column, userId) {
              assert.equal(column, "id");
              assert.equal(userId, user?.id);
              return {
                maybeSingle: async () => ({
                  data: authState.profile,
                  error: authState.profileError,
                }),
              };
            },
          };
        },
      };
    },
  };
});

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const ACCESS_POLICIES = new Set([
  "public",
  "public_token",
  "authenticated",
  "staff",
  "staff_or_referee",
  "score_entry",
  "staff_or_club",
  "staff_or_coach",
  "staff_or_maitre",
  "staff_or_cron",
  "pss_webhook",
]);

const ROLE_CASES = [
  { name: "athlete", profile: { role: "athlete", is_active: true } },
  { name: "federation", profile: { role: "federation", is_active: true } },
  { name: "ligue", profile: { role: "ligue", is_active: true } },
  { name: "admin", profile: { role: "athlete", is_active: true, is_admin: true } },
  { name: "super_admin", profile: { role: "athlete", is_active: true, is_super_admin: true } },
  { name: "arbitre", profile: { role: "arbitre", is_active: true } },
  { name: "independent_arbitre", profile: { role: "arbitre", is_active: true, is_independent_organizer: true } },
  { name: "independent_super_admin", profile: { role: "athlete", is_active: true, is_super_admin: true, is_independent_organizer: true } },
  { name: "club", profile: { role: "club", is_active: true } },
  { name: "coach", profile: { role: "coach", is_active: true } },
  { name: "maitre", profile: { role: "maitre", is_active: true } },
  { name: "unknown", profile: { role: "unknown", is_active: true } },
  { name: "null_active_arbitre", profile: { role: "arbitre", is_active: null } },
  { name: "null_active_super_admin", profile: { role: "athlete", is_active: null, is_super_admin: true } },
  { name: "inactive_federation", profile: { role: "federation", is_active: false } },
  { name: "inactive_super_admin", profile: { role: "athlete", is_active: false, is_super_admin: true } },
];

const STAFF_ROLES = ["federation", "ligue", "admin", "super_admin", "independent_super_admin", "null_active_super_admin"];
const ALLOWED_ROLES_BY_POLICY = {
  authenticated: ROLE_CASES.filter((role) => role.profile.is_active !== false).map((role) => role.name),
  staff: STAFF_ROLES,
  staff_or_cron: STAFF_ROLES,
  staff_or_maitre: [...STAFF_ROLES, "maitre"],
  staff_or_referee: [...STAFF_ROLES, "arbitre", "independent_arbitre", "null_active_arbitre"],
  pss_webhook: ["arbitre", "super_admin", "independent_super_admin"],
  score_entry: ["arbitre", "super_admin", "independent_super_admin"],
  staff_or_club: [...STAFF_ROLES, "club"],
  staff_or_coach: [...STAFF_ROLES, "club", "coach", "maitre"],
};

// Reviewed access policy of every API handler. Kept separate from routeTable.ts on
// purpose: the role matrix above cannot detect a route moved to a weaker policy.
// Update an entry only when the access change is intentional.
const EXPECTED_ROUTE_POLICIES = {
  "POST /auth/password-recovery": "public",
  "POST /bracket/validate-result": "staff_or_referee",
  "POST /coach/send-renewal-reminder": "staff_or_coach",
  "POST /competition/auto-advance-bracket": "score_entry",
  "GET /competition/auto-advance-status": "staff",
  "POST /competition/auto-advance-status": "staff",
  "PATCH /competition/auto-advance-status": "staff",
  "GET /competition/auto-close-registrations": "staff_or_cron",
  "POST /competition/auto-close-registrations": "staff_or_cron",
  "POST /competition/auto-distribute-tatami": "staff",
  "POST /competition/auto-publish": "staff",
  "POST /competition/auto-seed-brackets": "staff",
  "GET /competition/compute-club-rankings": "authenticated",
  "POST /competition/compute-club-rankings": "staff",
  "GET /competition/compute-federal-rankings": "authenticated",
  "POST /competition/compute-federal-rankings": "staff",
  "POST /competition/workflow-step-notify": "staff",
  "POST /competition/workflow-transition": "staff",
  "POST /competition/score-conflict-archive": "score_entry",
  "POST /email/athlete-approval": "staff",
  "POST /email/belt-exam-invitation": "staff_or_maitre",
  "POST /email/belt-exam-results": "staff_or_maitre",
  "POST /email/competition-certificates": "staff",
  "POST /email/competition-notification": "staff",
  "POST /email/competition-phase-transition": "staff",
  "POST /email/competition-registration-reminders": "staff_or_cron",
  "GET /email/competition-reminders-cron": "staff_or_cron",
  "POST /email/competition-update": "staff",
  "POST /email/enrollment-confirmed": "staff_or_club",
  "POST /email/event-assignment": "staff",
  "POST /email/exam-approval-certificates": "staff",
  "GET /email/expiry-notifications": "staff_or_cron",
  "POST /email/expiry-notifications": "staff_or_cron",
  "POST /email/invoice-notification": "staff_or_club",
  "POST /email/kyorugi-registration-review": "staff",
  "GET /email/license-expiry-cron": "staff_or_cron",
  "POST /email/license-generated": "staff",
  "POST /email/match-result": "staff_or_referee",
  "POST /email/payment-approved": "staff",
  "POST /email/registration-welcome": "authenticated",
  "POST /email/signup-welcome": "authenticated",
  "POST /email/stage-certificate": "staff_or_coach",
  "POST /email/tatami-assignment": "staff",
  "POST /email/test": "staff",
  "GET /pss/webhook": "public",
  "POST /pss/webhook": "pss_webhook",
  "POST /staff/confirm-verification": "public_token",
  "POST /staff/send-verification": "staff",
};

let handlerCallCount = 0;

function discoverDiskRoutePaths() {
  const routesRoot = fileURLToPath(
    new URL("../../artifacts/api-server/src/legacy/routes", import.meta.url),
  );
  const discovered = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name === "route.ts") {
        const relDir = relative(routesRoot, dir).split("\\").join("/");
        discovered.push(posixPath.join("/", relDir));
      }
    }
  };
  walk(routesRoot);
  return discovered.sort();
}

function setIdentity({ user = null, profile = null, bearerUser = null, profileError = null } = {}) {
  authState = {
    cookieUser: user,
    bearerUser,
    profile: profile ? { account_locked: false, ...profile } : null,
    profileError,
  };
}

function mockRouteHandlers() {
  for (const route of legacyRoutes) {
    const handlers = {};
    for (const method of METHODS) {
      if (typeof route.mod[method] === "function") {
        handlers[method] = async (req) => {
          handlerCallCount++;
          let receivedBody = null;
          if (method !== "GET" && method !== "HEAD") {
            try {
              const text = await req.text();
              if (text) receivedBody = JSON.parse(text);
            } catch {
              // Ignore non-JSON test payloads.
            }
          }
          return new Response(JSON.stringify({ authorized: true, receivedBody }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        };
      }
    }
    route.mod = handlers;
  }
}

function getRouteMethods(route) {
  return METHODS.filter((method) => typeof route.mod[method] === "function");
}

function routesForPolicy(policy) {
  const matches = [];
  for (const route of legacyRoutes) {
    for (const method of getRouteMethods(route)) {
      if (resolvePolicy(route.policy, method) === policy) matches.push({ route, method });
    }
  }
  assert.ok(matches.length > 0, `No route registered for policy ${policy}`);
  return matches;
}

function routeForPolicy(policy) {
  return routesForPolicy(policy)[0];
}

test("API route policies reject unauthorized roles and allow authorized access", async (t) => {
  mockRouteHandlers();
  const app = express();
  app.use(express.json());
  app.use("/api", createLegacyRouter());
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;
    if (originalPssSecret === undefined) delete process.env.PSS_WEBHOOK_API_KEY;
    else process.env.PSS_WEBHOOK_API_KEY = originalPssSecret;
  });

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const requestRoute = (route, method, headers = {}, body = undefined) =>
    fetch(`${baseUrl}/api${route.path}`, {
      method,
      headers,
      ...(body !== undefined ? { body } : {}),
    });

  await t.test("retired paid AI endpoint cannot execute a handler, including with a session", async () => {
    assert.equal(legacyRoutes.some(route => route.path === "/ai/chat-completion"), false);
    const route = { path: "/ai/chat-completion" };
    const headers = { "content-type": "application/json" };
    const payload = JSON.stringify({ provider: "ANTHROPIC", model: "synthetic", messages: [{ role: "user", content: "fixture" }] });
    const callsBefore = handlerCallCount;
    setIdentity();
    assert.equal((await requestRoute(route, "POST", headers, payload)).status, 404);
    const user = { id: "test-user" };
    setIdentity({ user, profile: { id: user.id, role: "federation", is_active: true } });
    assert.equal((await requestRoute(route, "POST", headers, payload)).status, 404);
    assert.equal(handlerCallCount, callsBefore, "no legacy handler can execute on the retired route");
    setIdentity();
  });

  await t.test("every route file on disk is uniquely registered in routeTable.ts", () => {
    const diskPaths = discoverDiskRoutePaths();
    const tablePaths = legacyRoutes.map((route) => route.path);
    const uniqueTablePaths = [...new Set(tablePaths)].sort();

    assert.equal(tablePaths.length, uniqueTablePaths.length, "routeTable.ts contains duplicate route paths");
    assert.deepEqual(
      uniqueTablePaths,
      diskPaths,
      "routeTable.ts must stay in 1:1 sync with artifacts/api-server/src/legacy/routes/**/route.ts",
    );

    const archiveRoute = legacyRoutes.find(
      (route) => route.path === "/competition/score-conflict-archive",
    );
    assert.ok(archiveRoute, "score conflict archive route must be registered");
    assert.equal(resolvePolicy(archiveRoute.policy, "POST"), "score_entry");
  });

  await t.test("every handler keeps its reviewed access policy", () => {
    const actual = {};
    for (const route of legacyRoutes) {
      for (const method of getRouteMethods(route)) {
        actual[`${method} ${route.path}`] = resolvePolicy(route.policy, method);
      }
    }
    assert.deepEqual(
      actual,
      EXPECTED_ROUTE_POLICIES,
      "route access changed: review it, then update EXPECTED_ROUTE_POLICIES",
    );
  });

  await t.test("every registered handler has a valid policy and anonymous requests get 401", async () => {
    assert.ok(legacyRoutes.length >= 40, "expected the full registered API route table");
    let protectedHandlers = 0;
    const encounteredPolicies = new Set();
    setIdentity();

    for (const route of legacyRoutes) {
      assert.ok(route.path.startsWith("/"), `invalid route path: ${route.path}`);
      const methods = getRouteMethods(route);
      assert.ok(methods.length > 0, `route ${route.path} has no handler`);

      for (const method of methods) {
        const policy = resolvePolicy(route.policy, method);
        assert.ok(ACCESS_POLICIES.has(policy), `${method} ${route.path} has invalid policy ${policy}`);
        encounteredPolicies.add(policy);
        const callsBefore = handlerCallCount;
        const response = await requestRoute(route, method);
        const payload = await response.json();

        if (policy === "public" || policy === "public_token") {
          assert.equal(response.status, 200, `${method} ${route.path} should bypass the route guard`);
          assert.equal(payload.authorized, true);
          assert.equal(handlerCallCount, callsBefore + 1);
        } else {
          protectedHandlers++;
          assert.equal(response.status, 401, `${method} ${route.path} should reject anonymous requests`);
          assert.equal(payload.success, false);
          assert.equal(typeof payload.error, "string");
          assert.equal(handlerCallCount, callsBefore, `handler must not run on 401 for ${method} ${route.path}`);
        }
      }
    }

    assert.ok(protectedHandlers > 0);
    for (const policy of ACCESS_POLICIES) {
      assert.ok(encounteredPolicies.has(policy), `no registered route exercises ${policy}`);
    }
  });

  await t.test("authenticated users with insufficient roles get 403", async () => {
    const user = { id: "test-user" };
    setIdentity({
      user,
      profile: { id: user.id, role: "athlete", is_active: true },
    });

    for (const route of legacyRoutes) {
      for (const method of getRouteMethods(route)) {
        const policy = resolvePolicy(route.policy, method);
        const callsBefore = handlerCallCount;
        const response = await requestRoute(route, method);
        const payload = await response.json();
        const expectedStatus =
          policy === "public" || policy === "public_token" || policy === "authenticated"
            ? 200
            : 403;
        assert.equal(
          response.status,
          expectedStatus,
          `${method} ${route.path} with athlete role and policy ${policy}`,
        );
        if (expectedStatus === 403) {
          assert.equal(payload.success, false);
          assert.equal(handlerCallCount, callsBefore, `handler must not run on 403 for ${method} ${route.path}`);
        } else {
          assert.equal(handlerCallCount, callsBefore + 1);
        }
      }
    }
  });

  await t.test("role policies authorize only their documented roles", async () => {
    const encounteredPolicies = new Set();
    for (const route of legacyRoutes) {
      for (const method of getRouteMethods(route)) {
        const policy = resolvePolicy(route.policy, method);
        encounteredPolicies.add(policy);
        assert.ok(
          Object.hasOwn(ALLOWED_ROLES_BY_POLICY, policy) ||
            policy === "public" ||
            policy === "public_token",
          `${method} ${route.path} has no role matrix for policy ${policy}`,
        );

        for (const roleCase of ROLE_CASES) {
          const user = { id: `matrix-${roleCase.name}` };
          setIdentity({ user, profile: { id: user.id, ...roleCase.profile } });
          const callsBefore = handlerCallCount;
          const response = await requestRoute(route, method);
          const expectedStatus =
            policy === "public" || policy === "public_token"
              ? 200
              : roleCase.profile.is_active !== false &&
                  ALLOWED_ROLES_BY_POLICY[policy]?.includes(roleCase.name)
                ? 200
                : 403;
          assert.equal(
            response.status,
            expectedStatus,
            `${roleCase.name} ${method} ${route.path} (${policy})`,
          );
          assert.equal(
            handlerCallCount,
            expectedStatus === 200 ? callsBefore + 1 : callsBefore,
            `handler execution mismatch for ${roleCase.name} ${method} ${route.path}`,
          );
        }
      }
    }

    for (const policy of ACCESS_POLICIES) {
      assert.ok(encounteredPolicies.has(policy), `no route-method pair exercises ${policy}`);
    }

    for (const path of [
      "/email/belt-exam-invitation",
      "/email/belt-exam-results",
    ]) {
      const route = legacyRoutes.find((candidate) => candidate.path === path);
      assert.ok(route, `expected registered route ${path}`);
      for (const role of ["club", "coach"]) {
        const user = { id: `${role}-cannot-publish-belt-exam` };
        setIdentity({
          user,
          profile: { id: user.id, role, is_active: true },
        });
        assert.equal(
          (await requestRoute(route, "POST")).status,
          403,
          `${role} must not send belt-exam emails through ${path}`,
        );
      }
    }

    // Method-split routes apply distinct policies per HTTP verb.
    for (const path of [
      "/competition/compute-club-rankings",
      "/competition/compute-federal-rankings",
    ]) {
      const route = legacyRoutes.find((candidate) => candidate.path === path);
      assert.ok(route, `expected registered route ${path}`);
      setIdentity({
        user: { id: "athlete-rankings" },
        profile: { id: "athlete-rankings", role: "athlete", is_active: true },
      });
      assert.equal((await requestRoute(route, "GET")).status, 200, `athlete can GET ${path}`);
      assert.equal((await requestRoute(route, "POST")).status, 403, `athlete cannot POST ${path}`);
    }

    setIdentity({ user: { id: "newly-signed-up" }, profile: null });
    for (const route of legacyRoutes) {
      for (const method of getRouteMethods(route)) {
        const policy = resolvePolicy(route.policy, method);
        const expectedStatus =
          policy === "public" || policy === "public_token" || policy === "authenticated"
            ? 200
            : 403;
        assert.equal(
          (await requestRoute(route, method)).status,
          expectedStatus,
          `profileless user ${method} ${route.path} (${policy})`,
        );
      }
    }

    const inactiveStaff = { id: "inactive-staff" };
    setIdentity({
      user: inactiveStaff,
      profile: { id: inactiveStaff.id, role: "federation", is_active: false },
    });
    const staffRoute = routeForPolicy("staff");
    assert.equal((await requestRoute(staffRoute.route, staffRoute.method)).status, 403);

    const missingProfileUser = { id: "missing-profile" };
    setIdentity({ user: missingProfileUser, profile: null });
    const authenticatedRoute = routeForPolicy("authenticated");
    const staffOnlyRoute = routeForPolicy("staff");
    assert.equal((await requestRoute(authenticatedRoute.route, authenticatedRoute.method)).status, 200);
    assert.equal((await requestRoute(staffOnlyRoute.route, staffOnlyRoute.method)).status, 403);
  });

  await t.test("PSS transport credentials never authorize score writes by themselves", async () => {
    setIdentity();
    clientCreations.length = 0;
    const cronRoutes = routesForPolicy("staff_or_cron");
    const pssRoutes = routesForPolicy("pss_webhook");
    const staffRoute = routeForPolicy("staff");
    for (const { route, method } of cronRoutes) {
      assert.equal((await requestRoute(route, method, { authorization: "Bearer test-cron-secret" })).status, 200);
    }
    assert.equal(clientCreations.length, 0, "valid cron service key bypasses session lookup only on cron routes");
    const before = handlerCallCount;
    for (const { route, method } of pssRoutes) {
      for (const headers of [{ "x-api-key": "test-pss-secret" }, { authorization: "Bearer test-pss-secret" },
          { "x-api-key": "wrong-pss-secret" }, { authorization: "Bearer test-cron-secret" }]) {
        assert.equal((await requestRoute(route, method, headers)).status, 401);
      }
      assert.equal((await requestRoute(route, method, { "content-type": "application/json" },
        JSON.stringify({ api_key: "test-pss-secret" }))).status, 401);
    }
    assert.equal((await requestRoute(staffRoute.route, staffRoute.method, { "x-api-key": "test-pss-secret" })).status, 401);
    assert.equal((await requestRoute(cronRoutes[0].route, cronRoutes[0].method, { authorization: "Bearer test-pss-secret" })).status, 401);
    assert.equal(handlerCallCount, before);

    const user = { id: "pss-referee" };
    setIdentity({ user, profile: { id: user.id, role: "arbitre", is_active: true } });
    for (const { route, method } of pssRoutes) {
      const beforeRejected = handlerCallCount;
      for (const suppliedKey of ["wrong-pss-secret", "", null, 123]) {
        const rejected = await requestRoute(route, method, { "content-type": "application/json" },
          JSON.stringify({ api_key: suppliedKey }));
        assert.equal(rejected.status, 401);
      }
      assert.equal((await requestRoute(route, method, { authorization: "Bearer wrong-pss-secret" })).status, 401);
      assert.equal((await requestRoute(route, method, { authorization: "Bearer test-cron-secret" })).status, 401);
      assert.equal(handlerCallCount, beforeRejected);
      const payload = { api_key: "test-pss-secret", event: "score", match_id: "match-42" };
      const response = await requestRoute(route, method, { "content-type": "application/json" }, JSON.stringify(payload));
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).receivedBody, payload);
      assert.equal((await requestRoute(route, method, { "x-api-key": "wrong-pss-secret" })).status, 401);
      assert.equal((await requestRoute(route, method, { "x-api-key": "test-pss-secret" })).status, 200);
      assert.equal((await requestRoute(route, method)).status, 200, "JWT/cookie score identity works without optional transport key");
    }
    setIdentity({ user, profile: { id: user.id, role: "coach", is_active: true } });
    for (const { route, method } of pssRoutes) {
      assert.equal((await requestRoute(route, method, { "x-api-key": "test-pss-secret" })).status, 403);
    }
    try {
      delete process.env.CRON_SECRET;
      delete process.env.PSS_WEBHOOK_API_KEY;
      setIdentity();
      assert.equal((await requestRoute(cronRoutes[0].route, cronRoutes[0].method, { authorization: "Bearer test-cron-secret" })).status, 401);
      assert.equal((await requestRoute(pssRoutes[0].route, pssRoutes[0].method, { "x-api-key": "test-pss-secret" })).status, 401);
      setIdentity({ user, profile: { id: user.id, role: "arbitre", is_active: true } });
      const { route, method } = pssRoutes[0];
      const beforeUnset = handlerCallCount;
      assert.equal((await requestRoute(route, method, { "content-type": "application/json" }, JSON.stringify({ api_key: "" }))).status, 401);
      assert.equal((await requestRoute(route, method, { "x-api-key": "test-pss-secret" })).status, 401);
      assert.equal(handlerCallCount, beforeUnset);
    } finally {
      process.env.CRON_SECRET = "test-cron-secret";
      process.env.PSS_WEBHOOK_API_KEY = "test-pss-secret";
    }
    assert.equal(resolvePolicy({ GET: "authenticated", POST: "staff" }, "GET"), "authenticated");
    assert.equal(resolvePolicy({ GET: "authenticated" }, "POST"), "staff");
  });

  await t.test("PSS pins explicit verified Bearer identity and fails closed without fallback", async () => {
    const cookie = { id: "cookie-referee" }, bearer = { id: "bearer-referee" };
    const request = () => new Request("https://api.test/pss/webhook", {
      method: "POST", headers: { authorization: "Bearer fixture.jwt.token", "content-type": "application/json" }, body: "{}",
    });
    setIdentity({ user: cookie, bearerUser: bearer, profile: { id: bearer.id, role: "arbitre", is_active: true } });
    clientCreations.length = 0;
    const decision = await authorizePssScoreWrite(request());
    assert.equal(decision.authorized, true);
    assert.deepEqual(clientCreations, ["fixture.jwt.token"]);
    assert.equal((await decision.client.auth.getUser()).data.user.id, bearer.id);
    setIdentity({ user: cookie, profile: { id: cookie.id, role: "arbitre", is_active: true } });
    const invalid = await authorizePssScoreWrite(request());
    assert.equal(invalid.authorized, false);
    assert.equal(invalid.response.status, 401);
    setIdentity({ bearerUser: bearer, profile: { id: bearer.id, role: "arbitre", is_active: true, is_independent_organizer: true } });
    const independent = await authorizePssScoreWrite(request());
    assert.equal(independent.authorized, false);
    assert.equal(independent.response.status, 403);
    setIdentity({ bearerUser: bearer, profile: { id: cookie.id, role: "arbitre", is_active: true } });
    const mismatched = await authorizePssScoreWrite(request());
    assert.equal(mismatched.authorized, false);
    assert.equal(mismatched.response.status, 403);
    setIdentity({ bearerUser: bearer, profile: { id: bearer.id, role: "arbitre", is_active: true }, profileError: { message: "fixture" } });
    const failedLookup = await authorizePssScoreWrite(request());
    assert.equal(failedLookup.authorized, false);
    assert.equal(failedLookup.response.status, 403);
  });

  await t.test("Locked or unverified score accounts cannot use PSS or other score-entry routes", async () => {
    const user = { id: "locked-score-user" };
    for (const account_locked of [true, null, undefined]) {
      for (const profile of [{ role: "arbitre" }, { role: "federation", is_super_admin: true }]) {
        setIdentity({ user, profile: { ...profile, id: user.id, is_active: true, account_locked } });
        const req = new Request("https://api.test/pss/webhook", { method: "POST", body: "{}" });
        const result = await authorizePssScoreWrite(req);
        assert.equal(result.authorized, false);
        assert.equal(result.response.status, 403);
        const response = await enforceRoutePolicy(new Request("https://api.test/competition/auto-advance-bracket", { method: "POST", body: "{}" }), "score_entry");
        assert.equal(response.status, 403);
      }
    }
  });

  await t.test("Bearer JWTs and profile lookup failures are handled safely", async () => {
    setIdentity({
      bearerUser: { id: "bearer-user" },
      profile: { id: "bearer-user", role: "federation", is_active: true },
    });
    assert.equal(
      (await requestRoute(routeForPolicy("staff").route, "POST", {
        authorization: "Bearer test.jwt.token",
      })).status,
      200,
    );
    assert.ok(clientCreations.includes("test.jwt.token"));

    const profileErrorUser = { id: "profile-error" };
    setIdentity({
      user: profileErrorUser,
      profile: null,
      profileError: { message: "test profile lookup failure" },
    });
    const response = await requestRoute(routeForPolicy("staff").route, "POST");
    assert.equal(response.status, 403);
  });
});
