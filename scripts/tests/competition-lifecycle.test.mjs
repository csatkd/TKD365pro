import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  allPrerequisiteChecksPassed,
  evaluateCategoryWinners,
} from "../../artifacts/api-server/src/legacy/routes/competition/workflow-transition/lifecycle-guards.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const routeTable = readFileSync(path.join(root, "artifacts/api-server/src/legacy/routeTable.ts"), "utf8");
const transitionRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts"),
  "utf8",
);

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
