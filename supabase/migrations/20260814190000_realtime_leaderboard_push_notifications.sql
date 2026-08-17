-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Realtime Federation Leaderboard + Push Notifications on Publish
-- Timestamp: 20260814190000
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add columns to athlete_federal_rankings for realtime tracking
ALTER TABLE public.athlete_federal_rankings
  ADD COLUMN IF NOT EXISTS previous_rank INTEGER,
  ADD COLUMN IF NOT EXISTS rank_delta INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS points_earned_last INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- 2. Add columns to leaderboard_publish_log for richer tracking
ALTER TABLE public.leaderboard_publish_log
  ADD COLUMN IF NOT EXISTS athletes_notified INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS leaderboard_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notification_status TEXT DEFAULT 'pending';

-- 3. Indexes for realtime queries
CREATE INDEX IF NOT EXISTS idx_athlete_federal_rankings_competition
  ON public.athlete_federal_rankings(last_competition_id);

CREATE INDEX IF NOT EXISTS idx_athlete_federal_rankings_updated
  ON public.athlete_federal_rankings(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_leaderboard_publish_log_competition
  ON public.leaderboard_publish_log(competition_id);

CREATE INDEX IF NOT EXISTS idx_leaderboard_publish_log_created
  ON public.leaderboard_publish_log(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_type
  ON public.notifications(type, created_at DESC);

-- 4. Function: compute and upsert federal rankings from competition_final_results
CREATE OR REPLACE FUNCTION public.compute_federal_rankings_on_publish(p_competition_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count INTEGER := 0;
  v_rec RECORD;
  v_existing_rank INTEGER;
  v_existing_points INTEGER;
  v_new_points INTEGER;
  v_medal_points INTEGER;
BEGIN
  -- Loop over all final results for this competition
  FOR v_rec IN
    SELECT
      cfr.athlete_name,
      cfr.athlete_club,
      cfr.event_type,
      cfr.category_name,
      cfr.final_rank,
      cfr.medal,
      cfr.total_score
    FROM public.competition_final_results cfr
    WHERE cfr.competition_id = p_competition_id
      AND cfr.final_rank IS NOT NULL
  LOOP
    -- Compute points: gold=5, silver=3, bronze=2, 4th=1
    v_medal_points := CASE
      WHEN v_rec.medal = 'gold'   THEN 5
      WHEN v_rec.medal = 'silver' THEN 3
      WHEN v_rec.medal = 'bronze' THEN 2
      WHEN v_rec.final_rank = 4   THEN 1
      ELSE 0
    END;

    -- Try to find existing ranking for this athlete+type+category
    SELECT rank_position, total_points
    INTO v_existing_rank, v_existing_points
    FROM public.athlete_federal_rankings
    WHERE athlete_name = v_rec.athlete_name
      AND competition_type = v_rec.event_type
      AND category_name = v_rec.category_name
    LIMIT 1;

    v_new_points := COALESCE(v_existing_points, 0) + v_medal_points;

    IF v_existing_rank IS NOT NULL THEN
      -- Update existing ranking
      UPDATE public.athlete_federal_rankings
      SET
        previous_rank         = rank_position,
        rank_position         = v_rec.final_rank,
        rank_delta            = rank_position - v_rec.final_rank,
        total_points          = v_new_points,
        points_earned_last    = v_medal_points,
        last_competition_id   = p_competition_id,
        last_published_at     = now(),
        updated_at            = now()
      WHERE athlete_name = v_rec.athlete_name
        AND competition_type = v_rec.event_type
        AND category_name = v_rec.category_name;
    ELSE
      -- Insert new ranking row
      INSERT INTO public.athlete_federal_rankings (
        id, athlete_name, club_name, competition_type, category_name,
        rank_position, previous_rank, rank_delta, total_points,
        points_earned_last, last_competition_id, last_published_at, updated_at
      ) VALUES (
        gen_random_uuid(),
        v_rec.athlete_name,
        v_rec.athlete_club,
        v_rec.event_type,
        v_rec.category_name,
        v_rec.final_rank,
        NULL,
        0,
        v_new_points,
        v_medal_points,
        p_competition_id,
        now(),
        now()
      )
      ON CONFLICT DO NOTHING;
    END IF;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 5. Function: insert per-athlete push notifications on publish
CREATE OR REPLACE FUNCTION public.notify_athletes_on_publish(
  p_competition_id UUID,
  p_competition_name TEXT,
  p_published_by_name TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count INTEGER := 0;
  v_rec RECORD;
  v_points INTEGER;
  v_rank_delta INTEGER;
  v_msg TEXT;
BEGIN
  FOR v_rec IN
    SELECT DISTINCT
      cfr.athlete_name,
      cfr.athlete_club,
      cfr.category_name,
      cfr.event_type,
      cfr.final_rank,
      cfr.medal,
      afr.total_points,
      afr.rank_delta,
      afr.points_earned_last,
      up.id AS user_id
    FROM public.competition_final_results cfr
    LEFT JOIN public.athlete_federal_rankings afr
      ON afr.athlete_name = cfr.athlete_name
      AND afr.competition_type = cfr.event_type
      AND afr.category_name = cfr.category_name
    LEFT JOIN public.user_profiles up
      ON up.full_name = cfr.athlete_name
    WHERE cfr.competition_id = p_competition_id
      AND cfr.final_rank IS NOT NULL
  LOOP
    v_points := COALESCE(v_rec.points_earned_last, 0);
    v_rank_delta := COALESCE(v_rec.rank_delta, 0);

    -- Build notification message
    v_msg := format(
      'Les résultats officiels de "%s" ont été publiés. Votre rang : #%s en %s (%s). Points gagnés : +%s pts.',
      p_competition_name,
      v_rec.final_rank,
      v_rec.category_name,
      v_rec.event_type,
      v_points
    );

    IF v_rec.medal IS NOT NULL THEN
      v_msg := format(
        '%s 🏅 Médaille : %s',
        v_msg,
        CASE v_rec.medal WHEN 'gold' THEN '🥇 Or' WHEN 'silver' THEN '🥈 Argent' ELSE '🥉 Bronze' END
      );
    END IF;

    -- Insert notification (linked to user if profile found, else broadcast)
    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      message,
      metadata,
      is_read,
      created_at
    ) VALUES (
      v_rec.user_id,
      'leaderboard_rank_update',
      'Nouveau classement fédéral disponible',
      v_msg,
      jsonb_build_object(
        'competition_id',   p_competition_id,
        'competition_name', p_competition_name,
        'category_name',    v_rec.category_name,
        'event_type',       v_rec.event_type,
        'final_rank',       v_rec.final_rank,
        'medal',            v_rec.medal,
        'points_earned',    v_points,
        'rank_delta',       v_rank_delta,
        'total_points',     COALESCE(v_rec.total_points, v_points)
      ),
      false,
      now()
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 6. Enable RLS on athlete_federal_rankings (open read for realtime leaderboard)
ALTER TABLE public.athlete_federal_rankings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_athlete_federal_rankings" ON public.athlete_federal_rankings;
CREATE POLICY "public_read_athlete_federal_rankings"
  ON public.athlete_federal_rankings
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "staff_manage_athlete_federal_rankings" ON public.athlete_federal_rankings;
CREATE POLICY "staff_manage_athlete_federal_rankings"
  ON public.athlete_federal_rankings
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 7. Enable RLS on leaderboard_publish_log (open read)
ALTER TABLE public.leaderboard_publish_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_leaderboard_publish_log" ON public.leaderboard_publish_log;
CREATE POLICY "public_read_leaderboard_publish_log"
  ON public.leaderboard_publish_log
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "staff_manage_leaderboard_publish_log" ON public.leaderboard_publish_log;
CREATE POLICY "staff_manage_leaderboard_publish_log"
  ON public.leaderboard_publish_log
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
