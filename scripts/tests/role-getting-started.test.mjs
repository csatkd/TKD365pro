import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const workspaceRoot = fileURLToPath(new URL("../..", import.meta.url));
const appRoot = join(workspaceRoot, "artifacts/tkd365pro/src/app");
const [{ ROLE_GETTING_STARTED, getRoleGettingStartedTip }, progress, { resolveRedirect }] = await Promise.all([
  import("../../artifacts/tkd365pro/src/lib/roleGettingStarted.ts"),
  import("../../artifacts/tkd365pro/src/lib/roleGettingStartedProgress.ts"),
  import("../../artifacts/tkd365pro/src/lib/routeAccess.ts"),
]);

const expectedRoles = ["federation", "ligue", "club", "arbitre", "athlete"];
const dashboardByRole = {
  federation: "federation-admin-dashboard",
  ligue: "federation-admin-dashboard",
  club: "club-dashboard",
  arbitre: "referee-dashboard",
  athlete: "athlete-dashboard",
};

class MemoryStorage {
  values = new Map();

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.values.set(key, value);
  }
}

test("the five roles receive three distinct, reachable guide steps", () => {
  assert.deepEqual(Object.keys(ROLE_GETTING_STARTED).sort(), [...expectedRoles].sort());

  const routeNames = readdirSync(appRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(appRoot, entry.name, "page.tsx")))
    .map((entry) => entry.name);
  const routePaths = new Set(routeNames.map((name) => `/${name}`));

  for (const role of expectedRoles) {
    const guide = ROLE_GETTING_STARTED[role];
    assert.ok(guide.label, `${role} needs a guide label`);
    assert.ok(guide.introduction, `${role} needs an introduction`);
    assert.equal(guide.steps.length, 3, `${role} must have exactly three steps`);
    assert.equal(
      new Set(guide.steps.map((step) => step.id)).size,
      3,
      `${role} step IDs must be unique`,
    );

    for (const step of guide.steps) {
      assert.ok(step.title && step.description && step.tip, `${role}/${step.id} needs content`);
      assert.ok(routePaths.has(step.href), `${role}/${step.id} links to missing page ${step.href}`);
      assert.equal(
        resolveRedirect(
          step.href,
          { email_confirmed_at: "2026-01-01", user_metadata: { role } },
        { profile_completed_at: "2026-01-01", role, is_active: true },
        ),
        null,
        `${role} is redirected away from ${step.href}`,
      );
    }

  assert.equal(
    resolveRedirect(
      "/federation-staff-management",
      { email_confirmed_at: "2026-01-01", user_metadata: { role: "athlete" } },
      { profile_completed_at: "2026-01-01", role: "federation" },
    ),
    null,
    "the federation staff page uses the database federation role",
  );
  assert.equal(
    resolveRedirect(
      "/federation-staff-management",
      { email_confirmed_at: "2026-01-01", user_metadata: { role: "federation" } },
      { profile_completed_at: "2026-01-01", role: "athlete" },
    ),
    "/athlete-dashboard",
    "editable federation metadata cannot grant access to staff management",
  );

    const dashboard = readFileSync(
      join(appRoot, dashboardByRole[role], "page.tsx"),
      "utf8",
    );
    assert.match(dashboard, /<RoleGettingStarted\s*\/>/, `${role} dashboard must show its guide`);
  }

  const topBar = readFileSync(
    join(workspaceRoot, "artifacts/tkd365pro/src/components/TopBar.tsx"),
    "utf8",
  );
  assert.match(topBar, /<RoleContextualTip pathname=\{pathname\}\s*\/>/);

  const guideComponent = readFileSync(
    join(workspaceRoot, "artifacts/tkd365pro/src/components/RoleGettingStarted.tsx"),
    "utf8",
  );
  assert.match(guideComponent, /grid gap-2 md:grid-cols-3/);
});

test("progress survives a reload and stays scoped to the account and role", () => {
  const storage = new MemoryStorage();
  const validStepIds = ["first", "second", "third"];

  assert.equal(
    progress.saveRoleGettingStartedProgress(storage, "account-a", "club", ["first", "third"]),
    true,
  );
  assert.deepEqual(
    progress.loadRoleGettingStartedProgress(storage, "account-a", "club", validStepIds),
    { completedStepIds: ["first", "third"], storageAvailable: true },
  );
  assert.deepEqual(
    progress.loadRoleGettingStartedProgress(storage, "account-b", "club", validStepIds),
    { completedStepIds: [], storageAvailable: true },
  );
  assert.deepEqual(
    progress.loadRoleGettingStartedProgress(storage, "account-a", "athlete", validStepIds),
    { completedStepIds: [], storageAvailable: true },
  );
  assert.notEqual(
    progress.getRoleGettingStartedStorageKey("account-a", "club"),
    progress.getRoleGettingStartedStorageKey("account-b", "club"),
  );
  const accountAKey = progress.getRoleGettingStartedStorageKey("account-a", "club");
  assert.equal(progress.isRoleGettingStartedProgressReady("account-a", "club", accountAKey), true);
  assert.equal(progress.isRoleGettingStartedProgressReady("account-b", "club", accountAKey), false);
  assert.equal(progress.isRoleGettingStartedProgressReady("account-a", "athlete", accountAKey), false);
});

test("every role guide waits for the matching account and role progress to load", () => {
  for (const role of expectedRoles) {
    const loadedKey = progress.getRoleGettingStartedStorageKey("account-a", role);
    assert.equal(
      progress.canRenderRoleGettingStarted(
        "account-a",
        role,
        Boolean(ROLE_GETTING_STARTED[role]),
        loadedKey,
      ),
      true,
      `${role} guide should render after its own progress loads`,
    );
    assert.equal(
      progress.canRenderRoleGettingStarted(
        "account-a",
        role,
        Boolean(ROLE_GETTING_STARTED[role]),
        progress.getRoleGettingStartedStorageKey("account-b", role),
      ),
      false,
      `${role} must not briefly show another account's progress`,
    );
  }

  assert.equal(
    progress.canRenderRoleGettingStarted(
      "account-a",
      "federation",
      false,
      progress.getRoleGettingStartedStorageKey("account-a", "federation"),
    ),
    false,
    "roles without a guide should not render an empty guide",
  );
  assert.equal(
    progress.canRenderRoleGettingStarted(
      null,
      "federation",
      true,
      progress.getRoleGettingStartedStorageKey("account-a", "federation"),
    ),
    false,
    "the guide must wait until a profile is available",
  );
});

test("contextual tips and next steps match each role's guide", () => {
  for (const role of expectedRoles) {
    const guide = ROLE_GETTING_STARTED[role];
    for (const [index, step] of guide.steps.entries()) {
      const contextualTip = getRoleGettingStartedTip(role, `${step.href}/`);
      assert.equal(contextualTip?.guide, guide);
      assert.equal(contextualTip?.step.id, step.id);
      assert.equal(
        contextualTip?.nextStep?.id ?? null,
        guide.steps[index + 1]?.id ?? null,
        `${role}/${step.id} must point to the next step in the same role guide`,
      );
    }
    assert.equal(getRoleGettingStartedTip(role, "/not-a-guide-page"), null);
  }
  assert.equal(getRoleGettingStartedTip("unknown-role", "/"), null);
});

test("invalid saved steps are discarded and unavailable storage is reported", () => {
  const storage = new MemoryStorage();
  const key = progress.getRoleGettingStartedStorageKey("account-a", "federation");
  storage.setItem(key, JSON.stringify({ completedStepIds: ["staff", "removed-step", 42] }));

  assert.deepEqual(
    progress.loadRoleGettingStartedProgress(storage, "account-a", "federation", ["staff", "results"]),
    { completedStepIds: ["staff"], storageAvailable: true },
  );

  const unavailableStorage = {
    getItem() {
      throw new Error("storage blocked");
    },
    setItem() {
      throw new Error("storage blocked");
    },
  };
  assert.deepEqual(
    progress.loadRoleGettingStartedProgress(unavailableStorage, "account-a", "club", ["members"]),
    { completedStepIds: [], storageAvailable: false },
  );
  assert.equal(
    progress.saveRoleGettingStartedProgress(unavailableStorage, "account-a", "club", ["members"]),
    false,
  );
});

test("inactive referee must not reach the guide scoring destination", () => {
  assert.equal(resolveRedirect("/arbitre-live-scoring",
    { email_confirmed_at: "2026-01-01", user_metadata: { role: "arbitre" } },
    { profile_completed_at: "2026-01-01", role: "arbitre", is_active: false }),
    "/referee-dashboard");
});
