import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { isProtectedPath, resolveRedirect } from "../../artifacts/tkd365pro/src/lib/routeAccess.ts";

const knownRoutes = new Set([
  "/admin-system-config",
  "/athlete-dashboard",
  "/coach-dashboard",
  "/complete-profile",
  "/events-publics",
  "/federation-admin-dashboard",
  "/federation-partners",
  "/super-admin-hub",
  "/tkd365-landing",
]);

const authenticatedUser = (role) => ({
  email: "user@example.test",
  email_confirmed_at: "2026-01-01T00:00:00.000Z",
  user_metadata: { role },
});

const profile = (role, extra = {}) => ({
  role,
  is_active: true,
  profile_completed_at: "2026-01-01T00:00:00.000Z",
  ...extra,
});

const sourceRoot = fileURLToPath(new URL("../../artifacts/tkd365pro/src/", import.meta.url));
const appRoot = resolve(sourceRoot, "app");

function walkFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = resolve(directory, entry.name);
    return entry.isDirectory() ? walkFiles(fullPath) : [fullPath];
  });
}

const appPageFiles = walkFiles(appRoot).filter((file) => file.endsWith(`${sep}page.tsx`));
const appRoutes = new Set(appPageFiles.map((file) => {
  const relativePage = relative(appRoot, file).split(sep).join("/");
  const route = `/${relativePage.slice(0, -"/page.tsx".length)}`;
  return route === "/" ? "/" : route.replace(/\/+$/, "");
}));

test("registered internal pages are protected by default; explicit public pages and unknown paths are not", () => {
  assert.equal(isProtectedPath("/admin-system-config", knownRoutes), true);
  assert.equal(isProtectedPath("/events-publics", knownRoutes), false);
  assert.equal(isProtectedPath("/tkd365-landing", knownRoutes), false);
  assert.equal(isProtectedPath("/auth/callback", knownRoutes), false);
  assert.equal(isProtectedPath("/not-a-registered-page", knownRoutes), false);
});

test("every discovered app page is protected unless it is an explicit public or auth page", () => {
  const publicPages = [
    "/events-publics",
    "/federation-landing",
    "/clubs-directory",
    "/athlete-profiles-publiques",
    "/tkd365-landing",
    "/public-calendar",
    "/public-competition-results",
    "/public-results",
    "/public-spectator-view",
    "/spectator-bracket-view",
    "/tournament-public-results",
    "/casse-spectator-view",
    "/event-details",
    "/event-showcase",
    "/historical-leaderboard",
    "/category-leaderboard",
    "/club-medal-leaderboard",
    "/live-competition-results",
    "/live-match-countdown",
    "/live-matches",
    "/official-competition-results",
    "/official-final-standings",
    "/unified-competition-results",
    "/tv-ceremony",
    "/email-verification",
    "/complete-profile",
    "/sign-up-login-screen",
    "/reset-password",
    "/offline",
    "/auth/callback",
  ].filter((path) => appRoutes.has(path));
  const unprotectedRoutes = [...appRoutes]
    .filter((path) => !isProtectedPath(path, appRoutes))
    .sort();
  assert.deepEqual(unprotectedRoutes, publicPages.sort());
});

test("all statically discoverable internal links resolve to registered app pages", () => {
  const linkPattern = /\b(?:href|to|path|navigate|setLocation)\s*(?:=|\()\s*\{?\s*([`"'])(\/[^`"']*)/g;
  const unresolved = new Set();
  let referenceCount = 0;

  for (const file of walkFiles(sourceRoot).filter((path) => /\.(tsx?|jsx?)$/.test(path))) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(linkPattern)) {
      const routePrefix = match[2].split("${", 1)[0];
      const pathname = routePrefix.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
      if (!pathname.startsWith("/") || pathname.startsWith("//")) continue;
      if (/^\/(?:api|assets|images|fonts|storage|rest|auth\/v1|cdn-cgi)(?:\/|$)/.test(pathname)) continue;
      referenceCount += 1;
      if (pathname !== "/" && !appRoutes.has(pathname)) unresolved.add(pathname);
    }
  }

  assert.ok(referenceCount > 200, `expected to audit the app's static links, checked ${referenceCount}`);
  assert.deepEqual([...unresolved].sort(), []);
});

test("anonymous users are sent to login for a registered private page", () => {
  assert.equal(
    resolveRedirect("/admin-system-config", null, null, "", knownRoutes),
    "/sign-up-login-screen?redirect=%2Fadmin-system-config",
  );
});

test("authenticated users without a database profile fail closed", () => {
  assert.equal(
    resolveRedirect("/admin-system-config", authenticatedUser("federation"), null, "", knownRoutes),
    "/complete-profile",
  );
});

test("database role overrides user-editable auth metadata", () => {
  assert.equal(
    resolveRedirect(
      "/admin-system-config",
      authenticatedUser("federation"),
      profile("athlete"),
      "",
      knownRoutes,
    ),
    "/athlete-dashboard",
  );
});

test("super-admin pages reject non-super-admin profiles", () => {
  assert.equal(
    resolveRedirect(
      "/super-admin-hub",
      authenticatedUser("federation"),
      profile("federation"),
      "",
      knownRoutes,
    ),
    "/federation-admin-dashboard",
  );
});

test("super-admin profiles can access super-admin pages", () => {
  assert.equal(
    resolveRedirect(
      "/super-admin-hub",
      authenticatedUser("athlete"),
      profile("athlete", { is_super_admin: true }),
      "",
      knownRoutes,
    ),
    null,
  );
});

test("the federal partner directory is limited to federation profiles and super admins", () => {
  assert.equal(
    resolveRedirect(
      "/federation-partners",
      authenticatedUser("federation"),
      profile("federation"),
      "",
      knownRoutes,
    ),
    null,
  );
  assert.equal(
    resolveRedirect(
      "/federation-partners",
      authenticatedUser("ligue"),
      profile("ligue"),
      "",
      knownRoutes,
    ),
    "/federation-admin-dashboard",
  );
  assert.equal(
    resolveRedirect(
      "/federation-partners",
      authenticatedUser("athlete"),
      profile("athlete", { is_super_admin: true }),
      "",
      knownRoutes,
    ),
    null,
  );
  assert.equal(
    resolveRedirect(
      "/federation-partners",
      authenticatedUser("federation"),
      profile("federation", { is_active: false }),
      "",
      knownRoutes,
    ),
    "/federation-admin-dashboard",
  );
});

test("coach access is decided from the database role, not auth metadata", () => {
  assert.equal(
    resolveRedirect(
      "/coach-dashboard",
      authenticatedUser("athlete"),
      profile("coach"),
      "",
      knownRoutes,
    ),
    null,
  );
});
