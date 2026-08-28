-- Coach Dedicated Interface: Tatami assignments, performance metrics & indexes
-- Timestamp: 20260828220000

-- ─── Extend athlete_tatami_assignments if needed ──────────────────────────────
-- Note: discipline, time_slot_start (match_time), category_name, assignment_status already exist
-- Only add columns that are truly missing

ALTER TABLE public.athlete_tatami_assignments
  ADD COLUMN IF NOT EXISTS match_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'planifié';

-- ─── Extend athlete_performance_metrics if needed ─────────────────────────────

ALTER TABLE public.athlete_performance_metrics
  ADD COLUMN IF NOT EXISTS wins INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS losses INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_matches INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS win_rate NUMERIC(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discipline TEXT,
  ADD COLUMN IF NOT EXISTS trend TEXT DEFAULT 'stable';

-- ─── Performance Indexes ──────────────────────────────────────────────────────

-- Note: athlete_tatami_assignments does not have an athlete_id column;
-- it uses athlete_name/athlete_club text fields instead.
-- Index on athlete_id is therefore omitted for that table.

CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_match_time
  ON public.athlete_tatami_assignments(match_time);

CREATE INDEX IF NOT EXISTS idx_athlete_performance_metrics_athlete_id
  ON public.athlete_performance_metrics(athlete_id);

CREATE INDEX IF NOT EXISTS idx_athlete_performance_metrics_discipline
  ON public.athlete_performance_metrics(discipline);

CREATE INDEX IF NOT EXISTS idx_coach_athlete_roster_coach_active_v2
  ON public.coach_athlete_roster(coach_id, is_active);

-- ─── RLS: athlete_tatami_assignments ─────────────────────────────────────────

ALTER TABLE public.athlete_tatami_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coaches_read_tatami_assignments" ON public.athlete_tatami_assignments;
CREATE POLICY "coaches_read_tatami_assignments"
  ON public.athlete_tatami_assignments
  FOR SELECT
  TO authenticated
  USING (true);

-- ─── RLS: athlete_performance_metrics ────────────────────────────────────────

ALTER TABLE public.athlete_performance_metrics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coaches_read_performance_metrics" ON public.athlete_performance_metrics;
CREATE POLICY "coaches_read_performance_metrics"
  ON public.athlete_performance_metrics
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_manage_performance_metrics" ON public.athlete_performance_metrics;
CREATE POLICY "staff_manage_performance_metrics"
  ON public.athlete_performance_metrics
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'super_admin', 'staff', 'maitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'super_admin', 'staff', 'maitre')
    )
  );

-- ─── Sample performance metrics for demo athletes ────────────────────────────

DO $$
DECLARE
  v_athlete_id UUID;
  v_athlete_ids UUID[];
  v_disciplines TEXT[] := ARRAY['Kyorugi', 'Poomsae', 'Cassé'];
  v_trends TEXT[] := ARRAY['up', 'stable', 'down', 'up', 'up', 'stable', 'up', 'stable'];
  v_wins INT[] := ARRAY[12, 8, 15, 5, 10, 7, 18, 3];
  v_losses INT[] := ARRAY[4, 6, 3, 8, 5, 4, 2, 9];
  i INT := 1;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'athletes'
  ) THEN
    SELECT ARRAY_AGG(id) INTO v_athlete_ids
    FROM public.athletes
    LIMIT 8;

    IF v_athlete_ids IS NOT NULL THEN
      FOREACH v_athlete_id IN ARRAY v_athlete_ids LOOP
        IF NOT EXISTS (
          SELECT 1 FROM public.athlete_performance_metrics
          WHERE athlete_id = v_athlete_id
        ) THEN
          INSERT INTO public.athlete_performance_metrics (
            athlete_id, wins, losses, total_matches, win_rate, discipline, trend
          ) VALUES (
            v_athlete_id,
            v_wins[i],
            v_losses[i],
            v_wins[i] + v_losses[i],
            ROUND((v_wins[i]::NUMERIC / NULLIF(v_wins[i] + v_losses[i], 0)) * 100, 2),
            v_disciplines[((i - 1) % 3) + 1],
            v_trends[i]
          )
          ON CONFLICT DO NOTHING;
        END IF;
        i := i + 1;
        EXIT WHEN i > 8;
      END LOOP;
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample metrics insertion skipped: %', SQLERRM;
END $$;
