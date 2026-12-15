import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mock, test } from "node:test";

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

mock.module("../../artifacts/api-server/src/legacy/supabaseServer.ts", {
  exports: {
    createClient: async (explicitBearerToken) => {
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
    },
  },
});

const [{ enforceRoutePolicy, resolvePolicy }, { legacyRoutes }, { createLegacyRouter }] =
  await Promise.all([
    import("../../artifacts/api-server/src/legacy/routeAuth.ts"),
    import("../../artifacts/api-server/src/legacy/routeTable.ts"),
    import("../../artifacts/api-server/src/legacy/router.ts"),
  ]);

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

function setIdentity({ user = null, profile = null, bearerUser = null, profileError = null } = {}) {
  authState = {
    cookieUser: user,
    bearerUser,
    profile,
    profileError,
  };
}

function mockRouteHandlers() {
  for (const route of legacyRoutes) {
    const handlers = {};
    for (const method of METHODS) {
      if (typeof route.mod[method] === "function") {
        handlers[method] = async () =>
          new Response(JSON.stringify({ authorized: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
      }
    }
    route.mod = handlers;
  }
}

function getRouteMethods(route) {
  return METHODS.filter((method) => typeof route.mod[method] === "function");
}

function routeForPolicy(policy) {
  for (const route of legacyRoutes) {
    for (const method of getRouteMethods(route)) {
      if (resolvePolicy(route.policy, method) === policy) return { route, method };
    }
  }
  assert.fail(`No route registered for policy ${policy}`);
}

test("API route policies reject unauthorized roles and allow authorized access", async (t) => {
  mockRouteHandlers();
  const app = express();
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
  const requestRoute = (route, method, headers = {}) =>
    fetch(`${baseUrl}/api${route.path}`, { method, headers });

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
        const response = await requestRoute(route, method);

        if (policy === "public" || policy === "public_token") {
          assert.equal(response.status, 200, `${method} ${route.path} should bypass the route guard`);
        } else {
          protectedHandlers++;
          assert.equal(response.status, 401, `${method} ${route.path} should reject anonymous requests`);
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
        const response = await requestRoute(route, method);
        const expectedStatus =
          policy === "public" || policy === "public_token" || policy === "authenticated"
            ? 200
            : 403;
        assert.equal(
          response.status,
          expectedStatus,
          `${method} ${route.path} with athlete role and policy ${policy}`,
        );
      }
    }
  });

  await t.test("role policies authorize only their documented roles", async () => {
    const cases = [
      ["authenticated", { role: "athlete", is_active: true }],
      ["staff", { role: "federation", is_active: true }],
      ["staff", { role: "ligue", is_active: true }],
      ["staff", { role: "athlete", is_active: true, is_admin: true }],
      ["staff", { role: "athlete", is_active: true, is_super_admin: true }],
      ["staff_or_referee", { role: "arbitre", is_active: true }],
      ["score_entry", { role: "arbitre", is_active: true }],
      ["score_entry", { role: "athlete", is_active: true, is_super_admin: true }],
      ["staff_or_club", { role: "club", is_active: true }],
      ["staff_or_coach", { role: "club", is_active: true }],
      ["staff_or_coach", { role: "coach", is_active: true }],
      ["staff_or_coach", { role: "maitre", is_active: true }],
      ["staff_or_maitre", { role: "maitre", is_active: true }],
      ["staff_or_maitre", { role: "federation", is_active: true }],
      ["staff_or_cron", { role: "federation", is_active: true }],
      ["pss_webhook", { role: "arbitre", is_active: true }],
    ];

    for (const [policy, profile] of cases) {
      const { route, method } = routeForPolicy(policy);
      const user = { id: `user-${policy}-${profile.role}` };
      setIdentity({ user, profile: { id: user.id, ...profile } });
      const response = await requestRoute(route, method);
      assert.equal(response.status, 200, `${policy} should accept ${profile.role}`);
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

  await t.test("cron and PSS secrets bypass Supabase session checks", async () => {
    setIdentity();
    clientCreations.length = 0;
    const cronRoute = routeForPolicy("staff_or_cron");
    const pssRoute = routeForPolicy("pss_webhook");

    assert.equal(
      (await requestRoute(cronRoute.route, cronRoute.method, {
        authorization: "Bearer test-cron-secret",
      })).status,
      200,
    );
    assert.equal(
      (await requestRoute(pssRoute.route, pssRoute.method, {
        "x-api-key": "test-pss-secret",
      })).status,
      200,
    );
    assert.equal(clientCreations.length, 0, "valid service secrets must bypass session lookup");

    const bodyKeyResponse = await enforceRoutePolicy(
      new Request("https://api.test/pss/webhook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ api_key: "test-pss-secret" }),
      }),
      "pss_webhook",
    );
    assert.equal(bodyKeyResponse, null, "PSS key in JSON body should be accepted without consuming the request");

    assert.equal(resolvePolicy({ GET: "authenticated", POST: "staff" }, "GET"), "authenticated");
    assert.equal(resolvePolicy({ GET: "authenticated" }, "POST"), "staff");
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
