import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const page = readFileSync(new URL("artifacts/tkd365pro/src/app/club-agenda/page.tsx", root), "utf8");
const migration = readFileSync(new URL("supabase/fixes/20261221_club_activity_registrations.sql", root), "utf8");
const publicMigration = readFileSync(new URL("supabase/fixes/20261222_public_club_activity_registrations.sql", root), "utf8");
const lifecycleMigration = readFileSync(new URL("supabase/fixes/20261224_club_activity_lifecycle.sql", root), "utf8");
const publicPage = readFileSync(new URL("artifacts/tkd365pro/src/app/events-publics/page.tsx", root), "utf8");
const publicComponent = readFileSync(new URL("artifacts/tkd365pro/src/components/PublicClubActivities.tsx", root), "utf8");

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
  assert.match(page, /transition_club_activity_event/);
  assert.match(page, /button-confirm-activity-/);
  assert.match(page, /button-complete-activity-/);
  assert.doesNotMatch(page, /value={form\.event_status}/);
  assert.doesNotMatch(page, /checkbox-activity-registration-open/);
  assert.match(page, /Liste d’attente/);
  assert.match(page, /button-mark-present-/);
  assert.match(page, /button-mark-absent-/);
});

test("club activity lifecycle transitions are authorized, audited, and protected in the database", () => {
  const transitionRpc = lifecycleMigration.match(/CREATE OR REPLACE FUNCTION public\.transition_club_activity_event[\s\S]*?\$\$;/)?.[0];
  assert.ok(transitionRpc, "activity transition RPC exists");
  assert.match(transitionRpc, /FOR UPDATE/);
  assert.match(transitionRpc, /ap_can_manage_club_activities\(v_event\.club_id\)/);
  for (const action of ["confirm", "open_registrations", "close_registrations", "cancel", "complete"]) {
    assert.match(transitionRpc, new RegExp(`WHEN '${action}'`));
  }
  assert.match(lifecycleMigration, /club_event_lifecycle_audit/);
  assert.match(lifecycleMigration, /trg_log_club_activity_lifecycle/);
  assert.match(lifecycleMigration, /Seule une activité encore planifiée peut être supprimée/);
  assert.match(lifecycleMigration, /Les informations principales sont verrouillées après confirmation/);
});

test("club activity registrations and attendance obey lifecycle states and preserve waitlists", () => {
  const registrationGuard = lifecycleMigration.match(/CREATE OR REPLACE FUNCTION public\.ap_guard_club_activity_registration[\s\S]*?\$\$;/)?.[0];
  const promotion = lifecycleMigration.match(/CREATE OR REPLACE FUNCTION public\.ap_promote_club_activity_waitlist[\s\S]*?\$\$;/)?.[0];
  const memberCancel = lifecycleMigration.match(/CREATE OR REPLACE FUNCTION public\.cancel_club_event_registration[\s\S]*?\$\$;/)?.[0];
  const guestCancel = lifecycleMigration.match(/CREATE OR REPLACE FUNCTION public\.cancel_public_club_event_guest[\s\S]*?\$\$;/)?.[0];
  const attendanceGuard = lifecycleMigration.match(/CREATE OR REPLACE FUNCTION public\.ap_validate_club_activity_attendance[\s\S]*?\$\$;/)?.[0];
  assert.match(registrationGuard, /event_status::text <> 'confirme'/);
  assert.match(registrationGuard, /NOT v_event\.registration_open/);
  assert.match(promotion, /NEW\.event_status::text <> 'confirme'/);
  assert.match(promotion, /NOT NEW\.registration_open/);
  assert.match(memberCancel, /ap_promote_one_club_activity_waitlisted/);
  assert.match(guestCancel, /ap_promote_one_club_activity_waitlisted/);
  assert.match(attendanceGuard, /event_status::text <> 'termine'/);
  assert.match(page, /attendanceCanBeMarked = selectedEvent\.event_status === 'termine'/);
});

test("public publication stays separate from club-only and competition registration flows", () => {
  assert.match(publicMigration, /registration_visibility text NOT NULL DEFAULT 'club'/);
  assert.match(publicMigration, /registration_visibility IN \('club', 'public'\)/);
  const publicListRpc = publicMigration.match(/CREATE OR REPLACE FUNCTION public\.get_public_club_activities[\s\S]*?\$\$;/)?.[0];
  assert.ok(publicListRpc, "public activity list RPC exists");
  assert.match(publicListRpc, /SECURITY DEFINER/);
  assert.match(publicListRpc, /registration_visibility = 'public'/);
  assert.match(publicListRpc, /event_status::text = 'confirme'/);
  assert.doesNotMatch(publicListRpc, /email|full_name|phone/);
  assert.match(publicMigration, /REVOKE ALL ON public\.club_event_guest_cancel_tokens FROM PUBLIC, anon, authenticated/);
  assert.match(publicPage, /<PublicClubActivities \/>/);
  assert.match(publicComponent, /rpc\('get_public_club_activities'\)/);
  assert.match(publicComponent, /get_my_public_club_activity_registrations/);
  const ownStatusRpc = publicMigration.match(/CREATE OR REPLACE FUNCTION public\.get_my_public_club_activity_registrations[\s\S]*?\$\$;/)?.[0];
  assert.ok(ownStatusRpc, "own-registration status RPC exists");
  assert.match(ownStatusRpc, /IF auth\.uid\(\) IS NULL OR NOT EXISTS\s*\(SELECT 1 FROM public\.user_profiles p WHERE p\.id\s*=\s*auth\.uid\(\) AND p\.is_active IS TRUE\) THEN\s+RETURN/);
  assert.match(publicMigration, /GRANT EXECUTE ON FUNCTION public\.get_my_public_club_activity_registrations\(uuid\[\]\) TO anon, authenticated/);
  assert.match(ownStatusRpc, /r\.user_id = auth\.uid\(\)/);
  assert.doesNotMatch(publicComponent, /\.from\('club_events'\)/);
  assert.doesNotMatch(publicComponent, /\.from\('club_event_registrations'\)/);
  assert.doesNotMatch(publicComponent, /\.from\('event_registrations'\)/);
});

test("guest signups validate eligibility, share capacity, prevent duplicates, and retain only a hashed cancel token", () => {
  const guestRpc = publicMigration.match(/CREATE OR REPLACE FUNCTION public\.register_public_club_event_guest[\s\S]*?\$\$;/)?.[0];
  assert.ok(guestRpc, "public guest registration RPC exists");
  assert.match(guestRpc, /WHERE id = p_event_id\s+FOR UPDATE/);
  assert.match(guestRpc, /registration_visibility <> 'public'/);
  assert.match(guestRpc, /event_status::text <> 'confirme'/);
  assert.match(guestRpc, /NOT v_event\.registration_open/);
  assert.match(guestRpc, /registration_deadline/);
  assert.match(guestRpc, /lower\(btrim\(r\.email\)\) = v_email/);
  assert.match(guestRpc, /v_registered < v_event\.max_participants/);
  assert.match(guestRpc, /v_full_name text := upper\(btrim/);
  assert.match(guestRpc, /md5\(v_cancel_token\)/);
  assert.doesNotMatch(guestRpc, /user_id\s*,/);
  assert.match(publicMigration, /club_event_registrations_guest_email_active_uidx/);
  assert.match(publicComponent, /p_full_name: fullName\.trim\(\)/);
  assert.match(publicComponent, /p_email: email\.trim\(\)/);
  assert.match(publicComponent, /window\.localStorage\.setItem/);
});

test("guest cancellation uses a private token and promotes the next eligible participant", () => {
  const guestCancelRpc = publicMigration.match(/CREATE OR REPLACE FUNCTION public\.cancel_public_club_event_guest[\s\S]*?\$\$;/)?.[0];
  assert.ok(guestCancelRpc, "guest cancellation RPC exists");
  assert.match(guestCancelRpc, /FOR UPDATE OF r, t/);
  assert.match(guestCancelRpc, /t\.token_hash = md5\(p_cancel_token\)/);
  assert.match(guestCancelRpc, /LEFT JOIN public\.club_members m ON m\.id = r\.member_id/);
  assert.match(guestCancelRpc, /r\.member_id IS NULL OR m\.member_status::text = 'actif'/);
  assert.match(guestCancelRpc, /ORDER BY r\.created_at, r\.id/);
  assert.match(guestCancelRpc, /SET status = 'inscrit'/);
  assert.match(publicComponent, /cancel_public_club_event_guest/);
  assert.match(publicComponent, /cancel_club_event_registration/);
  const tokenLookupRpc = publicMigration.match(/CREATE OR REPLACE FUNCTION public\.get_public_club_activity_guest_cancellation[\s\S]*?\$\$;/)?.[0];
  assert.ok(tokenLookupRpc, "guest cancellation recovery RPC exists");
  assert.match(tokenLookupRpc, /t\.token_hash = md5\(p_cancel_token\)/);
  assert.match(tokenLookupRpc, /r\.status IN \('inscrit', 'liste_attente'\)/);
  assert.doesNotMatch(tokenLookupRpc, /email|full_name|phone/);
  assert.match(publicComponent, /get_public_club_activity_guest_cancellation/);
});

test("club managers can choose public access and see guest contact snapshots privately", () => {
  assert.match(page, /radio-activity-registration-public/);
  assert.match(page, /registration_visibility: form\.registration_visibility/);
  assert.match(page, /registration\.full_name \|\| registration\.member\?\.full_name/);
  assert.match(page, /registration\.email \|\| registration\.member\?\.email/);
  assert.match(page, /!registration\.member_id/);
  assert.match(publicComponent, /un membre actif de/);
  assert.match(publicComponent, /Comme invité/);
  assert.match(publicComponent, /Club d’appartenance \(facultatif\)/);
  assert.match(publicComponent, /Ce navigateur conserve le code nécessaire pour annuler/);
});
