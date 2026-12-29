-- Phase 36: replace the permissive Kyorugi registration policies with
-- explicit owner / active-staff access. This file is prepared for review only.
-- Do not execute against TKD365 until the isolated fixture and app review pass.
BEGIN;

-- Remove both legacy policies that granted every authenticated user global
-- SELECT and unrestricted ALL (including UPDATE and DELETE).
DROP POLICY IF EXISTS auth_write_kyorugi_reg ON public.kyorugi_registrations;
DROP POLICY IF EXISTS auth_read_kyorugi_reg ON public.kyorugi_registrations;

-- Remove overlapping policies so the effective policy set is unambiguous.
DROP POLICY IF EXISTS athletes_insert_own_kyorugi_registrations ON public.kyorugi_registrations;
DROP POLICY IF EXISTS athletes_read_own_kyorugi_registrations ON public.kyorugi_registrations;
DROP POLICY IF EXISTS staff_read_kyorugi_registrations ON public.kyorugi_registrations;
DROP POLICY IF EXISTS staff_update_kyorugi_registrations ON public.kyorugi_registrations;
DROP POLICY IF EXISTS users_insert_kyorugi_registrations ON public.kyorugi_registrations;

-- Users can read only their own submissions. Active federation/league staff,
-- super-admins and admins are checked through the existing is_staff_user()
-- helper, which explicitly requires user_profiles.is_active = true.
CREATE POLICY kyorugi_registrations_select_owner_or_staff
ON public.kyorugi_registrations
FOR SELECT
TO authenticated
USING (
  submitted_by = (SELECT auth.uid())
  OR (SELECT public.is_staff_user())
);

-- Users may submit their own registration; active staff may submit on behalf
-- of another user. The application currently supplies payment fields at
-- INSERT time; this policy does not make those client-supplied values trusted.
CREATE POLICY kyorugi_registrations_insert_owner_or_staff
ON public.kyorugi_registrations
FOR INSERT
TO authenticated
WITH CHECK (
  submitted_by = (SELECT auth.uid())
  OR (SELECT public.is_staff_user())
);

-- Only active staff may change an existing registration, including its
-- registration/payment/review/attendance fields. USING and WITH CHECK prevent
-- both unauthorized row selection and row reassignment.
CREATE POLICY kyorugi_registrations_update_staff_only
ON public.kyorugi_registrations
FOR UPDATE
TO authenticated
USING ((SELECT public.is_staff_user()))
WITH CHECK ((SELECT public.is_staff_user()));

-- RLS controls rows, not columns. Restrict INSERT at the SQL privilege layer so
-- clients cannot forge review, attendance, registration or payment fields.
-- Active staff can still set these fields later through the existing UPDATE
-- privilege plus the staff-only UPDATE policy.
REVOKE INSERT ON public.kyorugi_registrations FROM anon, authenticated;
GRANT INSERT (
  competition_id, club_id, club_name, registrant_type, athlete_id,
  athlete_name, athlete_license, athlete_dob, athlete_gender,
  weight_category, age_category, belt_grade, id_photo_url,
  coach1_name, coach1_license, coach2_name, coach2_license,
  team_name, team_members, notes, athlete_email, submitted_by
) ON public.kyorugi_registrations TO authenticated;

-- Deliberately no DELETE policy: no active application delete call was found.
-- Service-role / database-owner maintenance remains outside this RLS policy set.

COMMIT;
