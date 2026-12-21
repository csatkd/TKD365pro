import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const page = readFileSync(new URL("artifacts/tkd365pro/src/app/club-agenda/page.tsx", root), "utf8");
const migration = readFileSync(new URL("supabase/fixes/20261221_club_activity_registrations.sql", root), "utf8");

test("activity registrations use their own club-scoped table and prevent duplicate member entries", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.club_event_registrations/);
  assert.match(migration, /UNIQUE \(event_id, member_id\)/);
  assert.match(migration, /club_event_registrations_select_scoped/);
  assert.match(migration, /user_id = auth\.uid\(\)\s+OR public\.ap_can_manage_club_activities\(club_id\)/);
  assert.match(migration, /REVOKE ALL ON public\.club_event_registrations FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /GRANT SELECT ON public\.club_event_registrations TO authenticated/);
});

test("registration RPC serializes capacity checks and creates a waiting list instead of oversubscribing", () => {
  const registerRpc = migration.match(/CREATE OR REPLACE FUNCTION public\.register_club_event_participant[\s\S]*?\$\$;/)?.[0];
  assert.ok(registerRpc, "registration RPC exists");
  assert.match(registerRpc, /WHERE id = p_event_id\s+FOR UPDATE/);
  assert.match(registerRpc, /member_status::text = 'actif'/);
  assert.match(registerRpc, /UNIQUE|ON CONFLICT|v_existing/);
  assert.match(registerRpc, /v_registered < v_event\.max_participants/);
  assert.match(registerRpc, /'liste_attente'/);
  assert.doesNotMatch(registerRpc, /event_type::text NOT IN[\s\S]*?'competition'[\s\S]*?'examen_grade'/);
});

test("canceling promotes the oldest eligible waitlisted member and updates the real counter", () => {
  const cancelRpc = migration.match(/CREATE OR REPLACE FUNCTION public\.cancel_club_event_registration[\s\S]*?\$\$;/)?.[0];
  assert.ok(cancelRpc, "cancellation RPC exists");
  assert.match(cancelRpc, /FOR UPDATE OF r SKIP LOCKED/);
  assert.match(cancelRpc, /ORDER BY r\.created_at, r\.id/);
  assert.match(cancelRpc, /SET status = 'inscrit'/);
  assert.match(migration, /ap_sync_club_event_registration_count/);
  assert.match(migration, /ap_guard_club_activity_capacity/);
  assert.match(migration, /ap_promote_club_activity_waitlist/);
});

test("attendance is manager-only and cannot be entered before the activity ends", () => {
  const attendanceRpc = migration.match(/CREATE OR REPLACE FUNCTION public\.mark_club_event_attendance[\s\S]*?\$\$;/)?.[0];
  assert.ok(attendanceRpc, "attendance RPC exists");
  assert.match(attendanceRpc, /ap_can_manage_club_activities\(v_registration\.club_id\)/);
  assert.match(attendanceRpc, /v_event\.end_datetime > now\(\)/);
  assert.match(attendanceRpc, /'present', 'absent'/);
  assert.match(page, /mark_club_event_attendance/);
});

test("agenda loads only one linked club and uses the dedicated registration RPCs", () => {
  assert.match(page, /\.from\('club_events'\)\.select\('\*'\)\.eq\('club_id', resolvedClubId\)/);
  assert.match(page, /register_club_event_participant/);
  assert.match(page, /cancel_club_event_registration/);
  assert.match(page, /club_event_registrations/);
  assert.match(page, /checkbox-activity-registration-open/);
  assert.match(page, /Liste d’attente/);
  assert.match(page, /button-mark-present-/);
  assert.match(page, /button-mark-absent-/);
});
