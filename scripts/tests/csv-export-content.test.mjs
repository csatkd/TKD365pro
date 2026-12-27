import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { downloadCSV, rowsToCSV } from "../../artifacts/tkd365pro/src/lib/csv.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// Lecteur CSV minimal (RFC 4180) : relit le fichier comme le ferait un tableur.
function parseCSV(text) {
  const records = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const record = records.at(-1);
    if (quoted) {
      if (char !== '"') record[record.length - 1] += char;
      else if (text[i + 1] === '"') record[record.length - 1] += text[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") record.push("");
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      records.push([""]);
    } else record[record.length - 1] += char;
  }
  assert.equal(quoted, false, "guillemet non refermé");
  return records;
}

const cases = {
  "accents": "Aké Zoé — Ligue d’Abidjan, Côte d’Ivoire çÀÉ",
  "virgules": "Club Lions, Section Cadets",
  "guillemets": 'Kouamé "Le Tigre" N\'Guessan',
  "guillemet initial": '"Dojo"',
  "retour à la ligne LF": "Académie\nde Bouaké",
  "retour à la ligne CRLF": "Académie\r\nde Bouaké",
  "retour chariot seul": "Académie\rde Bouaké",
  "tout à la fois": 'É, "è"\r\nà',
};

for (const [label, value] of Object.entries(cases)) {
  test(`la valeur est relue à l'identique : ${label}`, () => {
    const headers = ["Athlète", "Club", "Total"];
    const csv = rowsToCSV(headers, [
      { "Athlète": value, Club: value, Total: 0 },
      { "Athlète": "Suivant", Club: null },
    ]);
    assert.deepEqual(parseCSV(csv), [headers, [value, value, "0"], ["Suivant", "", ""]]);
  });
}

test("les en-têtes avec ponctuation restent intacts", () => {
  const headers = ["Nom, prénom", 'Club "officiel"'];
  const csv = rowsToCSV(headers, [{ [headers[0]]: "a", [headers[1]]: "b" }]);
  assert.deepEqual(parseCSV(csv), [headers, ["a", "b"]]);
});

test("le fichier téléchargé est en UTF-8 avec BOM et conserve le contenu", async (t) => {
  let blob;
  let clicked = 0;
  const link = { click: () => { clicked++; } };
  globalThis.document = { createElement: () => link };
  t.after(() => { delete globalThis.document; });
  t.mock.method(URL, "createObjectURL", (value) => { blob = value; return "blob:test"; });
  t.mock.method(URL, "revokeObjectURL", () => {});

  const content = rowsToCSV(["Club"], [{ Club: cases["tout à la fois"] }]);
  downloadCSV("clubs.csv", content);

  const bytes = Buffer.from(await blob.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(bytes.subarray(3).toString("utf8"), content);
  assert.equal(blob.type, "text/csv;charset=utf-8;");
  assert.equal(link.download, "clubs.csv");
  assert.equal(clicked, 1);
});

for (const page of ["staff-reporting", "federation-competition-exports", "admin-data-export"]) {
  test(`${page} produit ses CSV avec le module commun`, () => {
    const source = readFileSync(path.join(root, "artifacts/tkd365pro/src/app", page, "page.tsx"), "utf8");
    assert.match(source, /import \{ downloadCSV, rowsToCSV \} from '@\/lib\/csv';/);
    assert.match(source, /rowsToCSV\(/);
    assert.match(source, /downloadCSV\(/);
    assert.doesNotMatch(source, /function (escapeCSV|rowsToCSV|toCSV|downloadCSV)\b|text\/csv/);
  });
}
