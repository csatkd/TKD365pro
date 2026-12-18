import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const source = relative => readFileSync(path.join(root, relative), "utf8");

const sessionsPage = source("artifacts/tkd365pro/src/app/exam-sessions/page.tsx");
const scoringPage = source("artifacts/tkd365pro/src/app/exam-grade-scoring/page.tsx");
const certificateRoute = source("artifacts/api-server/src/legacy/routes/email/exam-approval-certificates/route.ts");
const resultsRoute = source("artifacts/api-server/src/legacy/routes/email/belt-exam-results/route.ts");
const passagePage = source("artifacts/tkd365pro/src/app/passage-grades/page.tsx");

test("session approval never sends grade certificates before exam results", () => {
  const approvalStart = sessionsPage.indexOf("const handleApprove = async");
  const rejectionStart = sessionsPage.indexOf("const handleReject = async", approvalStart);
  assert.notEqual(approvalStart, -1);
  assert.notEqual(rejectionStart, -1);
  const approvalHandler = sessionsPage.slice(approvalStart, rejectionStart);
  assert.doesNotMatch(approvalHandler, /exam-approval-certificates/);
  assert.match(approvalHandler, /approvalLogError/);
});

test("certificate emails are derived from published successful results", () => {
  assert.match(certificateRoute, /session\.workflow_status !== 'terminée'/);
  assert.match(certificateRoute, /\.eq\('published', true\)/);
  assert.match(certificateRoute, /\.eq\('decision', 'réussi'\)/);
  assert.match(certificateRoute, /eligibility_status === 'éligible'/);
  assert.match(certificateRoute, /publishedAt/);
  assert.match(certificateRoute, /escapeHtml/);
  assert.match(scoringPage, /api\/email\/exam-approval-certificates/);
  assert.match(scoringPage, /Renvoyer les certificats manquants/);
});

test("official result emails are available only after the session is closed", () => {
  assert.match(resultsRoute, /session\.workflow_status !== 'terminée'/);
  assert.match(resultsRoute, /\.eq\('published', true\)/);
  assert.match(scoringPage, /api\/email\/belt-exam-results/);
});

test("grade requests link directly to the exam-session workflow", () => {
  assert.match(passagePage, /href="\/exam-sessions"/);
  assert.match(passagePage, /Sessions d’examen/);
});
