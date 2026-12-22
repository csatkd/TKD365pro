import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const migration = readFileSync(new URL('supabase/fixes/20261222_federal_club_assignment_corrections.sql', root), 'utf8');
const component = readFileSync(new URL('artifacts/tkd365pro/src/components/ClubAssignmentCorrections.tsx', root), 'utf8');
const notificationHub = readFileSync(new URL('artifacts/tkd365pro/src/app/notification-hub/page.tsx', root), 'utf8');
const federationAdmin = readFileSync(new URL('artifacts/tkd365pro/src/app/federation-user-admin/page.tsx', root), 'utf8');
const roleCheck = readFileSync(new URL('scripts/src/check-supabase-role-access.ts', root), 'utf8');

test('club correction requests keep account access unchanged and allow one pending report', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.federal_club_assignment_correction_requests/);
  assert.match(migration, /REVOKE ALL ON TABLE public\.federal_club_assignment_correction_requests\s+FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /federal_club_assignment_corrections_one_pending_per_user_uidx/);

  const submit = migration.match(/CREATE OR REPLACE FUNCTION public\.submit_federal_club_assignment_correction[\s\S]*?\$\$;/)?.[0];
  assert.ok(submit, 'club submission RPC exists');
  assert.match(submit, /p\.role <>?::text|p\.role::text/);
  assert.match(submit, /p\.is_active/);
  assert.match(submit, /char_length\(v_details\) NOT BETWEEN 10 AND 1000/);
  assert.match(submit, /ON CONFLICT \(user_id\) WHERE status = 'pending' DO NOTHING/);
  assert.doesNotMatch(submit, /UPDATE public\.user_profiles/);
});

test('only active federation accounts can review and notify the club account', () => {
  const list = migration.match(/CREATE OR REPLACE FUNCTION public\.get_federation_club_assignment_corrections[\s\S]*?\$\$;/)?.[0];
  const resolve = migration.match(/CREATE OR REPLACE FUNCTION public\.resolve_federal_club_assignment_correction[\s\S]*?\$\$;/)?.[0];
  assert.ok(list, 'federation request list RPC exists');
  assert.ok(resolve, 'federation decision RPC exists');
  assert.match(list, /p\.role::text = 'federation'/);
  assert.match(list, /p\.is_active = true/);
  assert.match(list, /r\.status = 'pending'/);
  assert.match(resolve, /p\.role::text = 'federation'/);
  assert.match(resolve, /FOR UPDATE/);
  assert.match(resolve, /p_decision NOT IN \('corrected', 'confirmed'\)/);
  assert.match(resolve, /UPDATE public\.federal_club_assignment_correction_requests/);
  assert.match(resolve, /INSERT INTO public\.notifications/);
  assert.doesNotMatch(resolve, /UPDATE public\.user_profiles/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.resolve_federal_club_assignment_correction\(uuid, text, text\)\s+TO authenticated/);
});

test('the club sees its own request and the decision form is mounted in both role journeys', () => {
  const own = migration.match(/CREATE OR REPLACE FUNCTION public\.get_my_federal_club_assignment_corrections[\s\S]*?\$\$;/)?.[0];
  assert.ok(own, 'own-request RPC exists');
  assert.match(own, /r\.user_id = auth\.uid\(\)/);
  assert.match(component, /get_my_federal_club_assignment_corrections/);
  assert.match(component, /submit_federal_club_assignment_correction/);
  assert.match(component, /get_federation_club_assignment_corrections/);
  assert.match(component, /resolve_federal_club_assignment_correction/);
  assert.doesNotMatch(component, /\.from\('federal_club_assignment_correction_requests'\)/);
  assert.match(notificationHub, /role === 'club' && <ClubAssignmentCorrectionPanel \/>/);
  assert.match(federationAdmin, /key: 'link-requests'/);
  assert.match(federationAdmin, /<FederationClubAssignmentCorrectionQueue \/>/);
  assert.match(roleCheck, /club correction request leaves the account assignment unchanged/);
  assert.match(roleCheck, /another account at the same club cannot read the request/);
  assert.match(roleCheck, /federation resolution sends a notification to the club account/);
});
