-- Applied to the connected Supabase database on 2026-12-15 with explicit approval.
-- Restricts result validation, director approval, final results writes, and protest
-- resolution to active staff (federation, ligue, admins, super-admins).
-- Replaces raw_user_meta_data lookup in is_staff_or_admin_results() with user_profiles.

BEGIN;

-- Eliminate user-modifiable raw_user_meta_data trust in legacy helper.
CREATE OR REPLACE FUNCTION public.is_staff_or_admin_results()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT public.is_staff_user();
$function$;
REVOKE ALL ON FUNCTION public.is_staff_or_admin_results() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff_or_admin_results() TO authenticated;

-- 1. director_results_approvals: staff-only read and write
DROP POLICY IF EXISTS director_results_approvals_staff_select ON public.director_results_approvals;
DROP POLICY IF EXISTS director_results_approvals_staff_insert ON public.director_results_approvals;
DROP POLICY IF EXISTS director_results_approvals_staff_update ON public.director_results_approvals;
DROP POLICY IF EXISTS director_results_approvals_staff_delete ON public.director_results_approvals;

CREATE POLICY director_results_approvals_staff_select
  ON public.director_results_approvals AS RESTRICTIVE
  FOR SELECT TO public
  USING (public.is_staff_user());
CREATE POLICY director_results_approvals_staff_insert
  ON public.director_results_approvals AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user());
CREATE POLICY director_results_approvals_staff_update
  ON public.director_results_approvals AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());
CREATE POLICY director_results_approvals_staff_delete
  ON public.director_results_approvals AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.is_staff_user());

-- 2. competition_final_results & competition_outcomes: staff-only writes (SELECT policies unchanged)
DO $tables$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['competition_final_results', 'competition_outcomes']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_staff_write_insert', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_staff_write_update', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_staff_write_delete', tbl);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.is_staff_user())',
      tbl || '_staff_write_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.is_staff_user()) WITH CHECK (public.is_staff_user())',
      tbl || '_staff_write_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_staff_user())',
      tbl || '_staff_write_delete', tbl
    );
  END LOOP;
END
$tables$;

-- 3. match_result_validations & match_result_audit_trail: staff-only read and write
DO $valtables$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['match_result_validations', 'match_result_audit_trail']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_staff_only_select', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_staff_only_insert', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_staff_only_update', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_staff_only_delete', tbl);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR SELECT TO public USING (public.is_staff_user())',
      tbl || '_staff_only_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.is_staff_user())',
      tbl || '_staff_only_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.is_staff_user()) WITH CHECK (public.is_staff_user())',
      tbl || '_staff_only_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_staff_user())',
      tbl || '_staff_only_delete', tbl
    );
  END LOOP;
END
$valtables$;

-- 4. match_protests: authenticated users may file own unreviewed protest; only staff may update/delete
DROP POLICY IF EXISTS match_protests_restrict_insert ON public.match_protests;
DROP POLICY IF EXISTS match_protests_restrict_update ON public.match_protests;
DROP POLICY IF EXISTS match_protests_restrict_delete ON public.match_protests;

CREATE POLICY match_protests_restrict_insert
  ON public.match_protests AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR (
      auth.uid() IS NOT NULL
      AND (submitted_by IS NULL OR submitted_by = auth.uid())
      AND reviewed_by IS NULL
      AND reviewed_at IS NULL
    )
  );
CREATE POLICY match_protests_restrict_update
  ON public.match_protests AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());
CREATE POLICY match_protests_restrict_delete
  ON public.match_protests AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.is_staff_user());

COMMIT;
NOTIFY pgrst, 'reload schema';
