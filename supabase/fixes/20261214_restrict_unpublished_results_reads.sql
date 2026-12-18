-- TKD365 — Masquer aux clients directs Supabase les résultats non officiels.
--
-- À exécuter manuellement dans le projet Supabase. Ce correctif limite les
-- lectures; il ne modifie aucune donnée et ne change pas les droits d'écriture.
-- Les politiques RESTRICTIVE s'ajoutent aux politiques permissives existantes
-- et empêchent leurs clauses trop larges d'exposer les lignes non publiées.

BEGIN;

CREATE OR REPLACE FUNCTION public.tkd365_can_read_unpublished_results()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.is_active IS TRUE
      AND (
        profile.role::text IN ('federation', 'ligue', 'arbitre', 'maitre')
        OR COALESCE(profile.is_admin, false)
        OR COALESCE(profile.is_super_admin, false)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.tkd365_can_read_unpublished_results()
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tkd365_can_read_unpublished_results()
  TO anon, authenticated;

DROP POLICY IF EXISTS cfr_require_official_publication_for_read
  ON public.competition_final_results;
CREATE POLICY cfr_require_official_publication_for_read
  ON public.competition_final_results
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR (
      publish_status = 'published'
      AND competition_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.competition_workflow_states AS workflow
        WHERE workflow.competition_id = competition_final_results.competition_id
          AND workflow.phase = 'published'
      )
    )
  );

DROP POLICY IF EXISTS leaderboard_require_official_publication_for_read
  ON public.leaderboard_publish_log;
CREATE POLICY leaderboard_require_official_publication_for_read
  ON public.leaderboard_publish_log
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR (
      publish_status = 'published'
      AND EXISTS (
        SELECT 1
        FROM public.competition_workflow_states AS workflow
        WHERE workflow.competition_id = leaderboard_publish_log.competition_id
          AND workflow.phase = 'published'
      )
    )
  );

COMMIT;
NOTIFY pgrst, 'reload schema';
