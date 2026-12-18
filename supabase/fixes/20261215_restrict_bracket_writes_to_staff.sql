-- Applied to the connected Supabase database on 2026-12-15 with explicit approval.
-- Limit authenticated writes to bracket storage to the existing staff predicate.
-- Restrictive write policies intersect the existing broad permissive policies;
-- SELECT access and public read policies remain unchanged.

BEGIN;

DROP POLICY IF EXISTS competition_brackets_staff_write_insert
  ON public.competition_brackets;
DROP POLICY IF EXISTS competition_brackets_staff_write_update
  ON public.competition_brackets;
DROP POLICY IF EXISTS competition_brackets_staff_write_delete
  ON public.competition_brackets;

CREATE POLICY competition_brackets_staff_write_insert
  ON public.competition_brackets AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user());
CREATE POLICY competition_brackets_staff_write_update
  ON public.competition_brackets AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());
CREATE POLICY competition_brackets_staff_write_delete
  ON public.competition_brackets AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.is_staff_user());

DROP POLICY IF EXISTS bracket_generation_sessions_staff_write_insert
  ON public.bracket_generation_sessions;
DROP POLICY IF EXISTS bracket_generation_sessions_staff_write_update
  ON public.bracket_generation_sessions;
DROP POLICY IF EXISTS bracket_generation_sessions_staff_write_delete
  ON public.bracket_generation_sessions;

CREATE POLICY bracket_generation_sessions_staff_write_insert
  ON public.bracket_generation_sessions AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user());
CREATE POLICY bracket_generation_sessions_staff_write_update
  ON public.bracket_generation_sessions AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());
CREATE POLICY bracket_generation_sessions_staff_write_delete
  ON public.bracket_generation_sessions AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.is_staff_user());

DROP POLICY IF EXISTS bracket_athlete_seeds_staff_write_insert
  ON public.bracket_athlete_seeds;
DROP POLICY IF EXISTS bracket_athlete_seeds_staff_write_update
  ON public.bracket_athlete_seeds;
DROP POLICY IF EXISTS bracket_athlete_seeds_staff_write_delete
  ON public.bracket_athlete_seeds;

CREATE POLICY bracket_athlete_seeds_staff_write_insert
  ON public.bracket_athlete_seeds AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user());
CREATE POLICY bracket_athlete_seeds_staff_write_update
  ON public.bracket_athlete_seeds AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());
CREATE POLICY bracket_athlete_seeds_staff_write_delete
  ON public.bracket_athlete_seeds AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.is_staff_user());

COMMIT;
NOTIFY pgrst, 'reload schema';
