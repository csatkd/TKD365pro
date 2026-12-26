import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { generateBracketData } from "../../artifacts/api-server/src/legacy/routes/competition/auto-seed-brackets/bracketGeneration.ts";
import {
  AUTO_CANCEL_NOTE,
  planKyorugiProgression,
} from "../../artifacts/api-server/src/legacy/routes/competition/sync-kyorugi-progression/progression.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const source = relative => readFileSync(path.join(root, relative), "utf8");
const entrants = count => Array.from({ length: count }, (_, index) => ({
  id: `entry-${index + 1}`, athlete_id: `athlete-${index + 1}`, name: `Athlete ${index + 1}`, club: `Club ${index + 1}`,
}));
const bracket = generateBracketData(entrants(4), "single_elimination", () => 0.5);
const [first, second] = bracket.rounds[0].matches;

const row = (match, id, extra = {}) => ({
  id, category_id: "cat", round_name: bracket.rounds[0].round_name, match_number: 1,
  red_athlete_id: match.red_id, blue_athlete_id: match.blue_id, red_score: 0, blue_score: 0,
  winner_side: null, win_method: "", match_status: "scheduled", ...extra,
});
const won = (match, id, side = "red") => row(match, id, { match_status: "completed", winner_side: side, red_score: 5 });
const plan = (rows, slots = {}) => planKyorugiProgression(bracket, "comp", "cat", rows, slots, 3);
const asRow = ({ bracket_match_id: _id, ...match }) => match;

test("the next bout appears only once both winners are validated, and only once", () => {
  assert.equal(plan([won(first, "a"), row(second, "b")]).inserts.length, 0);

  const ready = plan([won(first, "a"), won(second, "b", "blue")]);
  assert.equal(ready.inserts.length, 1);
  assert.equal(ready.inserts[0].round_name, "Finale");
  assert.equal(ready.inserts[0].red_athlete_id, first.red_id);
  assert.equal(ready.inserts[0].blue_athlete_id, second.blue_id);
  assert.equal(ready.inserts[0].match_status, "scheduled");
  assert.equal(ready.inserts[0].match_number, 3);

  const again = plan([won(first, "a"), won(second, "b", "blue"), asRow(ready.inserts[0])]);
  assert.deepEqual([again.inserts.length, again.updates.length, again.warnings.length], [0, 0, 0]);
});

test("a corrected winner updates an unplayed next bout but never a scored one", () => {
  const final = asRow(plan([won(first, "a"), won(second, "b")]).inserts[0]);
  const corrected = plan([won(first, "a", "blue"), won(second, "b"), final]);
  assert.equal(corrected.updates[0].values.red_athlete_id, first.blue_id);

  const played = { ...final, match_status: "completed", winner_side: "red", red_score: 9 };
  const locked = plan([won(first, "a", "blue"), won(second, "b"), played]);
  assert.equal(locked.updates.length, 0);
  assert.match(locked.warnings.join(" "), /n’a pas été modifié/);
});

test("a withdrawn result cancels the waiting bout and a restored one reschedules it", () => {
  const final = asRow(plan([won(first, "a"), won(second, "b")]).inserts[0]);
  const withdrawn = plan([row(first, "a"), won(second, "b"), final]);
  assert.equal(withdrawn.updates[0].values.match_status, "cancelled");

  const restored = plan([won(first, "a"), won(second, "b"), { ...final, match_status: "cancelled", notes: AUTO_CANCEL_NOTE }]);
  assert.equal(restored.updates[0].values.match_status, "scheduled");
  const manual = plan([won(first, "a"), won(second, "b"), { ...final, match_status: "cancelled", notes: "Forfait" }]);
  assert.equal(manual.updates.length, 0);
});

test("tatami results advance the draw, and contradicting results block it", () => {
  const slot = match => ({ winner_side: "red", red_name: match.red, blue_name: match.blue });
  const slots = { [first.match_id]: slot(first), [second.match_id]: slot(second) };
  assert.equal(plan([row(first, "a"), row(second, "b")], slots).inserts.length, 1);

  const conflict = plan([won(first, "a", "blue"), won(second, "b")], slots);
  assert.equal(conflict.inserts.length, 0);
  assert.match(conflict.warnings.join(" "), /contradictoires/);
});

test("a whole double-elimination draw can be played bout by bout", () => {
  for (const count of [3, 4, 5, 8]) {
    const draw = generateBracketData(entrants(count), "double_elimination", () => 0.5);
    const rows = draw.rounds.flatMap(round => round.matches
      .filter(match => match.red_id && match.blue_id && !match.red_from_match_id && !match.blue_from_match_id && !match.winner)
      .map((match, index) => ({ ...row(match, `open-${round.round_number}-${index}-${match.match_id}`), round_name: round.round_name })));
    for (let step = 0; step < 40; step += 1) {
      for (const item of rows) {
        if (item.match_status === "scheduled") Object.assign(item, { match_status: "completed", winner_side: "red" });
      }
      const next = planKyorugiProgression(draw, "comp", "cat", rows, {}, rows.length + 1);
      assert.deepEqual(next.warnings, []);
      if (next.inserts.length === 0) break;
      rows.push(...next.inserts.map(asRow));
    }
    // The rematch is skipped because the unbeaten side always wins here.
    assert.equal(rows.length, 2 * count - 2, `bouts played with ${count} athletes`);
  }
});

test("validated results from referee and management screens trigger progression sync", () => {
  const apiRoute = source("artifacts/api-server/src/legacy/routes/competition/auto-advance-bracket/route.ts");
  const routeTable = source("artifacts/api-server/src/legacy/routeTable.ts");
  const scoreEntry = source("artifacts/tkd365pro/src/app/arbiter-score-submission/page.tsx");
  const resultEntry = source("artifacts/tkd365pro/src/app/match-result-entry/page.tsx");
  const liveBracket = source("artifacts/tkd365pro/src/app/live-bracket-view/page.tsx");
  const manage = source("artifacts/tkd365pro/src/app/kyorugi-manage/page.tsx");

  assert.match(apiRoute, /syncKyorugiProgression\(await createClient\(\), body\.competition_id\)/);
  assert.match(apiRoute, /progression_warnings/);
  assert.match(routeTable, /path: '\/competition\/sync-kyorugi-progression'.*policy: 'score_entry'/);
  assert.doesNotMatch(scoreEntry, /if \(!slot\.notes\?\.toLowerCase\(\)\.includes\('double élimination'\)/);
  assert.match(scoreEntry, /\/api\/competition\/auto-advance-bracket/);
  assert.match(resultEntry, /syncKyorugiProgression\(pairing\.competition_id\)/);
  assert.match(liveBracket, /syncKyorugiProgression\(selectedComp\.id\)/);
  assert.match(manage, /syncKyorugiProgression\(scoringMatch\.competition_id\)/);
});
