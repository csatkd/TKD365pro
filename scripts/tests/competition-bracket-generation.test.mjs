import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { shuffleForDraw } from "../../artifacts/tkd365pro/src/lib/randomDraw.ts";
import {
  generateBracketData,
  seedParticipants,
} from "../../artifacts/api-server/src/legacy/routes/competition/auto-seed-brackets/bracketGeneration.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const drawPage = readFileSync(path.join(root, "artifacts/tkd365pro/src/app/tirages-au-sort/page.tsx"), "utf8");
const autoSeedRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/auto-seed-brackets/route.ts"),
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

test("official draw only generates the formats implemented by the server", () => {
  const entrants = [
    { id: "athlete-1", name: "A", club: "" },
    { id: "athlete-2", name: "B", club: "" },
  ];

  assert.doesNotThrow(() => generateBracketData(entrants, "single_elimination", () => 0.5));
  assert.doesNotThrow(() => generateBracketData(entrants, "round_robin", () => 0.5));
  assert.throws(() => generateBracketData(entrants, "double_elimination", () => 0.5));
});

test("official draw uses approved registrations and real athlete profiles, not demo names", () => {
  assert.match(autoSeedRoute, /\.from\('athlete_competition_entries'\)/);
  assert.match(autoSeedRoute, /\.eq\('admin_approval_status', 'approved'\)/);
  assert.match(autoSeedRoute, /\.from\('athletes'\)/);
  assert.match(autoSeedRoute, /\.from\('competition_workflow_states'\)/);
  assert.match(autoSeedRoute, /\.from\('competition_public_entries'\)/);
  assert.match(autoSeedRoute, /\.is\('bracket_data', null\)/);
  assert.match(autoSeedRoute, /write\.error\.code === '23505'/);
  assert.doesNotMatch(drawPage, /Ali Hassan|Club Olympique|function generateParticipants/);
  assert.match(drawPage, /\/api\/competition\/auto-seed-brackets/);
});
