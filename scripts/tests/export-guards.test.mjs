import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runGuardedExport } from "../../artifacts/tkd365pro/src/lib/exportGuard.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const exportPages = [
  {
    path: "artifacts/tkd365pro/src/app/staff-reporting/page.tsx",
    formats: ["downloadCSV(", "downloadPDF("],
    queryFailure: /setPreviewError\(true\)/,
  },
  {
    path: "artifacts/tkd365pro/src/app/federation-competition-exports/page.tsx",
    formats: ["downloadCSV(", "downloadPDF("],
    queryFailure: /errors\.(roster|payments|participation) = true/,
  },
  {
    path: "artifacts/tkd365pro/src/app/admin-data-export/page.tsx",
    formats: ["downloadCSV(", "downloadPDF("],
    queryFailure: /errors\.(competition_results|athlete_records|enrollment_data) = true/,
  },
  {
    path: "artifacts/tkd365pro/src/app/tournament-brackets/page.tsx",
    formats: ["link.click()"],
    queryFailure: /setLoadError\(true\)/,
  },
];

for (const page of exportPages) {
  test(`${path.basename(path.dirname(page.path))} connects query failures and export formats to guards`, () => {
    const source = readFileSync(path.join(root, page.path), "utf8");
    assert.match(source, /runGuardedExport/);
    assert.match(source, /onUnavailable:/);
    assert.match(source, /onEmpty:/);
    assert.match(source, /onError:/);
    assert.match(source, page.queryFailure);
    for (const formatCall of page.formats) assert.ok(source.includes(formatCall), `missing ${formatCall}`);
  });
}

test("empty export rows warn and never invoke file creation", () => {
  let fileCreated = false;
  let notice = null;
  const result = runGuardedExport([], false, () => { fileCreated = true; }, {
    onEmpty: () => { notice = "warning"; },
  });

  assert.equal(result, "empty");
  assert.equal(notice, "warning");
  assert.equal(fileCreated, false);
});

test("source-query failure blocks export even if stale rows remain", () => {
  const staleRows = [{ athlete: "Ancienne ligne" }];
  let fileCreated = false;
  let notice = null;
  const result = runGuardedExport(staleRows, true, () => { fileCreated = true; }, {
    onUnavailable: () => { notice = "error"; },
  });

  assert.equal(result, "unavailable");
  assert.equal(notice, "error");
  assert.equal(fileCreated, false);
});

test("successful CSV and PDF exports receive all current rows", () => {
  for (const format of ["CSV", "PDF"]) {
    const rows = [{ athlete: "Amina", medal: "Or" }];
    let fileCreatedWith = null;
    const result = runGuardedExport(rows, false, (exportRows) => {
      fileCreatedWith = { format, rows: [...exportRows] };
    });

    assert.equal(result, "exported");
    assert.deepEqual(fileCreatedWith, { format, rows });
  }
});

test("file-generation exceptions are reported as errors", () => {
  let fileCreated = false;
  let notice = null;
  const result = runGuardedExport([{ athlete: "Amina" }], false, () => {
    throw new Error("download failed");
  }, {
    onError: () => { notice = "error"; },
  });

  assert.equal(result, "error");
  assert.equal(notice, "error");
  assert.equal(fileCreated, false);
});
