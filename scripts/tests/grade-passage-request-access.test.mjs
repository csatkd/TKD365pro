import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  canAccessGradePassagePage,
  GRADE_PASSAGE_GUARD_ROLES,
  getGradePassagePermissions,
  isOfficialGradePassageStaff,
} from "../../artifacts/tkd365pro/src/lib/gradePassageAccess.ts";
import { COACH_ALLOWED_PREFIXES, resolveRedirect } from "../../artifacts/tkd365pro/src/lib/routeAccess.ts";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const read = (relativePath) => readFileSync(resolve(root, relativePath), "utf8");

test("only active staff, clubs, and club-linked coaches enter the grade page", () => {
  assert.deepEqual(GRADE_PASSAGE_GUARD_ROLES, ["federation", "ligue", "maitre", "club", "coach"]);
  assert.equal(canAccessGradePassagePage({ role: "federation", isActive: true, clubId: null }), true);
  assert.equal(canAccessGradePassagePage({ role: "ligue", isActive: true, clubId: null }), true);
  assert.equal(canAccessGradePassagePage({ role: "maitre", isActive: true, clubId: null }), true);
  assert.equal(canAccessGradePassagePage({ role: "athlete", isActive: true, clubId: null, isSuperAdmin: true }), true);
  assert.equal(canAccessGradePassagePage({ role: "club", isActive: true, clubId: "club-1" }), true);
  assert.equal(canAccessGradePassagePage({ role: "coach", isActive: true, clubId: "club-1" }), true);
  assert.equal(canAccessGradePassagePage({ role: "coach", isActive: true, clubId: null }), false);
  assert.equal(canAccessGradePassagePage({ role: "club", isActive: false, clubId: "club-1" }), false);
  assert.equal(canAccessGradePassagePage({ role: "federation", isActive: false, clubId: null, isSuperAdmin: true }), false);
  assert.equal(canAccessGradePassagePage({ role: "athlete", isActive: true, clubId: "club-1" }), false);
  assert.equal(canAccessGradePassagePage({ role: "arbitre", isActive: true, clubId: null }), false);
});

test("staff retains review rights while clubs and coaches can only submit", () => {
  for (const role of ["federation", "ligue"]) {
    assert.equal(isOfficialGradePassageStaff(role), true);
    const permissions = getGradePassagePermissions(role);
    assert.equal(permissions.canCreate, true);
    assert.equal(permissions.canApprove, true);
    assert.equal(permissions.canReject, true);
    assert.equal(permissions.canEdit, true);
    assert.equal(permissions.canRecordResult, true);
  }

  const masterPermissions = getGradePassagePermissions("maitre");
  assert.equal(isOfficialGradePassageStaff("maitre"), true);
  assert.equal(masterPermissions.canApprove, true);
  assert.equal(masterPermissions.canEdit, true);
  assert.equal(masterPermissions.canRecordResult, true);

  for (const role of ["club", "coach"]) {
    assert.equal(isOfficialGradePassageStaff(role), false);
    const permissions = getGradePassagePermissions(role);
    assert.equal(permissions.canCreate, true);
    assert.equal(permissions.canView, true);
    assert.equal(permissions.canApprove, false);
    assert.equal(permissions.canReject, false);
    assert.equal(permissions.canEdit, false);
    assert.equal(permissions.canRecordResult, false);
  }

  for (const role of ["athlete", "arbitre", "unknown"]) {
    const permissions = getGradePassagePermissions(role);
    assert.equal(permissions.canCreate, false);
    assert.equal(permissions.canView, false);
    assert.equal(permissions.canApprove, false);
    assert.equal(permissions.canEdit, false);
    assert.equal(permissions.canRecordResult, false);
  }
});

test("club and coach route access allows the request page without athlete submission", () => {
  assert.ok(COACH_ALLOWED_PREFIXES.includes("/passage-grades"));
  for (const role of ["club", "coach"]) {
    const redirect = resolveRedirect(
      "/passage-grades",
      {
        email_confirmed_at: "2026-12-01T00:00:00.000Z",
        user_metadata: { role },
      },
      { role, profile_completed_at: "2026-12-01T00:00:00.000Z" },
    );
    assert.equal(redirect, null, `${role} should be allowed into the request page`);
  }
});

test("club submissions use selected athlete records and a server-owned RPC", () => {
  const page = read("artifacts/tkd365pro/src/app/passage-grades/page.tsx");
  const sql = read("supabase/fixes/20261218_grade_passage_club_requests.sql");
  const sessionSql = read("supabase/fixes/20261215_link_grade_passages_to_exam_sessions.sql");
  assert.match(page, /submit_grade_passage_request/);
  assert.match(page, /p_athlete_id: form\.athleteId/);
  assert.match(page, /\.eq\('club_id', clubId\)/);
  assert.match(page, /approvalStatus/);
  assert.match(page, /passage\.rejectionReason/);
  assert.doesNotMatch(page, /setActiveRole|onClick=\{\(\) => setActiveRole/);
  assert.match(sql, /AND club_id = v_club_id/);
  assert.match(sql, /AND up\.is_active IS TRUE/);
  assert.match(sql, /v_profile\.role::TEXT NOT IN \('club', 'coach'\)/);
  assert.match(sql, /created_by/);
  assert.match(sql, /ALTER TABLE public\.grade_passages ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /grade_passages_select_club_scope/);
  assert.match(sql, /club_id = public\.ap_grade_passage_current_club_id\(\)/);
  assert.match(sql, /idx_grade_passages_one_active_request_per_belt/);
  assert.match(sql, /status::TEXT = 'actif'/);
  assert.match(sql, /CREATE POLICY "grade_passages_update_staff_scope"/);
  assert.match(sql, /CREATE POLICY "grade_passages_delete_staff_scope"/);
  assert.match(sql, /candidate_name,\s*license_no,\s*club,\s*ligue,/);
  assert.match(sql, /v_athlete\.name,\s*v_athlete\.license_no,\s*v_club\.name,/);
  assert.match(sessionSql, /up\.role::TEXT IN \('federation', 'ligue', 'maitre'\)/);
  assert.match(sessionSql, /v_passage\.approved_at IS NULL OR v_passage\.rejected_at IS NOT NULL/);
  assert.match(sessionSql, /idx_exam_session_candidates_grade_passage_unique/);
  assert.doesNotMatch(sql, /CREATE POLICY "grade_passages_update_club/);
  assert.doesNotMatch(sql, /CREATE POLICY "grade_passages_insert_club/);
  assert.doesNotMatch(sql, /USING\s*\(true\)/);
});
