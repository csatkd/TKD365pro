-- TKD365 — Autoriser la phase 'archived' dans le workflow des compétitions
-- et conserver la lecture publique des résultats déjà officiellement publiés
-- une fois la compétition archivée.
--
-- Prérequis :
--   - 20261214_restrict_unpublished_results_reads.sql
--   - 20261214_restrict_discipline_result_reads.sql
--   - 20261214_restrict_derived_ranking_reads.sql
--
-- Les déclencheurs d'écriture (20261214_block_premature_category_publication.sql)
-- restent volontairement limités à phase = 'published' afin qu'une compétition
-- archivée demeure verrouillée en écriture.

BEGIN;

-- 1. Autoriser la valeur 'archived' dans competition_workflow_states.phase
ALTER TABLE public.competition_workflow_states
  DROP CONSTRAINT IF EXISTS competition_workflow_states_phase_check;

ALTER TABLE public.competition_workflow_states
  ADD CONSTRAINT competition_workflow_states_phase_check
  CHECK (
    phase = ANY (
      ARRAY[
        'draft'::text,
        'open'::text,
        'closed'::text,
        'draws'::text,
        'tatami'::text,
        'scoring'::text,
        'results'::text,
        'published'::text,
        'archived'::text
      ]
    )
  );

-- 2. Maintenir la lecture publique des résultats officiels après archivage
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
          AND workflow.phase IN ('published', 'archived')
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
          AND workflow.phase IN ('published', 'archived')
      )
    )
  );

DROP POLICY IF EXISTS kyorugi_require_official_phase_for_read
  ON public.kyorugi_final_results;
CREATE POLICY kyorugi_require_official_phase_for_read
  ON public.kyorugi_final_results
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = kyorugi_final_results.competition_id
        AND workflow.phase IN ('published', 'archived')
    )
  );

DROP POLICY IF EXISTS poomsae_require_official_phase_for_read
  ON public.poomsae_final_results;
CREATE POLICY poomsae_require_official_phase_for_read
  ON public.poomsae_final_results
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = poomsae_final_results.competition_id
        AND workflow.phase IN ('published', 'archived')
    )
  );

DROP POLICY IF EXISTS casse_require_official_phase_for_read
  ON public.casse_final_results;
CREATE POLICY casse_require_official_phase_for_read
  ON public.casse_final_results
  AS RESTRICTIVE
  FOR SELECT
  TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = casse_final_results.competition_id
        AND workflow.phase IN ('published', 'archived')
    )
  );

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
        AND workflow.phase IN ('published', 'archived')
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
          AND workflow.phase IN ('published', 'archived')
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
        AND workflow.phase IN ('published', 'archived')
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
        AND workflow.phase IN ('published', 'archived')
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
        AND workflow.phase IN ('published', 'archived')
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
        AND workflow.phase IN ('published', 'archived')
    )
  );

-- 3. Mettre à jour les vues publiques pour conserver la visibilité en phase archivée
CREATE OR REPLACE VIEW public.official_final_standings AS
  SELECT
    kfr.competition_id,
    c.name AS competition_name,
    c.date_start AS competition_date,
    c.city AS competition_city,
    'Kyorugi'::text AS discipline,
    kfr.category_name,
    NULL::text AS weight_category,
    NULL::text AS belt_grade,
    kfr.athlete_name,
    kfr.athlete_club AS club_name,
    kfr.final_rank,
    kfr.medal,
    kfr.total_score,
    kfr.ranking_points_awarded,
    kfr.notes,
    kfr.created_at
  FROM public.kyorugi_final_results AS kfr
  JOIN public.competitions AS c ON c.id = kfr.competition_id
  WHERE EXISTS (
    SELECT 1
    FROM public.competition_workflow_states AS workflow
    WHERE workflow.competition_id = kfr.competition_id
      AND workflow.phase IN ('published', 'archived')
  )
UNION ALL
  SELECT
    pfr.competition_id,
    c.name AS competition_name,
    c.date_start AS competition_date,
    c.city AS competition_city,
    'Poomsae'::text AS discipline,
    pfr.category_name,
    NULL::text AS weight_category,
    pfr.belt_grade,
    pfr.athlete_name,
    pfr.athlete_club AS club_name,
    pfr.final_rank,
    pfr.medal,
    pfr.total_score,
    pfr.ranking_points_awarded,
    pfr.notes,
    pfr.created_at
  FROM public.poomsae_final_results AS pfr
  JOIN public.competitions AS c ON c.id = pfr.competition_id
  WHERE EXISTS (
    SELECT 1
    FROM public.competition_workflow_states AS workflow
    WHERE workflow.competition_id = pfr.competition_id
      AND workflow.phase IN ('published', 'archived')
  )
UNION ALL
  SELECT
    cfr.competition_id,
    c.name AS competition_name,
    c.date_start AS competition_date,
    c.city AS competition_city,
    'Cassé'::text AS discipline,
    cfr.category_name,
    cfr.weight_category,
    NULL::text AS belt_grade,
    cfr.athlete_name,
    cfr.athlete_club AS club_name,
    cfr.final_rank,
    cfr.medal,
    cfr.total_score,
    cfr.ranking_points_awarded,
    cfr.notes,
    cfr.created_at
  FROM public.casse_final_results AS cfr
  JOIN public.competitions AS c ON c.id = cfr.competition_id
  WHERE EXISTS (
    SELECT 1
    FROM public.competition_workflow_states AS workflow
    WHERE workflow.competition_id = cfr.competition_id
      AND workflow.phase IN ('published', 'archived')
  );

CREATE OR REPLACE VIEW public.public_athlete_competition_results
  WITH (security_barrier = true)
AS
  SELECT
    e.id,
    e.athlete_id,
    e.competition_id,
    e.competition_name,
    e.competition_type,
    e.competition_date,
    e.location,
    e.category,
    e.result,
    e.rank_position,
    e.weight_category,
    e.category_name,
    e.discipline,
    e.belt_category
  FROM public.athlete_competition_entries AS e
  JOIN public.athletes AS a ON a.id = e.athlete_id
  WHERE a.is_public = true
    AND a.status = 'actif'
    AND EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS workflow
      WHERE workflow.competition_id = e.competition_id
        AND workflow.phase IN ('published', 'archived')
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
      AND workflow.phase IN ('published', 'archived')
  )
  GROUP BY discipline, category, season, athlete_id, athlete_name, athlete_club;

COMMIT;
NOTIFY pgrst, 'reload schema';
