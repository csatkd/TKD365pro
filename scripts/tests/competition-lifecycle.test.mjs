import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  allPrerequisiteChecksPassed,
  evaluateCategoryWinners,
  validateStandardFinalResultRankings,
  validateClubRankingSnapshot,
  validateRegistrationResultCoverage,
  validateOptionalRegistrationResultCoverage,
} from "../../artifacts/api-server/src/legacy/routes/competition/workflow-transition/lifecycle-guards.ts";
import { restoreUnauditedWorkflowTransition } from "../../artifacts/api-server/src/legacy/routes/competition/workflow-transition/audit-recovery.ts";
import {
  PHASE_CONFIG,
  evaluateGuards,
} from "../../artifacts/api-server/src/legacy/competitionStateMachine.ts";
import { syncCompetitionCategoriesNonDestructive } from "../../artifacts/tkd365pro/src/lib/competitionCategoriesSync.ts";
import {
  mapCompetitionDayParticipants,
  mapCompetitionDaySlots,
  mapKyorugiMatches,
  mapScoringBouts,
} from "../../artifacts/tkd365pro/src/lib/competitionDayExecution.ts";
import {
  completedStepsForPhase,
  getWorkflowGuardState,
} from "../../artifacts/tkd365pro/src/lib/competitionWorkflowProgress.ts";
import {
  partitionArchiveCompetitions,
  retryArchivedCompetitionLegacySync,
} from "../../artifacts/tkd365pro/src/lib/competitionArchiveRecovery.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const routeTable = readFileSync(path.join(root, "artifacts/api-server/src/legacy/routeTable.ts"), "utf8");
const transitionRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts"),
  "utf8",
);
const publicationPage = readFileSync(
  path.join(root, "artifacts/tkd365pro/src/app/results-publication-gate/page.tsx"),
  "utf8",
);
const casseMigration = readFileSync(
  path.join(root, "supabase/fixes/20261224_casse_results_lifecycle.sql"),
  "utf8",
);
const clubRankingMigration = readFileSync(
  path.join(root, "supabase/fixes/20261229_phase385_reconciliation.sql"),
  "utf8",
);
const phase386Probe = readFileSync(
  path.join(root, "scripts/schema/phase386-probes.sql"),
  "utf8",
);
const medalRefreshMigration = readFileSync(
  path.join(root, "supabase/fixes/20261224_allow_published_medal_refresh.sql"),
  "utf8",
);
const kyorugiLifecycleCheck = readFileSync(
  path.join(root, "scripts/src/check-supabase-kyorugi-lifecycle.ts"),
  "utf8",
);
const casseScoringPage = readFileSync(
  path.join(root, "artifacts/tkd365pro/src/app/staff-casse-scoring/page.tsx"),
  "utf8",
);
const casseResultsPage = readFileSync(
  path.join(root, "artifacts/tkd365pro/src/app/casse-final-results/page.tsx"),
  "utf8",
);
const liveResultsPage = readFileSync(
  path.join(root, "artifacts/tkd365pro/src/app/staff-live-match-results/page.tsx"),
  "utf8",
);
const archivePage = readFileSync(
  path.join(root, "artifacts/tkd365pro/src/app/competition-archive-gate/page.tsx"),
  "utf8",
);

function createArchiveRecoveryClient({
  phase = "archived",
  snapshot = { archived_at: "2026-12-16T12:00:00.000Z" },
  updateResult = { id: "competition-a" },
  workflowError = null,
  snapshotError = null,
  updateError = null,
} = {}) {
  const calls = [];
  const client = {
    from(table) {
      const chain = {
        select(columns) {
          calls.push({ table, operation: "select", columns });
          return chain;
        },
        update(values) {
          calls.push({ table, operation: "update", values });
          return chain;
        },
        eq(column, value) {
          calls.push({ table, operation: "eq", column, value });
          return chain;
        },
        or(filters) {
          calls.push({ table, operation: "or", filters });
          return chain;
        },
        async maybeSingle() {
          if (table === "competition_workflow_states") {
            return { data: phase ? { phase } : null, error: workflowError };
          }
          if (table === "competition_archive_snapshots") {
            return { data: snapshot, error: snapshotError };
          }
          return { data: updateResult, error: updateError };
        },
      };
      return chain;
    },
  };
  return { client, calls };
}

test("empty final results cannot pass publication or archival", () => {
  assert.deepEqual(evaluateCategoryWinners([]), {
    passed: false,
    categoryCount: 0,
    incompleteCategoryCount: 0,
  });
});

test("every event and category needs a first-place gold result", () => {
  const result = evaluateCategoryWinners([
    { event_type: "Kyorugi", category_name: "-58kg", final_rank: 1, medal: "gold" },
    { event_type: "Kyorugi", category_name: "-58kg", final_rank: 2, medal: "silver" },
    { event_type: "Poomsae", category_name: "Dan 1", final_rank: 1, medal: "gold" },
  ]);
  assert.deepEqual(result, { passed: true, categoryCount: 2, incompleteCategoryCount: 0 });
});

test("a missing winner in one category blocks the whole transition", () => {
  const result = evaluateCategoryWinners([
    { event_type: "Kyorugi", category_name: "-58kg", final_rank: 1, medal: "gold" },
    { event_type: "Kyorugi", category_name: "-63kg", final_rank: 2, medal: "silver" },
  ]);
  assert.deepEqual(result, { passed: false, categoryCount: 2, incompleteCategoryCount: 1 });
});

test("first place without a gold medal is not treated as an official winner", () => {
  const result = evaluateCategoryWinners([
    { event_type: "Kyorugi", category_name: "-58kg", final_rank: 1, medal: "silver" },
  ]);
  assert.equal(result.passed, false);
  assert.equal(result.incompleteCategoryCount, 1);
});

test("a failed prerequisite read cannot be treated as a passing gate", () => {
  assert.equal(allPrerequisiteChecksPassed([{ passed: true }, { passed: false }]), false);
  assert.equal(allPrerequisiteChecksPassed([{ passed: true }, { passed: true }]), true);
});

test("publication and ranking POST routes retain the server-side staff policy", () => {
  assert.match(routeTable, /\{ path: '\/competition\/workflow-transition', mod: r\d+, policy: 'staff' \}/);
  assert.match(
    routeTable,
    /\{ path: '\/competition\/compute-club-rankings', mod: r\d+, policy: \{ GET: 'authenticated', POST: 'staff' \} \}/,
  );
  assert.match(
    routeTable,
    /\{ path: '\/competition\/compute-federal-rankings', mod: r\d+, policy: \{ GET: 'authenticated', POST: 'staff' \} \}/,
  );
});

test("publication and archival cannot be forced through the transition API", () => {
  assert.match(
    transitionRoute,
    /forceRequested && \(target_phase === 'published' \|\| target_phase === 'archived'\)/,
  );
});

function workflowRecoveryClient(initialRows, failCompensation = false) {
  const rows = structuredClone(initialRows);
  return {
    rows,
    from(table) {
      assert.equal(table, "competition_workflow_states");
      const filters = [];
      let operation = "read";
      let payload;
      const builder = {
        update(value) { operation = "update"; payload = value; return this; },
        delete() { operation = "delete"; return this; },
        eq(column, value) {
          filters.push(row => row[column] === value);
          return this;
        },
        select() {
          if (failCompensation) {
            return Promise.resolve({ data: null, error: { message: "compensation denied" } });
          }
          const matches = rows.filter(row => filters.every(filter => filter(row)));
          if (operation === "update") {
            for (const row of matches) Object.assign(row, payload);
          } else if (operation === "delete") {
            const ids = new Set(matches.map(row => row.id));
            for (let index = rows.length - 1; index >= 0; index--) {
              if (ids.has(rows[index].id)) rows.splice(index, 1);
            }
          }
          return Promise.resolve({ data: matches.map(row => ({ id: row.id })), error: null });
        },
      };
      return builder;
    },
  };
}

test("an audit insert failure restores the prior workflow phase", async () => {
  const prior = {
    id: "state-1",
    phase: "closed",
    completed_steps: ["open"],
    last_transition_at: "before",
    last_transition_by: "user-old",
    notes: "previous note",
  };
  const client = workflowRecoveryClient([{
    ...prior,
    phase: "draws",
    completed_steps: ["open", "closed"],
    last_transition_at: "transition-time",
    last_transition_by: "user-new",
    notes: "forced reason",
  }]);

  const result = await restoreUnauditedWorkflowTransition(client, {
    stateId: prior.id,
    insertedByThisRequest: false,
    transitionedAt: "transition-time",
    targetPhase: "draws",
    previousState: prior,
  });

  assert.deepEqual(result, { restored: true, error: null });
  assert.deepEqual(client.rows, [prior]);
});

test("a failed or stale compensation is reported as requiring manual recovery", async () => {
  const client = workflowRecoveryClient([{
    id: "state-1",
    phase: "draws",
    last_transition_at: "transition-time",
  }], true);

  const result = await restoreUnauditedWorkflowTransition(client, {
    stateId: "state-1",
    insertedByThisRequest: false,
    transitionedAt: "transition-time",
    targetPhase: "draws",
    previousState: {
      id: "state-1",
      phase: "closed",
      completed_steps: ["open"],
      last_transition_at: "before",
      last_transition_by: "user-old",
      notes: null,
    },
  });

  assert.deepEqual(result, { restored: false, error: "compensation denied" });
  assert.equal(client.rows[0].phase, "draws");
});

test("a newly initialized state is removed if its transition audit cannot be written", async () => {
  const client = workflowRecoveryClient([{
    id: "state-new",
    phase: "open",
    last_transition_at: "transition-time",
  }]);
  const result = await restoreUnauditedWorkflowTransition(client, {
    stateId: "state-new",
    insertedByThisRequest: true,
    transitionedAt: "transition-time",
    targetPhase: "open",
    previousState: null,
  });

  assert.deepEqual(result, { restored: true, error: null });
  assert.deepEqual(client.rows, []);
});

test("competition gates use competition entries and publication/archive callers validate the API result", () => {
  const closedGate = transitionRoute.match(/if \(targetPhase === 'closed'\) \{([\s\S]*?)\n  \}/)?.[1] ?? "";
  assert.match(closedGate, /from\('athlete_competition_entries'\)/);
  assert.doesNotMatch(closedGate, /from\('event_registrations'\)/);
  assert.match(transitionRoute, /from\('competition_public_entries'\)[\s\S]*?payment_status', 'pending_verification'/);
  assert.match(transitionRoute, /failedRead\('no_pending_payments'/);
  assert.match(publicationPage, /competition_id: selectedComp,\s*target_phase: 'published'/);
  assert.match(publicationPage, /data\?\.success !== true \|\| data\?\.to_phase !== 'published'/);
  assert.match(archivePage, /target_phase: 'archived'/);
  assert.match(archivePage, /payload\?\.success !== true \|\| payload\?\.to_phase !== 'archived'/);
  assert.match(archivePage, /Le cycle est archivé, mais la fiche de compétition n’a pas été synchronisée/);
  assert.match(archivePage, /workflowPhase: 'archived'/);
  assert.match(archivePage, /setCompetitions\(\(prev\) => prev\.filter/);
});

test("archived competitions with an unsynced legacy flag remain in a separate recovery list", () => {
  const workflowStates = [
    { competition_id: "published-a", phase: "published" },
    { competition_id: "archived-pending", phase: "archived" },
    { competition_id: "archived-done", phase: "archived" },
    { competition_id: "not-eligible", phase: "results" },
  ];
  const competitions = [
    { id: "published-a", is_archived: false },
    { id: "archived-pending", is_archived: null },
    { id: "archived-done", is_archived: true },
    { id: "not-eligible", is_archived: false },
  ];

  const partitioned = partitionArchiveCompetitions(workflowStates, competitions);
  assert.deepEqual(partitioned.published.map(({ id }) => id), ["published-a"]);
  assert.deepEqual(partitioned.pendingSync.map(({ id }) => id), ["archived-pending"]);
  assert.match(archivePage, /\.in\('phase', \['published', 'archived'\]\)/);
  assert.match(archivePage, /Synchronisation d’archive à terminer/);
});

test("retry repairs only legacy archive metadata after confirming phase and snapshot", async () => {
  const { client, calls } = createArchiveRecoveryClient();
  const result = await retryArchivedCompetitionLegacySync(client, "competition-a");

  assert.deepEqual(result, {
    success: true,
    archivedAt: "2026-12-16T12:00:00.000Z",
  });
  assert.deepEqual(
    calls.filter((call) => call.operation === "update"),
    [{
      table: "competitions",
      operation: "update",
      values: {
        status: "terminée",
        is_archived: true,
        archived_at: "2026-12-16T12:00:00.000Z",
      },
    }],
  );
  assert.equal(
    calls.some((call) => call.table === "competition_workflow_states" && call.operation === "update"),
    false,
    "retry must never replay the terminal workflow transition",
  );
  assert.equal(
    calls.some((call) => call.table === "competitions" && call.operation === "or"),
    true,
    "retry must only update rows whose legacy archive flag is still false or null",
  );
});

test("archive metadata retry refuses non-archived phases and missing snapshots", async () => {
  const wrongPhase = createArchiveRecoveryClient({ phase: "published" });
  assert.equal(
    (await retryArchivedCompetitionLegacySync(wrongPhase.client, "competition-a")).success,
    false,
  );
  assert.equal(wrongPhase.calls.some((call) => call.operation === "update"), false);

  const missingSnapshot = createArchiveRecoveryClient({ snapshot: null });
  assert.equal(
    (await retryArchivedCompetitionLegacySync(missingSnapshot.client, "competition-a")).success,
    false,
  );
  assert.equal(missingSnapshot.calls.some((call) => call.operation === "update"), false);
});

test("archive metadata retry fails closed on read errors, update errors, and stale rows", async () => {
  const emptyId = createArchiveRecoveryClient();
  assert.equal(
    (await retryArchivedCompetitionLegacySync(emptyId.client, "   ")).success,
    false,
  );
  assert.equal(emptyId.calls.length, 0, "an empty identifier must not issue database reads");

  const workflowReadFailure = createArchiveRecoveryClient({
    workflowError: { message: "synthetic workflow read denied" },
  });
  const workflowResult = await retryArchivedCompetitionLegacySync(
    workflowReadFailure.client,
    "competition-a",
  );
  assert.equal(workflowResult.success, false);
  assert.match(workflowResult.error, /Impossible de confirmer l’archivage officiel/);
  assert.equal(workflowReadFailure.calls.some((call) => call.operation === "update"), false);

  const snapshotReadFailure = createArchiveRecoveryClient({
    snapshotError: { message: "synthetic snapshot read denied" },
  });
  const snapshotResult = await retryArchivedCompetitionLegacySync(
    snapshotReadFailure.client,
    "competition-a",
  );
  assert.equal(snapshotResult.success, false);
  assert.match(snapshotResult.error, /Impossible de vérifier le snapshot d’archive/);
  assert.equal(snapshotReadFailure.calls.some((call) => call.operation === "update"), false);

  const updateFailure = createArchiveRecoveryClient({
    updateError: { message: "synthetic legacy update denied" },
  });
  const updateResult = await retryArchivedCompetitionLegacySync(
    updateFailure.client,
    "competition-a",
  );
  assert.equal(updateResult.success, false);
  assert.match(updateResult.error, /fiche n’a pas pu être synchronisée/);

  const staleRow = createArchiveRecoveryClient({ updateResult: null });
  const staleResult = await retryArchivedCompetitionLegacySync(staleRow.client, "competition-a");
  assert.equal(staleResult.success, false);
  assert.match(staleResult.error, /n’est plus en attente de synchronisation/);
});

test("concurrent archive metadata retries synchronize a legacy row only once", async () => {
  let legacyArchived = false;
  let successfulConditionalUpdates = 0;
  const calls = [];

  const client = {
    from(table) {
      const chain = {
        select(columns) {
          calls.push({ table, operation: "select", columns });
          return chain;
        },
        update(values) {
          calls.push({ table, operation: "update", values });
          return chain;
        },
        eq(column, value) {
          calls.push({ table, operation: "eq", column, value });
          return chain;
        },
        or(filters) {
          calls.push({ table, operation: "or", filters });
          return chain;
        },
        async maybeSingle() {
          if (table === "competition_workflow_states") {
            return { data: { phase: "archived" }, error: null };
          }
          if (table === "competition_archive_snapshots") {
            return {
              data: { archived_at: "2026-12-16T12:00:00.000Z" },
              error: null,
            };
          }
          if (table === "competitions") {
            // Synchronous compare-and-set models one atomic conditional UPDATE:
            // only the first request can match a row with a null/false archive flag.
            if (legacyArchived) return { data: null, error: null };
            legacyArchived = true;
            successfulConditionalUpdates += 1;
            return { data: { id: "competition-a" }, error: null };
          }
          throw new Error(`Unexpected table: ${table}`);
        },
      };
      return chain;
    },
  };

  const results = await Promise.all([
    retryArchivedCompetitionLegacySync(client, "competition-a"),
    retryArchivedCompetitionLegacySync(client, "competition-a"),
  ]);

  assert.equal(results.filter((result) => result.success).length, 1);
  assert.equal(results.filter((result) => !result.success).length, 1);
  assert.equal(successfulConditionalUpdates, 1);
  assert.equal(legacyArchived, true);
  assert.equal(
    calls.filter((call) => call.table === "competitions" && call.operation === "or").length,
    2,
    "both retries must use the conditional legacy archive predicate",
  );
  assert.equal(
    calls.some((call) => call.table === "competition_workflow_states" && call.operation === "update"),
    false,
    "concurrent retry must never replay the official workflow transition",
  );
  assert.equal(
    results.find((result) => result.success).archivedAt,
    "2026-12-16T12:00:00.000Z",
    "the successful retry must preserve the authoritative snapshot timestamp",
  );
});

test("formal workflow only allows the configured adjacent phases", () => {
  assert.deepEqual(PHASE_CONFIG.draft.allowedNext, ["open"]);
  assert.deepEqual(PHASE_CONFIG.results.allowedNext, ["published"]);
  assert.deepEqual(PHASE_CONFIG.published.allowedNext, ["archived"]);
  assert.deepEqual(PHASE_CONFIG.published.allowedPrev, [], "official publication cannot be rolled back");
  assert.deepEqual(PHASE_CONFIG.archived.allowedNext, []);
  assert.equal(PHASE_CONFIG.results.allowedNext.includes("archived"), false);
  assert.equal(evaluateGuards("published", "results", {}).canTransition, false);
  assert.match(transitionRoute, /currentPhase === 'published' && target_phase !== 'archived'/);
  assert.match(transitionRoute, /procédure de révision auditée/);
});

test("pending public-entry payments block the client transition to draws", () => {
  const stats = {
    pendingApprovals: 0,
    approvedRegistrations: 2,
    pendingPublicPayments: 1,
    kyorugiAthletesTotal: 0,
  };
  const result = evaluateGuards("closed", "draws", stats);
  assert.equal(result.canTransition, false);
  assert.equal(result.blockingFailures.some(check => check.key === "no_pending_payments"), true);
  assert.equal(evaluateGuards("closed", "draws", { ...stats, pendingPublicPayments: 0 }).canTransition, true);
});

test("client workflow guards derive completion from formal phases and fail closed", () => {
  assert.deepEqual(completedStepsForPhase("draft"), []);
  assert.deepEqual(completedStepsForPhase("closed"), ["enrollment"]);
  assert.deepEqual(completedStepsForPhase("draws"), ["enrollment", "validation"]);
  assert.deepEqual(completedStepsForPhase("published"), [
    "enrollment", "validation", "draws", "tatami", "scoring", "results",
  ]);
  assert.equal(getWorkflowGuardState("scoring", ["enrollment", "validation", "draws", "tatami"]).isUnlocked, true);
  assert.equal(getWorkflowGuardState(null, ["enrollment"], "État du cycle indisponible").isUnlocked, false);
  assert.equal(getWorkflowGuardState("not-a-phase", ["enrollment"]).isUnlocked, false);
});

function categoryClient(initialRows, failures = {}) {
  const rows = structuredClone(initialRows);
  let sequence = 0;
  let failUpdateId = failures.failUpdateId ?? null;
  let failDeleteOnce = failures.deleteOnce ?? false;
  return {
    rows,
    from(table) {
      assert.equal(table, "competition_categories");
      const filters = [];
      let operation = "read";
      let payload;
      let targetId = null;
      const builder = {
        select() { return this; },
        eq(column, value) {
          filters.push(row => row[column] === value);
          if (column === "id") targetId = value;
          return this;
        },
        in(column, values) { filters.push(row => values.includes(row[column])); return this; },
        insert(value) { operation = "insert"; payload = value; return this; },
        update(value) { operation = "update"; payload = value; return this; },
        delete() { operation = "delete"; return this; },
        maybeSingle() { return Promise.resolve(execute(true)); },
        then(resolve, reject) { return Promise.resolve(execute(false)).then(resolve, reject); },
      };
      function execute(single) {
        if (operation === "insert" && failures.insert) {
          return { data: null, error: { message: "insert denied" } };
        }
        if (operation === "delete" && (failures.delete || failDeleteOnce)) {
          failDeleteOnce = false;
          return { data: null, error: { message: "delete denied" } };
        }
        if (operation === "update" && failUpdateId && targetId === failUpdateId) {
          failUpdateId = null;
          return { data: null, error: { message: "update denied" } };
        }
        const matches = rows.filter(row => filters.every(filter => filter(row)));
        if (operation === "read") return { data: matches.map(row => ({ ...row })), error: null };
        if (operation === "insert") {
          const inserted = payload.map(value => ({ ...value, id: `new-${++sequence}` }));
          rows.push(...inserted);
          return { data: inserted.map(row => ({ id: row.id })), error: null };
        }
        if (operation === "update") {
          for (const row of matches) Object.assign(row, payload);
          return { data: single ? (matches[0] ? { id: matches[0].id } : null) : matches, error: null };
        }
        const ids = new Set(matches.map(row => row.id));
        for (let index = rows.length - 1; index >= 0; index--) {
          if (ids.has(rows[index].id)) rows.splice(index, 1);
        }
        return { data: matches.map(row => ({ id: row.id })), error: null };
      }
      return builder;
    },
  };
}

const categoryPayload = (name) => ({
  competition_id: "competition-1",
  name,
  comp_type: "Kyorugi",
  gender: "H",
  age_group: "Senior",
  weight_class: "-58kg",
  bracket_type: "single_elimination",
  max_participants: 16,
  is_active: true,
  sort_order: 0,
  created_by: null,
});

test("a failed category insert leaves all previously saved categories intact", async () => {
  const original = [{ id: "old-1", ...categoryPayload("Existing") }];
  const client = categoryClient(original, { insert: true });
  await assert.rejects(
    syncCompetitionCategoriesNonDestructive(client, "competition-1", [
      { localId: "new-local", row: categoryPayload("Added") },
    ]),
    /nouvelles catégories/,
  );
  assert.deepEqual(client.rows, original);
});

test("failed category updates restore prior rows and remove newly inserted rows", async () => {
  const original = [
    { id: "old-1", ...categoryPayload("Before one") },
    { id: "old-2", ...categoryPayload("Before two") },
  ];
  const client = categoryClient(original, { failUpdateId: "old-2" });
  await assert.rejects(
    syncCompetitionCategoriesNonDestructive(client, "competition-1", [
      { localId: "old-1", row: categoryPayload("Changed one") },
      { localId: "old-2", row: categoryPayload("Changed two") },
      { localId: "new-local", row: categoryPayload("Added") },
    ]),
    /catégorie « Changed two »/,
  );
  assert.deepEqual(client.rows, original);
});

test("an incomplete empty category edit does not delete persisted categories", async () => {
  const original = [{ id: "old-1", ...categoryPayload("Keep this") }];
  const client = categoryClient(original);
  await syncCompetitionCategoriesNonDestructive(client, "competition-1", []);
  assert.deepEqual(client.rows, original);
});

test("a failed category removal restores updates and keeps old rows", async () => {
  const original = [
    { id: "old-1", ...categoryPayload("Before one") },
    { id: "old-2", ...categoryPayload("Before two") },
  ];
  const client = categoryClient(original, { deleteOnce: true });
  await assert.rejects(
    syncCompetitionCategoriesNonDestructive(client, "competition-1", [
      { localId: "old-1", row: categoryPayload("Changed one") },
      { localId: "new-local", row: categoryPayload("Added") },
    ]),
    /anciennes catégories supprimées/,
  );
  assert.deepEqual(client.rows, original);
});

test("day-of participant, match, score, and slot mappings cover all disciplines", () => {
  const categories = [
    { id: "kyo", name: "-58kg", comp_type: "Kyorugi" },
    { id: "poom", name: "Dan 1", comp_type: "Poomsae" },
    { id: "casse", name: "Casse junior", comp_type: "Casse" },
  ];
  const participants = mapCompetitionDayParticipants({
    entries: [
      { id: "entry-p", athlete_id: "athlete-p", category_id: "poom", category_name: "Dan 1", admin_approval_status: "approved", athlete: { name: "Poom", club: "A" } },
      { id: "entry-c", athlete_id: "athlete-c", category_id: "casse", category_name: "Casse junior", admin_approval_status: "approved", athlete: { name: "Casse", club: "B" } },
    ],
    kyorugiRegistrations: [
      { id: "legacy-k", athlete_id: "athlete-k", athlete_name: "Kyo", weight_category: "-58kg", registration_status: "approved" },
    ],
    categories,
    attendanceRecords: [
      { entry_id: "entry-p", discipline: "poomsae", attendance_status: "checked_in", marked_at: "2026-12-16T09:00:00Z" },
      { entry_id: "entry-c", discipline: "casse", attendance_status: "absent" },
      { kyorugi_registration_id: "legacy-k", discipline: "kyorugi", attendance_status: "checked_in", marked_at: "2026-12-16T09:05:00Z" },
    ],
  });
  assert.deepEqual(participants.map(row => row.discipline).sort(), ["casse", "kyorugi", "poomsae"]);
  assert.equal(participants.find(row => row.id === "entry-c").checkin_status, "absent");
  assert.equal(participants.find(row => row.id === "legacy-k").registration_source, "kyorugi_registrations");

  const kyorugiMatches = mapKyorugiMatches([{ id: "match-k", match_status: "completed", red_score: 2 }], categories);
  const scoringMatches = mapScoringBouts([
    { id: "bout-p", bout_type: "poomsae", bout_status: "completed", red_athlete_name: "Poom", red_score: 0 },
    { id: "bout-c", bout_type: "casse", bout_status: "completed", red_athlete_name: "Casse", red_score: 0 },
  ], [
    { bout_id: "bout-p", athlete_name: "Poom", final_score: 8.4 },
  ], [
    { bout_id: "bout-c", athlete_name: "Casse", final_score: 7.2 },
  ]);
  assert.equal(kyorugiMatches[0].discipline, "kyorugi");
  assert.deepEqual(scoringMatches.map(row => [row.discipline, row.red_score]), [
    ["poomsae", 8.4], ["casse", 7.2],
  ]);
  assert.deepEqual(mapCompetitionDaySlots([
    { id: "slot", category_name: "Dan 1", slot_status: "scheduled" },
  ], categories).map(row => row.discipline), ["poomsae"]);
  assert.deepEqual(mapCompetitionDayParticipants({
    entries: [], kyorugiRegistrations: [], categories: [], attendanceRecords: [],
  }), []);
});

test("Casse scoring writes are transactional, referee-only, and phase-gated", () => {
  assert.match(casseMigration, /FUNCTION public\.save_casse_round_scores/i);
  assert.match(casseMigration, /public\.can_score_casse_matches\(\)/);
  assert.match(casseMigration, /v_phase IS DISTINCT FROM 'scoring'/);
  assert.match(casseMigration, /jsonb_array_length\(p_entries\) NOT BETWEEN 3 AND 5/);
  assert.match(casseMigration, /is_finalized = true/);
  assert.match(casseMigration, /casse_judge_scores_rpc_only_insert[\s\S]*WITH CHECK \(false\)/);
  assert.match(casseMigration, /casse_round_aggregates_rpc_only_update[\s\S]*WITH CHECK \(false\)/);
  assert.match(casseScoringPage, /rpc\('save_casse_round_scores'/);
  assert.match(casseScoringPage, /Math\.max\(0, \.\.\.roundSummaries\.map/);
  assert.match(liveResultsPage, /Ouvrir la notation Casse/);
  assert.doesNotMatch(liveResultsPage, /from\('casse_judge_scores'\)\.upsert/);
});

test("Casse results use the confirmed best-of-three rule before official publication", () => {
  assert.match(casseMigration, /greatest\(attempt1, attempt2, attempt3\)/);
  assert.match(casseMigration, /Casse drafts can only be prepared during the results phase/);
  assert.match(transitionRoute, /casse_round_aggregates/);
  assert.match(transitionRoute, /casse_final_results/);
  assert.match(transitionRoute, /published_at/);
  assert.match(casseResultsPage, /rpc\('save_casse_final_results_draft'/);
  assert.match(casseResultsPage, /workflowPhase !== 'results'/);
  assert.match(casseResultsPage, /hasTiedResults/);
});

test("Casse result publication refreshes the official club leaderboard", () => {
  assert.match(casseMigration, /FROM public\.casse_final_results AS result/);
  assert.match(casseMigration, /FROM public\.poomsae_final_results AS result/);
  assert.match(casseMigration, /FROM public\.competition_final_results AS result/);
  assert.match(casseMigration, /state\.phase IN \('published', 'archived'\)/);
});

test("official results publication refreshes club medals without phase bypasses or duplicate totals", () => {
  assert.match(medalRefreshMigration, /refresh_club_medal_leaderboard\(uuid\)/);
  assert.match(medalRefreshMigration, /refresh_club_medal_leaderboard_unchecked\(uuid\)/);
  assert.match(medalRefreshMigration, /v_old_guard text := 'AND phase = ''results'''/);
  assert.match(medalRefreshMigration, /v_new_guard text := 'AND phase IN \(''results'', ''published''\)'/);
  assert.match(medalRefreshMigration, /public\.is_staff_user\(\)/);
  assert.match(kyorugiLifecycleCheck, /\$\{medalRefreshMigrationSql\}/);
  assert.match(kyorugiLifecycleCheck, /retrying medal refresh after publication does not duplicate club totals/);
  assert.doesNotMatch(kyorugiLifecycleCheck, /bypass it only inside this rollback-only fixture/);
});


test("Kyorugi results must exactly mirror canonical individual standings before club ranking", () => {
  const rankingFunction = clubRankingMigration.slice(
    clubRankingMigration.indexOf("CREATE OR REPLACE FUNCTION public.refresh_club_medal_leaderboard"),
  );
  assert.match(rankingFunction, /FROM public\.kyorugi_final_results f/);
  assert.match(rankingFunction, /r\.id=f\.registration_id[\s\S]*r\.registration_status='approved'/);
  assert.match(rankingFunction, /r\.athlete_name=f\.athlete_name/);
  assert.match(rankingFunction, /r\.club_name IS NOT DISTINCT FROM f\.athlete_club/);
  assert.match(rankingFunction, /EXCEPT ALL[\s\S]*UNION ALL[\s\S]*EXCEPT ALL/);
  assert.match(rankingFunction, /Kyorugi standings must be mirrored exactly before club ranking/);
  assert.ok(
    rankingFunction.indexOf("Kyorugi standings must be mirrored exactly before club ranking")
      < rankingFunction.indexOf("DELETE FROM public.club_medal_leaderboard"),
    "the integrity guard must run before changing the club leaderboard",
  );
});

test("Phase 386 probe qualifies Kyorugi club ranking pass and fail-closed behavior", () => {
  assert.doesNotMatch(phase386Probe, /DO \\$ (?:DECLARE|BEGIN)|END \\$;/);
  assert.match(phase386Probe, /refresh_club_medal_leaderboard\(c\)/);
  assert.match(phase386Probe, /Valid Kyorugi mirror rejected or club ranking incorrect/);
  assert.match(phase386Probe, /Orphan fixture','Kyorugi'/);
  assert.match(phase386Probe, /Orphan generic Kyorugi result accepted/);
  assert.match(phase386Probe, /Failed Kyorugi integrity check changed existing club ranking/);
  assert.match(phase386Probe, /SET session_replication_role = replica[\s\S]*Orphan fixture[\s\S]*SET session_replication_role = origin/);
  assert.match(phase386Probe, /Missing generic Kyorugi mirror accepted/);
  assert.match(phase386Probe, /Missing Kyorugi mirror check changed existing club ranking/);
  assert.match(phase386Probe, /DELETE FROM public\.competition_final_results[\s\S]*event_type='Kyorugi'[\s\S]*Missing generic Kyorugi mirror accepted/);
  assert.ok(
    phase386Probe.indexOf("refresh_club_medal_leaderboard(c)")
      < phase386Probe.indexOf("Orphan fixture','Kyorugi'"),
    "the valid mirror baseline must pass before the orphan-result negative case",
  );
});

test("standard final rankings reject duplicate winners, medal mismatches, and invalid ranks", () => {
  const valid = [
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "A", final_rank: 1, medal: "gold" },
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "B", final_rank: 2, medal: "silver" },
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "C", final_rank: 3, medal: "bronze" },
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "D", final_rank: 3, medal: "bronze" },
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "E", final_rank: 5, medal: null },
  ];
  assert.equal(validateStandardFinalResultRankings(valid).passed, true);
  assert.equal(validateStandardFinalResultRankings([
    ...valid,
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "F", final_rank: 1, medal: "gold" },
  ]).passed, false);
  assert.equal(validateStandardFinalResultRankings([
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "A", final_rank: 1, medal: "silver" },
  ]).passed, false);
  assert.equal(validateStandardFinalResultRankings([
    { event_type: "Kyorugi", category_name: "-58kg H", athlete_name: "A", final_rank: 0, medal: null },
  ]).passed, false);
  assert.equal(validateStandardFinalResultRankings([]).passed, false);
});


test("club ranking publication and archive require matching audit and persisted leaderboard", () => {
  const audit = {
    metadata: { action: "compute_club_rankings", clubs_count: 2, method: "rpc_refresh" },
    transitioned_at: "2026-12-31T12:00:00.000Z",
  };
  const rows = [
    { club_name: "CSA", rank_position: 1, gold_medals: 2, silver_medals: 1, bronze_medals: 0, total_points: 50 },
    { club_name: "Club B", rank_position: 2, gold_medals: 1, silver_medals: 0, bronze_medals: 1, total_points: 30 },
  ];
  assert.equal(validateClubRankingSnapshot(audit, rows).passed, true);
  assert.equal(validateClubRankingSnapshot(null, rows).passed, false);
  assert.equal(validateClubRankingSnapshot(audit, []).passed, false);
  assert.equal(validateClubRankingSnapshot({ metadata: { ...audit.metadata, clubs_count: 3 } }, rows).passed, false);
  assert.equal(validateClubRankingSnapshot(audit, [rows[0], { ...rows[1], rank_position: 1 }]).passed, false);
  assert.equal(validateClubRankingSnapshot(audit, [rows[0], { ...rows[1], club_name: "CSA" }]).passed, false);
  assert.equal(validateClubRankingSnapshot(audit, [{ ...rows[0], total_points: -1 }, rows[1]]).passed, false);
  const archiveBlock = transitionRoute.slice(transitionRoute.indexOf("if (targetPhase === 'archived')"));
  assert.match(archiveBlock, /archive_registration_result_coverage/);
  assert.match(archiveBlock, /poomsae_final_results/);
  assert.match(archiveBlock, /poomsae_registrations/);
  assert.match(archiveBlock, /casse_final_results/);
  assert.match(archiveBlock, /casse_registrations/);
  assert.match(archiveBlock, /kyorugi_registrations/);
  assert.match(archiveBlock, /kyorugi_final_results/);
  assert.match(archiveBlock, /kyorugiArchiveCoverage\.passed/);
  assert.match(archiveBlock, /registration_id/);
});


test("Kyorugi registration-result coverage is enforced at publication and archive", () => {
  const publicationBlock = transitionRoute.slice(transitionRoute.indexOf("if (targetPhase === 'published')"));
  const archiveBlock = transitionRoute.slice(transitionRoute.indexOf("if (targetPhase === 'archived')"));
  assert.match(publicationBlock, /from\('kyorugi_registrations'\)/);
  assert.match(publicationBlock, /from\('kyorugi_final_results'\)/);
  assert.match(publicationBlock, /kyorugiCoverage\.passed/);
  assert.match(archiveBlock, /from\('kyorugi_registrations'\)/);
  assert.match(archiveBlock, /from\('kyorugi_final_results'\)/);
  assert.match(archiveBlock, /kyorugiArchiveCoverage\.passed/);
  assert.match(publicationBlock, /kyorugiResultsQuery,/);
  assert.match(publicationBlock, /kyorugiRegistrationsQuery,/);
  assert.match(publicationBlock, /kyorugiResultsQuery\.data[\s\S]*event_type: 'Kyorugi'/);
  assert.match(publicationBlock, /validateStandardFinalResultRankings\(\[[\s\S]*kyorugiResultsQuery\.data/);
  assert.match(archiveBlock, /publishedKyorugiResults\.error/);
  assert.match(archiveBlock, /kyorugiWinners\.count/);
  assert.match(archiveBlock, /kyorugiCategoryResults\.data[\s\S]*event_type: 'Kyorugi'/);

  const exactLink = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["kyorugi:registration-1", "kyorugi:registration-2"],
    finalResultRegistrationKeys: ["kyorugi:registration-1", "kyorugi:registration-2"],
  });
  assert.equal(exactLink.passed, true);

  const missingKyorugi = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["kyorugi:registration-1", "kyorugi:registration-2"],
    finalResultRegistrationKeys: ["kyorugi:registration-1"],
  });
  assert.equal(missingKyorugi.passed, false);
  assert.equal(missingKyorugi.missingCount, 1);
});

test("archive coverage treats an unused discipline as not applicable but rejects orphan results", () => {
  const empty = validateOptionalRegistrationResultCoverage({
    approvedRegistrationKeys: [],
    finalResultRegistrationKeys: [],
  });
  assert.equal(empty.passed, true);
  assert.equal(empty.approvedCount, 0);

  const orphan = validateOptionalRegistrationResultCoverage({
    approvedRegistrationKeys: [],
    finalResultRegistrationKeys: ["orphan-result"],
  });
  assert.equal(orphan.passed, false);
  assert.equal(orphan.unapprovedResultCount, 1);

  const unresolved = validateOptionalRegistrationResultCoverage({
    approvedRegistrationKeys: [],
    finalResultRegistrationKeys: [],
    unlinkedFinalResultCount: 1,
  });
  assert.equal(unresolved.passed, false);

  const readFailure = validateOptionalRegistrationResultCoverage({
    approvedRegistrationKeys: [],
    finalResultRegistrationKeys: [],
    readErrors: ["registration read failed"],
  });
  assert.equal(readFailure.passed, false);
});

test("registration-result coverage requires exactly one final result per approved registration key", () => {
  const valid = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["kyorugi:entry-1", "poomsae:registration-2", "casse:registration-3"],
    finalResultRegistrationKeys: ["kyorugi:entry-1", "poomsae:registration-2", "casse:registration-3"],
  });
  assert.equal(valid.passed, true);
  assert.equal(valid.approvedCount, 3);
  assert.equal(valid.missingCount, 0);

  const missing = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["a", "b"],
    finalResultRegistrationKeys: ["a"],
  });
  assert.equal(missing.passed, false);
  assert.equal(missing.missingCount, 1);

  const duplicate = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["a"],
    finalResultRegistrationKeys: ["a", "a"],
  });
  assert.equal(duplicate.passed, false);
  assert.equal(duplicate.duplicateResultCount, 1);

  const unapproved = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["a"],
    finalResultRegistrationKeys: ["a", "withdrawn"],
  });
  assert.equal(unapproved.passed, false);
  assert.equal(unapproved.unapprovedResultCount, 1);

  const ambiguous = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["a"],
    finalResultRegistrationKeys: ["a"],
    unlinkedFinalResultCount: 1,
  });
  assert.equal(ambiguous.passed, false);

  const failedRead = validateRegistrationResultCoverage({
    approvedRegistrationKeys: ["a"],
    finalResultRegistrationKeys: ["a"],
    readErrors: ["poomsae_final_results: timeout"],
  });
  assert.equal(failedRead.passed, false);
  assert.equal(failedRead.readErrorCount, 1);

  assert.equal(validateRegistrationResultCoverage({
    approvedRegistrationKeys: [],
    finalResultRegistrationKeys: [],
  }).passed, false);
});
