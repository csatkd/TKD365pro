import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openPrintWindow } from "../../artifacts/tkd365pro/src/lib/printWindow.ts";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../artifacts/tkd365pro/src/app");

function openWith(t, opened) {
  globalThis.window = { open: () => opened };
  t.after(() => { delete globalThis.window; });
  t.mock.method(URL, "createObjectURL", () => "blob:print");
  const revoke = t.mock.method(URL, "revokeObjectURL", () => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  return { result: openPrintWindow("<p>rapport</p>"), revoke };
}

test("a blocked window (window.open returns null) is reported as a failure", (t) => {
  const { result, revoke } = openWith(t, null);
  assert.equal(result, false);
  assert.equal(revoke.mock.callCount(), 1);
});

test("an opened window succeeds and keeps the document URL until it has loaded", (t) => {
  const { result, revoke } = openWith(t, {});
  assert.equal(result, true);
  assert.equal(revoke.mock.callCount(), 0);
  t.mock.timers.tick(10000);
  assert.equal(revoke.mock.callCount(), 1);
});

for (const page of [
  "staff-reporting",
  "federation-competition-exports",
  "admin-data-export",
  "admin-payment-reconciliation",
  "admin-federation-exports",
  "admin-export-center",
  "staff-payment-reconciliation",
  "competition-payment-management",
  "competition-exports",
]) {
  test(`${page} prints through the blocked-window check and explains a block`, () => {
    const source = readFileSync(path.join(appDir, page, "page.tsx"), "utf8");
    assert.match(source, /openPrintWindow\(/);
    assert.match(source, /PRINT_BLOCKED_MESSAGE\b.*\)/);
    assert.doesNotMatch(source, /window\.open\(/);
  });
}
