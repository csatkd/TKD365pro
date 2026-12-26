import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const loader = readFileSync(path.join(root, "artifacts/tkd365pro/src/components/BeltLoader.tsx"), "utf8");
const app = readFileSync(path.join(root, "artifacts/tkd365pro/src/App.tsx"), "utf8");

test("the loading belt cycles through the requested colors every half-second", () => {
  const palette = loader.match(/const BELT_STEPS = \[([\s\S]*?)\] as const/)?.[1] ?? "";
  const colors = [...palette.matchAll(/color: '(#[0-9a-f]+)'/gi)].map((match) => match[1]);

  assert.deepEqual(colors, ["#f8fafc", "#facc15", "#22c55e", "#3b82f6", "#ef4444", "#171717"]);
  assert.match(loader, /}, 500\)/);
  assert.match(loader, /setColorIndex\(\(current\) => \(current \+ 1\) % BELT_STEPS\.length\)/);
});

test("the global lazy-page fallback shows the accessible belt loader", () => {
  assert.match(app, /import BeltLoader from '@\/components\/BeltLoader'/);
  assert.match(app, /<BeltLoader label="Chargement de la page…" size=\{144\} \/>/);
  assert.match(loader, /role="status"/);
  assert.match(loader, /aria-hidden="true"/);
});
