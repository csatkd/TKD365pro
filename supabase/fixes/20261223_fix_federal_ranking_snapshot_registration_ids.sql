-- The final-result tables do not carry athlete_id directly. Resolve the Kyorugi
-- profile through its registration; leave Poomsae/Casse IDs NULL because their
-- current registration schemas have no canonical athlete_id column.

BEGIN;

ALTER TABLE public.federation_ranking_points_history
  ADD COLUMN IF NOT EXISTS discipline text,
  ADD COLUMN IF NOT EXISTS source_result_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS uq_federation_ranking_points_history_source_result
  ON public.federation_ranking_points_history (competition_id, discipline, source_result_id)
  WHERE source_result_id IS NOT NULL;

DO $preflight$
BEGIN
  IF to_regprocedure('public.snapshot_federation_ranking_points_unchecked(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Required function public.snapshot_federation_ranking_points_unchecked(uuid) is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'kyorugi_final_results'
      AND column_name = 'registration_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'kyorugi_registrations'
      AND column_name = 'athlete_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'federation_ranking_points_history'
      AND column_name = 'athlete_id' AND is_nullable = 'YES'
  ) THEN
    RAISE EXCEPTION 'Live schema does not match the expected registration-to-athlete ranking model';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.snapshot_federation_ranking_points_unchecked(p_competition_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_rec               RECORD;
  v_difficulty        TEXT;
  v_base_points       INTEGER;
  v_multiplier        NUMERIC(4,2);
  v_computed_points   INTEGER;
  v_prev_cumulative   INTEGER;
  v_new_cumulative    INTEGER;
  v_rank_before       INTEGER;
  v_rank_after        INTEGER;
  v_rank_delta        INTEGER;
  v_comp_name         TEXT;
  v_comp_date         DATE;
  v_rows_written      INTEGER := 0;
BEGIN
  SELECT name, COALESCE(date_start::DATE, CURRENT_DATE)
    INTO v_comp_name, v_comp_date
    FROM public.competitions
   WHERE id = p_competition_id
   LIMIT 1;

  IF v_comp_name IS NULL THEN
    RAISE NOTICE 'Competition % not found', p_competition_id;
    RETURN 0;
  END IF;

  FOR v_rec IN
    SELECT
      cfr.id AS source_result_id,
      kr.athlete_id,
      cfr.athlete_name,
      cfr.athlete_club,
      cfr.category_name,
      cfr.final_rank,
      cfr.medal,
      'Kyorugi'::TEXT AS discipline
    FROM public.kyorugi_final_results cfr
    LEFT JOIN public.kyorugi_registrations kr
      ON kr.id = cfr.registration_id
    WHERE cfr.competition_id = p_competition_id
      AND cfr.final_rank IS NOT NULL

    UNION ALL

    SELECT
      pfr.id AS source_result_id,
      NULL::UUID AS athlete_id,
      pfr.athlete_name,
      pfr.athlete_club,
      pfr.category_name,
      pfr.final_rank,
      pfr.medal,
      'Poomsae'::TEXT AS discipline
    FROM public.poomsae_final_results pfr
    WHERE pfr.competition_id = p_competition_id
      AND pfr.final_rank IS NOT NULL

    UNION ALL

    SELECT
      cfr2.id AS source_result_id,
      NULL::UUID AS athlete_id,
      cfr2.athlete_name,
      cfr2.athlete_club,
      cfr2.category_name,
      cfr2.final_rank,
      cfr2.medal,
      'Casse'::TEXT AS discipline
    FROM public.casse_final_results cfr2
    WHERE cfr2.competition_id = p_competition_id
      AND cfr2.final_rank IS NOT NULL
  LOOP
    SELECT COALESCE(cc.category_difficulty, 'standard')
      INTO v_difficulty
      FROM public.competition_categories cc
     WHERE cc.competition_id = p_competition_id
       AND cc.name = v_rec.category_name
     LIMIT 1;

    IF v_difficulty IS NULL THEN
      v_difficulty := 'standard';
    END IF;

    v_computed_points := public.compute_federation_ranking_points(v_rec.final_rank, v_difficulty);

    v_base_points := CASE
      WHEN v_rec.final_rank = 1 THEN 100
      WHEN v_rec.final_rank = 2 THEN 70
      WHEN v_rec.final_rank = 3 THEN 50
      WHEN v_rec.final_rank = 4 THEN 35
      WHEN v_rec.final_rank BETWEEN 5 AND 8 THEN 20
      WHEN v_rec.final_rank BETWEEN 9 AND 16 THEN 10
      ELSE 5
    END;

    v_multiplier := CASE v_difficulty
      WHEN 'local' THEN 0.50
      WHEN 'standard' THEN 1.00
      WHEN 'regional' THEN 1.25
      WHEN 'national' THEN 1.50
      WHEN 'international' THEN 2.00
      ELSE 1.00
    END;

    SELECT COALESCE(cumulative_points, 0), COALESCE(rank_after, 9999)
      INTO v_prev_cumulative, v_rank_before
      FROM public.federation_ranking_points_history
     WHERE athlete_name = v_rec.athlete_name
     ORDER BY snapshot_at DESC
     LIMIT 1;

    IF v_prev_cumulative IS NULL THEN
      v_prev_cumulative := 0;
      v_rank_before := NULL;
    END IF;

    v_new_cumulative := v_prev_cumulative + v_computed_points;

    SELECT COUNT(*) + 1
      INTO v_rank_after
      FROM (
        SELECT DISTINCT ON (athlete_name) athlete_name, cumulative_points
          FROM public.federation_ranking_points_history
         ORDER BY athlete_name, snapshot_at DESC
      ) latest
     WHERE latest.cumulative_points > v_new_cumulative;

    v_rank_delta := COALESCE(v_rank_before, v_rank_after + 1) - v_rank_after;

    INSERT INTO public.federation_ranking_points_history (
      source_result_id, discipline, athlete_id, athlete_name, athlete_club,
      competition_id, competition_name, competition_date,
      category_name, category_difficulty,
      final_rank, medal,
      base_points, difficulty_multiplier, computed_points, cumulative_points,
      rank_before, rank_after, rank_delta,
      snapshot_at
    ) VALUES (
      v_rec.source_result_id, v_rec.discipline, v_rec.athlete_id,
      v_rec.athlete_name, v_rec.athlete_club,
      p_competition_id, v_comp_name, v_comp_date,
      v_rec.category_name, v_difficulty,
      v_rec.final_rank, v_rec.medal,
      v_base_points, v_multiplier, v_computed_points, v_new_cumulative,
      v_rank_before, v_rank_after, v_rank_delta,
      now()
    )
    ON CONFLICT DO NOTHING;

    v_rows_written := v_rows_written + 1;
  END LOOP;

  RETURN v_rows_written;
END;
$function$;

COMMIT;

NOTIFY pgrst, 'reload schema';
