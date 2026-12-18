-- TKD365 — Fermer les lectures directes des résultats par discipline avant
-- la phase officielle de publication.
--
-- Prérequis : 20261214_restrict_unpublished_results_reads.sql doit déjà avoir
-- créé tkd365_can_read_unpublished_results().
-- Les trois tables ont déjà RLS activé dans la base cible. Les politiques
-- RESTRICTIVE ci-dessous ne modifient pas les droits d'écriture.
--
-- Les vues publiques sont également filtrées : elles appartiennent à postgres
-- et leurs politiques RLS sous-jacentes ne suffisent pas à elles seules.

BEGIN;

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
        AND workflow.phase = 'published'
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
        AND workflow.phase = 'published'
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
        AND workflow.phase = 'published'
    )
  );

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
      AND workflow.phase = 'published'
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
      AND workflow.phase = 'published'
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
      AND workflow.phase = 'published'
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
        AND workflow.phase = 'published'
    );

COMMIT;
NOTIFY pgrst, 'reload schema';
