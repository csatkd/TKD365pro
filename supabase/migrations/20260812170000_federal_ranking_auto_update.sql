-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Federal Ranking Auto-Update on Competition Publication
-- Extends snapshot_federation_ranking_points to cover Poomsae + Cassé,
-- adds athlete_federal_rankings aggregate table, and a snapshot guard column.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add federal_ranking_snapshotted column to competition_workflow_states
--    to prevent duplicate snapshots when re-publishing
ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS federal_ranking_snapshotted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS federal_ranking_snapshotted_at TIMESTAMPTZ;

-- 2. Create athlete_federal_rankings aggregate table
--    Stores the latest cumulative federal ranking per athlete (all disciplines)
CREATE TABLE IF NOT EXISTS public.athlete_federal_rankings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id          UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_name        TEXT NOT NULL,
  athlete_club        TEXT,
  total_points        INTEGER NOT NULL DEFAULT 0,
  kyorugi_points      INTEGER NOT NULL DEFAULT 0,
  poomsae_points      INTEGER NOT NULL DEFAULT 0,
  casse_points        INTEGER NOT NULL DEFAULT 0,
  gold_medals         INTEGER NOT NULL DEFAULT 0,
  silver_medals       INTEGER NOT NULL DEFAULT 0,
  bronze_medals       INTEGER NOT NULL DEFAULT 0,
  competitions_count  INTEGER NOT NULL DEFAULT 0,
  rank_position       INTEGER,
  rank_delta          INTEGER NOT NULL DEFAULT 0,
  last_competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  last_updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_athlete_federal_rankings_name UNIQUE (athlete_name)
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_afr_athlete_id
  ON public.athlete_federal_rankings (athlete_id);

CREATE INDEX IF NOT EXISTS idx_afr_total_points
  ON public.athlete_federal_rankings (total_points DESC);

CREATE INDEX IF NOT EXISTS idx_afr_rank_position
  ON public.athlete_federal_rankings (rank_position ASC NULLS LAST);

-- 4. Enable RLS
ALTER TABLE public.athlete_federal_rankings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "afr_public_read" ON public.athlete_federal_rankings;
CREATE POLICY "afr_public_read"
  ON public.athlete_federal_rankings
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "afr_authenticated_write" ON public.athlete_federal_rankings;
CREATE POLICY "afr_authenticated_write"
  ON public.athlete_federal_rankings
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 5. Replace snapshot_federation_ranking_points to handle all 3 disciplines
CREATE OR REPLACE FUNCTION public.snapshot_federation_ranking_points(
  p_competition_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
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
  -- Get competition metadata
  SELECT name, COALESCE(date_start::DATE, CURRENT_DATE)
    INTO v_comp_name, v_comp_date
    FROM public.competitions
   WHERE id = p_competition_id
   LIMIT 1;

  IF v_comp_name IS NULL THEN
    RAISE NOTICE 'Competition % not found', p_competition_id;
    RETURN 0;
  END IF;

  -- ── Process all 3 disciplines ──────────────────────────────────────────────
  -- We iterate over a UNION of kyorugi_final_results, poomsae_final_results,
  -- and casse_final_results for this competition.

  FOR v_rec IN
    SELECT
      cfr.athlete_id,
      cfr.athlete_name,
      cfr.athlete_club,
      cfr.category_name,
      cfr.final_rank,
      cfr.medal,
      'Kyorugi' AS discipline
    FROM public.kyorugi_final_results cfr
    WHERE cfr.competition_id = p_competition_id
      AND cfr.final_rank IS NOT NULL

    UNION ALL

    SELECT
      pfr.athlete_id,
      pfr.athlete_name,
      pfr.athlete_club,
      pfr.category_name,
      pfr.final_rank,
      pfr.medal,
      'Poomsae' AS discipline
    FROM public.poomsae_final_results pfr
    WHERE pfr.competition_id = p_competition_id
      AND pfr.final_rank IS NOT NULL

    UNION ALL

    SELECT
      cfr2.athlete_id,
      cfr2.athlete_name,
      cfr2.athlete_club,
      cfr2.category_name,
      cfr2.final_rank,
      cfr2.medal,
      'Casse' AS discipline
    FROM public.casse_final_results cfr2
    WHERE cfr2.competition_id = p_competition_id
      AND cfr2.final_rank IS NOT NULL
  LOOP
    -- Resolve category difficulty
    SELECT COALESCE(cc.category_difficulty, 'standard')
      INTO v_difficulty
      FROM public.competition_categories cc
     WHERE cc.competition_id = p_competition_id
       AND cc.name = v_rec.category_name
     LIMIT 1;

    IF v_difficulty IS NULL THEN
      v_difficulty := 'standard';
    END IF;

    -- Compute points
    v_computed_points := public.compute_federation_ranking_points(v_rec.final_rank, v_difficulty);

    -- Base points
    v_base_points := CASE
      WHEN v_rec.final_rank = 1  THEN 100
      WHEN v_rec.final_rank = 2  THEN 70
      WHEN v_rec.final_rank = 3  THEN 50
      WHEN v_rec.final_rank = 4  THEN 35
      WHEN v_rec.final_rank BETWEEN 5  AND 8  THEN 20
      WHEN v_rec.final_rank BETWEEN 9  AND 16 THEN 10
      ELSE 5
    END;

    -- Multiplier
    v_multiplier := CASE v_difficulty
      WHEN 'local'         THEN 0.50
      WHEN 'standard'      THEN 1.00
      WHEN 'regional'      THEN 1.25
      WHEN 'national'      THEN 1.50
      WHEN 'international' THEN 2.00
      ELSE 1.00
    END;

    -- Previous cumulative
    SELECT COALESCE(cumulative_points, 0), COALESCE(rank_after, 9999)
      INTO v_prev_cumulative, v_rank_before
      FROM public.federation_ranking_points_history
     WHERE athlete_name = v_rec.athlete_name
     ORDER BY snapshot_at DESC
     LIMIT 1;

    IF v_prev_cumulative IS NULL THEN
      v_prev_cumulative := 0;
      v_rank_before     := NULL;
    END IF;

    v_new_cumulative := v_prev_cumulative + v_computed_points;

    -- Approximate new rank
    SELECT COUNT(*) + 1
      INTO v_rank_after
      FROM (
        SELECT DISTINCT ON (athlete_name) athlete_name, cumulative_points
          FROM public.federation_ranking_points_history
         ORDER BY athlete_name, snapshot_at DESC
      ) latest
     WHERE latest.cumulative_points > v_new_cumulative;

    v_rank_delta := COALESCE(v_rank_before, v_rank_after + 1) - v_rank_after;

    -- Insert history row (skip if already snapshotted for this competition+athlete+category+discipline)
    INSERT INTO public.federation_ranking_points_history (
      athlete_id, athlete_name, athlete_club,
      competition_id, competition_name, competition_date,
      category_name, category_difficulty,
      final_rank, medal,
      base_points, difficulty_multiplier, computed_points, cumulative_points,
      rank_before, rank_after, rank_delta,
      snapshot_at
    ) VALUES (
      v_rec.athlete_id, v_rec.athlete_name, v_rec.athlete_club,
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
$func$;

-- 6. Function: refresh_athlete_federal_rankings
--    Rebuilds athlete_federal_rankings from federation_ranking_points_history
CREATE OR REPLACE FUNCTION public.refresh_athlete_federal_rankings()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_rows_updated INTEGER := 0;
BEGIN
  -- Truncate and rebuild from history
  DELETE FROM public.athlete_federal_rankings;

  INSERT INTO public.athlete_federal_rankings (
    athlete_id,
    athlete_name,
    athlete_club,
    total_points,
    kyorugi_points,
    poomsae_points,
    casse_points,
    gold_medals,
    silver_medals,
    bronze_medals,
    competitions_count,
    last_competition_id,
    last_updated_at
  )
  SELECT
    MAX(h.athlete_id)                                                AS athlete_id,
    h.athlete_name,
    MAX(h.athlete_club)                                              AS athlete_club,
    SUM(h.computed_points)                                           AS total_points,
    COALESCE(SUM(h.computed_points) FILTER (
      WHERE EXISTS (
        SELECT 1 FROM public.kyorugi_final_results kfr
         WHERE kfr.competition_id = h.competition_id
           AND kfr.athlete_name   = h.athlete_name
           AND kfr.category_name  = h.category_name
      )
    ), 0)                                                            AS kyorugi_points,
    COALESCE(SUM(h.computed_points) FILTER (
      WHERE EXISTS (
        SELECT 1 FROM public.poomsae_final_results pfr
         WHERE pfr.competition_id = h.competition_id
           AND pfr.athlete_name   = h.athlete_name
           AND pfr.category_name  = h.category_name
      )
    ), 0)                                                            AS poomsae_points,
    COALESCE(SUM(h.computed_points) FILTER (
      WHERE EXISTS (
        SELECT 1 FROM public.casse_final_results cfr
         WHERE cfr.competition_id = h.competition_id
           AND cfr.athlete_name   = h.athlete_name
           AND cfr.category_name  = h.category_name
      )
    ), 0)                                                            AS casse_points,
    COUNT(*) FILTER (WHERE h.medal = 'gold')                         AS gold_medals,
    COUNT(*) FILTER (WHERE h.medal = 'silver')                       AS silver_medals,
    COUNT(*) FILTER (WHERE h.medal = 'bronze')                       AS bronze_medals,
    COUNT(DISTINCT h.competition_id)                                 AS competitions_count,
    (
      SELECT h2.competition_id
        FROM public.federation_ranking_points_history h2
       WHERE h2.athlete_name = h.athlete_name
       ORDER BY h2.snapshot_at DESC
       LIMIT 1
    )                                                                AS last_competition_id,
    now()                                                            AS last_updated_at
  FROM public.federation_ranking_points_history h
  GROUP BY h.athlete_name
  ON CONFLICT (athlete_name) DO UPDATE
    SET athlete_id          = EXCLUDED.athlete_id,
        athlete_club        = EXCLUDED.athlete_club,
        total_points        = EXCLUDED.total_points,
        kyorugi_points      = EXCLUDED.kyorugi_points,
        poomsae_points      = EXCLUDED.poomsae_points,
        casse_points        = EXCLUDED.casse_points,
        gold_medals         = EXCLUDED.gold_medals,
        silver_medals       = EXCLUDED.silver_medals,
        bronze_medals       = EXCLUDED.bronze_medals,
        competitions_count  = EXCLUDED.competitions_count,
        last_competition_id = EXCLUDED.last_competition_id,
        last_updated_at     = now();

  -- Assign rank positions ordered by total_points DESC
  WITH ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (ORDER BY total_points DESC, gold_medals DESC, silver_medals DESC) AS rn
      FROM public.athlete_federal_rankings
  )
  UPDATE public.athlete_federal_rankings afr
     SET rank_position = ranked.rn
    FROM ranked
   WHERE afr.id = ranked.id;

  GET DIAGNOSTICS v_rows_updated = ROW_COUNT;
  RETURN v_rows_updated;
END;
$func$;

-- 7. Enable realtime for new table
ALTER PUBLICATION supabase_realtime ADD TABLE public.athlete_federal_rankings;
