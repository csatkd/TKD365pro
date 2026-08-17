-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Federation Ranking Points History
-- Adds category difficulty levels and per-athlete ranking points history
-- for cross-competition delta tracking on /kyorugi-final-results
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add category_difficulty column to competition_categories (if not exists)
ALTER TABLE public.competition_categories
  ADD COLUMN IF NOT EXISTS category_difficulty TEXT NOT NULL DEFAULT 'standard'
    CHECK (category_difficulty = ANY (ARRAY['local','standard','regional','national','international']));

-- 2. Create federation_ranking_points_history table
CREATE TABLE IF NOT EXISTS public.federation_ranking_points_history (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_name          TEXT NOT NULL,
  athlete_club          TEXT,
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  competition_name      TEXT NOT NULL,
  competition_date      DATE,
  category_name         TEXT NOT NULL,
  category_difficulty   TEXT NOT NULL DEFAULT 'standard',
  final_rank            INTEGER NOT NULL,
  medal                 TEXT CHECK (medal = ANY (ARRAY['gold','silver','bronze'])),
  base_points           INTEGER NOT NULL DEFAULT 0,
  difficulty_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  computed_points       INTEGER NOT NULL DEFAULT 0,
  cumulative_points     INTEGER NOT NULL DEFAULT 0,
  rank_before           INTEGER,
  rank_after            INTEGER,
  rank_delta            INTEGER NOT NULL DEFAULT 0,
  snapshot_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_frph_athlete_name
  ON public.federation_ranking_points_history (athlete_name);

CREATE INDEX IF NOT EXISTS idx_frph_athlete_id
  ON public.federation_ranking_points_history (athlete_id);

CREATE INDEX IF NOT EXISTS idx_frph_competition_id
  ON public.federation_ranking_points_history (competition_id);

CREATE INDEX IF NOT EXISTS idx_frph_category_name
  ON public.federation_ranking_points_history (category_name);

CREATE INDEX IF NOT EXISTS idx_frph_snapshot_at
  ON public.federation_ranking_points_history (snapshot_at DESC);

-- 4. Function: compute federation ranking points for a result row
--    Points table (base):
--      Rank 1 (Gold)   → 100
--      Rank 2 (Silver) → 70
--      Rank 3 (Bronze) → 50
--      Rank 4          → 35
--      Rank 5-8        → 20
--      Rank 9-16       → 10
--      Rank 17+        → 5
--    Difficulty multiplier:
--      local           → 0.50
--      standard        → 1.00
--      regional        → 1.25
--      national        → 1.50
--      international   → 2.00
CREATE OR REPLACE FUNCTION public.compute_federation_ranking_points(
  p_final_rank INTEGER,
  p_difficulty TEXT DEFAULT 'standard'
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
AS $func$
DECLARE
  v_base_points       INTEGER;
  v_multiplier        NUMERIC(4,2);
BEGIN
  -- Base points by rank
  v_base_points := CASE
    WHEN p_final_rank = 1  THEN 100
    WHEN p_final_rank = 2  THEN 70
    WHEN p_final_rank = 3  THEN 50
    WHEN p_final_rank = 4  THEN 35
    WHEN p_final_rank BETWEEN 5  AND 8  THEN 20
    WHEN p_final_rank BETWEEN 9  AND 16 THEN 10
    ELSE 5
  END;

  -- Difficulty multiplier
  v_multiplier := CASE p_difficulty
    WHEN 'local'          THEN 0.50
    WHEN 'standard'       THEN 1.00
    WHEN 'regional'       THEN 1.25
    WHEN 'national'       THEN 1.50
    WHEN 'international'  THEN 2.00
    ELSE 1.00
  END;

  RETURN ROUND(v_base_points * v_multiplier)::INTEGER;
END;
$func$;

-- 5. Function: upsert ranking points history snapshot for a competition
--    Reads competition_final_results + competition_categories difficulty,
--    computes points, looks up previous cumulative from history, writes new row.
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
  SELECT name, date_start::DATE
    INTO v_comp_name, v_comp_date
    FROM public.competitions
   WHERE id = p_competition_id
   LIMIT 1;

  IF v_comp_name IS NULL THEN
    RAISE NOTICE 'Competition % not found', p_competition_id;
    RETURN 0;
  END IF;

  -- Iterate over all Kyorugi final results for this competition
  FOR v_rec IN
    SELECT
      cfr.id,
      cfr.athlete_id,
      cfr.athlete_name,
      cfr.athlete_club,
      cfr.category_name,
      cfr.final_rank,
      cfr.medal
    FROM public.competition_final_results cfr
    WHERE cfr.competition_id = p_competition_id
      AND cfr.event_type = 'Kyorugi'
  LOOP
    -- Resolve category difficulty (match by name within this competition)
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

    -- Base points (without multiplier)
    v_base_points := CASE
      WHEN v_rec.final_rank = 1  THEN 100
      WHEN v_rec.final_rank = 2  THEN 70
      WHEN v_rec.final_rank = 3  THEN 50
      WHEN v_rec.final_rank = 4  THEN 35
      WHEN v_rec.final_rank BETWEEN 5  AND 8  THEN 20
      WHEN v_rec.final_rank BETWEEN 9  AND 16 THEN 10
      ELSE 5
    END;

    -- Multiplier value
    v_multiplier := CASE v_difficulty
      WHEN 'local'         THEN 0.50
      WHEN 'standard'      THEN 1.00
      WHEN 'regional'      THEN 1.25
      WHEN 'national'      THEN 1.50
      WHEN 'international' THEN 2.00
      ELSE 1.00
    END;

    -- Previous cumulative points for this athlete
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

    -- Approximate new rank: count athletes with more cumulative points + 1
    SELECT COUNT(*) + 1
      INTO v_rank_after
      FROM (
        SELECT DISTINCT ON (athlete_name) athlete_name, cumulative_points
          FROM public.federation_ranking_points_history
         ORDER BY athlete_name, snapshot_at DESC
      ) latest
     WHERE latest.cumulative_points > v_new_cumulative;

    v_rank_delta := COALESCE(v_rank_before, v_rank_after + 1) - v_rank_after;

    -- Insert history row (skip if already snapshotted for this competition+athlete+category)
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

-- 6. Enable RLS
ALTER TABLE public.federation_ranking_points_history ENABLE ROW LEVEL SECURITY;

-- 7. RLS policies
DROP POLICY IF EXISTS "frph_public_read" ON public.federation_ranking_points_history;
CREATE POLICY "frph_public_read"
  ON public.federation_ranking_points_history
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "frph_authenticated_write" ON public.federation_ranking_points_history;
CREATE POLICY "frph_authenticated_write"
  ON public.federation_ranking_points_history
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 8. Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.federation_ranking_points_history;
