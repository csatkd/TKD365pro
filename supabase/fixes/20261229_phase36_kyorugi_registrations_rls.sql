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

-- Kyorugi governance is intentionally narrower than the global is_staff_user():
-- only active federation/league profiles and active super-admins manage rows.
-- An is_admin flag alone must never grant access to all Kyorugi registrations.
-- Keep this SECURITY DEFINER helper in the non-exposed private schema, pin the
-- search_path to empty, and qualify every object reference.
-- Dedicated Kyorugi staff predicate: federation, league or super-admin only.
-- The private schema is not part of the exposed Data API schema list.
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_kyorugi_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS p
    WHERE p.id = auth.uid()
      AND p.is_active IS TRUE
      AND (
        p.role::text IN ('federation', 'ligue')
        OR COALESCE(p.is_super_admin, false) IS TRUE
      )
  );
$function$;
REVOKE EXECUTE ON FUNCTION private.is_kyorugi_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_kyorugi_staff() TO authenticated;

CREATE POLICY kyorugi_registrations_select_owner_or_staff
ON public.kyorugi_registrations
FOR SELECT
TO authenticated
USING (
  submitted_by = (SELECT auth.uid())
  OR (SELECT private.is_kyorugi_staff())
);

-- Users may submit their own registration; active staff may submit on behalf
-- of another user. The column-level INSERT grant below prevents clients from
-- assigning workflow, review, attendance or payment fields.
CREATE POLICY kyorugi_registrations_insert_owner_or_staff
ON public.kyorugi_registrations
FOR INSERT
TO authenticated
WITH CHECK (
  submitted_by = (SELECT auth.uid())
  OR (SELECT private.is_kyorugi_staff())
);

-- Only active staff may change an existing registration, including its
-- registration/payment/review/attendance fields. USING and WITH CHECK prevent
-- both unauthorized row selection and row reassignment.
CREATE POLICY kyorugi_registrations_update_staff_only
ON public.kyorugi_registrations
FOR UPDATE
TO authenticated
USING ((SELECT private.is_kyorugi_staff()))
WITH CHECK ((SELECT private.is_kyorugi_staff()));

-- RLS controls rows, not columns. Restrict INSERT at the SQL privilege layer so
-- clients cannot forge review, attendance, registration or payment fields.
-- Active staff can still set these fields later through the existing UPDATE
-- privilege plus the staff-only UPDATE policy.
REVOKE INSERT ON public.kyorugi_registrations FROM anon, authenticated;
GRANT INSERT (
  competition_id, club_name, registrant_type,
  athlete_name, athlete_license, athlete_dob, athlete_gender,
  weight_category, age_category, belt_grade, id_photo_url,
  coach1_name, coach1_license, coach2_name, coach2_license,
  team_name, team_members, notes, athlete_email, submitted_by
) ON public.kyorugi_registrations TO authenticated;

-- Deliberately no DELETE policy: no active application delete call was found.
-- Service-role / database-owner maintenance remains outside this RLS policy set.

COMMIT;
