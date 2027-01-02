import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { canAccessProtectedPathForProfile, canEnterMatchScores, isProtectedPath, resolveRedirect } from "../../artifacts/tkd365pro/src/lib/routeAccess.ts";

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

test("every navigation destination has an explicit and relevant menu category", () => {
  const topBarPath = resolve(sourceRoot, "components/TopBar.tsx");
  const topBar = readFileSync(topBarPath, "utf8");
  const readBlock = (start, end) => {
    const startIndex = topBar.indexOf(start);
    assert.notEqual(startIndex, -1, `missing navigation block: ${start}`);
    const endIndex = topBar.indexOf(end, startIndex + start.length);
    assert.notEqual(endIndex, -1, `missing end marker for navigation block: ${start}`);
    return topBar.slice(startIndex + start.length, endIndex);
  };

  const mainLinks = readBlock("const navLinks = [", "];\n\nconst restoredNavLinks:");
  const restoredLinks = readBlock("const restoredNavLinks: typeof navLinks = [", "];\n\nnavLinks.push");
  const baseGroups = readBlock("const navGroups = [", "];\n\n// Give every new destination");
  const supplementalGroups = readBlock(
    "const supplementalNavKeysByGroup: Record<string, string[]> = {",
    "\n};\n\nconst navGroupOwnerByKey",
  );
  const menuEntries = [mainLinks, restoredLinks].flatMap((block) =>
    [...block.matchAll(/href:\s*'([^']+)',\s*key:\s*'([^']+)'/g)].map((match) => ({
      href: match[1],
      key: match[2],
    })),
  );
  const menuKeys = new Set(menuEntries.map((entry) => entry.key));
  const menuHrefs = new Set(menuEntries.map((entry) => entry.href));
  const categorizedKeys = new Set([
    ...[...baseGroups.matchAll(/'(nav-[^']+)'/g)].map((match) => match[1]),
    ...[...supplementalGroups.matchAll(/'(nav-[^']+)'/g)].map((match) => match[1]),
  ]);
  const uncategorized = [...menuKeys].filter((key) => !categorizedKeys.has(key)).sort();

  assert.ok(menuEntries.length > 400, "the navigation audit must include the main and restored menu links");
  assert.equal(menuKeys.size, menuEntries.length, "every menu entry needs a unique key");
  assert.equal(menuHrefs.size, menuEntries.length, "every page should appear only once in the global menu");
  assert.deepEqual(uncategorized, [], "every page must be deliberately assigned to a menu group");
  assert.doesNotMatch(
    topBar,
    /return group\.label === 'Compétitions' && !alreadyGroupedNavKeys\.has\(link\.key\)/,
    "new pages must not silently fall into the Compétitions category",
  );

  const groupKeys = (label) => {
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const group = supplementalGroups.match(new RegExp(`(?:'${escapedLabel}'|${escapedLabel}):\\s*\\[([\\s\\S]*?)\\]`));
    assert.ok(group, `expected supplemental category ${label}`);
    return new Set([...group[1].matchAll(/'(nav-[^']+)'/g)].map((match) => match[1]));
  };
  assert.ok(groupKeys("Espaces").has("nav-athlete-competition-search-register"));
  assert.ok(groupKeys("Athlètes & Membres").has("nav-athlete-competition-registration-form"));
  assert.ok(groupKeys("Événements & Docs").has("nav-event-showcase"));
  assert.ok(groupKeys("Compétitions").has("nav-competition-archive-gate"));

  const subgroupDefinitions = readBlock("const competitionSubgroupDefinitions = [", "] as const");
  const subgroupIds = new Set([...subgroupDefinitions.matchAll(/id:\s*'([^']+)'/g)].map((match) => match[1]));
  for (const id of ["kyorugi", "poomsae", "casse", "results"]) {
    assert.ok(subgroupIds.has(id), `the Compétitions menu needs its ${id} subgroup`);
  }
  const competitionClassifier = readBlock(
    "function getCompetitionSubgroupId(",
    "\nfunction groupCompetitionLinks",
  );
  const resultsCheck = competitionClassifier.indexOf("return 'results'");
  const disciplineCheck = competitionClassifier.indexOf("const disciplines =");
  assert.ok(resultsCheck >= 0 && resultsCheck < disciplineCheck, "final results must be grouped before discipline matches");
  assert.match(competitionClassifier, /medaille/, "medal pages belong in Résultats");
});

test("all navigation themes expose nested submenus and touch-friendly responsive controls", () => {
  const topBar = readFileSync(resolve(sourceRoot, "components/TopBar.tsx"), "utf8");
  for (const label of [
    "Espaces",
    "Athlètes & Membres",
    "Événements & Docs",
    "Clubs & Formations",
    "Administration",
    "Outils",
    "Staff & Métriques",
  ]) {
    assert.ok(topBar.includes(`  "${label}": [`) || topBar.includes(`  '${label}': [`) || topBar.includes(`  ${label}: [`), `missing thematic submenus for ${label}`);
  }
  assert.match(topBar, /groupThematicLinks\(group\.label, group\.links\)/);
  assert.match(topBar, /fixed left-1\/2 top-\[4\.5rem\]/, "desktop mega-menu must stay within the viewport");
  assert.match(topBar, /max-h-\[calc\(100dvh-10rem\)\] overflow-y-auto/, "long menus must scroll inside the viewport");
  assert.match(topBar, /min-h-\[44px\]/, "navigation controls must provide touch-friendly targets");
  assert.match(topBar, /aria-expanded=\{open\}/, "nested menu state must be exposed to assistive technology");
  assert.match(topBar, /pattern: \/event\|competition day\|checkin\|checkout\|pointage\//, "event subgroup patterns must match normalized paths");
  assert.match(topBar, /pattern: \/super admin\|master admin\//, "super-admin subgroup patterns must match normalized paths");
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


test("coach and athlete route boundaries remain role-scoped", () => {
  const coach = profile("coach");
  const athlete = profile("athlete");

  assert.equal(canAccessProtectedPathForProfile("/coach-dashboard", coach), true);
  assert.equal(canAccessProtectedPathForProfile("/coach-workspace", coach), true);
  assert.equal(canAccessProtectedPathForProfile("/athlete-dashboard", coach), false);
  assert.equal(canAccessProtectedPathForProfile("/federation-partners", coach), false);
  assert.equal(canAccessProtectedPathForProfile("/super-admin-hub", coach), false);

  assert.equal(canAccessProtectedPathForProfile("/athlete-dashboard", athlete), true);
  assert.equal(canAccessProtectedPathForProfile("/athlete-competition-hub", athlete), true);
  assert.equal(canAccessProtectedPathForProfile("/coach-dashboard", athlete), false);
  assert.equal(canAccessProtectedPathForProfile("/club-finance", athlete), false);
  assert.equal(canAccessProtectedPathForProfile("/super-admin-hub", athlete), false);
});

test("score-entry route access requires an active authorized referee or super admin", () => {
  assert.equal(canEnterMatchScores(profile("arbitre")), true);
  assert.equal(canEnterMatchScores(profile("athlete", { is_super_admin: true })), true);
  assert.equal(canEnterMatchScores(profile("coach")), false);
  assert.equal(canEnterMatchScores(profile("athlete")), false);
  assert.equal(canEnterMatchScores(profile("arbitre", { is_independent_organizer: true })), false);
  assert.equal(canEnterMatchScores(profile("arbitre", { is_active: false })), false);
  assert.equal(canEnterMatchScores(profile("arbitre", { is_active: null })), false);
});
