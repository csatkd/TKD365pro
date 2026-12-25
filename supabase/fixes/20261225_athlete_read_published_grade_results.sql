-- Allow athletes to read only their own officially published grade results.
-- The legacy belt-exam flow remains unchanged.

BEGIN;

CREATE OR REPLACE FUNCTION public.tkd365_can_read_own_published_exam_candidate(
  p_candidate_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles up
      JOIN public.athletes a ON a.user_id = up.id
      JOIN public.exam_session_candidates esc ON esc.athlete_id = a.id
      JOIN public.exam_final_rankings efr ON efr.candidate_id = esc.id
      WHERE up.id = auth.uid()
        AND up.is_active IS TRUE
        AND esc.id = p_candidate_id
        AND esc.grade_passage_id IS NOT NULL
        AND efr.published IS TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.tkd365_can_read_own_published_exam_session(
  p_session_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles up
      JOIN public.athletes a ON a.user_id = up.id
      JOIN public.exam_session_candidates esc ON esc.athlete_id = a.id
      JOIN public.exam_final_rankings efr ON efr.candidate_id = esc.id
      WHERE up.id = auth.uid()
        AND up.is_active IS TRUE
        AND esc.session_id = p_session_id
        AND esc.grade_passage_id IS NOT NULL
        AND efr.published IS TRUE
    );
$$;

REVOKE ALL ON FUNCTION public.tkd365_can_read_own_published_exam_candidate(uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tkd365_can_read_own_published_exam_session(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tkd365_can_read_own_published_exam_candidate(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.tkd365_can_read_own_published_exam_session(uuid)
  TO authenticated;

DROP POLICY IF EXISTS exam_final_rankings_athlete_published_select
  ON public.exam_final_rankings;
CREATE POLICY exam_final_rankings_athlete_published_select
  ON public.exam_final_rankings FOR SELECT TO authenticated
  USING (public.tkd365_can_read_own_published_exam_candidate(candidate_id));

DROP POLICY IF EXISTS exam_session_candidates_athlete_published_select
  ON public.exam_session_candidates;
CREATE POLICY exam_session_candidates_athlete_published_select
  ON public.exam_session_candidates FOR SELECT TO authenticated
  USING (public.tkd365_can_read_own_published_exam_candidate(id));

DROP POLICY IF EXISTS exam_sessions_athlete_published_select
  ON public.exam_sessions;
CREATE POLICY exam_sessions_athlete_published_select
  ON public.exam_sessions FOR SELECT TO authenticated
  USING (public.tkd365_can_read_own_published_exam_session(id));

NOTIFY pgrst, 'reload schema';

COMMIT;
