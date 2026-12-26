import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { shuffleForDraw } from "../../artifacts/tkd365pro/src/lib/randomDraw.ts";
import {
  buildLegacyKyorugiCategory,
  generateBracketData,
  planScheduledKyorugiMatches,
  resolveLegacyKyorugiCategoryId,
  seedParticipants,
} from "../../artifacts/api-server/src/legacy/routes/competition/auto-seed-brackets/bracketGeneration.ts";
import { resolveBracketProgression } from "../../lib/api-zod/src/bracket-engine.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const drawPage = readFileSync(path.join(root, "artifacts/tkd365pro/src/app/tirages-au-sort/page.tsx"), "utf8");
const tournamentBracketsPage = readFileSync(
  path.join(root, "artifacts/tkd365pro/src/app/tournament-brackets/page.tsx"),
  "utf8",
);
const autoSeedRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/auto-seed-brackets/route.ts"),
  "utf8",
);
const workflowTransitionRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts"),
  "utf8",
);
const autoAdvanceRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/auto-advance-bracket/route.ts"),
  "utf8",
);
const autoDistributeRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/auto-distribute-tatami/route.ts"),
  "utf8",
);
const scoringPage = readFileSync(
  path.join(root, "artifacts/tkd365pro/src/app/arbiter-score-submission/page.tsx"),
  "utf8",
);
const routeTable = readFileSync(path.join(root, "artifacts/api-server/src/legacy/routeTable.ts"), "utf8");
const archivedRankingMigration = readFileSync(
  path.join(root, "supabase/fixes/20261223_block_post_archive_ranking_writes.sql"),
  "utf8",
);
const federalSnapshotMigration = readFileSync(
  path.join(root, "supabase/fixes/20261223_fix_federal_ranking_snapshot_registration_ids.sql"),
  "utf8",
);
const scheduledKyorugiInsertMigration = readFileSync(
  path.join(root, "supabase/fixes/20261226_allow_staff_kyorugi_scheduled_matches.sql"),
  "utf8",
);

test("Fisher–Yates can produce each permutation of four entrants exactly once", () => {
  const entrants = ["A", "B", "C", "D"];
  const permutations = new Set();

  for (let first = 0; first < 4; first += 1) {
    for (let second = 0; second < 3; second += 1) {
      for (let third = 0; third < 2; third += 1) {
        const samples = [(first + 0.25) / 4, (second + 0.25) / 3, (third + 0.25) / 2];
        let cursor = 0;
        permutations.add(shuffleForDraw(entrants, () => samples[cursor++]).join(""));
      }
    }
  }

  assert.equal(permutations.size, 24);
  assert.deepEqual(entrants, ["A", "B", "C", "D"], "the source roster remains unchanged");
});

test("draw helper rejects an invalid random source instead of returning a biased result", () => {
  assert.throws(() => shuffleForDraw([1, 2], () => 1), RangeError);
});

test("explicit seeds stay ahead of a uniformly shuffled unseeded group", () => {
  const entrants = [
    { id: "unseeded-a", name: "A", club: "" },
    { id: "seed-2", name: "B", club: "", seed: 2 },
    { id: "unseeded-b", name: "C", club: "" },
    { id: "seed-1", name: "D", club: "", seed: 1 },
    { id: "unseeded-c", name: "E", club: "" },
  ];
  const samples = [0, 0];
  const seeded = seedParticipants(entrants, () => samples.shift() ?? 0.5);

  assert.deepEqual(seeded.map(entrant => entrant.id), [
    "seed-1", "seed-2", "unseeded-b", "unseeded-c", "unseeded-a",
  ]);
  assert.deepEqual(seeded.map(entrant => entrant.seed), [1, 2, 3, 4, 5]);
});

test("round-robin draw contains every unique pair exactly once", () => {
  const entrants = ["A", "B", "C", "D", "E"].map((name, index) => ({
    id: `athlete-${index}`,
    name,
    club: `Club ${index}`,
  }));
  const bracket = generateBracketData(entrants, "round_robin", () => 0.5);
  const matches = bracket.rounds.flatMap(round => round.matches);
  const pairKeys = matches.map(match => [match.red, match.blue].sort().join("|"));

  assert.equal(matches.length, 10);
  assert.equal(new Set(pairKeys).size, 10);
  assert.equal(bracket.participants.length, entrants.length);
});

test("double-elimination graph has exact match totals and unique source links for uneven brackets", () => {
  for (const count of [2, 3, 4, 5, 6, 7, 8, 9, 16]) {
    const entrants = Array.from({ length: count }, (_, index) => ({
      id: `athlete-${index + 1}`,
      athlete_id: `profile-${index + 1}`,
      name: `Athlete ${index + 1}`,
      club: `Club ${index + 1}`,
    }));
    const bracket = generateBracketData(entrants, "double_elimination", () => 0.5);
    const matches = bracket.rounds.flatMap(round => round.matches);
    const matchIds = new Set(matches.map(match => match.match_id));
    const winnersMatches = matches.filter(match => match.bracket_side === "winners");
    const losersMatches = matches.filter(match => match.bracket_side === "losers");
    const finalMatches = matches.filter(match => match.bracket_side === "grand_final");

    assert.equal(bracket.bracket_type, "double_elimination");
    assert.equal(matches.length, 2 * count - 1, `match total for ${count} entrants`);
    assert.equal(winnersMatches.length, count - 1, `winners bracket total for ${count} entrants`);
    assert.equal(losersMatches.length, count - 2, `losers bracket total for ${count} entrants`);
    assert.equal(finalMatches.length, 2, "grand final and conditional reset are both represented");
    assert.equal(matchIds.size, matches.length, "every bout id is unique");
    assert.equal(matches.filter(match => match.conditional_on_match_id === "gf_main").length, 1);

    for (const match of matches) {
      for (const source of [match.red_from_match_id, match.blue_from_match_id, match.conditional_on_match_id].filter(Boolean)) {
        assert.ok(matchIds.has(source), `source ${source} exists`);
        assert.ok(
          bracket.rounds.find(round => round.matches.some(item => item.match_id === source)).round_number <=
          bracket.rounds.find(round => round.matches.includes(match)).round_number,
          "sources are scheduled no later than their dependent match",
        );
      }
    }
  }
});

test("double-elimination progression resolves winner and loser feeds and only activates reset when needed", () => {
  const entrants = Array.from({ length: 5 }, (_, index) => ({
    id: `athlete-${index + 1}`,
    athlete_id: `profile-${index + 1}`,
    name: `Athlete ${index + 1}`,
    club: "",
  }));
  const bracket = generateBracketData(entrants, "double_elimination", () => 0.5);
  const outcomes = {};

  for (const round of bracket.rounds) {
    for (const match of round.matches) {
      const resolved = resolveBracketProgression(bracket, outcomes)
        .find(item => item.match.match_id === match.match_id);
      if (match.match_id === "gf_reset") {
        assert.equal(resolved.ready, true);
        assert.equal(resolved.active, false, "reset stays inactive when winners-bracket champion wins");
        continue;
      }
      assert.equal(resolved.ready, true, `match ${match.match_id} is ready after its sources complete`);
      outcomes[match.match_id] = {
        winner_side: "red",
        red_name: resolved.red.name,
        blue_name: resolved.blue.name,
      };
    }
  }

  const reset = resolveBracketProgression(bracket, outcomes).find(item => item.match.match_id === "gf_reset");
  assert.equal(reset.ready, true);
  assert.equal(reset.condition_known, true);
  assert.equal(reset.active, false, "reset stays inactive while the winners-bracket finalist remains undefeated");
  outcomes.gf_main = { ...outcomes.gf_main, winner_side: "blue" };
  const activatedReset = resolveBracketProgression(bracket, outcomes).find(item => item.match.match_id === "gf_reset");
  assert.equal(activatedReset.active, true, "reset activates after the losers-bracket finalist wins grand final one");
  assert.notEqual(activatedReset.red.name, activatedReset.blue.name);
});

test("official draw uses approved registrations and real athlete profiles, not demo names", () => {
  assert.match(autoSeedRoute, /\.from\('athlete_competition_entries'\)/);
  assert.match(autoSeedRoute, /\.eq\('admin_approval_status', 'approved'\)/);
  assert.match(autoSeedRoute, /\.or\('weigh_in_status\.is\.null,weigh_in_status\.neq\.passed'\)/);
  assert.match(autoSeedRoute, /kyorugiNotPassedCount/);
  assert.match(workflowTransitionRoute, /\.or\('weigh_in_status\.is\.null,weigh_in_status\.neq\.passed'\)/);
  assert.match(autoSeedRoute, /\.from\('athletes'\)/);
  assert.match(autoSeedRoute, /\.from\('competition_workflow_states'\)/);
  assert.match(autoSeedRoute, /\.from\('competition_public_entries'\)/);
  assert.match(autoSeedRoute, /\.is\('bracket_data', null\)/);
  assert.match(autoSeedRoute, /write\.error\?\.code === '23505'/);
  assert.match(autoSeedRoute, /\.from\('kyorugi_matches'\)[\s\S]*?\.upsert\(rowsToInsert, \{ onConflict: 'id', ignoreDuplicates: true \}\)/);
  assert.match(autoSeedRoute, /'double_elimination'/);
  assert.match(drawPage, /double_elimination: .*supported: true/);
  assert.match(autoDistributeRoute, /progression_pending/);
  assert.match(autoDistributeRoute, /slot_status: 'cancelled'/);
  assert.match(autoAdvanceRoute, /advanceDoubleElimination/);
  assert.match(autoAdvanceRoute, /resolveBracketProgression/);
  assert.match(autoAdvanceRoute, /Le score doit être enregistré et le créneau clôturé/);
  assert.match(scoringPage, /advanceDoubleEliminationSlot/);
  assert.match(routeTable, /path: '\/competition\/auto-advance-bracket', mod: r3, policy: 'score_entry'/);
  assert.doesNotMatch(drawPage, /Ali Hassan|Club Olympique|function generateParticipants/);
  assert.match(drawPage, /\/api\/competition\/auto-seed-brackets/);
});

test("Kyorugi draw sync creates only resolved athlete pairings and safely reuses them", () => {
  const participants = Array.from({ length: 3 }, (_, index) => ({
    id: `entry-${index + 1}`,
    athlete_id: `athlete-${index + 1}`,
    name: `Athlete ${index + 1}`,
    club: `Club ${index + 1}`,
  }));
  const bracket = generateBracketData(participants, "single_elimination", () => 0.5);
  const firstPlan = planScheduledKyorugiMatches(bracket, "competition-1", "legacy-category-1", [], 1);

  assert.equal(firstPlan.errors.length, 0);
  assert.equal(firstPlan.matches.length, 1, "only the known first-round pairing becomes a match");
  assert.equal(firstPlan.skippedByes, 1, "the bye is not stored as a real bout");
  assert.equal(firstPlan.skippedUnresolved, 1, "the next round waits for its athletes");
  assert.equal(firstPlan.matches[0].match_status, "scheduled");
  const readyPair = bracket.rounds.flatMap(round => round.matches).find(match =>
    match.red_id && match.blue_id && !match.red_from_match_id && !match.blue_from_match_id && !match.winner,
  );
  assert.deepEqual(
    [firstPlan.matches[0].red_athlete_id, firstPlan.matches[0].blue_athlete_id].sort(),
    [readyPair.red_id, readyPair.blue_id].sort(),
  );
  assert.match(firstPlan.matches[0].id, /^[0-9a-f]{8}-[0-9a-f-]{27}$/i);

  const existingRows = firstPlan.matches.map(({ bracket_match_id: _bracketMatchId, ...row }) => row);
  const retryPlan = planScheduledKyorugiMatches(
    bracket,
    "competition-1",
    "legacy-category-1",
    existingRows,
    firstPlan.nextMatchNumber,
  );
  assert.equal(retryPlan.matches.length, 0, "rerunning the same draw does not duplicate the bout");
  assert.equal(retryPlan.reused, 1);

  const scoredExisting = existingRows.map(row => ({
    ...row,
    match_status: "completed",
    red_score: 8,
    blue_score: 3,
    winner_side: "red",
  }));
  const scoredRetry = planScheduledKyorugiMatches(
    bracket,
    "competition-1",
    "legacy-category-1",
    scoredExisting,
    firstPlan.nextMatchNumber,
  );
  assert.equal(scoredRetry.matches.length, 0, "an existing result is never replaced");
  assert.equal(scoredRetry.errors.length, 0);
});

test("Kyorugi draw sync rejects deterministic-ID collisions and ambiguous category links", () => {
  const participants = [
    { id: "entry-1", athlete_id: "athlete-1", name: "Athlete 1", club: "" },
    { id: "entry-2", athlete_id: "athlete-2", name: "Athlete 2", club: "" },
  ];
  const bracket = generateBracketData(participants, "single_elimination", () => 0.5);
  const firstPlan = planScheduledKyorugiMatches(bracket, "competition-2", "legacy-category-2", [], 1);
  const collision = {
    ...firstPlan.matches[0],
    red_athlete_id: "different-athlete",
  };
  const collisionPlan = planScheduledKyorugiMatches(
    bracket,
    "competition-2",
    "legacy-category-2",
    [collision],
    2,
  );

  assert.equal(collisionPlan.matches.length, 0);
  assert.match(collisionPlan.errors.join(" "), /aucune donnée n’a été remplacée/i);
  assert.deepEqual(resolveLegacyKyorugiCategoryId("Cadets -44kg", [
    { id: "legacy-1", name: "cadets -44kg" },
  ]), { categoryId: "legacy-1", error: null });
  assert.match(resolveLegacyKyorugiCategoryId("Cadets -44kg", [
    { id: "legacy-1", name: "Cadets -44kg" },
    { id: "legacy-2", name: "Cadets -44kg" },
  ]).error, /ambigu/i);
});

test("a missing Kyorugi screen category is mirrored under the official category id", () => {
  const mirror = buildLegacyKyorugiCategory("competition-1", {
    id: "category-1", name: "Senior Femme -53kg", comp_type: "Kyorugi", bracket_type: null,
    is_active: true, gender: "F", age_group: "Senior", weight_min: "0", weight_max: "53",
  });
  assert.equal(mirror.id, "category-1");
  assert.equal(mirror.gender, "F");
  assert.equal(mirror.weight_max, 53);
});

test("ranking archive protection serializes writes with archive transitions", () => {
  assert.match(archivedRankingMigration, /FOR SHARE/);
  assert.match(archivedRankingMigration, /BEFORE INSERT OR UPDATE OR DELETE/);
  assert.match(archivedRankingMigration, /phase = 'archived'/);
  assert.match(archivedRankingMigration, /AS RESTRICTIVE/);
});

test("staff may insert scheduled unscored bouts without gaining score-write access", () => {
  assert.match(scheduledKyorugiInsertMigration, /public\.can_enter_match_scores\(\)/);
  assert.match(scheduledKyorugiInsertMigration, /public\.is_staff_user\(\)/);
  assert.match(scheduledKyorugiInsertMigration, /match_status IN \('pending', 'scheduled'\)/);
  assert.match(scheduledKyorugiInsertMigration, /COALESCE\(red_score, 0\) = 0/);
  assert.match(scheduledKyorugiInsertMigration, /COALESCE\(blue_score, 0\) = 0/);
  assert.match(scheduledKyorugiInsertMigration, /winner_side IS NULL/);
  assert.match(scheduledKyorugiInsertMigration, /FOR INSERT TO authenticated/);
  assert.doesNotMatch(scheduledKyorugiInsertMigration, /CREATE POLICY kyorugi_matches_score_entry_(update|delete)/);
});

test("federal ranking snapshot resolves only canonical Kyorugi athlete ids", () => {
  assert.match(federalSnapshotMigration, /LEFT JOIN public\.kyorugi_registrations kr/);
  assert.match(federalSnapshotMigration, /uq_federation_ranking_points_history_source_result/);
  assert.match(federalSnapshotMigration, /source_result_id, discipline/);
  assert.match(federalSnapshotMigration, /kr\.athlete_id/);
  assert.match(federalSnapshotMigration, /NULL::UUID AS athlete_id/);
  assert.doesNotMatch(federalSnapshotMigration, /cfr\.athlete_id|pfr\.athlete_id|cfr2\.athlete_id/);
});

test("tournament bracket results load from persisted matches and only report success after database confirmation", () => {
  assert.match(tournamentBracketsPage, /\.from\('kyorugi_matches'\)[\s\S]*?\.select\('id, competition_id, category_id/);
  assert.match(tournamentBracketsPage, /\.from\('kyorugi_matches'\)[\s\S]*?\.update\(\{[\s\S]*?winner_side: updates\.winner_side/);
  assert.match(tournamentBracketsPage, /\.eq\('competition_id', selectedCategory\.competition_id\)[\s\S]*?\.select\('id'\)[\s\S]*?\.maybeSingle\(\)/);
  assert.match(tournamentBracketsPage, /if \(!data\) throw new Error/);
  assert.match(tournamentBracketsPage, /canEdit=\{isSuperAdmin\}/);
  assert.match(tournamentBracketsPage, /if \(!isSuperAdmin \|\| !selectedCategory\.competition_id\)/);
});
