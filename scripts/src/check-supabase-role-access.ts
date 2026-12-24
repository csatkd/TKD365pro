import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

type ConnectionParts = {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
};

function parseConnectionString(value: string): ConnectionParts | undefined {
  // Use the last @ so passwords containing @ still split at the host boundary.
  const match = value.match(/^postgres(?:ql)?:\/\/(.+)@([^@/]+)\/([^?]+)(?:\?.*)?$/);
  if (!match) return undefined;
  const colon = match[1].indexOf(":");
  if (colon < 1) return undefined;
  const [host, port = "5432"] = match[2].split(":");
  return {
    host,
    port,
    user: match[1].slice(0, colon),
    password: match[1].slice(colon + 1),
    database: decodeURIComponent(match[3]),
  };
}

const rawConnection = process.env.SUPABASE_DB_URL;
if (!rawConnection) {
  console.error("SUPABASE_DB_URL is required for role-based RLS checks.");
  process.exit(2);
}

const connection = parseConnectionString(rawConnection);
if (!connection) {
  console.error("SUPABASE_DB_URL must be a PostgreSQL connection URI.");
  process.exit(2);
}

const testSql = String.raw`\set ON_ERROR_STOP on
BEGIN;

-- Legacy rows are created before the migration is applied to test the backfill.
SET LOCAL session_replication_role = replica;
SELECT id AS migration_club_a FROM public.clubs ORDER BY id LIMIT 1 \gset
SELECT id AS migration_club_b FROM public.clubs WHERE id <> :'migration_club_a' ORDER BY id LIMIT 1 \gset
INSERT INTO public.athletes (name, license_no, club_id, status)
VALUES ('RLS badge backfill athlete', 'RLS-ACC-BACKFILL-UNIQUE', :'migration_club_a', 'actif');
INSERT INTO public.accreditation_badges (holder_name, athlete_license, club_name)
VALUES ('RLS badge backfill', 'RLS-ACC-BACKFILL-UNIQUE', 'Untrusted display name')
RETURNING id AS badge_backfill_id \gset
INSERT INTO public.athletes (name, license_no, status)
VALUES ('RLS badge athlete without club', 'RLS-ACC-NO-CLUB', 'actif');
INSERT INTO public.accreditation_badges (holder_name, athlete_license, club_name)
VALUES ('RLS ambiguous badge', 'RLS-ACC-NO-CLUB', 'Club A')
RETURNING id AS badge_ambiguous_id \gset
INSERT INTO public.accreditation_badges (holder_name, club_name)
VALUES ('RLS badge without verified license', 'Club A')
RETURNING id AS badge_unmatched_name_id \gset

-- Test identities are selected from existing accounts, but all fixture edits
-- and inserts stay inside this transaction and are rolled back at the end.
SET LOCAL session_replication_role = replica;
SELECT id AS club_a_id FROM public.clubs ORDER BY id LIMIT 1 \gset
SELECT id AS club_b_id FROM public.clubs WHERE id <> :'club_a_id' ORDER BY id LIMIT 1 \gset
SELECT name AS club_a_original_name FROM public.clubs WHERE id = :'club_a_id' \gset
SELECT name AS club_b_original_name FROM public.clubs WHERE id = :'club_b_id' \gset
SELECT id AS club_user_a1 FROM public.user_profiles WHERE role = 'club' ORDER BY id LIMIT 1 \gset
SELECT id AS club_user_a2 FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 1 LIMIT 1 \gset
SELECT id AS club_user_b FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 2 LIMIT 1 \gset
SELECT id AS coach_test_user FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 3 LIMIT 1 \gset
SELECT id AS unlinked_club_user FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 4 LIMIT 1 \gset
SELECT id AS athlete_user FROM public.user_profiles WHERE role = 'athlete' ORDER BY id LIMIT 1 \gset
SELECT id AS federation_user FROM public.user_profiles WHERE role = 'federation' AND is_active = true ORDER BY id LIMIT 1 \gset
SELECT id AS event_id FROM public.tkd_events ORDER BY id LIMIT 1 \gset

SELECT CASE WHEN count(*) = 1 THEN 'PASS|unique athlete license backfills the verified club'
  ELSE 'FAIL|unique athlete license backfills the verified club' END
FROM public.accreditation_badges
WHERE id = :'badge_backfill_id'
  AND club_id = :'club_a_id'
  AND club_link_status = 'verified';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete without official club stays in review'
  ELSE 'FAIL|athlete without official club stays in review' END
FROM public.accreditation_badges
WHERE id = :'badge_ambiguous_id'
  AND club_id IS NULL
  AND club_link_status = 'needs_review';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club display name is not used as proof'
  ELSE 'FAIL|club display name is not used as proof' END
FROM public.accreditation_badges
WHERE id = :'badge_unmatched_name_id'
  AND club_id IS NULL
  AND club_link_status = 'needs_review';

UPDATE public.user_profiles SET club_id = :'club_a_id' WHERE id IN (:'club_user_a1', :'club_user_a2');
UPDATE public.user_profiles SET club_id = :'club_b_id' WHERE id = :'club_user_b';
UPDATE public.user_profiles SET role = 'coach', club_id = :'club_a_id' WHERE id = :'coach_test_user';
UPDATE public.user_profiles SET club_id = NULL WHERE id = :'unlinked_club_user';
UPDATE public.user_profiles SET is_active = true WHERE id = :'athlete_user';

INSERT INTO public.athletes (name, license_no, club_id, user_id, is_public, status)
VALUES (
  'RLS test athlete A',
  'RLS-' || replace(gen_random_uuid()::text, '-', ''),
  :'club_a_id',
  :'athlete_user',
  true,
  'actif'
)
RETURNING id AS athlete_a_id \gset

INSERT INTO public.athletes (name, license_no, club_id, is_public, status)
VALUES ('RLS test athlete B', 'RLS-' || replace(gen_random_uuid()::text, '-', ''), :'club_b_id', false, 'actif')
RETURNING id AS athlete_b_id \gset

SELECT license_no AS athlete_a_license FROM public.athletes WHERE id = :'athlete_a_id' \gset
SELECT license_no AS athlete_b_license FROM public.athletes WHERE id = :'athlete_b_id' \gset
INSERT INTO public.accreditation_badges (
  holder_name, athlete_license, club_id, club_link_status, created_by
)
VALUES ('RLS badge club A', :'athlete_a_license', :'club_a_id', 'verified', :'federation_user')
RETURNING id AS badge_a_id \gset
INSERT INTO public.accreditation_badges (
  holder_name, athlete_license, club_id, club_link_status, created_by
)
VALUES ('RLS badge club B', :'athlete_b_license', :'club_b_id', 'verified', :'federation_user')
RETURNING id AS badge_b_id \gset
SELECT 'RLS-ACC-' || replace(gen_random_uuid()::text, '-', '') AS scan_flow_token \gset
INSERT INTO public.accreditation_badges (
  holder_name, access_level, qr_token, club_id, club_link_status, created_by,
  is_active, valid_from, valid_until, zone_access, scan_count
)
VALUES (
  'RLS scan flow badge', 'athlete', :'scan_flow_token', :'club_a_id', 'verified', :'federation_user',
  true, now() - interval '1 hour', now() + interval '1 day', ARRAY['RLS Entry'], 0
)
RETURNING id AS badge_scan_flow_id \gset
INSERT INTO public.accreditation_badges (
  holder_name, club_link_status, created_by
)
VALUES ('RLS badge needs review', 'needs_review', :'federation_user')
RETURNING id AS badge_pending_id \gset
INSERT INTO public.accreditation_badges (
  holder_name, club_link_status, created_by
)
VALUES ('RLS badge without club', 'unassigned', :'federation_user')
RETURNING id AS badge_unassigned_id \gset
INSERT INTO public.accreditation_scan_logs (
  badge_id, holder_name, access_level, gate_name, scan_result, scanned_by
)
VALUES
  (:'badge_a_id', 'RLS badge club A', 'athlete', 'RLS Gate A', 'granted', :'federation_user'),
  (:'badge_b_id', 'RLS badge club B', 'athlete', 'RLS Gate B', 'granted', :'federation_user'),
  (:'badge_pending_id', 'RLS badge needs review', 'athlete', 'RLS Gate pending', 'denied', :'federation_user'),
  (NULL, 'RLS orphan scan', 'athlete', 'RLS Gate orphan', 'alert', :'federation_user');

INSERT INTO public.coach_athlete_roster (coach_id, athlete_id, is_active)
VALUES (:'coach_test_user', :'athlete_a_id', true);
INSERT INTO public.coach_athlete_roster (coach_id, athlete_id, is_active)
VALUES (:'club_user_b', :'athlete_b_id', true);

INSERT INTO public.competitions (name)
VALUES ('RLS published competition')
RETURNING id AS published_comp_id \gset
INSERT INTO public.competition_workflow_states (competition_id, phase)
VALUES (:'published_comp_id', 'published');
INSERT INTO public.competitions (name)
VALUES ('RLS unpublished competition')
RETURNING id AS unpublished_comp_id \gset
INSERT INTO public.competition_workflow_states (competition_id)
VALUES (:'unpublished_comp_id');
INSERT INTO public.competitions (name)
VALUES ('RLS archived competition')
RETURNING id AS archived_comp_id \gset
INSERT INTO public.competition_workflow_states (competition_id, phase)
VALUES (:'archived_comp_id', 'archived');

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name, medical_cert_url, payment_proof_url,
  submitted_by_user_id, submitted_by_role
)
VALUES (
  :'athlete_a_id', :'published_comp_id', 'RLS test competition A', 'private-medical-a', 'private-payment-a',
  :'athlete_user', 'athlete'
)
RETURNING id AS entry_a_id \gset
INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name
)
VALUES (:'athlete_a_id', :'unpublished_comp_id', 'RLS unpublished competition A')
RETURNING id AS unpublished_entry_a_id \gset
INSERT INTO public.competition_final_results (
  competition_id, category_name, athlete_name, final_rank, publish_status
)
VALUES (:'published_comp_id', 'RLS Cat', 'RLS Published Athlete', 1, 'published')
RETURNING id AS published_final_result_id \gset
INSERT INTO public.competition_final_results (
  competition_id, category_name, athlete_name, final_rank, publish_status
)
VALUES (:'unpublished_comp_id', 'RLS Cat', 'RLS Draft Athlete', 1, 'draft')
RETURNING id AS unpublished_final_result_id \gset
INSERT INTO public.kyorugi_final_results (
  competition_id, registration_id, category_name, athlete_name, final_rank
)
VALUES (:'published_comp_id', gen_random_uuid(), 'RLS Cat', 'RLS Published Kyorugi', 1);
INSERT INTO public.kyorugi_final_results (
  competition_id, registration_id, category_name, athlete_name, final_rank
)
VALUES (:'unpublished_comp_id', gen_random_uuid(), 'RLS Cat', 'RLS Unpublished Kyorugi', 1);
INSERT INTO public.club_medal_leaderboard (competition_id, club_name, gold_medals)
VALUES (:'published_comp_id', 'RLS Published Club', 1)
RETURNING id AS published_club_medal_id \gset
INSERT INTO public.club_medal_leaderboard (competition_id, club_name, gold_medals)
VALUES (:'unpublished_comp_id', 'RLS Unpublished Club', 1)
RETURNING id AS unpublished_club_medal_id \gset
INSERT INTO public.post_competition_rankings (
  competition_id, discipline, category, athlete_name, final_rank, ranking_points, season
)
VALUES (:'published_comp_id', 'Kyorugi', 'RLS-Published-Cat', 'RLS Published Ranked', 1, 100, '2026');
INSERT INTO public.post_competition_rankings (
  competition_id, discipline, category, athlete_name, final_rank, ranking_points, season
)
VALUES (:'unpublished_comp_id', 'Kyorugi', 'RLS-Unpublished-Cat', 'RLS Unpublished Ranked', 1, 100, '2026');
INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name
)
VALUES (:'athlete_a_id', :'archived_comp_id', 'RLS archived competition A')
RETURNING id AS archived_entry_a_id \gset
INSERT INTO public.competition_final_results (
  competition_id, category_name, athlete_name, final_rank, publish_status
)
VALUES (:'archived_comp_id', 'RLS Cat', 'RLS Archived Athlete', 1, 'published')
RETURNING id AS archived_final_result_id \gset
INSERT INTO public.kyorugi_final_results (
  competition_id, registration_id, category_name, athlete_name, final_rank
)
VALUES (:'archived_comp_id', gen_random_uuid(), 'RLS Cat', 'RLS Archived Kyorugi', 1);
INSERT INTO public.club_medal_leaderboard (competition_id, club_name, gold_medals)
VALUES (:'archived_comp_id', 'RLS Archived Club', 1)
RETURNING id AS archived_club_medal_id \gset
INSERT INTO public.post_competition_rankings (
  competition_id, discipline, category, athlete_name, final_rank, ranking_points, season
)
VALUES (:'archived_comp_id', 'Kyorugi', 'RLS-Archived-Cat', 'RLS Archived Ranked', 1, 100, '2026');
INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_name, medical_cert_url, payment_proof_url
)
VALUES (:'athlete_b_id', 'RLS test competition B', 'private-medical-b', 'private-payment-b')
RETURNING id AS entry_b_id \gset
INSERT INTO public.athletes (name, license_no, club, ligue, status)
VALUES ('RLS test unlinked athlete', 'RLS-' || replace(gen_random_uuid()::text, '-', ''), 'RLS unlinked', 'RLS', 'actif')
RETURNING id AS unlinked_athlete_id \gset
INSERT INTO public.athlete_competition_entries (athlete_id, competition_name)
VALUES (:'unlinked_athlete_id', 'RLS unlinked competition')
RETURNING id AS unlinked_entry_id \gset

INSERT INTO public.event_registrations (
  event_id, registrant_type, user_id, full_name, email, club_name, club_id,
  club_link_verified_at, club_link_verified_by
)
SELECT :'event_id', 'athlete', :'athlete_user', 'RLS test registrant A',
       'rls-a@example.invalid', c.name, c.id, now(), :'federation_user'
FROM public.clubs c WHERE c.id = :'club_a_id'
RETURNING id AS registration_a_id \gset
INSERT INTO public.event_registrations (
  event_id, registrant_type, user_id, full_name, email, club_name, club_id,
  club_link_verified_at, club_link_verified_by
)
SELECT :'event_id', 'athlete', :'club_user_b', 'RLS test registrant B',
       'rls-b@example.invalid', c.name, c.id, now(), :'federation_user'
FROM public.clubs c WHERE c.id = :'club_b_id'
RETURNING id AS registration_b_id \gset
INSERT INTO public.event_registrations (event_id, registrant_type, full_name, email, club_name, club_id)
SELECT :'event_id', 'athlete', 'RLS unlinked registrant', 'rls-unlinked@example.invalid', c.name, c.id
FROM public.clubs c WHERE c.id = :'club_a_id'
RETURNING id AS unlinked_registration_id \gset

UPDATE public.clubs
SET name = :'club_a_original_name' || ' renamed for RLS test'
WHERE id = :'club_a_id';

INSERT INTO public.participation_fees (event_id, athlete_id, user_id, club_id, label)
VALUES (:'event_id', :'athlete_a_id', :'athlete_user', :'club_a_id', 'RLS test fee A')
RETURNING id AS fee_a_id \gset
INSERT INTO public.participation_fees (event_id, athlete_id, user_id, club_id, label)
VALUES (:'event_id', :'athlete_b_id', :'club_user_b', :'club_b_id', 'RLS test fee B')
RETURNING id AS fee_b_id \gset
INSERT INTO public.participation_fees (event_id, label)
VALUES (:'event_id', 'RLS unlinked fee')
RETURNING id AS unlinked_fee_id \gset
INSERT INTO public.public_registrations (role, full_name, email, user_id, club_id)
VALUES ('athlete', 'RLS unlinked public request', 'rls-public-unlinked@example.invalid', :'athlete_user', :'club_a_id')
RETURNING id AS unlinked_public_registration_id \gset

INSERT INTO public.club_competition_dossiers (club_id, submitted_by, club_name)
VALUES (:'club_a_id', :'club_user_a1', 'RLS temporary test')
RETURNING id AS dossier_a_id \gset

INSERT INTO public.club_registration_participants (dossier_id)
VALUES (:'dossier_a_id');
-- Fixtures for the sensitive tables closed by 20261214_close_open_table_access.sql.
SELECT email AS athlete_email FROM public.user_profiles WHERE id = :'athlete_user' \gset
SELECT id AS stage_fixture_id FROM public.technical_stages ORDER BY id LIMIT 1 \gset
INSERT INTO public.federation_staff (full_name, email, role)
VALUES ('RLS staff fixture', 'rls-staff@example.invalid', 'club')
RETURNING id AS staff_fixture_id \gset
INSERT INTO public.staff_email_verifications (staff_id, email, token, expires_at)
VALUES (:'staff_fixture_id', 'rls-staff@example.invalid', 'RLS-424242', now() + interval '1 hour')
RETURNING id AS staff_verification_id \gset

INSERT INTO public.competition_public_entries (athlete_full_name, submitter_email)
VALUES ('RLS fresh public entry', 'rls-entry@example.invalid')
RETURNING id AS fresh_entry_id \gset
INSERT INTO public.competition_public_entries (athlete_full_name, submitter_email, created_at)
VALUES ('RLS old public entry', 'rls-entry-old@example.invalid', now() - interval '3 days')
RETURNING id AS old_entry_id \gset
INSERT INTO public.competition_entry_payments (entry_id, amount, payment_ref)
VALUES (:'old_entry_id', 1000, 'RLS-PAY-OLD')
RETURNING id AS entry_payment_id \gset

INSERT INTO public.stage_certificates (stage_id, participant_name, participant_email, certificate_number, created_by)
VALUES (:'stage_fixture_id', 'RLS own certificate', :'athlete_email', 'RLS-CERT-' || gen_random_uuid(), :'federation_user')
RETURNING id AS own_certificate_id \gset
INSERT INTO public.stage_certificates (stage_id, participant_name, participant_email, certificate_number, created_by)
VALUES (:'stage_fixture_id', 'RLS other certificate', 'rls-other-cert@example.invalid', 'RLS-CERT-' || gen_random_uuid(), :'federation_user')
RETURNING id AS other_certificate_id \gset

INSERT INTO public.protest_resolution_timeline (protest_id, action, notes)
VALUES (gen_random_uuid(), 'RLS action', 'RLS protest timeline')
RETURNING id AS protest_timeline_id \gset
INSERT INTO public.bracket_advancement_log (winner_name, loser_name)
VALUES ('RLS winner', 'RLS loser')
RETURNING id AS advancement_log_id \gset

INSERT INTO public.club_budgets (club_id, year, month, label, created_by)
VALUES (:'club_a_id', 2026, 1, 'RLS budget A', :'club_user_a1') RETURNING id AS budget_a_id \gset
INSERT INTO public.club_budgets (club_id, year, month, label)
VALUES (:'club_b_id', 2026, 1, 'RLS budget B') RETURNING id AS budget_b_id \gset
INSERT INTO public.club_budgets (year, month, label, created_by)
VALUES (2026, 1, 'RLS legacy budget', :'club_user_a2') RETURNING id AS legacy_budget_id \gset
INSERT INTO public.club_transactions (club_id, year, month, transaction_date, type, label, amount)
VALUES (:'club_a_id', 2026, 1, current_date, 'revenu', 'RLS tx A', 10) RETURNING id AS transaction_a_id \gset
INSERT INTO public.club_transactions (club_id, year, month, transaction_date, type, label, amount)
VALUES (:'club_b_id', 2026, 1, current_date, 'revenu', 'RLS tx B', 10) RETURNING id AS transaction_b_id \gset
INSERT INTO public.club_subscription_plans (club_id, name) VALUES (:'club_a_id', 'RLS plan A') RETURNING id AS plan_a_id \gset
INSERT INTO public.club_subscription_plans (club_id, name) VALUES (:'club_b_id', 'RLS plan B') RETURNING id AS plan_b_id \gset
INSERT INTO public.club_members (club_id, full_name, user_id)
VALUES (:'club_a_id', 'RLS member A', :'athlete_user') RETURNING id AS member_a_id \gset
INSERT INTO public.club_members (club_id, full_name) VALUES (:'club_b_id', 'RLS member B') RETURNING id AS member_b_id \gset
INSERT INTO public.club_members (club_id, full_name, user_id)
VALUES (:'club_a_id', 'RLS activity member B', :'club_user_a2') RETURNING id AS activity_member_b_id \gset
SELECT COALESCE(NULLIF(lower(btrim(m.email)), ''), lower(btrim(u.email))) AS activity_member_b_email
FROM public.club_members m
LEFT JOIN auth.users u ON u.id = m.user_id
WHERE m.id = :'activity_member_b_id' \gset
INSERT INTO public.club_members (club_id, full_name)
VALUES (:'club_a_id', 'RLS activity direct-write probe') RETURNING id AS activity_probe_member_id \gset
INSERT INTO public.club_events (
  club_id, created_by, title, event_type, event_status, start_datetime, end_datetime,
  location, max_participants, registration_open, registration_visibility
)
VALUES (
  :'club_a_id', :'club_user_a1', 'RLS club activity', 'autre', 'confirme',
  now() + interval '1 day', now() + interval '2 days', 'RLS test', 1, true, 'public'
) RETURNING id AS club_activity_id \gset
SELECT set_config('test.club_activity_id', :'club_activity_id', true) AS activity_setting \gset
INSERT INTO public.club_events (
  club_id, created_by, title, event_type, event_status, start_datetime, end_datetime,
  location, registration_open, registration_visibility
)
VALUES (
  :'club_a_id', :'club_user_a1', 'RLS private club activity', 'autre', 'confirme',
  now() + interval '1 day', now() + interval '2 days', 'RLS private test', true, 'club'
) RETURNING id AS private_club_activity_id \gset
SELECT set_config('test.private_club_activity_id', :'private_club_activity_id', true) AS private_activity_setting \gset
INSERT INTO public.club_events (
  club_id, created_by, title, event_type, event_status, start_datetime, end_datetime,
  location, max_participants, registration_open, registration_visibility
)
VALUES (
  :'club_a_id', :'club_user_a1', 'RLS public guest activity', 'autre', 'confirme',
  now() + interval '1 day', now() + interval '2 days', 'RLS public test', 2, true, 'public'
) RETURNING id AS public_activity_id \gset
INSERT INTO public.club_subscription_invoices (club_id, plan_id, member_id, invoice_number, due_date)
VALUES (:'club_a_id', :'plan_a_id', :'member_a_id', 'RLS-INV-A-' || gen_random_uuid(), current_date) RETURNING id AS invoice_a_id \gset
INSERT INTO public.club_subscription_invoices (club_id, plan_id, member_id, invoice_number, due_date)
VALUES (:'club_b_id', :'plan_b_id', :'member_b_id', 'RLS-INV-B-' || gen_random_uuid(), current_date) RETURNING id AS invoice_b_id \gset
INSERT INTO public.club_affiliations (club_id, affiliation_year) VALUES (:'club_a_id', 2026) RETURNING id AS affiliation_a_id \gset
INSERT INTO public.club_affiliations (club_id, affiliation_year) VALUES (:'club_b_id', 2026) RETURNING id AS affiliation_b_id \gset
INSERT INTO public.club_documents (club_id, title) VALUES (:'club_a_id', 'RLS doc A') RETURNING id AS club_doc_a_id \gset
INSERT INTO public.club_documents (club_id, title) VALUES (:'club_b_id', 'RLS doc B') RETURNING id AS club_doc_b_id \gset
INSERT INTO public.club_registration_documents (dossier_id, document_type, document_name)
VALUES (:'dossier_a_id', 'licence', 'RLS dossier document') RETURNING id AS reg_doc_a_id \gset
INSERT INTO public.club_registration_documents (dossier_id, document_type, document_name, file_url, is_validated, is_latest)
VALUES (:'dossier_a_id', 'certificat', 'RLS validated document', 'validated-file', true, true) RETURNING id AS reg_doc_validated_id \gset

INSERT INTO public.medical_incidents (tatami_number, incident_type, affected_athlete_name, description)
VALUES (1, 'injury', 'RLS athlete', 'RLS incident') RETURNING id AS medical_incident_id \gset
INSERT INTO public.payment_validation_decisions (source_table, payment_id, operator, phone_number, transaction_code, amount, decision)
VALUES ('participation_fees', :'fee_a_id', 'wave', '0000', 'RLS-TX', 1, 'approved') RETURNING id AS payment_decision_id \gset
INSERT INTO public.mobile_money_audit_trail (payment_type, payment_id, operator, phone_number, transaction_code, amount, created_by)
VALUES ('participation_fee', :'fee_a_id', 'wave', '0000', 'RLS-TX', 1, :'athlete_user') RETURNING id AS momo_audit_id \gset
INSERT INTO public.admin_audit_events (action_type, actor_id, description)
VALUES ('settings_changed', :'athlete_user', 'RLS admin audit') RETURNING id AS admin_audit_id \gset
INSERT INTO public.audit_logs (user_id, action_type, entity_type, description)
VALUES (:'athlete_user', 'update', 'athlete', 'RLS own audit') RETURNING id AS own_audit_log_id \gset
INSERT INTO public.audit_logs (user_id, action_type, entity_type, description)
VALUES (:'club_user_a1', 'update', 'club', 'RLS other audit') RETURNING id AS other_audit_log_id \gset
INSERT INTO public.audit_timeline_events (event_type, description)
VALUES ('rls', 'RLS timeline') RETURNING id AS audit_timeline_id \gset
INSERT INTO public.competition_workflow_audit_log (competition_id, to_step)
VALUES (gen_random_uuid(), 'rls') RETURNING id AS workflow_audit_id \gset
SET LOCAL session_replication_role = origin;

-- Athlete: own profile and own private athlete record only.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'athlete_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own profile' ELSE 'FAIL|athlete reads own profile' END
FROM public.user_profiles WHERE id = :'athlete_user';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another profile' ELSE 'FAIL|athlete cannot read another profile' END
FROM public.user_profiles WHERE id = :'club_user_a1';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own private record' ELSE 'FAIL|athlete reads own private record' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another private record' ELSE 'FAIL|athlete cannot read another private record' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own competition entry' ELSE 'FAIL|athlete reads own competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another competition entry' ELSE 'FAIL|athlete cannot read another competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own event registration' ELSE 'FAIL|athlete reads own event registration' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another user''s event registration' ELSE 'FAIL|athlete cannot read another user''s event registration' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN public.register_club_event_participant(:'club_activity_id')->>'status' = 'inscrit'
  THEN 'PASS|active member registers for own club activity' ELSE 'FAIL|active member registers for own club activity' END;
SELECT CASE WHEN public.register_club_event_participant(:'club_activity_id')->>'already_registered' = 'true'
  THEN 'PASS|duplicate activity registration is idempotent' ELSE 'FAIL|duplicate activity registration is idempotent' END;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|member reads own activity registration' ELSE 'FAIL|member reads own activity registration' END
FROM public.club_event_registrations WHERE event_id = :'club_activity_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own participation fee' ELSE 'FAIL|athlete reads own participation fee' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another user''s participation fee' ELSE 'FAIL|athlete cannot read another user''s participation fee' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own public registration' ELSE 'FAIL|athlete reads own public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';
DO $$
DECLARE
  registration_id uuid;
  blocked boolean := false;
BEGIN
  SELECT id INTO registration_id FROM public.public_registrations
  WHERE email = 'rls-public-unlinked@example.invalid';
  BEGIN
    UPDATE public.public_registrations
    SET club_link_verified_at = now(), club_link_verified_by = auth.uid()
    WHERE id = registration_id;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Athlete marked a public club link as verified'; END IF;
END $$;
SELECT 'PASS|athlete cannot verify a public club link';
INSERT INTO public.athlete_competition_entries (athlete_id, competition_name, submitted_by_user_id, submitted_by_role)
VALUES (:'athlete_a_id', 'RLS athlete submission', :'athlete_user', 'athlete');
INSERT INTO public.event_registrations (event_id, user_id, full_name, email)
VALUES (:'event_id', :'athlete_user', 'RLS athlete submission', 'rls-athlete@example.invalid');
INSERT INTO public.participation_fees (event_id, athlete_id, user_id, club_id, label)
VALUES (:'event_id', :'athlete_a_id', :'athlete_user', :'club_a_id', 'RLS athlete fee submission');
SELECT 'PASS|athlete can submit own registration and fee';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read a club dossier' ELSE 'FAIL|athlete cannot read a club dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';

-- A second active club member is waitlisted when the last confirmed place is filled.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a2', true) AS claim \gset
SELECT CASE WHEN public.register_club_event_participant(:'club_activity_id')->>'status' = 'liste_attente'
  THEN 'PASS|full activity places the next member on the waitlist' ELSE 'FAIL|full activity places the next member on the waitlist' END;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|waitlisted member reads own registration' ELSE 'FAIL|waitlisted member reads own registration' END
FROM public.club_event_registrations WHERE event_id = :'club_activity_id' AND user_id = auth.uid();
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'athlete_user', true) AS claim \gset
SELECT CASE WHEN public.cancel_club_event_registration(:'club_activity_id')->>'promoted_from_waitlist' = 'true'
  THEN 'PASS|cancelling a place promotes the next activity member' ELSE 'FAIL|cancelling a place promotes the next activity member' END;

-- A club account may see its own profile and club dossier, not another user's.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a2', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|member status RPC returns only the signed-in member registration'
  ELSE 'FAIL|member status RPC returns only the signed-in member registration' END
FROM public.get_my_public_club_activity_registrations(ARRAY[:'club_activity_id'::uuid]);
SELECT CASE WHEN public.register_club_event_participant(:'public_activity_id')->>'status' = 'inscrit'
  THEN 'PASS|active member registers for public club activity'
  ELSE 'FAIL|active member registers for public club activity' END;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|public list includes a confirmed open club activity' ELSE 'FAIL|public list includes a confirmed open club activity' END
FROM public.get_public_club_activities() WHERE id = :'public_activity_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|public list hides club-only activities' ELSE 'FAIL|public list hides club-only activities' END
FROM public.get_public_club_activities() WHERE id = :'private_club_activity_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|public activity details omit participant contact fields' ELSE 'FAIL|public activity details omit participant contact fields' END
FROM public.get_public_club_activities() activity
WHERE id = :'public_activity_id'
  AND NOT (to_jsonb(activity) ? 'email')
  AND NOT (to_jsonb(activity) ? 'full_name')
  AND NOT (to_jsonb(activity) ? 'phone');
SELECT public.register_public_club_event_guest(
  :'public_activity_id', 'RLS public guest A', 'rls-public-guest-a@example.invalid', NULL, NULL
) AS activity_guest_a_result \gset
SELECT (:'activity_guest_a_result'::jsonb->>'status') AS activity_guest_a_status \gset
SELECT (:'activity_guest_a_result'::jsonb->>'cancel_token') AS activity_guest_a_token \gset
SELECT CASE WHEN :'activity_guest_a_status' = 'inscrit' AND length(:'activity_guest_a_token') >= 32
  THEN 'PASS|public guest receives a confirmed seat and private cancellation token'
  ELSE 'FAIL|public guest receives a confirmed seat and private cancellation token' END;
SELECT public.register_public_club_event_guest(
  :'public_activity_id', 'RLS duplicate guest A', 'RLS-PUBLIC-GUEST-A@example.invalid', NULL, NULL
) AS activity_guest_duplicate_result \gset
SELECT CASE WHEN (:'activity_guest_duplicate_result'::jsonb->>'already_registered') = 'true'
  THEN 'PASS|public guest duplicate email is rejected' ELSE 'FAIL|public guest duplicate email is rejected' END;
SELECT public.register_public_club_event_guest(
  :'public_activity_id', 'RLS member duplicate probe', :'activity_member_b_email', NULL, NULL
) AS activity_member_duplicate_result \gset
SELECT CASE WHEN (:'activity_member_duplicate_result'::jsonb->>'already_registered') = 'true'
  THEN 'PASS|public guest cannot duplicate an active member email'
  ELSE 'FAIL|public guest cannot duplicate an active member email' END;
SELECT public.register_public_club_event_guest(
  :'public_activity_id', 'RLS public guest B', 'rls-public-guest-b@example.invalid', NULL, 'Club invité'
) AS activity_guest_b_result \gset
SELECT (:'activity_guest_b_result'::jsonb->>'status') AS activity_guest_b_status \gset
SELECT (:'activity_guest_b_result'::jsonb->>'cancel_token') AS activity_guest_b_token \gset
SELECT CASE WHEN :'activity_guest_b_status' = 'liste_attente' AND length(:'activity_guest_b_token') >= 32
  THEN 'PASS|public guests share the activity capacity and waitlist'
  ELSE 'FAIL|public guests share the activity capacity and waitlist' END;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|public activity remains visible after guest registration'
  ELSE 'FAIL|public activity remains visible after guest registration' END
FROM public.get_public_club_activities() WHERE id = :'public_activity_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|guest can recover cancellation for their registration'
  ELSE 'FAIL|guest can recover cancellation for their registration' END
FROM public.get_public_club_activity_guest_cancellation(
  :'public_activity_id', :'activity_guest_a_token'
);
SELECT public.cancel_public_club_event_guest(:'public_activity_id', :'activity_guest_a_token')
  AS activity_guest_cancel_result \gset
SELECT CASE WHEN (:'activity_guest_cancel_result'::jsonb->>'promoted_from_waitlist') = 'true'
  THEN 'PASS|guest cancellation promotes the next guest' ELSE 'FAIL|guest cancellation promotes the next guest' END;
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    PERFORM id FROM public.club_event_registrations;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Anonymous read private club activity registrations'; END IF;
END $$;
SELECT 'PASS|anonymous cannot read private activity registrations';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot query member registration status'
  ELSE 'FAIL|anonymous cannot query member registration status' END
FROM public.get_my_public_club_activity_registrations(
  ARRAY[current_setting('test.club_activity_id')::uuid]
);
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    PERFORM public.register_public_club_event_guest(
      current_setting('test.private_club_activity_id')::uuid,
      'RLS hidden event guest', 'rls-hidden-guest@example.invalid', NULL, NULL
    );
  EXCEPTION WHEN raise_exception THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Anonymous registered for a club-only activity'; END IF;
END $$;
SELECT 'PASS|anonymous cannot register for a club-only activity';
RESET ROLE;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|guest waitlist promotion keeps the confirmed counter accurate'
  ELSE 'FAIL|guest waitlist promotion keeps the confirmed counter accurate' END
FROM public.club_events e
JOIN public.club_event_registrations r ON r.event_id = e.id
WHERE e.id = :'public_activity_id'
  AND e.registered_count = 2
  AND r.email = 'rls-public-guest-b@example.invalid'
  AND r.status = 'inscrit'
  AND r.club_name = 'Club invité'
  AND r.user_id IS NULL
  AND r.member_id IS NULL;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT CASE WHEN count(*) = 2 THEN 'PASS|club manager reads member activity history' ELSE 'FAIL|club manager reads member activity history' END
FROM public.club_event_registrations WHERE event_id = :'club_activity_id';
SELECT CASE WHEN count(*) = 3 THEN 'PASS|club manager reads guest activity history' ELSE 'FAIL|club manager reads guest activity history' END
FROM public.club_event_registrations WHERE event_id = :'public_activity_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|member activity counter stays accurate' ELSE 'FAIL|member activity counter stays accurate' END
FROM public.club_events WHERE id = :'club_activity_id' AND registered_count = 1;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|guest activity counter stays accurate' ELSE 'FAIL|guest activity counter stays accurate' END
FROM public.club_events WHERE id = :'public_activity_id' AND registered_count = 2;
DO $$
DECLARE
  blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.club_event_registrations (event_id, club_id, member_id, user_id)
    SELECT e.id, e.club_id, m.id, auth.uid()
    FROM public.club_events e
    CROSS JOIN public.club_members m
    WHERE e.title = 'RLS club activity'
      AND m.full_name = 'RLS activity direct-write probe';
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club wrote directly to activity registrations'; END IF;
END $$;
SELECT 'PASS|club cannot write activity registrations directly';
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_b', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read activity registrations' ELSE 'FAIL|other club cannot read activity registrations' END
FROM public.club_event_registrations WHERE event_id = :'club_activity_id';
DO $$
DECLARE
  blocked boolean := false;
BEGIN
  BEGIN
    PERFORM public.register_club_event_participant(
      current_setting('test.club_activity_id')::uuid
    );
  EXCEPTION WHEN raise_exception THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Other club registered for a club activity'; END IF;
END $$;
SELECT 'PASS|other club cannot register for the activity';
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
DO $$
DECLARE
  blocked boolean := false;
  registration_id uuid;
BEGIN
  SELECT r.id INTO registration_id
  FROM public.club_event_registrations r
  JOIN public.club_members m ON m.id = r.member_id
  JOIN public.club_events e ON e.id = r.event_id
  WHERE e.title = 'RLS club activity'
    AND m.full_name = 'RLS activity member B';
  BEGIN
    PERFORM public.mark_club_event_attendance(registration_id, 'present');
  EXCEPTION WHEN raise_exception THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club marked attendance before the activity ended'; END IF;
END $$;
SELECT 'PASS|attendance cannot be marked before the activity ends';
SELECT public.transition_club_activity_event(:'club_activity_id', 'close_registrations')
  AS activity_close_result \gset
SELECT CASE WHEN (:'activity_close_result'::jsonb->>'registration_open') = 'false'
  THEN 'PASS|activity registration closes before attendance'
  ELSE 'FAIL|activity registration closes before attendance' END;
RESET ROLE;
SET LOCAL session_replication_role = replica;
UPDATE public.club_events
SET start_datetime = now() - interval '1 hour',
    end_datetime = now() - interval '30 minutes'
WHERE id = :'club_activity_id';
SET LOCAL session_replication_role = origin;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT public.transition_club_activity_event(:'club_activity_id', 'complete')
  AS activity_complete_result \gset
SELECT CASE WHEN (:'activity_complete_result'::jsonb->>'event_status') = 'termine'
  THEN 'PASS|activity closes after its end time'
  ELSE 'FAIL|activity closes after its end time' END;
SELECT CASE WHEN result->>'status' = 'present'
  THEN 'PASS|club manager records attendance after the activity'
  ELSE 'FAIL|club manager records attendance after the activity' END
FROM (
  SELECT public.mark_club_event_attendance(r.id, 'present') AS result
  FROM public.club_event_registrations r
  JOIN public.club_members m ON m.id = r.member_id
  WHERE r.event_id = :'club_activity_id'
    AND m.full_name = 'RLS activity member B'
) attendance_result;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads own profile only' ELSE 'FAIL|club reads own profile only' END
FROM public.user_profiles WHERE id IN (:'club_user_a1', :'club_user_a2', :'club_user_b');
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads its dossier' ELSE 'FAIL|club reads its dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads its participant rows' ELSE 'FAIL|club reads its participant rows' END
FROM public.club_registration_participants WHERE dossier_id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads athletes in its club' ELSE 'FAIL|club reads athletes in its club' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club athlete' ELSE 'FAIL|club cannot read another club athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads only its verified badge' ELSE 'FAIL|club reads only its verified badge' END
FROM public.accreditation_badges
WHERE id IN (:'badge_a_id', :'badge_b_id', :'badge_pending_id', :'badge_unassigned_id');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an ambiguous badge' ELSE 'FAIL|club cannot read an ambiguous badge' END
FROM public.accreditation_badges WHERE id = :'badge_pending_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read a badge explicitly without a club' ELSE 'FAIL|club cannot read a badge explicitly without a club' END
FROM public.accreditation_badges WHERE id = :'badge_unassigned_id';
WITH changed AS (
  UPDATE public.accreditation_badges SET scan_count = scan_count
  WHERE id = :'badge_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can modify its own badge' ELSE 'FAIL|club can modify its own badge' END FROM changed;
WITH changed AS (
  UPDATE public.accreditation_badges SET scan_count = scan_count
  WHERE id = :'badge_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot modify another club badge' ELSE 'FAIL|club cannot modify another club badge' END FROM changed;
SELECT set_config('rls.own_badge_id', :'badge_a_id', true) AS ignored \gset
SELECT set_config('rls.other_club_id', :'club_b_id', true) AS ignored \gset
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.accreditation_badges
    SET club_id = current_setting('rls.other_club_id')::uuid
    WHERE id = current_setting('rls.own_badge_id')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club reassigned its badge to another club'; END IF;
END $$;
SELECT 'PASS|club cannot reassign its badge to another club';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.accreditation_badges (
      holder_name, club_id, club_link_status, created_by
    )
    VALUES (
      'RLS forbidden club badge', current_setting('rls.other_club_id')::uuid,
      'verified', auth.uid()
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a badge for another club'; END IF;
END $$;
SELECT 'PASS|club cannot issue a badge for another club';
INSERT INTO public.accreditation_scan_logs (
  badge_id, holder_name, access_level, gate_name, scan_result, scanned_by
)
VALUES (:'badge_a_id', 'RLS badge club A', 'athlete', 'RLS own club scan', 'granted', auth.uid());
SELECT CASE WHEN count(*) = 2 THEN 'PASS|club reads logs for its badge only' ELSE 'FAIL|club reads logs for its badge only' END
FROM public.accreditation_scan_logs WHERE badge_id = :'badge_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club badge log' ELSE 'FAIL|club cannot read another club badge log' END
FROM public.accreditation_scan_logs WHERE badge_id = :'badge_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an orphan scan log' ELSE 'FAIL|club cannot read an orphan scan log' END
FROM public.accreditation_scan_logs WHERE badge_id IS NULL;
SELECT set_config('rls.badge_id', :'badge_b_id', true) AS ignored \gset
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.accreditation_scan_logs (
      badge_id, holder_name, access_level, gate_name, scan_result, scanned_by
    )
    VALUES (
      current_setting('rls.badge_id')::uuid, 'RLS forbidden scan', 'athlete',
      'RLS other club scan', 'denied', auth.uid()
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a scan log for another club badge'; END IF;
END $$;
SELECT 'PASS|club cannot scan another club badge';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club keeps registration access after official rename' ELSE 'FAIL|club keeps registration access after official rename' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club registration' ELSE 'FAIL|club cannot read another club registration' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an unverified registration even with a club id' ELSE 'FAIL|club cannot read an unverified registration even with a club id' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads own competition entry' ELSE 'FAIL|club reads own competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club entry' ELSE 'FAIL|club cannot read another club entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an entry for an unlinked athlete' ELSE 'FAIL|club cannot read an entry for an unlinked athlete' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads own participation fee' ELSE 'FAIL|club reads own participation fee' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club fee' ELSE 'FAIL|club cannot read another club fee' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an unlinked fee' ELSE 'FAIL|club cannot read an unlinked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an unverified claimed public-registration club' ELSE 'FAIL|club cannot read an unverified claimed public-registration club' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';
WITH changed AS (
  UPDATE public.public_registrations SET club_id = :'club_a_id'
  WHERE id = :'unlinked_public_registration_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot assign a public registration to itself' ELSE 'FAIL|club cannot assign a public registration to itself' END
FROM changed;
INSERT INTO public.athlete_competition_entries (athlete_id, competition_name, submitted_by_user_id, submitted_by_role)
VALUES (:'athlete_a_id', 'RLS club submission', :'club_user_a1', 'club');
INSERT INTO public.event_registrations (event_id, registrant_type, user_id, full_name, email, club_name)
SELECT :'event_id', 'athlete', :'club_user_a1', 'RLS club submission',
       'rls-club@example.invalid', c.name
FROM public.clubs c WHERE c.id = :'club_a_id';
DO $$
DECLARE
  registration_id uuid;
  blocked boolean := false;
BEGIN
  SELECT id INTO registration_id FROM public.event_registrations
  WHERE email = 'rls-club@example.invalid';
  BEGIN
    UPDATE public.event_registrations
    SET club_link_verified_at = now(), club_link_verified_by = auth.uid()
    WHERE id = registration_id;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club marked an event registration link as verified'; END IF;
END $$;
SELECT 'PASS|club cannot verify an event registration club link';
INSERT INTO public.participation_fees (event_id, athlete_id, club_id, label)
VALUES (:'event_id', :'athlete_a_id', :'club_a_id', 'RLS club fee submission');
SELECT 'PASS|club can submit own registrations and fee';
WITH changed AS (
  UPDATE public.event_registrations SET notes = notes WHERE id = :'registration_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update own registration' ELSE 'FAIL|club can update own registration' END FROM changed;
DO $$
DECLARE
  blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.event_registrations
    SET club_id = (SELECT id FROM public.clubs WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1)
    WHERE email = 'rls-a@example.invalid';
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club changed a verified event registration club id'; END IF;
END $$;
SELECT 'PASS|club cannot change a verified event registration club id';
WITH changed AS (
  UPDATE public.event_registrations SET notes = notes WHERE id = :'registration_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot update another registration' ELSE 'FAIL|club cannot update another registration' END FROM changed;
WITH changed AS (
  UPDATE public.athlete_competition_entries SET notes = notes WHERE id = :'entry_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update own competition entry' ELSE 'FAIL|club can update own competition entry' END FROM changed;
WITH changed AS (
  UPDATE public.athlete_competition_entries SET notes = notes WHERE id = :'entry_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot update another competition entry' ELSE 'FAIL|club cannot update another competition entry' END FROM changed;
WITH changed AS (
  UPDATE public.participation_fees SET notes = notes WHERE id = :'fee_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update own participation fee' ELSE 'FAIL|club can update own participation fee' END FROM changed;
WITH changed AS (
  UPDATE public.participation_fees SET notes = notes WHERE id = :'fee_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot update another participation fee' ELSE 'FAIL|club cannot update another participation fee' END FROM changed;
WITH changed AS (
  UPDATE public.clubs SET city = city WHERE id = :'club_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can edit its own club' ELSE 'FAIL|club can edit its own club' END FROM changed;
WITH changed AS (
  UPDATE public.clubs SET city = city WHERE id = :'club_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot edit another club' ELSE 'FAIL|club cannot edit another club' END FROM changed;
WITH changed AS (
  UPDATE public.user_profiles SET full_name = full_name WHERE id = auth.uid() RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update safe own profile fields' ELSE 'FAIL|club can update safe own profile fields' END FROM changed;
DO $$
DECLARE
  blocked boolean := false;
  changed_rows integer := 0;
BEGIN
  BEGIN
    UPDATE public.user_profiles SET role = 'federation' WHERE id = auth.uid();
    GET DIAGNOSTICS changed_rows = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked OR changed_rows <> 0 THEN
    RAISE EXCEPTION 'Expected non-staff role changes to be blocked';
  END IF;
END $$;
SELECT 'PASS|club cannot promote its own profile';
DO $$
DECLARE
  blocked boolean := false;
  changed_rows integer := 0;
  other_club_id uuid;
BEGIN
  SELECT id INTO other_club_id FROM public.clubs
  WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  BEGIN
    UPDATE public.user_profiles SET club_id = other_club_id WHERE id = auth.uid();
    GET DIAGNOSTICS changed_rows = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked OR changed_rows <> 0 THEN
    RAISE EXCEPTION 'Expected club accounts to be unable to choose their own club';
  END IF;
END $$;
SELECT 'PASS|club cannot assign itself to another club';
DO $$
DECLARE
  blocked boolean := false;
  other_club_id uuid;
  other_athlete_id uuid;
BEGIN
  SELECT id INTO other_club_id FROM public.clubs
  WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  SELECT id INTO other_athlete_id FROM public.athletes
  WHERE name = 'RLS test athlete B' LIMIT 1;
  BEGIN
    INSERT INTO public.athlete_competition_entries (athlete_id, competition_name)
    VALUES (other_athlete_id, 'RLS forbidden entry');
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted an entry for another club'; END IF;
END $$;
SELECT 'PASS|club cannot insert another club entry';
DO $$
DECLARE
  blocked boolean := false;
  other_club_name text;
  event_id uuid;
BEGIN
  SELECT c.name INTO other_club_name FROM public.clubs c
  WHERE c.id <> public.ap_current_club_id() ORDER BY c.id LIMIT 1;
  SELECT e.id INTO event_id FROM public.tkd_events e ORDER BY e.id LIMIT 1;
  BEGIN
    INSERT INTO public.event_registrations (event_id, full_name, email, club_name)
    VALUES (event_id, 'RLS forbidden registration', 'rls-forbidden@example.invalid', other_club_name);
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a registration for another club'; END IF;
END $$;
SELECT 'PASS|club cannot insert another club registration';
DO $$
DECLARE
  blocked boolean := false;
  other_club_id uuid;
  other_athlete_id uuid;
BEGIN
  SELECT id INTO other_club_id FROM public.clubs
  WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  SELECT id INTO other_athlete_id FROM public.athletes
  WHERE name = 'RLS test athlete B' LIMIT 1;
  BEGIN
    INSERT INTO public.participation_fees (athlete_id, club_id, label)
    VALUES (other_athlete_id, other_club_id, 'RLS forbidden fee');
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a fee for another club'; END IF;
END $$;
SELECT 'PASS|club cannot insert another club fee';

-- A second club account in the same club can share its dossier; a different
-- club account cannot see or mutate the dossier or its participant rows.
RESET ROLE;
UPDATE public.clubs
SET name = (SELECT name FROM public.clubs WHERE id = :'club_a_id')
WHERE id = :'club_b_id';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a2', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads dossier' ELSE 'FAIL|same-club user reads dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads registration' ELSE 'FAIL|same-club user reads registration' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|same-club user cannot read duplicate-name club registration' ELSE 'FAIL|same-club user cannot read duplicate-name club registration' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads payment' ELSE 'FAIL|same-club user reads payment' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads its verified badge' ELSE 'FAIL|same-club user reads its verified badge' END
FROM public.accreditation_badges WHERE id = :'badge_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|same-club user cannot read another club badge' ELSE 'FAIL|same-club user cannot read another club badge' END
FROM public.accreditation_badges WHERE id = :'badge_b_id';
SELECT CASE WHEN count(*) = 2 THEN 'PASS|same-club user reads its badge logs' ELSE 'FAIL|same-club user reads its badge logs' END
FROM public.accreditation_scan_logs WHERE badge_id = :'badge_a_id';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_b', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read dossier' ELSE 'FAIL|other club cannot read dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read dossier participants' ELSE 'FAIL|other club cannot read dossier participants' END
FROM public.club_registration_participants WHERE dossier_id = :'dossier_a_id';
WITH changed AS (
  UPDATE public.club_competition_dossiers SET notes = notes WHERE id = :'dossier_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot edit dossier' ELSE 'FAIL|other club cannot edit dossier' END FROM changed;
WITH changed AS (
  UPDATE public.athletes SET name = name WHERE id = :'athlete_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot edit athlete record' ELSE 'FAIL|other club cannot edit athlete record' END FROM changed;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club reads its own badge' ELSE 'FAIL|other club reads its own badge' END
FROM public.accreditation_badges WHERE id = :'badge_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the first club badge' ELSE 'FAIL|other club cannot read the first club badge' END
FROM public.accreditation_badges WHERE id = :'badge_a_id';
WITH changed AS (
  UPDATE public.accreditation_badges SET scan_count = scan_count
  WHERE id = :'badge_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club can modify its own badge' ELSE 'FAIL|other club can modify its own badge' END FROM changed;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club reads its badge log' ELSE 'FAIL|other club reads its badge log' END
FROM public.accreditation_scan_logs WHERE badge_id = :'badge_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the first club badge log' ELSE 'FAIL|other club cannot read the first club badge log' END
FROM public.accreditation_scan_logs WHERE badge_id = :'badge_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|duplicate-name club reads registration by stable id' ELSE 'FAIL|duplicate-name club reads registration by stable id' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|duplicate-name club cannot read other registration' ELSE 'FAIL|duplicate-name club cannot read other registration' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club reads own competition entry' ELSE 'FAIL|other club reads own competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read first club entry' ELSE 'FAIL|other club cannot read first club entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club reads own payment' ELSE 'FAIL|other club reads own payment' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read first club payment' ELSE 'FAIL|other club cannot read first club payment' END
FROM public.participation_fees WHERE id = :'fee_a_id';

RESET ROLE;
UPDATE public.clubs SET name = :'club_a_original_name' WHERE id = :'club_a_id';
UPDATE public.clubs SET name = :'club_b_original_name' WHERE id = :'club_b_id';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'unlinked_club_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read registrations' ELSE 'FAIL|unlinked club cannot read registrations' END
FROM public.event_registrations WHERE id IN (:'registration_a_id', :'registration_b_id');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read athlete records' ELSE 'FAIL|unlinked club cannot read athlete records' END
FROM public.athletes WHERE id IN (:'athlete_a_id', :'athlete_b_id');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read competition entries' ELSE 'FAIL|unlinked club cannot read competition entries' END
FROM public.athlete_competition_entries WHERE id IN (:'entry_a_id', :'entry_b_id');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read payments' ELSE 'FAIL|unlinked club cannot read payments' END
FROM public.participation_fees WHERE id IN (:'fee_a_id', :'fee_b_id');

-- The coach sees only rostered athletes and cannot take over another coach's
-- entries. The fixture coach is temporary and no account change is committed.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'coach_test_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads assigned athlete' ELSE 'FAIL|coach reads assigned athlete' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read unassigned athlete' ELSE 'FAIL|coach cannot read unassigned athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads assigned competition entry' ELSE 'FAIL|coach reads assigned competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read unassigned competition entry' ELSE 'FAIL|coach cannot read unassigned competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read club payment details' ELSE 'FAIL|coach cannot read club payment details' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads own roster row' ELSE 'FAIL|coach reads own roster row' END
FROM public.coach_athlete_roster WHERE coach_id = :'coach_test_user';
WITH changed AS (
  UPDATE public.coach_athlete_roster SET notes = notes WHERE coach_id = :'coach_test_user' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach can update own roster row' ELSE 'FAIL|coach can update own roster row' END FROM changed;
WITH changed AS (
  UPDATE public.coach_athlete_roster SET notes = notes WHERE coach_id = :'club_user_b' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot update another roster' ELSE 'FAIL|coach cannot update another roster' END FROM changed;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads own profile' ELSE 'FAIL|coach reads own profile' END
FROM public.user_profiles WHERE id = :'coach_test_user';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read another profile' ELSE 'FAIL|coach cannot read another profile' END
FROM public.user_profiles WHERE id = :'club_user_b';

-- Inactive federation profiles must not be able to perform the assignment.
RESET ROLE;
SELECT is_active AS coach_was_active FROM public.user_profiles WHERE id = :'coach_test_user' \gset
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
UPDATE public.user_profiles SET role = 'federation', is_active = false WHERE id = :'coach_test_user';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'coach_test_user', true) AS claim \gset
SELECT CASE WHEN public.is_staff_user() = false
  THEN 'PASS|inactive federation account is not staff'
  ELSE 'FAIL|inactive federation account is not staff'
END;
WITH changed AS (
  UPDATE public.user_profiles SET club_id = :'club_b_id'
  WHERE id = :'unlinked_club_user' RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|inactive federation cannot assign a club account'
  ELSE 'FAIL|inactive federation cannot assign a club account'
END FROM changed;

-- Federal staff can read profiles and dossiers across clubs.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
UPDATE public.user_profiles
SET role = 'coach', is_active = :'coach_was_active'::boolean
WHERE id = :'coach_test_user';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation looks up an issued QR badge' ELSE 'FAIL|federation looks up an issued QR badge' END
FROM public.accreditation_badges
WHERE id = :'badge_scan_flow_id'
  AND qr_token = :'scan_flow_token'
  AND is_active = true
  AND valid_from <= now()
  AND (valid_until IS NULL OR valid_until >= now())
  AND zone_access @> ARRAY['RLS Entry'];
INSERT INTO public.accreditation_scan_logs (
  badge_id, holder_name, access_level, gate_name, scan_result, reason, scanned_by, scanned_at
)
SELECT id, holder_name, access_level, 'RLS Scan Flow Gate', 'granted', NULL, auth.uid(), now()
FROM public.accreditation_badges
WHERE id = :'badge_scan_flow_id'
  AND qr_token = :'scan_flow_token'
  AND is_active = true
  AND valid_from <= now()
  AND (valid_until IS NULL OR valid_until >= now())
  AND zone_access @> ARRAY['RLS Entry'];
UPDATE public.accreditation_badges
SET scan_count = scan_count + 1, last_scanned_at = now()
WHERE id = :'badge_scan_flow_id'
  AND qr_token = :'scan_flow_token';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|authorized scan is logged for the current scanner' ELSE 'FAIL|authorized scan is logged for the current scanner' END
FROM public.accreditation_scan_logs
WHERE badge_id = :'badge_scan_flow_id'
  AND gate_name = 'RLS Scan Flow Gate'
  AND scan_result = 'granted'
  AND reason IS NULL
  AND scanned_by = auth.uid();
SELECT CASE WHEN count(*) = 1 THEN 'PASS|authorized scan increments the badge counter' ELSE 'FAIL|authorized scan increments the badge counter' END
FROM public.accreditation_badges
WHERE id = :'badge_scan_flow_id' AND scan_count = 1 AND last_scanned_at IS NOT NULL;
UPDATE public.accreditation_badges SET is_active = false WHERE id = :'badge_scan_flow_id';
INSERT INTO public.accreditation_scan_logs (
  badge_id, holder_name, access_level, gate_name, scan_result, reason, scanned_by
)
SELECT id, holder_name, access_level, 'RLS Scan Flow Gate', 'denied', 'Accréditation désactivée', auth.uid()
FROM public.accreditation_badges WHERE id = :'badge_scan_flow_id' AND NOT is_active;
UPDATE public.accreditation_badges SET is_active = true, valid_until = now() - interval '1 minute' WHERE id = :'badge_scan_flow_id';
INSERT INTO public.accreditation_scan_logs (
  badge_id, holder_name, access_level, gate_name, scan_result, reason, scanned_by
)
SELECT id, holder_name, access_level, 'RLS Scan Flow Gate', 'denied', 'Accréditation expirée', auth.uid()
FROM public.accreditation_badges WHERE id = :'badge_scan_flow_id' AND valid_until < now();
UPDATE public.accreditation_badges
SET valid_until = now() + interval '1 day', competition_id = :'published_comp_id', competition_name = 'RLS published competition'
WHERE id = :'badge_scan_flow_id';
INSERT INTO public.accreditation_scan_logs (
  badge_id, holder_name, access_level, gate_name, scan_result, reason, scanned_by
)
SELECT id, holder_name, access_level, 'RLS Scan Flow Gate', 'denied', 'Badge réservé à une autre compétition', auth.uid()
FROM public.accreditation_badges WHERE id = :'badge_scan_flow_id' AND competition_id = :'published_comp_id';
UPDATE public.accreditation_badges SET competition_id = NULL, zone_access = ARRAY['RLS Restricted Zone'] WHERE id = :'badge_scan_flow_id';
INSERT INTO public.accreditation_scan_logs (
  badge_id, holder_name, access_level, gate_name, scan_result, reason, scanned_by
)
SELECT id, holder_name, access_level, 'RLS Scan Flow Gate', 'denied', 'Zone non autorisée : RLS Entry', auth.uid()
FROM public.accreditation_badges WHERE id = :'badge_scan_flow_id' AND NOT (zone_access @> ARRAY['RLS Entry']);
SELECT CASE WHEN count(*) = 4 THEN 'PASS|inactive, expired, competition and zone refusals are explained in history' ELSE 'FAIL|inactive, expired, competition and zone refusals are explained in history' END
FROM public.accreditation_scan_logs
WHERE badge_id = :'badge_scan_flow_id' AND scan_result = 'denied'
  AND reason IN (
    'Accréditation désactivée',
    'Accréditation expirée',
    'Badge réservé à une autre compétition',
    'Zone non autorisée : RLS Entry'
  );
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another profile' ELSE 'FAIL|federation reads another profile' END
FROM public.user_profiles WHERE id = :'club_user_b';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another club dossier' ELSE 'FAIL|federation reads another club dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another club athlete' ELSE 'FAIL|federation reads another club athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 4 THEN 'PASS|federation reads club and unassigned badges' ELSE 'FAIL|federation reads club and unassigned badges' END
FROM public.accreditation_badges
WHERE id IN (:'badge_a_id', :'badge_b_id', :'badge_pending_id', :'badge_unassigned_id');
SELECT CASE WHEN count(*) = 5 THEN 'PASS|federation reads badge logs across clubs and orphan logs' ELSE 'FAIL|federation reads badge logs across clubs and orphan logs' END
FROM public.accreditation_scan_logs
WHERE badge_id IN (:'badge_a_id', :'badge_b_id', :'badge_pending_id') OR badge_id IS NULL;
WITH changed AS (
  UPDATE public.accreditation_badges SET scan_count = scan_count
  WHERE id = :'badge_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can modify a badge across clubs' ELSE 'FAIL|federation can modify a badge across clubs' END FROM changed;
SELECT CASE WHEN count(*) = 2 THEN 'PASS|federation reads registrations across clubs' ELSE 'FAIL|federation reads registrations across clubs' END
FROM public.event_registrations WHERE id IN (:'registration_a_id', :'registration_b_id');
SELECT CASE WHEN count(*) = 2 THEN 'PASS|federation reads competition entries across clubs' ELSE 'FAIL|federation reads competition entries across clubs' END
FROM public.athlete_competition_entries WHERE id IN (:'entry_a_id', :'entry_b_id');
SELECT CASE WHEN count(*) = 2 THEN 'PASS|federation reads payments across clubs' ELSE 'FAIL|federation reads payments across clubs' END
FROM public.participation_fees WHERE id IN (:'fee_a_id', :'fee_b_id');
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an unlinked public registration' ELSE 'FAIL|federation reads an unlinked public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an unlinked event registration' ELSE 'FAIL|federation reads an unlinked event registration' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an entry for an unlinked athlete' ELSE 'FAIL|federation reads an entry for an unlinked athlete' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an unlinked fee' ELSE 'FAIL|federation reads an unlinked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';

UPDATE public.event_registrations
SET user_id = :'athlete_user',
    club_name = (SELECT name FROM public.clubs WHERE id = :'club_a_id'),
    club_link_verified_at = now(),
    club_link_verified_by = :'federation_user'
WHERE id = :'unlinked_registration_id';
UPDATE public.athletes SET club_id = :'club_a_id' WHERE id = :'unlinked_athlete_id';
UPDATE public.participation_fees
SET athlete_id = :'athlete_a_id', club_id = :'club_a_id'
WHERE id = :'unlinked_fee_id';
UPDATE public.public_registrations
SET club_id = :'club_a_id',
    club_link_verified_at = now(),
    club_link_verified_by = :'federation_user'
WHERE id = :'unlinked_public_registration_id';

WITH assigned AS (
  UPDATE public.user_profiles
  SET club_id = :'club_a_id'
  WHERE id = :'unlinked_club_user' AND role = 'club'
  RETURNING id, club_id
)
SELECT CASE WHEN count(*) = 1 AND bool_and(club_id = :'club_a_id')
  THEN 'PASS|active federation can assign an unlinked club account'
  ELSE 'FAIL|active federation can assign an unlinked club account'
END FROM assigned;
WITH corrected AS (
  UPDATE public.user_profiles
  SET club_id = :'club_b_id'
  WHERE id = :'unlinked_club_user' AND role = 'club'
  RETURNING id, club_id
)
SELECT CASE WHEN count(*) = 1 AND bool_and(club_id = :'club_b_id')
  THEN 'PASS|active federation can correct the club account assignment'
  ELSE 'FAIL|active federation can correct the club account assignment'
END FROM corrected;
WITH changed AS (
  UPDATE public.user_profiles SET role = 'coach' WHERE id = :'club_user_b' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can update another profile' ELSE 'FAIL|federation can update another profile' END
FROM changed;
WITH changed AS (
  UPDATE public.club_competition_dossiers SET notes = notes WHERE id = :'dossier_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can update another club dossier' ELSE 'FAIL|federation can update another club dossier' END
FROM changed;
WITH changed AS (
  UPDATE public.clubs SET city = city WHERE id = :'club_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can update another club' ELSE 'FAIL|federation can update another club' END
FROM changed;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'unlinked_club_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club athletes' ELSE 'FAIL|newly assigned club account reads its club athletes' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club athletes' ELSE 'FAIL|newly assigned club account cannot read another club athletes' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club registrations' ELSE 'FAIL|newly assigned club account reads its club registrations' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club registrations' ELSE 'FAIL|newly assigned club account cannot read another club registrations' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club competition entries' ELSE 'FAIL|newly assigned club account reads its club competition entries' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club competition entries' ELSE 'FAIL|newly assigned club account cannot read another club competition entries' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club payments' ELSE 'FAIL|newly assigned club account reads its club payments' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club payments' ELSE 'FAIL|newly assigned club account cannot read another club payments' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked event registration' ELSE 'FAIL|other club cannot read the newly linked event registration' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked competition entry' ELSE 'FAIL|other club cannot read the newly linked competition entry' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked fee' ELSE 'FAIL|other club cannot read the newly linked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked public registration' ELSE 'FAIL|other club cannot read the newly linked public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked event registration' ELSE 'FAIL|assigned club reads the newly linked event registration' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked competition entry' ELSE 'FAIL|assigned club reads the newly linked competition entry' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked fee' ELSE 'FAIL|assigned club reads the newly linked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked public registration' ELSE 'FAIL|assigned club reads the newly linked public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';

RESET ROLE;
SET LOCAL session_replication_role = replica;
SET LOCAL ROLE anon;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous users cannot read athlete rows directly' ELSE 'FAIL|anonymous users cannot read athlete rows directly' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|anonymous users can read the safe public athlete profile' ELSE 'FAIL|anonymous users can read the safe public athlete profile' END
FROM public.public_athlete_profiles WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|public profile omits private athlete fields' ELSE 'FAIL|public profile omits private athlete fields' END
FROM public.public_athlete_profiles
WHERE id = :'athlete_a_id'
  AND to_jsonb(public_athlete_profiles) ?| ARRAY[
    'license_no', 'email', 'phone', 'address', 'date_of_birth',
    'emergency_contact_name', 'emergency_contact_phone',
    'emergency_contact_relation', 'certificate_urls', 'license_status',
    'insurance_provider', 'federation_notes', 'reviewed_by',
    'national_id', 'medical_notes', 'user_id'
  ];
SELECT CASE WHEN count(*) = 0 THEN 'PASS|private athlete profiles are absent from the public directory' ELSE 'FAIL|private athlete profiles are absent from the public directory' END
FROM public.public_athlete_profiles WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|public view returns public competition result' ELSE 'FAIL|public view returns public competition result' END
FROM public.public_athlete_competition_results WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|public view hides unpublished competition result' ELSE 'FAIL|public view hides unpublished competition result' END
FROM public.public_athlete_competition_results WHERE id = :'unpublished_entry_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|anonymous reads published competition final result' ELSE 'FAIL|anonymous reads published competition final result' END
FROM public.competition_final_results WHERE id = :'published_final_result_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read unpublished competition final result' ELSE 'FAIL|anonymous cannot read unpublished competition final result' END
FROM public.competition_final_results WHERE id = :'unpublished_final_result_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|official standings view returns published discipline result' ELSE 'FAIL|official standings view returns published discipline result' END
FROM public.official_final_standings WHERE competition_id = :'published_comp_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|official standings view hides unpublished discipline result' ELSE 'FAIL|official standings view hides unpublished discipline result' END
FROM public.official_final_standings WHERE competition_id = :'unpublished_comp_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|anonymous reads published club medal leaderboard' ELSE 'FAIL|anonymous reads published club medal leaderboard' END
FROM public.club_medal_leaderboard WHERE id = :'published_club_medal_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read unpublished club medal leaderboard' ELSE 'FAIL|anonymous cannot read unpublished club medal leaderboard' END
FROM public.club_medal_leaderboard WHERE id = :'unpublished_club_medal_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|national rankings view returns published ranking' ELSE 'FAIL|national rankings view returns published ranking' END
FROM public.national_rankings WHERE category = 'RLS-Published-Cat';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|national rankings view hides unpublished ranking' ELSE 'FAIL|national rankings view hides unpublished ranking' END
FROM public.national_rankings WHERE category = 'RLS-Unpublished-Cat';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|public view keeps archived competition result visible' ELSE 'FAIL|public view keeps archived competition result visible' END
FROM public.public_athlete_competition_results WHERE id = :'archived_entry_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|anonymous reads archived competition final result' ELSE 'FAIL|anonymous reads archived competition final result' END
FROM public.competition_final_results WHERE id = :'archived_final_result_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|official standings view keeps archived discipline result visible' ELSE 'FAIL|official standings view keeps archived discipline result visible' END
FROM public.official_final_standings WHERE competition_id = :'archived_comp_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|anonymous reads archived club medal leaderboard' ELSE 'FAIL|anonymous reads archived club medal leaderboard' END
FROM public.club_medal_leaderboard WHERE id = :'archived_club_medal_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|national rankings view keeps archived ranking visible' ELSE 'FAIL|national rankings view keeps archived ranking visible' END
FROM public.national_rankings WHERE category = 'RLS-Archived-Cat';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|public view omits medical and payment proofs' ELSE 'FAIL|public view omits medical and payment proofs' END
FROM public.public_athlete_competition_results
WHERE id = :'entry_a_id'
  AND (to_jsonb(public_athlete_competition_results) ? 'medical_cert_url'
       OR to_jsonb(public_athlete_competition_results) ? 'payment_proof_url');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous users cannot read private entry table' ELSE 'FAIL|anonymous users cannot read private entry table' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
INSERT INTO public.event_registrations (event_id, registrant_type, full_name, email)
VALUES (:'event_id', 'athlete', 'RLS public submission', 'rls-public@example.invalid');
SELECT 'PASS|public registration form can still submit';

-- Sensitive tables closed by 20261214_close_open_table_access.sql.
RESET ROLE;
SET LOCAL session_replication_role = origin;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read staff email verifications' ELSE 'FAIL|anonymous cannot read staff email verifications' END
FROM public.staff_email_verifications;
WITH changed AS (UPDATE public.staff_email_verifications SET verified_at = now() RETURNING id)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot modify staff email verifications' ELSE 'FAIL|anonymous cannot modify staff email verifications' END FROM changed;
SELECT CASE WHEN public.confirm_staff_email_verification(:'staff_fixture_id', 'wrong-code') = 'invalid'
  THEN 'PASS|staff email confirmation rejects a wrong code' ELSE 'FAIL|staff email confirmation rejects a wrong code' END;
SELECT CASE WHEN public.confirm_staff_email_verification(:'staff_fixture_id', 'RLS-424242') = 'verified'
  THEN 'PASS|staff email confirmation accepts the right code' ELSE 'FAIL|staff email confirmation accepts the right code' END;
SELECT CASE WHEN public.confirm_staff_email_verification(:'staff_fixture_id', 'RLS-424242') = 'invalid'
  THEN 'PASS|staff email confirmation code cannot be reused' ELSE 'FAIL|staff email confirmation code cannot be reused' END;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read registration payments' ELSE 'FAIL|anonymous cannot read registration payments' END
FROM public.competition_entry_payments;
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    PERFORM id FROM public.federation_record_link_audit;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Anonymous read the federal record-link audit'; END IF;
END $$;
SELECT 'PASS|anonymous cannot read the federal record-link audit';
WITH changed AS (UPDATE public.competition_entry_payments SET notes = 'x' RETURNING id)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot modify registration payments' ELSE 'FAIL|anonymous cannot modify registration payments' END FROM changed;
INSERT INTO public.competition_entry_payments (entry_id, amount, payment_method, payment_ref)
VALUES (:'fresh_entry_id', 1000, 'Mobile Money', 'RLS-PAY-NEW');
SELECT 'PASS|public form can attach a payment to a new entry';
DO $$
DECLARE blocked boolean := false; old_entry uuid;
BEGIN
  SELECT id INTO old_entry FROM public.competition_public_entries WHERE submitter_email = 'rls-entry-old@example.invalid';
  BEGIN
    INSERT INTO public.competition_entry_payments (entry_id, amount) VALUES (old_entry, 1);
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Anonymous attached a payment to an old entry'; END IF;
END $$;
SELECT 'PASS|anonymous cannot attach a payment to an old entry';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read stage certificates' ELSE 'FAIL|anonymous cannot read stage certificates' END
FROM public.stage_certificates;
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.stage_certificates (stage_id, participant_name, certificate_number)
    VALUES (gen_random_uuid(), 'RLS forged', 'RLS-FORGED-' || gen_random_uuid());
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Anonymous created a stage certificate'; END IF;
END $$;
SELECT 'PASS|anonymous cannot create stage certificates';
WITH changed AS (DELETE FROM public.stage_certificates RETURNING id)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot delete stage certificates' ELSE 'FAIL|anonymous cannot delete stage certificates' END FROM changed;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read the protest timeline' ELSE 'FAIL|anonymous cannot read the protest timeline' END
FROM public.protest_resolution_timeline;
WITH changed AS (DELETE FROM public.protest_resolution_timeline RETURNING id)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot delete the protest timeline' ELSE 'FAIL|anonymous cannot delete the protest timeline' END FROM changed;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read the bracket advancement log' ELSE 'FAIL|anonymous cannot read the bracket advancement log' END
FROM public.bracket_advancement_log;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read the workflow audit log' ELSE 'FAIL|anonymous cannot read the workflow audit log' END
FROM public.competition_workflow_audit_log;
WITH changed AS (DELETE FROM public.competition_workflow_audit_log RETURNING id)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot delete the workflow audit log' ELSE 'FAIL|anonymous cannot delete the workflow audit log' END FROM changed;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous cannot read club finances' ELSE 'FAIL|anonymous cannot read club finances' END
FROM (
  SELECT id FROM public.club_budgets UNION ALL SELECT id FROM public.club_transactions
  UNION ALL SELECT id FROM public.club_subscription_invoices UNION ALL SELECT id FROM public.club_members
) rows;

-- Athlete: own certificate, member row and audit rows only; no club internals.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'athlete_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own stage certificate' ELSE 'FAIL|athlete reads own stage certificate' END
FROM public.stage_certificates WHERE id = :'own_certificate_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another stage certificate' ELSE 'FAIL|athlete cannot read another stage certificate' END
FROM public.stage_certificates WHERE id = :'other_certificate_id';
WITH changed AS (UPDATE public.stage_certificates SET status = status WHERE id = :'own_certificate_id' RETURNING id)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot edit own stage certificate' ELSE 'FAIL|athlete cannot edit own stage certificate' END FROM changed;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own club member row' ELSE 'FAIL|athlete reads own club member row' END
FROM public.club_members WHERE id = :'member_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read club internals' ELSE 'FAIL|athlete cannot read club internals' END
FROM (
  SELECT id FROM public.club_budgets WHERE id IN (:'budget_a_id', :'budget_b_id')
  UNION ALL SELECT id FROM public.club_transactions WHERE id IN (:'transaction_a_id', :'transaction_b_id')
  UNION ALL SELECT id FROM public.club_subscription_invoices WHERE id IN (:'invoice_a_id', :'invoice_b_id')
  UNION ALL SELECT id FROM public.club_subscription_plans WHERE id IN (:'plan_a_id', :'plan_b_id')
  UNION ALL SELECT id FROM public.club_affiliations WHERE id IN (:'affiliation_a_id', :'affiliation_b_id')
  UNION ALL SELECT id FROM public.club_documents WHERE id IN (:'club_doc_a_id', :'club_doc_b_id')
  UNION ALL SELECT id FROM public.club_members WHERE id = :'member_b_id'
  UNION ALL SELECT id FROM public.club_registration_documents WHERE id = :'reg_doc_a_id'
) rows;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read medical, payment-decision or Mobile Money records' ELSE 'FAIL|athlete cannot read medical, payment-decision or Mobile Money records' END
FROM (
  SELECT id FROM public.medical_incidents WHERE id = :'medical_incident_id'
  UNION ALL SELECT id FROM public.payment_validation_decisions WHERE id = :'payment_decision_id'
  UNION ALL SELECT id FROM public.mobile_money_audit_trail WHERE id = :'momo_audit_id'
) rows;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read admin audit journals' ELSE 'FAIL|athlete cannot read admin audit journals' END
FROM (
  SELECT id FROM public.admin_audit_events WHERE id = :'admin_audit_id'
  UNION ALL SELECT id FROM public.audit_timeline_events WHERE id = :'audit_timeline_id'
  UNION ALL SELECT id FROM public.competition_workflow_audit_log WHERE id = :'workflow_audit_id'
  UNION ALL SELECT id FROM public.audit_logs WHERE id = :'other_audit_log_id'
  UNION ALL SELECT id FROM public.protest_resolution_timeline WHERE id = :'protest_timeline_id'
  UNION ALL SELECT id FROM public.bracket_advancement_log WHERE id = :'advancement_log_id'
  UNION ALL SELECT id FROM public.staff_email_verifications WHERE id = :'staff_verification_id'
  UNION ALL SELECT id FROM public.competition_entry_payments WHERE id = :'entry_payment_id'
) rows;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read federal record-link history' ELSE 'FAIL|athlete cannot read federal record-link history' END
FROM public.federation_record_link_audit;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own activity log rows' ELSE 'FAIL|athlete reads own activity log rows' END
FROM public.audit_logs WHERE id = :'own_audit_log_id';
INSERT INTO public.mobile_money_audit_trail (payment_type, payment_id, operator, phone_number, transaction_code, amount, created_by)
VALUES ('athlete_renewal', gen_random_uuid(), 'wave', '0000', 'RLS-ATHLETE-TX', 1, :'athlete_user');
INSERT INTO public.admin_audit_events (action_type, actor_id, description)
VALUES ('settings_changed', :'athlete_user', 'RLS own admin audit');
INSERT INTO public.audit_logs (user_id, action_type, entity_type, description)
VALUES (:'athlete_user', 'update', 'athlete', 'RLS own audit insert');
SELECT 'PASS|athlete can record own pending Mobile Money payment and own audit events';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.mobile_money_audit_trail (payment_type, payment_id, operator, phone_number, transaction_code, amount, created_by, validation_status, validated_by, validated_at)
    VALUES ('athlete_renewal', gen_random_uuid(), 'wave', '0000', 'RLS-SELF-VALID', 1, auth.uid(), 'validated', auth.uid(), now());
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Athlete self-validated a Mobile Money payment'; END IF;
END $$;
SELECT 'PASS|athlete cannot self-validate a Mobile Money payment';
DO $$
DECLARE blocked boolean := false; other_user uuid;
BEGIN
  SELECT id INTO other_user FROM public.user_profiles WHERE id <> auth.uid() ORDER BY id LIMIT 1;
  BEGIN
    INSERT INTO public.admin_audit_events (action_type, actor_id, description)
    VALUES ('settings_changed', other_user, 'RLS forged admin audit');
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Athlete wrote an audit event for another account'; END IF;
END $$;
SELECT 'PASS|athlete cannot write audit events for another account';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.medical_incidents (tatami_number, incident_type, affected_athlete_name, description)
    VALUES (1, 'injury', 'RLS forged', 'RLS forged incident');
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Athlete created a medical incident'; END IF;
END $$;
SELECT 'PASS|athlete cannot create medical incidents';

-- Club A: own club internals only.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT CASE WHEN count(*) = 7 THEN 'PASS|club reads its own budgets, transactions, invoices, plans, members, affiliations and documents' ELSE 'FAIL|club reads its own budgets, transactions, invoices, plans, members, affiliations and documents' END
FROM (
  SELECT id FROM public.club_budgets WHERE id = :'budget_a_id'
  UNION ALL SELECT id FROM public.club_transactions WHERE id = :'transaction_a_id'
  UNION ALL SELECT id FROM public.club_subscription_invoices WHERE id = :'invoice_a_id'
  UNION ALL SELECT id FROM public.club_subscription_plans WHERE id = :'plan_a_id'
  UNION ALL SELECT id FROM public.club_members WHERE id = :'member_a_id'
  UNION ALL SELECT id FROM public.club_affiliations WHERE id = :'affiliation_a_id'
  UNION ALL SELECT id FROM public.club_documents WHERE id = :'club_doc_a_id'
) rows;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club internals' ELSE 'FAIL|club cannot read another club internals' END
FROM (
  SELECT id FROM public.club_budgets WHERE id IN (:'budget_b_id', :'legacy_budget_id')
  UNION ALL SELECT id FROM public.club_transactions WHERE id = :'transaction_b_id'
  UNION ALL SELECT id FROM public.club_subscription_invoices WHERE id = :'invoice_b_id'
  UNION ALL SELECT id FROM public.club_subscription_plans WHERE id = :'plan_b_id'
  UNION ALL SELECT id FROM public.club_members WHERE id = :'member_b_id'
  UNION ALL SELECT id FROM public.club_affiliations WHERE id = :'affiliation_b_id'
  UNION ALL SELECT id FROM public.club_documents WHERE id = :'club_doc_b_id'
) rows;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads its own dossier documents' ELSE 'FAIL|club reads its own dossier documents' END
FROM public.club_registration_documents WHERE id = :'reg_doc_a_id';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.club_registration_documents SET is_validated = true
    WHERE document_name = 'RLS dossier document';
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club self-validated a dossier document'; END IF;
END $$;
SELECT 'PASS|club cannot validate its own dossier documents';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.club_registration_documents SET file_url = 'tampered-file'
    WHERE document_name = 'RLS validated document';
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club replaced the file of a validated dossier document'; END IF;
END $$;
SELECT 'PASS|club cannot change a validated dossier document';
WITH removed AS (
  DELETE FROM public.club_registration_documents WHERE id = :'reg_doc_validated_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot delete a validated dossier document' ELSE 'FAIL|club cannot delete a validated dossier document' END FROM removed;
WITH changed AS (
  UPDATE public.club_registration_documents SET notes = 'RLS club note' WHERE id = :'reg_doc_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can still edit notes on a pending dossier document' ELSE 'FAIL|club can still edit notes on a pending dossier document' END FROM changed;
INSERT INTO public.club_registration_documents (dossier_id, document_type, document_name, file_url, uploaded_by, parent_doc_id, version, is_latest)
VALUES (:'dossier_a_id', 'certificat', 'RLS new version', 'new-version-file', :'club_user_a1', :'reg_doc_validated_id', 2, true);
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can upload a new version of a validated dossier document' ELSE 'FAIL|club can upload a new version of a validated dossier document' END
FROM public.club_registration_documents
WHERE id = :'reg_doc_validated_id' AND is_latest = false AND is_validated = true AND file_url = 'validated-file';
WITH upd AS (
  UPDATE public.club_transactions SET notes = notes WHERE id IN (:'transaction_a_id', :'transaction_b_id') RETURNING id
)
SELECT CASE WHEN count(*) = 1 AND bool_and(id = :'transaction_a_id') THEN 'PASS|club can update only its own transactions' ELSE 'FAIL|club can update only its own transactions' END FROM upd;
WITH removed AS (
  DELETE FROM public.club_members WHERE id = :'member_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot delete another club member' ELSE 'FAIL|club cannot delete another club member' END FROM removed;
WITH changed AS (
  UPDATE public.club_affiliations SET fee_paid = true WHERE id = :'affiliation_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot edit its own affiliation' ELSE 'FAIL|club cannot edit its own affiliation' END FROM changed;
INSERT INTO public.club_transactions (year, month, transaction_date, type, label, amount, created_by)
VALUES (2026, 1, current_date, 'depense', 'RLS club insert without club', 5, :'club_user_a1');
INSERT INTO public.club_members (full_name) VALUES ('RLS member without club');
INSERT INTO public.club_documents (title, uploaded_by) VALUES ('RLS doc without club', :'club_user_a1');
SELECT CASE WHEN count(*) = 3 THEN 'PASS|club inserts without club_id are attached to the club' ELSE 'FAIL|club inserts without club_id are attached to the club' END
FROM (
  SELECT club_id FROM public.club_transactions WHERE label = 'RLS club insert without club'
  UNION ALL SELECT club_id FROM public.club_members WHERE full_name = 'RLS member without club'
  UNION ALL SELECT club_id FROM public.club_documents WHERE title = 'RLS doc without club'
) rows WHERE club_id = :'club_a_id';
DO $$
DECLARE blocked boolean := false; other_club uuid;
BEGIN
  SELECT id INTO other_club FROM public.clubs WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  BEGIN
    INSERT INTO public.club_budgets (club_id, year, month, label) VALUES (other_club, 2026, 1, 'RLS forged budget');
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club created a budget for another club'; END IF;
END $$;
SELECT 'PASS|club cannot create a budget for another club';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read medical, Mobile Money or admin audit records' ELSE 'FAIL|club cannot read medical, Mobile Money or admin audit records' END
FROM (
  SELECT id FROM public.medical_incidents WHERE id = :'medical_incident_id'
  UNION ALL SELECT id FROM public.payment_validation_decisions WHERE id = :'payment_decision_id'
  UNION ALL SELECT id FROM public.mobile_money_audit_trail WHERE id = :'momo_audit_id'
  UNION ALL SELECT id FROM public.admin_audit_events WHERE id = :'admin_audit_id'
  UNION ALL SELECT id FROM public.audit_timeline_events WHERE id = :'audit_timeline_id'
  UNION ALL SELECT id FROM public.stage_certificates WHERE id IN (:'own_certificate_id', :'other_certificate_id')
  UNION ALL SELECT id FROM public.competition_entry_payments WHERE id = :'entry_payment_id'
) rows;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read federal record-link history' ELSE 'FAIL|club cannot read federal record-link history' END
FROM public.federation_record_link_audit;
DO $$
DECLARE blocked boolean := false; other_club uuid; fee_id uuid;
BEGIN
  SELECT id INTO other_club FROM public.clubs
  WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  SELECT id INTO fee_id FROM public.participation_fees WHERE label = 'RLS test fee A';
  BEGIN
    UPDATE public.participation_fees SET club_id = other_club WHERE id = fee_id;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club changed a fee athlete or club link'; END IF;
END $$;
SELECT 'PASS|club cannot change an athlete or club link on fees';

-- Club B account (reassigned to club B earlier in this transaction).
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'unlinked_club_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 4 THEN 'PASS|other club reads its own internals' ELSE 'FAIL|other club reads its own internals' END
FROM (
  SELECT id FROM public.club_budgets WHERE id = :'budget_b_id'
  UNION ALL SELECT id FROM public.club_transactions WHERE id = :'transaction_b_id'
  UNION ALL SELECT id FROM public.club_subscription_invoices WHERE id = :'invoice_b_id'
  UNION ALL SELECT id FROM public.club_members WHERE id = :'member_b_id'
) rows;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read first club internals or dossier documents' ELSE 'FAIL|other club cannot read first club internals or dossier documents' END
FROM (
  SELECT id FROM public.club_budgets WHERE id = :'budget_a_id'
  UNION ALL SELECT id FROM public.club_transactions WHERE id = :'transaction_a_id'
  UNION ALL SELECT id FROM public.club_subscription_invoices WHERE id = :'invoice_a_id'
  UNION ALL SELECT id FROM public.club_documents WHERE id = :'club_doc_a_id'
  UNION ALL SELECT id FROM public.club_registration_documents WHERE id = :'reg_doc_a_id'
) rows;

-- Legacy rows without a club stay visible to the club account that created them.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a2', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club creator keeps access to its legacy rows without club' ELSE 'FAIL|club creator keeps access to its legacy rows without club' END
FROM public.club_budgets WHERE id = :'legacy_budget_id';

-- Federation staff keeps cross-club access.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 16 THEN 'PASS|federation reads club internals across clubs' ELSE 'FAIL|federation reads club internals across clubs' END
FROM (
  SELECT id FROM public.club_budgets WHERE id IN (:'budget_a_id', :'budget_b_id', :'legacy_budget_id')
  UNION ALL SELECT id FROM public.club_transactions WHERE id IN (:'transaction_a_id', :'transaction_b_id')
  UNION ALL SELECT id FROM public.club_subscription_invoices WHERE id IN (:'invoice_a_id', :'invoice_b_id')
  UNION ALL SELECT id FROM public.club_subscription_plans WHERE id IN (:'plan_a_id', :'plan_b_id')
  UNION ALL SELECT id FROM public.club_members WHERE id IN (:'member_a_id', :'member_b_id')
  UNION ALL SELECT id FROM public.club_affiliations WHERE id IN (:'affiliation_a_id', :'affiliation_b_id')
  UNION ALL SELECT id FROM public.club_documents WHERE id IN (:'club_doc_a_id', :'club_doc_b_id')
  UNION ALL SELECT id FROM public.club_registration_documents WHERE id = :'reg_doc_a_id'
) rows;
SELECT CASE WHEN count(*) = 13 THEN 'PASS|federation reads sensitive journals and records' ELSE 'FAIL|federation reads sensitive journals and records' END
FROM (
  SELECT id FROM public.staff_email_verifications WHERE id = :'staff_verification_id'
  UNION ALL SELECT id FROM public.competition_entry_payments WHERE id = :'entry_payment_id'
  UNION ALL SELECT id FROM public.stage_certificates WHERE id IN (:'own_certificate_id', :'other_certificate_id')
  UNION ALL SELECT id FROM public.protest_resolution_timeline WHERE id = :'protest_timeline_id'
  UNION ALL SELECT id FROM public.bracket_advancement_log WHERE id = :'advancement_log_id'
  UNION ALL SELECT id FROM public.medical_incidents WHERE id = :'medical_incident_id'
  UNION ALL SELECT id FROM public.payment_validation_decisions WHERE id = :'payment_decision_id'
  UNION ALL SELECT id FROM public.mobile_money_audit_trail WHERE id = :'momo_audit_id'
  UNION ALL SELECT id FROM public.admin_audit_events WHERE id = :'admin_audit_id'
  UNION ALL SELECT id FROM public.audit_logs WHERE id = :'other_audit_log_id'
  UNION ALL SELECT id FROM public.audit_timeline_events WHERE id = :'audit_timeline_id'
  UNION ALL SELECT id FROM public.competition_workflow_audit_log WHERE id = :'workflow_audit_id'
) rows;
UPDATE public.event_registrations
SET club_id = :'club_b_id',
    club_name = (SELECT name FROM public.clubs WHERE id = :'club_b_id'),
    athlete_id = :'athlete_b_id',
    user_id = NULL
WHERE id = :'unlinked_registration_id';
UPDATE public.public_registrations
SET club_id = :'club_b_id'
WHERE id = :'unlinked_public_registration_id';
UPDATE public.participation_fees
SET athlete_id = :'athlete_a_id', club_id = :'club_a_id'
WHERE id = :'unlinked_fee_id';
UPDATE public.athletes
SET club_id = :'club_b_id'
WHERE id = :'unlinked_athlete_id';
SELECT CASE WHEN count(*) = 4 THEN 'PASS|federal link changes are recorded for registrations, competition entries and fees' ELSE 'FAIL|federal link changes are recorded for registrations, competition entries and fees' END
FROM (
  SELECT target_type, target_id
  FROM public.federation_record_link_audit
  WHERE target_id IN (:'unlinked_registration_id', :'unlinked_public_registration_id', :'unlinked_fee_id', :'unlinked_entry_id')
    AND actor_id = :'federation_user'
    AND actor_role = 'federation'
    AND changed_at IS NOT NULL
  GROUP BY target_type, target_id
) audit_targets;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|event registration history keeps previous and new athlete and club references' ELSE 'FAIL|event registration history keeps previous and new athlete and club references' END
FROM public.federation_record_link_audit
WHERE target_type = 'event_registration'
  AND target_id = :'unlinked_registration_id'
  AND changed_at = (
    SELECT max(changed_at) FROM public.federation_record_link_audit
    WHERE target_type = 'event_registration' AND target_id = :'unlinked_registration_id'
  )
  AND previous_athlete_id = :'athlete_a_id'
  AND new_athlete_id = :'athlete_b_id'
  AND previous_club_id = :'club_a_id'
  AND new_club_id = :'club_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|registration verification actor and timestamp come from the database' ELSE 'FAIL|registration verification actor and timestamp come from the database' END
FROM public.event_registrations
WHERE id = :'unlinked_registration_id'
  AND club_link_verified_by = :'federation_user'
  AND club_link_verified_at IS NOT NULL;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club confirmation is also preserved in history' ELSE 'FAIL|same-club confirmation is also preserved in history' END
FROM public.federation_record_link_audit
WHERE target_type = 'public_registration'
  AND target_id = :'unlinked_public_registration_id'
  AND previous_club_id = :'club_a_id'
  AND new_club_id = :'club_a_id';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.federation_record_link_audit (
      target_type, target_id, actor_id, actor_name, actor_role
    )
    VALUES ('athlete', gen_random_uuid(), auth.uid(), 'RLS forged', 'federation');
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Federal staff inserted an audit row directly'; END IF;
END $$;
SELECT 'PASS|federal audit rows can be created only by link-change triggers';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.federation_record_link_audit
    SET actor_name = 'RLS changed'
    WHERE target_id = (
      SELECT id FROM public.participation_fees WHERE label = 'RLS unlinked fee'
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Federal staff changed an audit row'; END IF;
END $$;
SELECT 'PASS|federal record-link history cannot be edited';

-- Federal club assignments must be recorded by the trigger, visible only to
-- federation/league staff, and immutable even for a privileged SQL session.
UPDATE public.user_profiles
SET club_id = :'club_a_id'
WHERE id = :'club_user_b';
SELECT CASE WHEN count(*) = 1
  THEN 'PASS|federation club assignment records actor and before-after clubs'
  ELSE 'FAIL|federation club assignment records actor and before-after clubs' END
FROM public.federation_club_assignment_audit
WHERE target_user_id = :'club_user_b'
  AND actor_id = :'federation_user'
  AND actor_role = 'federation'
  AND old_club_id = :'club_b_id'
  AND new_club_id = :'club_a_id'
  AND changed_at IS NOT NULL;

SELECT set_config('rls.assignment_audit_target', :'club_user_b', true) AS setting \gset
SELECT set_config('rls.assignment_test_other_club', :'club_b_id', true) AS setting \gset
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_b', true) AS claim \gset
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|club account cannot read its own assignment history'
  ELSE 'FAIL|club account cannot read its own assignment history' END
FROM public.federation_club_assignment_audit
WHERE target_user_id = :'club_user_b';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.federation_club_assignment_audit (
      actor_id, actor_name, actor_role, target_user_id, target_user_name
    )
    VALUES (
      current_setting('rls.assignment_audit_target')::uuid,
      'RLS forged actor',
      'federation',
      current_setting('rls.assignment_audit_target')::uuid,
      'RLS forged target'
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a federal club assignment audit row'; END IF;
END $$;
SELECT 'PASS|club account cannot insert assignment history';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.federation_club_assignment_audit
    SET actor_name = 'RLS forged'
    WHERE target_user_id = current_setting('rls.assignment_audit_target')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club changed a federal club assignment audit row'; END IF;
END $$;
SELECT 'PASS|club account cannot update assignment history';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    DELETE FROM public.federation_club_assignment_audit
    WHERE target_user_id = current_setting('rls.assignment_audit_target')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club deleted a federal club assignment audit row'; END IF;
END $$;
SELECT 'PASS|club account cannot delete assignment history';

RESET ROLE;
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.federation_club_assignment_audit
    SET actor_name = 'RLS owner tamper'
    WHERE target_user_id = current_setting('rls.assignment_audit_target')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Privileged session changed immutable assignment history'; END IF;
END $$;
SELECT 'PASS|assignment history rejects privileged updates';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    DELETE FROM public.federation_club_assignment_audit
    WHERE target_user_id = current_setting('rls.assignment_audit_target')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Privileged session deleted immutable assignment history'; END IF;
END $$;
SELECT 'PASS|assignment history rejects privileged deletions';

ALTER TABLE public.federation_club_assignment_audit
  DROP CONSTRAINT IF EXISTS rls_assignment_audit_test_reject_write;
ALTER TABLE public.federation_club_assignment_audit
  ADD CONSTRAINT rls_assignment_audit_test_reject_write
  CHECK (target_user_id <> :'club_user_b') NOT VALID;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.user_profiles
    SET club_id = current_setting('rls.assignment_test_other_club')::uuid
    WHERE id = current_setting('rls.assignment_audit_target')::uuid;
  EXCEPTION WHEN check_violation THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Profile update succeeded after its audit insert failed'; END IF;
END $$;
SELECT CASE WHEN count(*) = 1
  THEN 'PASS|failed assignment audit rolls back the profile change'
  ELSE 'FAIL|failed assignment audit rolls back the profile change' END
FROM public.user_profiles
WHERE id = :'club_user_b'
  AND club_id = :'club_a_id';
RESET ROLE;
ALTER TABLE public.federation_club_assignment_audit
  DROP CONSTRAINT rls_assignment_audit_test_reject_write;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset

WITH changed AS (
  UPDATE public.medical_incidents SET medical_notes = medical_notes WHERE id = :'medical_incident_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can update medical incidents' ELSE 'FAIL|federation can update medical incidents' END FROM changed;
WITH changed AS (
  UPDATE public.club_affiliations SET fee_paid = fee_paid WHERE id = :'affiliation_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can manage club affiliations' ELSE 'FAIL|federation can manage club affiliations' END FROM changed;
INSERT INTO public.stage_certificates (stage_id, participant_name, certificate_number, created_by)
VALUES (:'stage_fixture_id', 'RLS staff certificate', 'RLS-CERT-' || gen_random_uuid(), :'federation_user');
INSERT INTO public.payment_validation_decisions (source_table, payment_id, operator, phone_number, transaction_code, amount, decision, decided_by)
VALUES ('participation_fees', gen_random_uuid(), 'wave', '0000', 'RLS-STAFF-TX', 1, 'rejected', :'federation_user');
SELECT 'PASS|federation can create certificates and payment decisions';
WITH changed AS (
  UPDATE public.club_registration_documents SET is_validated = true WHERE id = :'reg_doc_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can validate dossier documents' ELSE 'FAIL|federation can validate dossier documents' END FROM changed;

RESET ROLE;

-- Club membership access badges use a dedicated table and a database-checked scan.
UPDATE public.user_profiles
SET is_active = true
WHERE id IN (:'club_user_a1', :'club_user_b');

INSERT INTO public.club_member_badge_designs (club_id, background_color, accent_color)
VALUES
  (:'club_a_id', '#FFFFFF', '#17365D'),
  (:'club_b_id', '#F8FAFC', '#0F766E')
ON CONFLICT (club_id) DO UPDATE
SET background_color = EXCLUDED.background_color,
    accent_color = EXCLUDED.accent_color;

INSERT INTO public.club_member_access_badges (member_id, club_id, qr_token, created_by)
VALUES (:'member_a_id', :'club_a_id', gen_random_uuid(), :'club_user_a1')
RETURNING id AS club_access_badge_a_id, qr_token AS club_access_badge_a_token \gset
INSERT INTO public.club_member_access_badges (member_id, club_id, qr_token, created_by)
VALUES (:'member_b_id', :'club_b_id', gen_random_uuid(), :'club_user_b')
RETURNING id AS club_access_badge_b_id, qr_token AS club_access_badge_b_token \gset
INSERT INTO public.club_member_access_badge_scans (
  club_id, holder_name, gate_name, decision, reason, scanned_by
)
VALUES (:'club_b_id', 'Private club B access scan', 'RLS Gate B', 'denied', 'RLS fixture', :'club_user_b');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can read its own access badge'
  ELSE 'FAIL|club can read its own access badge' END
FROM public.club_member_access_badges WHERE id = :'club_access_badge_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club access badge'
  ELSE 'FAIL|club cannot read another club access badge' END
FROM public.club_member_access_badges WHERE id = :'club_access_badge_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can read its own badge design'
  ELSE 'FAIL|club can read its own badge design' END
FROM public.club_member_badge_designs WHERE club_id = :'club_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club badge design'
  ELSE 'FAIL|club cannot read another club badge design' END
FROM public.club_member_badge_designs WHERE club_id = :'club_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club scan history'
  ELSE 'FAIL|club cannot read another club scan history' END
FROM public.club_member_access_badge_scans WHERE club_id = :'club_b_id';
WITH active_scan AS (
  SELECT public.ap_check_club_member_access_badge(:'club_access_badge_a_token', 'RLS gate') AS result
)
SELECT CASE WHEN result->>'decision' = 'granted'
  THEN 'PASS|active member QR grants access'
  ELSE 'FAIL|active member QR grants access' END FROM active_scan;
WITH other_scan AS (
  SELECT public.ap_check_club_member_access_badge(:'club_access_badge_b_token', 'RLS gate') AS result
)
SELECT CASE WHEN result->>'decision' = 'denied'
    AND result->>'holder_name' IS NULL
  THEN 'PASS|another club QR is denied without disclosing member identity'
  ELSE 'FAIL|another club QR is denied without disclosing member identity' END FROM other_scan;
WITH invalid_scan AS (
  SELECT public.ap_check_club_member_access_badge('not-a-uuid', 'RLS gate') AS result
)
SELECT CASE WHEN result->>'decision' = 'denied'
  THEN 'PASS|invalid QR token is denied'
  ELSE 'FAIL|invalid QR token is denied' END FROM invalid_scan;
SELECT set_config('rls.club_badge_other_club', :'club_b_id', true) AS configured \gset
SELECT set_config('rls.club_badge_other_member', :'member_b_id', true) AS configured \gset
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.club_member_access_badges (member_id, club_id, qr_token)
    VALUES (
      current_setting('rls.club_badge_other_member')::uuid,
      current_setting('rls.club_badge_other_club')::uuid,
      gen_random_uuid()
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club issued a badge for another club'; END IF;
END $$;
SELECT 'PASS|club cannot issue a badge for another club';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.club_member_access_badge_scans (
      club_id, holder_name, gate_name, decision, reason
    )
    VALUES (
      current_setting('rls.club_badge_other_club')::uuid,
      'Forged direct scan',
      'RLS gate',
      'granted',
      'forged'
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a scan log outside the verifier'; END IF;
END $$;
SELECT 'PASS|club cannot write scan history outside the verifier';

WITH changed AS (
  UPDATE public.club_member_access_badges SET is_active = false
  WHERE id = :'club_access_badge_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot revoke another club badge'
  ELSE 'FAIL|club cannot revoke another club badge' END FROM changed;
UPDATE public.club_members SET member_status = 'suspendu'
WHERE id = :'member_a_id';
WITH status_scan AS (
  SELECT public.ap_check_club_member_access_badge(:'club_access_badge_a_token', 'RLS gate') AS result
)
SELECT CASE WHEN result->>'decision' = 'denied'
  THEN 'PASS|member status change revokes access immediately'
  ELSE 'FAIL|member status change revokes access immediately' END FROM status_scan;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'athlete_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|non-club account cannot read club access badges'
  ELSE 'FAIL|non-club account cannot read club access badges' END
FROM public.club_member_access_badges;
WITH athlete_scan AS (
  SELECT public.ap_check_club_member_access_badge(:'club_access_badge_a_token', 'RLS gate') AS result
)
SELECT CASE WHEN result->>'decision' = 'denied'
  THEN 'PASS|non-club account cannot scan club access badges'
  ELSE 'FAIL|non-club account cannot scan club access badges' END FROM athlete_scan;
RESET ROLE;

SELECT CASE WHEN count(*) = 0 THEN 'PASS|legacy audit log insert rule for inactive staff is removed' ELSE 'FAIL|legacy audit log insert rule for inactive staff is removed' END
FROM pg_policies WHERE schemaname = 'public' AND tablename = 'audit_logs' AND policyname = 'audit_logs_staff_insert';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT (public.submit_federal_club_assignment_correction(
  'Mon compte semble rattaché au mauvais club depuis une mise à jour récente.'
)->>'request_id') AS correction_request_id \gset
SELECT set_config('test.correction_request_id', :'correction_request_id', true) AS setting \gset
SELECT CASE WHEN club_id::text = :'club_a_id'
  THEN 'PASS|club correction request leaves the account assignment unchanged'
  ELSE 'FAIL|club correction request leaves the account assignment unchanged' END
FROM public.user_profiles WHERE id = :'club_user_a1';
SELECT (public.submit_federal_club_assignment_correction(
  'Deuxième tentative pendant le traitement.'
)->>'already_pending') AS correction_duplicate \gset
SELECT CASE WHEN :'correction_duplicate' = 'true'
  AND (SELECT count(*) FROM public.get_my_federal_club_assignment_corrections() WHERE status = 'pending') = 1
  THEN 'PASS|club can have only one pending correction request'
  ELSE 'FAIL|club can have only one pending correction request' END;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a2', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|another account at the same club cannot read the request'
  ELSE 'FAIL|another account at the same club cannot read the request' END
FROM public.get_my_federal_club_assignment_corrections();
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    PERFORM * FROM public.federal_club_assignment_correction_requests;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club account read correction request table directly'; END IF;
END $$;
SELECT 'PASS|club cannot read correction request records directly';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.federal_club_assignment_correction_requests
    SET details = 'Modification interdite.'
    WHERE id = current_setting('test.correction_request_id')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club account modified a correction request'; END IF;
END $$;
SELECT 'PASS|club cannot modify correction request records directly';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    PERFORM public.get_federation_club_assignment_corrections();
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Non-federation account listed correction requests'; END IF;
END $$;
SELECT 'PASS|non-federation account cannot list correction requests';
DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    PERFORM public.resolve_federal_club_assignment_correction(
      current_setting('test.correction_request_id')::uuid, 'confirmed', 'Vérifié.'
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club account resolved a correction request'; END IF;
END $$;
SELECT 'PASS|club account cannot resolve a correction request';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|active federation can see the pending correction request'
  ELSE 'FAIL|active federation can see the pending correction request' END
FROM public.get_federation_club_assignment_corrections()
WHERE id = :'correction_request_id';
SELECT public.resolve_federal_club_assignment_correction(
  :'correction_request_id', 'confirmed', 'Le rattachement actuel a été vérifié.'
);
RESET ROLE;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation resolution sends a notification to the club account'
  ELSE 'FAIL|federation resolution sends a notification to the club account' END
FROM public.notifications
WHERE user_id = :'club_user_a1'
  AND title = 'Réponse à votre signalement de rattachement'
  AND message LIKE '%Le rattachement actuel a été vérifié.%'
  AND action_url = '/notification-hub';
SELECT CASE WHEN club_id::text = :'club_a_id'
  THEN 'PASS|resolving a request does not change club access'
  ELSE 'FAIL|resolving a request does not change club access' END
FROM public.user_profiles WHERE id = :'club_user_a1';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club account can read only its resolved decision'
  ELSE 'FAIL|club account can read only its resolved decision' END
FROM public.get_my_federal_club_assignment_corrections()
WHERE status = 'resolved' AND decision = 'confirmed'
  AND resolution_note = 'Le rattachement actuel a été vérifié.';

RESET ROLE;
ROLLBACK;
`;

const migrationPath = fileURLToPath(new URL("../../supabase/fixes/20261214_scope_registration_payment_access.sql", import.meta.url));
const migrationFile = readFileSync(migrationPath, "utf8");
const migrationSql = migrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1");
const recordLinkMigrationPath = fileURLToPath(new URL("../../supabase/fixes/20261216_audit_federal_record_links.sql", import.meta.url));
const recordLinkMigrationFile = readFileSync(recordLinkMigrationPath, "utf8");
const recordLinkMigrationSql = recordLinkMigrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1");
const clubAssignmentMigrationPath = fileURLToPath(new URL("../../supabase/fixes/20261216_audit_federal_club_assignments.sql", import.meta.url));
const clubAssignmentMigrationFile = readFileSync(clubAssignmentMigrationPath, "utf8");
const clubAssignmentMigrationSql = clubAssignmentMigrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1");
const accreditationMigrationPath = fileURLToPath(new URL("../../supabase/fixes/20261214_scope_accreditation_badge_access.sql", import.meta.url));
const accreditationMigrationFile = readFileSync(accreditationMigrationPath, "utf8");
const accreditationMigrationSql = accreditationMigrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1");
const clubMemberBadgeMigrationPath = fileURLToPath(new URL("../../supabase/fixes/20261217_club_member_access_badges.sql", import.meta.url));
const clubMemberBadgeMigrationFile = readFileSync(clubMemberBadgeMigrationPath, "utf8");
const clubMemberBadgeMigrationSql = clubMemberBadgeMigrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1")
  .replace(/(^|\n)NOTIFY\s+pgrst,\s*'reload schema';?\s*/i, "$1");
const clubActivityMigrationPath = fileURLToPath(new URL("../../supabase/fixes/20261221_club_activity_registrations.sql", import.meta.url));
const clubActivityMigrationFile = readFileSync(clubActivityMigrationPath, "utf8");
const clubActivityMigrationSql = clubActivityMigrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1")
  .replace(/(^|\n)NOTIFY\s+pgrst,\s*'reload schema';?\s*/i, "$1");
const publicClubActivityMigrationPath = fileURLToPath(new URL("../../supabase/fixes/20261222_public_club_activity_registrations.sql", import.meta.url));
const publicClubActivityMigrationFile = readFileSync(publicClubActivityMigrationPath, "utf8");
const publicClubActivityMigrationSql = publicClubActivityMigrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1")
  .replace(/(^|\n)NOTIFY\s+pgrst,\s*'reload schema';?\s*/i, "$1");
const clubAssignmentCorrectionMigrationPath = fileURLToPath(new URL("../../supabase/fixes/20261222_federal_club_assignment_corrections.sql", import.meta.url));
const clubAssignmentCorrectionMigrationFile = readFileSync(clubAssignmentCorrectionMigrationPath, "utf8");
const clubAssignmentCorrectionMigrationSql = clubAssignmentCorrectionMigrationFile
  .replace(/(^|\n)BEGIN;\s*/i, "$1")
  .replace(/(^|\n)COMMIT;\s*/i, "$1")
  .replace(/(^|\n)NOTIFY\s+pgrst,\s*'reload schema';?\s*/i, "$1");
const testIdentityMarker = "-- Test identities are selected from existing accounts, but all fixture edits";
if (
  !migrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !migrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !recordLinkMigrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !recordLinkMigrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !clubAssignmentMigrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !clubAssignmentMigrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !accreditationMigrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !accreditationMigrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !clubMemberBadgeMigrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !clubMemberBadgeMigrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !clubActivityMigrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !clubActivityMigrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !publicClubActivityMigrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !publicClubActivityMigrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !clubAssignmentCorrectionMigrationFile.match(/(^|\n)BEGIN;\s*/i)
  || !clubAssignmentCorrectionMigrationFile.match(/(^|\n)COMMIT;\s*/i)
  || !testSql.includes(testIdentityMarker)
) {
  console.error("Could not prepare the access migrations for their rollback test.");
  process.exit(2);
}
const sql = testSql.replace(
  testIdentityMarker,
  () => `${accreditationMigrationSql}\n${migrationSql}\n${recordLinkMigrationSql}\n${clubAssignmentMigrationSql}\n${clubMemberBadgeMigrationSql}\n${clubActivityMigrationSql}\n${publicClubActivityMigrationSql}\n${clubAssignmentCorrectionMigrationSql}\n\n${testIdentityMarker}`,
);

const result = spawnSync(
  "psql",
  ["-X", "-qAt", "-F", "|", "-v", "ON_ERROR_STOP=1", "-f", "-"],
  {
    input: sql,
    encoding: "utf8",
    env: {
      ...process.env,
      PGHOST: connection.host,
      PGPORT: connection.port,
      PGUSER: connection.user,
      PGPASSWORD: connection.password,
      PGDATABASE: connection.database,
      PGSSLMODE: "require",
    },
  },
);

if (result.status !== 0) {
  const stderr = (result.stderr ?? "")
    .replaceAll(connection.password, "[redacted]")
    .replaceAll(rawConnection, "[redacted]");
  console.error("Supabase role-access checks could not complete.");
  if (stderr.trim()) console.error(stderr.trim());
  process.exit(result.status ?? 1);
}

const checks = (result.stdout ?? "").trim().split(/\r?\n/).filter(Boolean);
const failed = checks.filter((line) => line.startsWith("FAIL|"));
const passed = checks.filter((line) => line.startsWith("PASS|"));
for (const line of checks) {
  const [status, label] = line.split("|", 2);
  console.log(`${status === "PASS" ? "PASS" : "FAIL"} ${label}`);
}
console.log(`\n${passed.length}/${checks.length} role-access checks passed; all temporary rows were rolled back.`);
if (checks.length === 0 || failed.length) process.exitCode = 1;
