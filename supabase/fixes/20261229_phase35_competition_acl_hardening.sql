-- Phase 35 — least-privilege SQL ACLs for competition registration tables.
-- Prepared from a read-only ACL and application-call audit of TKD365 on 2026-12-29.
-- This migration is versioned for review; it has NOT been executed on TKD365.
--
-- Scope: SQL object privileges only. RLS policies are intentionally unchanged.
-- The existing RLS policy defects documented in docs/phase35-competition-acl.md
-- remain security blockers until corrected in a separate reviewed phase.
--
-- Public form compatibility:
-- competition_public_entries.entry_status and payment_status have database
-- defaults ('pending' and 'unpaid'). The public form must omit those two keys
-- from INSERT so anon cannot self-assign workflow/payment states.

BEGIN;

-- Remove the currently observed blanket grants (arwdDxtm) from API roles.
-- Preserve service_role and the postgres owner grants.
REVOKE ALL PRIVILEGES ON TABLE
  public.athlete_competition_entries,
  public.competition_categories,
  public.competition_public_entries,
  public.competitions,
  public.kyorugi_registrations
FROM anon, authenticated;

-- Anonymous visitors only need public competition/category reads.
GRANT SELECT ON TABLE
  public.competitions,
  public.competition_categories
TO anon;

-- Anonymous public registration: allow only the submitted form fields.
-- Do not grant INSERT on entry_status/payment_status; their server defaults
-- must be used. No anonymous UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER.
GRANT INSERT (
  competition_id,
  entry_type,
  athlete_full_name,
  athlete_license_no,
  athlete_birth_date,
  athlete_gender,
  athlete_belt_grade,
  athlete_weight,
  athlete_nationality,
  club_name,
  club_contact_name,
  club_contact_email,
  club_contact_phone,
  category_id,
  category_name,
  medical_cert_valid,
  licence_valid,
  entry_fee,
  notes,
  submitter_email
) ON public.competition_public_entries TO anon;

-- Columns needed by INSERT ... RETURNING and the public confirmation lookup.
-- RLS still determines which rows anon can read; this grant does not bypass it.
GRANT SELECT (
  id,
  confirmation_code,
  entry_status,
  payment_status,
  athlete_full_name,
  category_name,
  entry_fee,
  submitter_email,
  competition_id,
  created_at
) ON public.competition_public_entries TO anon;

-- Authenticated application flows observed in active source:
-- athlete registration/review, Kyorugi registration, public-entry review,
-- competition/category administration and their existing delete actions.
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.athlete_competition_entries TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.competition_categories TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.competitions TO authenticated;

GRANT SELECT, INSERT, UPDATE
  ON public.kyorugi_registrations TO authenticated;

GRANT SELECT, INSERT, UPDATE
  ON public.competition_public_entries TO authenticated;

COMMIT;

-- Deliberately no NOTIFY or data/policy changes in this ACL-only migration.
