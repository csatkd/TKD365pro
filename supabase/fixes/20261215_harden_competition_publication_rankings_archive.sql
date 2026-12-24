-- Applied on 2026-12-15 after explicit user authorization.
-- Closes broad authenticated write policies around workflow, rankings, category
-- publications, and archive snapshots. Ranking RPCs remain callable only by
-- active staff and only in their expected workflow phases.

BEGIN;

-- 1. Add restrictive write guards so permissive legacy policies cannot grant
-- direct writes to non-staff users.
DO $write_policies$
DECLARE
  tbl text;
  phase_clause text;
  policy_prefix text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'club_medal_leaderboard',
    'post_competition_rankings',
    'athlete_federal_rankings',
    'federation_ranking_points_history',
    'national_leaderboard_pushes',
    'competition_results_publications'
  ]
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      CONTINUE;
    END IF;

    policy_prefix := 'tkd365_' || tbl || '_staff_write';
    phase_clause := CASE tbl
      WHEN 'club_medal_leaderboard' THEN
        format(
          'EXISTS (SELECT 1 FROM public.competition_workflow_states w WHERE w.competition_id = %I.competition_id AND w.phase = %L)',
          tbl, 'results'
        )
      WHEN 'federation_ranking_points_history' THEN
        format(
          'EXISTS (SELECT 1 FROM public.competition_workflow_states w WHERE w.competition_id = %I.competition_id AND w.phase = %L)',
          tbl, 'published'
        )
      WHEN 'competition_results_publications' THEN
        format(
          'EXISTS (SELECT 1 FROM public.competition_workflow_states w WHERE w.competition_id = %I.competition_id AND w.phase = %L)',
          tbl, 'published'
        )
      ELSE 'true'
    END;

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_prefix || '_insert', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_prefix || '_update', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_prefix || '_delete', tbl);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.is_staff_user() AND (%s))',
      policy_prefix || '_insert', tbl, phase_clause
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.is_staff_user() AND (%s)) WITH CHECK (public.is_staff_user() AND (%s))',
      policy_prefix || '_update', tbl, phase_clause, phase_clause
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_staff_user() AND (%s))',
      policy_prefix || '_delete', tbl, phase_clause
    );
  END LOOP;
END
$write_policies$;

-- 2. Workflow state changes must be made by active staff. The API still
-- enforces the signed-director gate and lifecycle prerequisites.
DROP POLICY IF EXISTS tkd365_workflow_states_staff_insert
  ON public.competition_workflow_states;
DROP POLICY IF EXISTS tkd365_workflow_states_staff_update
  ON public.competition_workflow_states;
DROP POLICY IF EXISTS tkd365_workflow_states_staff_delete
  ON public.competition_workflow_states;

CREATE POLICY tkd365_workflow_states_staff_insert
  ON public.competition_workflow_states AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user());
CREATE POLICY tkd365_workflow_states_staff_update
  ON public.competition_workflow_states AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());
CREATE POLICY tkd365_workflow_states_staff_delete
  ON public.competition_workflow_states AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.is_staff_user());

-- 3. Category standings can only be published after the official phase.
ALTER TABLE public.competition_standings_publications
  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tkd365_category_publications_staff_select
  ON public.competition_standings_publications;
DROP POLICY IF EXISTS tkd365_category_publications_staff_insert
  ON public.competition_standings_publications;
DROP POLICY IF EXISTS tkd365_category_publications_staff_update
  ON public.competition_standings_publications;
DROP POLICY IF EXISTS tkd365_category_publications_staff_delete
  ON public.competition_standings_publications;

CREATE POLICY tkd365_category_publications_staff_select
  ON public.competition_standings_publications AS RESTRICTIVE
  FOR SELECT TO public
  USING (
    public.is_staff_user()
    OR (
      status = 'published'
      AND EXISTS (
        SELECT 1
        FROM public.competition_workflow_states w
        WHERE w.competition_id = competition_standings_publications.competition_id
          AND w.phase IN ('published', 'archived')
      )
    )
  );
CREATE POLICY tkd365_category_publications_staff_insert
  ON public.competition_standings_publications AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_standings_publications.competition_id
        AND w.phase = 'published'
    )
  );
CREATE POLICY tkd365_category_publications_staff_update
  ON public.competition_standings_publications AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_standings_publications.competition_id
        AND w.phase = 'published'
    )
  )
  WITH CHECK (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_standings_publications.competition_id
        AND w.phase = 'published'
    )
  );
CREATE POLICY tkd365_category_publications_staff_delete
  ON public.competition_standings_publications AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_standings_publications.competition_id
        AND w.phase = 'published'
    )
  );

-- 4. Archive snapshots are private to staff, writable only while the
-- competition is published, and cannot be changed once archived.
ALTER TABLE public.competition_archive_snapshots
  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tkd365_archive_snapshots_staff_select
  ON public.competition_archive_snapshots;
DROP POLICY IF EXISTS tkd365_archive_snapshots_staff_insert
  ON public.competition_archive_snapshots;
DROP POLICY IF EXISTS tkd365_archive_snapshots_staff_update
  ON public.competition_archive_snapshots;
DROP POLICY IF EXISTS tkd365_archive_snapshots_staff_delete
  ON public.competition_archive_snapshots;

CREATE POLICY tkd365_archive_snapshots_staff_select
  ON public.competition_archive_snapshots AS RESTRICTIVE
  FOR SELECT TO public
  USING (public.is_staff_user());
CREATE POLICY tkd365_archive_snapshots_staff_insert
  ON public.competition_archive_snapshots AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_archive_snapshots.competition_id
        AND w.phase = 'published'
    )
  );
CREATE POLICY tkd365_archive_snapshots_staff_update
  ON public.competition_archive_snapshots AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_archive_snapshots.competition_id
        AND w.phase = 'published'
    )
  )
  WITH CHECK (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_archive_snapshots.competition_id
        AND w.phase = 'published'
    )
  );
CREATE POLICY tkd365_archive_snapshots_staff_delete
  ON public.competition_archive_snapshots AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_archive_snapshots.competition_id
        AND w.phase = 'published'
    )
  );

-- 5. Archived competitions cannot have their final results edited afterwards.
DROP POLICY IF EXISTS tkd365_final_results_not_archived_insert
  ON public.competition_final_results;
DROP POLICY IF EXISTS tkd365_final_results_not_archived_update
  ON public.competition_final_results;
DROP POLICY IF EXISTS tkd365_final_results_not_archived_delete
  ON public.competition_final_results;

CREATE POLICY tkd365_final_results_not_archived_insert
  ON public.competition_final_results AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    AND (
      competition_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM public.competition_workflow_states w
        WHERE w.competition_id = competition_final_results.competition_id
          AND w.phase = 'archived'
      )
    )
  );
CREATE POLICY tkd365_final_results_not_archived_update
  ON public.competition_final_results AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    AND NOT EXISTS (
      SELECT 1 FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_final_results.competition_id
        AND w.phase = 'archived'
    )
  )
  WITH CHECK (
    public.is_staff_user()
    AND (
      competition_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM public.competition_workflow_states w
        WHERE w.competition_id = competition_final_results.competition_id
          AND w.phase = 'archived'
      )
    )
  );
CREATE POLICY tkd365_final_results_not_archived_delete
  ON public.competition_final_results AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    AND NOT EXISTS (
      SELECT 1 FROM public.competition_workflow_states w
      WHERE w.competition_id = competition_final_results.competition_id
        AND w.phase = 'archived'
    )
  );

-- 6. Wrap the SECURITY DEFINER ranking functions so direct RPC calls cannot
-- bypass the API's staff and workflow-phase checks.
DO $rename_functions$
BEGIN
  IF to_regprocedure('public.refresh_club_medal_leaderboard_unchecked(uuid)') IS NULL THEN
    ALTER FUNCTION public.refresh_club_medal_leaderboard(uuid)
      RENAME TO refresh_club_medal_leaderboard_unchecked;
  END IF;
  IF to_regprocedure('public.snapshot_federation_ranking_points_unchecked(uuid)') IS NULL THEN
    ALTER FUNCTION public.snapshot_federation_ranking_points(uuid)
      RENAME TO snapshot_federation_ranking_points_unchecked;
  END IF;
  IF to_regprocedure('public.refresh_athlete_federal_rankings_unchecked()') IS NULL THEN
    ALTER FUNCTION public.refresh_athlete_federal_rankings()
      RENAME TO refresh_athlete_federal_rankings_unchecked;
  END IF;
END
$rename_functions$;

REVOKE ALL ON FUNCTION public.refresh_club_medal_leaderboard_unchecked(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.snapshot_federation_ranking_points_unchecked(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_athlete_federal_rankings_unchecked()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refresh_club_medal_leaderboard(p_competition_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Active staff access is required'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.competition_workflow_states
    WHERE competition_id = p_competition_id
      AND phase IN ('results', 'published')
  ) THEN
    RAISE EXCEPTION 'Club rankings can only be refreshed during results or published phases'
      USING ERRCODE = '22023';
  END IF;
  PERFORM public.refresh_club_medal_leaderboard_unchecked(p_competition_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.snapshot_federation_ranking_points(p_competition_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_rows integer;
BEGIN
  IF NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Active staff access is required'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.competition_workflow_states
    WHERE competition_id = p_competition_id
      AND phase = 'published'
  ) THEN
    RAISE EXCEPTION 'Federal ranking snapshots require official publication'
      USING ERRCODE = '22023';
  END IF;
  v_rows := public.snapshot_federation_ranking_points_unchecked(p_competition_id);
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_athlete_federal_rankings()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_rows integer;
BEGIN
  IF NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Active staff access is required'
      USING ERRCODE = '42501';
  END IF;
  v_rows := public.refresh_athlete_federal_rankings_unchecked();
  RETURN v_rows;
END;
$function$;

REVOKE ALL ON FUNCTION public.refresh_club_medal_leaderboard(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.snapshot_federation_ranking_points(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.refresh_athlete_federal_rankings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_club_medal_leaderboard(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.snapshot_federation_ranking_points(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_athlete_federal_rankings() TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
