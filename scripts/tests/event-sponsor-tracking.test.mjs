import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const migration = readFileSync(new URL('supabase/fixes/20261225_event_sponsor_tracking.sql', root), 'utf8');
const panel = readFileSync(new URL('artifacts/tkd365pro/src/components/EventSponsorsPanel.tsx', root), 'utf8');
const competitionDetails = readFileSync(new URL('artifacts/tkd365pro/src/app/event-details/page.tsx', root), 'utf8');
const activityDetails = readFileSync(new URL('artifacts/tkd365pro/src/app/events/page.tsx', root), 'utf8');

test('sponsor records are separate from the federation-wide partner directory and tied to one event', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.event_sponsors/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.event_sponsor_deliverables/);
  assert.match(migration, /REFERENCES public\.competitions\(id\) ON DELETE RESTRICT/);
  assert.match(migration, /REFERENCES public\.tkd_events\(id\) ON DELETE RESTRICT/);
  assert.match(migration, /CHECK \(\(competition_id IS NOT NULL\) <> \(tkd_event_id IS NOT NULL\)\)/);
  assert.match(migration, /promised_cash_fcfa bigint/);
  assert.match(migration, /received_in_kind text/);
});

test('RLS limits management to active federation staff, the responsible group, or an approved event creator', () => {
  const access = migration.match(/CREATE OR REPLACE FUNCTION public\.can_manage_event_sponsors\([\s\S]*?\$\$;/)?.[0];
  assert.ok(access, 'event sponsor authorization function exists');
  assert.match(access, /is_active IS TRUE/);
  assert.match(access, /role::text = 'federation'/);
  assert.match(access, /v_actor\.role::text = 'ligue'/);
  assert.match(access, /club\.ligue_id/);
  assert.match(access, /v_actor\.role::text = 'club'/);
  assert.match(access, /organizer_application_status::text = 'approved'/);
  assert.match(migration, /event_sponsors_manager_select/);
  assert.match(migration, /event_sponsor_deliverables_manager_select/);
  assert.match(migration, /REVOKE ALL ON TABLE public\.event_sponsors FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.event_sponsors TO authenticated/);
});

test('public sponsor RPC exposes only opted-in names, levels, HTTPS links, and logos', () => {
  const publicRpc = migration.match(/CREATE OR REPLACE FUNCTION public\.list_public_event_sponsors[\s\S]*?\$\$;/)?.[0];
  assert.ok(publicRpc, 'public event sponsor RPC exists');
  assert.match(publicRpc, /SECURITY DEFINER/);
  assert.match(publicRpc, /show_public IS TRUE/);
  assert.match(publicRpc, /event\.published IS TRUE/);
  assert.match(publicRpc, /event\.event_status::text IN \('publié', 'en cours', 'terminé'\)/);
  assert.match(publicRpc, /'competition'/);
  assert.match(publicRpc, /'activity'/);
  assert.match(publicRpc, /sponsor\.logo_url ~\* '\^https:\/\/'/);
  assert.doesNotMatch(publicRpc, /contact_email|contact_phone|promised_cash_fcfa|received_cash_fcfa|internal_notes|deliverable/i);
});

test('the management screen records money and in-kind support, tracks deliverables, and publishes only with opt-in', () => {
  assert.match(panel, /promised_cash_fcfa/);
  assert.match(panel, /received_cash_fcfa/);
  assert.match(panel, /promised_in_kind/);
  assert.match(panel, /received_in_kind/);
  assert.match(panel, /event_sponsor_deliverables/);
  assert.match(panel, /show_public/);
  assert.match(panel, /protocol === 'https:'/);
  assert.match(panel, /step="1"/);
  assert.match(panel, /function formatFcfa/);
  assert.match(competitionDetails, /eventType="competition"/);
  assert.match(activityDetails, /eventType="activity"/);
});
