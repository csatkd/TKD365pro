-- Phase 40A: constrain every authenticated operation on weigh-ins to active staff.
-- Prepared for review only. Do not apply to TKD365 without explicit approval.
BEGIN;

-- Keep helper functions in a non-exposed schema; authenticated needs USAGE
-- to evaluate the RLS policy, but must not be able to create objects there.
CREATE SCHEMA IF NOT EXISTS private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_weigh_in_staff()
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
        p.role::text IN ('federation', 'ligue', 'maitre')
        OR p.is_super_admin IS TRUE
      )
  );
$function$;

REVOKE ALL ON FUNCTION private.is_weigh_in_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_weigh_in_staff() FROM anon;
GRANT EXECUTE ON FUNCTION private.is_weigh_in_staff() TO authenticated;

DROP POLICY IF EXISTS phase40a_weigh_ins_staff_only ON public.athlete_weigh_ins;
CREATE POLICY phase40a_weigh_ins_staff_only
ON public.athlete_weigh_ins
AS RESTRICTIVE
FOR ALL
TO authenticated
USING ((SELECT private.is_weigh_in_staff()))
WITH CHECK ((SELECT private.is_weigh_in_staff()));

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'athlete_weigh_ins'
      AND policyname = 'phase40a_weigh_ins_staff_only'
      AND permissive = 'RESTRICTIVE'
      AND roles = ARRAY['authenticated']::name[]
      AND cmd = 'ALL'
  ) THEN
    RAISE EXCEPTION 'Phase 40A restrictive staff policy missing';
  END IF;
END
$verify$;

COMMIT;
