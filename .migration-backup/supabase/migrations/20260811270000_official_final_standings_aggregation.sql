-- Official Final Standings Aggregation
-- Aggregates live judge scores from Kyorugi, Poomsae, and Cassé into unified standings

-- ─── Unified standings view across all disciplines ───────────────────────────
CREATE OR REPLACE VIEW public.official_final_standings AS
  -- Kyorugi standings
  SELECT
    kfr.competition_id,
    c.name AS competition_name,
    c.date_start AS competition_date,
    c.city AS competition_city,
    'Kyorugi' AS discipline,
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
  FROM public.kyorugi_final_results kfr
  JOIN public.competitions c ON c.id = kfr.competition_id

  UNION ALL

  -- Poomsae standings
  SELECT
    pfr.competition_id,
    c.name AS competition_name,
    c.date_start AS competition_date,
    c.city AS competition_city,
    'Poomsae' AS discipline,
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
  FROM public.poomsae_final_results pfr
  JOIN public.competitions c ON c.id = pfr.competition_id

  UNION ALL

  -- Cassé standings
  SELECT
    cfr.competition_id,
    c.name AS competition_name,
    c.date_start AS competition_date,
    c.city AS competition_city,
    'Cassé' AS discipline,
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
  FROM public.casse_final_results cfr
  JOIN public.competitions c ON c.id = cfr.competition_id;

-- Grant read access
GRANT SELECT ON public.official_final_standings TO authenticated, anon;
