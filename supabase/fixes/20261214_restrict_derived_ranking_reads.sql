-- TKD365 — Masquer les classements calculés depuis une compétition non publiée.
--
-- Prérequis : 20261214_restrict_unpublished_results_reads.sql a créé
-- tkd365_can_read_unpublished_results().
-- Ce script ne modifie aucune donnée. Les lignes agrégées restent disponibles
-- au personnel actif; les clients publics les verront après la phase publiée.
-- Le pré-contrôle du 14 décembre 2026 a trouvé 7 lignes prématurées dans
-- club_medal_leaderboard; les politiques les cachent sans les supprimer.

BEGIN;

DROP POLICY IF EXISTS club_medal_require_official_phase_for_read
  ON public.club_medal_leaderboard;
CREATE POLICY club_medal_require_official_phase_for_read
  ON public.club_medal_leaderboard
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = club_medal_leaderboard.competition_id
        AND workflow.phase = 'published'
    )
  );

DROP POLICY IF EXISTS results_publication_log_require_official_phase_for_read
  ON public.competition_results_publications;
CREATE POLICY results_publication_log_require_official_phase_for_read
  ON public.competition_results_publications
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR (
      pub_status = 'published'
      AND EXISTS (
        SELECT 1
        FROM public.competition_workflow_states AS workflow
        WHERE workflow.competition_id = competition_results_publications.competition_id
          AND workflow.phase = 'published'
      )
    )
  );

DROP POLICY IF EXISTS ranking_history_require_official_phase_for_read
  ON public.federation_ranking_points_history;
CREATE POLICY ranking_history_require_official_phase_for_read
  ON public.federation_ranking_points_history
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = federation_ranking_points_history.competition_id
        AND workflow.phase = 'published'
    )
  );

DROP POLICY IF EXISTS post_competition_rankings_require_official_phase_for_read
  ON public.post_competition_rankings;
CREATE POLICY post_competition_rankings_require_official_phase_for_read
  ON public.post_competition_rankings
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = post_competition_rankings.competition_id
        AND workflow.phase = 'published'
    )
  );

DROP POLICY IF EXISTS national_pushes_require_official_phase_for_read
  ON public.national_leaderboard_pushes;
CREATE POLICY national_pushes_require_official_phase_for_read
  ON public.national_leaderboard_pushes
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = national_leaderboard_pushes.competition_id
        AND workflow.phase = 'published'
    )
  );

DROP POLICY IF EXISTS federal_rankings_require_official_phase_for_read
  ON public.athlete_federal_rankings;
CREATE POLICY federal_rankings_require_official_phase_for_read
  ON public.athlete_federal_rankings
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR last_competition_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = athlete_federal_rankings.last_competition_id
        AND workflow.phase = 'published'
    )
  );

CREATE OR REPLACE VIEW public.national_rankings AS
  SELECT
    discipline,
    category,
    season,
    athlete_id,
    athlete_name,
    athlete_club,
    count(DISTINCT competition_id) AS competitions_count,
    sum(ranking_points) AS total_points,
    sum(CASE WHEN medal = 'gold' THEN 1 ELSE 0 END) AS gold_medals,
    sum(CASE WHEN medal = 'silver' THEN 1 ELSE 0 END) AS silver_medals,
    sum(CASE WHEN medal = 'bronze' THEN 1 ELSE 0 END) AS bronze_medals,
    min(final_rank) AS best_rank,
    max(updated_at) AS last_updated
  FROM public.post_competition_rankings AS rankings
  WHERE EXISTS (
    SELECT 1
    FROM public.competition_workflow_states AS workflow
    WHERE workflow.competition_id = rankings.competition_id
      AND workflow.phase = 'published'
  )
  GROUP BY discipline, category, season, athlete_id, athlete_name, athlete_club;

COMMIT;
NOTIFY pgrst, 'reload schema';
