-- ─── Club Medal Leaderboard — Real-time ──────────────────────────────────────
-- Dedicated table for real-time club medal counts during competitions
-- Aggregated from competition_final_results and event_leaderboards

-- ─── Table ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.club_medal_leaderboard (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_name         text NOT NULL,
  club_id           uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  gold_medals       integer NOT NULL DEFAULT 0,
  silver_medals     integer NOT NULL DEFAULT 0,
  bronze_medals     integer NOT NULL DEFAULT 0,
  total_medals      integer NOT NULL DEFAULT 0,
  total_points      integer NOT NULL DEFAULT 0,
  athletes_count    integer NOT NULL DEFAULT 0,
  rank_position     integer NOT NULL DEFAULT 1,
  last_updated_at   timestamptz NOT NULL DEFAULT now(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id, club_name)
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_club_medal_lb_competition
  ON public.club_medal_leaderboard (competition_id);

CREATE INDEX IF NOT EXISTS idx_club_medal_lb_rank
  ON public.club_medal_leaderboard (competition_id, rank_position);

-- ─── RLS ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.club_medal_leaderboard ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_medal_lb_public_read" ON public.club_medal_leaderboard;
CREATE POLICY "club_medal_lb_public_read"
  ON public.club_medal_leaderboard
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "club_medal_lb_auth_write" ON public.club_medal_leaderboard;
CREATE POLICY "club_medal_lb_auth_write"
  ON public.club_medal_leaderboard
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── Function: Refresh club medal leaderboard for a competition ───────────────
CREATE OR REPLACE FUNCTION public.refresh_club_medal_leaderboard(p_competition_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Delete existing rows for this competition
  DELETE FROM public.club_medal_leaderboard
  WHERE competition_id = p_competition_id;

  -- Re-insert aggregated data from competition_final_results
  INSERT INTO public.club_medal_leaderboard
    (competition_id, club_name, gold_medals, silver_medals, bronze_medals,
     total_medals, total_points, athletes_count, rank_position, last_updated_at)
  SELECT
    p_competition_id,
    COALESCE(cfr.athlete_club, 'Club Inconnu') AS club_name,
    COUNT(*) FILTER (WHERE cfr.medal = 'gold')   AS gold_medals,
    COUNT(*) FILTER (WHERE cfr.medal = 'silver') AS silver_medals,
    COUNT(*) FILTER (WHERE cfr.medal = 'bronze') AS bronze_medals,
    COUNT(*) FILTER (WHERE cfr.medal IS NOT NULL) AS total_medals,
    SUM(COALESCE(cfr.ranking_points_awarded, 0)) AS total_points,
    COUNT(DISTINCT cfr.athlete_id)               AS athletes_count,
    ROW_NUMBER() OVER (
      ORDER BY
        COUNT(*) FILTER (WHERE cfr.medal = 'gold')   DESC,
        COUNT(*) FILTER (WHERE cfr.medal = 'silver') DESC,
        COUNT(*) FILTER (WHERE cfr.medal = 'bronze') DESC
    ) AS rank_position,
    now()
  FROM public.competition_final_results cfr
  WHERE cfr.competition_id = p_competition_id
    AND cfr.medal IS NOT NULL
    AND cfr.athlete_club IS NOT NULL
  GROUP BY cfr.athlete_club
  ON CONFLICT (competition_id, club_name)
  DO UPDATE SET
    gold_medals     = EXCLUDED.gold_medals,
    silver_medals   = EXCLUDED.silver_medals,
    bronze_medals   = EXCLUDED.bronze_medals,
    total_medals    = EXCLUDED.total_medals,
    total_points    = EXCLUDED.total_points,
    athletes_count  = EXCLUDED.athletes_count,
    rank_position   = EXCLUDED.rank_position,
    last_updated_at = now();
END;
$$;

-- ─── Trigger: Auto-refresh leaderboard when competition_final_results changes ──
CREATE OR REPLACE FUNCTION public.trg_refresh_club_medal_lb_on_result()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_competition_id uuid;
BEGIN
  -- Determine competition_id from the affected row
  IF TG_OP = 'DELETE' THEN
    v_competition_id := OLD.competition_id;
  ELSE
    v_competition_id := NEW.competition_id;
  END IF;

  IF v_competition_id IS NOT NULL THEN
    PERFORM public.refresh_club_medal_leaderboard(v_competition_id);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_club_medal_lb_on_result ON public.competition_final_results;
CREATE TRIGGER trg_club_medal_lb_on_result
  AFTER INSERT OR UPDATE OR DELETE ON public.competition_final_results
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_refresh_club_medal_lb_on_result();

-- ─── Seed: Initialize leaderboard for existing competitions ───────────────────
DO $$
DECLARE
  v_comp_id uuid;
BEGIN
  FOR v_comp_id IN
    SELECT DISTINCT competition_id
    FROM public.competition_final_results
    WHERE medal IS NOT NULL
  LOOP
    PERFORM public.refresh_club_medal_leaderboard(v_comp_id);
  END LOOP;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Seed refresh failed: %', SQLERRM;
END $$;
