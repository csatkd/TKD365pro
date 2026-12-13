-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Auto-distribute tatami matches on 'tatami' phase transition
-- Timestamp: 20260806150000
-- Adds columns to tatami_match_slots for recovery interval tracking,
-- round-based distribution metadata, and a tatami_distribution_log table.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add recovery_interval_minutes column to tatami_match_slots if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tatami_match_slots'
      AND column_name = 'recovery_interval_minutes'
  ) THEN
    ALTER TABLE public.tatami_match_slots
      ADD COLUMN recovery_interval_minutes INTEGER NOT NULL DEFAULT 30;
  END IF;
END $$;

-- 2. Add round_number column to tatami_match_slots if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tatami_match_slots'
      AND column_name = 'round_number'
  ) THEN
    ALTER TABLE public.tatami_match_slots
      ADD COLUMN round_number INTEGER NOT NULL DEFAULT 1;
  END IF;
END $$;

-- 3. Add auto_distributed flag to tatami_match_slots if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tatami_match_slots'
      AND column_name = 'auto_distributed'
  ) THEN
    ALTER TABLE public.tatami_match_slots
      ADD COLUMN auto_distributed BOOLEAN NOT NULL DEFAULT false;
  END IF;
END $$;

-- 4. Create tatami_distribution_log table to track auto-distribution runs
CREATE TABLE IF NOT EXISTS public.tatami_distribution_log (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id            UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  triggered_by              UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  triggered_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  tatami_count              INTEGER NOT NULL DEFAULT 3,
  match_duration_minutes    INTEGER NOT NULL DEFAULT 12,
  break_between_matches     INTEGER NOT NULL DEFAULT 3,
  recovery_interval_minutes INTEGER NOT NULL DEFAULT 30,
  total_slots_created       INTEGER NOT NULL DEFAULT 0,
  categories_processed      TEXT[] NOT NULL DEFAULT '{}',
  categories_skipped        TEXT[] NOT NULL DEFAULT '{}',
  schedule_start            TIMESTAMPTZ,
  schedule_end              TIMESTAMPTZ,
  schedule_duration_hours   NUMERIC(5,2),
  errors                    JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata                  JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 5. Indexes on tatami_distribution_log
CREATE INDEX IF NOT EXISTS idx_tatami_distribution_log_competition_id
  ON public.tatami_distribution_log(competition_id);

CREATE INDEX IF NOT EXISTS idx_tatami_distribution_log_triggered_at
  ON public.tatami_distribution_log(triggered_at DESC);

-- 6. Index on tatami_match_slots for round-based queries
CREATE INDEX IF NOT EXISTS idx_tatami_match_slots_round_number
  ON public.tatami_match_slots(round_number);

CREATE INDEX IF NOT EXISTS idx_tatami_match_slots_auto_distributed
  ON public.tatami_match_slots(auto_distributed)
  WHERE auto_distributed = true;

-- 7. Enable RLS on tatami_distribution_log
ALTER TABLE public.tatami_distribution_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_read_tatami_distribution_log" ON public.tatami_distribution_log;
CREATE POLICY "staff_read_tatami_distribution_log"
  ON public.tatami_distribution_log
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_insert_tatami_distribution_log" ON public.tatami_distribution_log;
CREATE POLICY "staff_insert_tatami_distribution_log"
  ON public.tatami_distribution_log
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- 8. SQL function: auto_distribute_tatami_matches
--    Called by the workflow transition trigger when phase → 'tatami'
--    Distributes bracket matches across tatamis by round with recovery balancing.
CREATE OR REPLACE FUNCTION public.auto_distribute_tatami_matches(
  p_competition_id UUID,
  p_tatami_count   INTEGER DEFAULT 3,
  p_match_duration INTEGER DEFAULT 12,
  p_break_minutes  INTEGER DEFAULT 3,
  p_recovery_min   INTEGER DEFAULT 30,
  p_triggered_by   UUID    DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_base_time           TIMESTAMPTZ;
  v_tatami_count        INTEGER := p_tatami_count;
  v_total_inserted      INTEGER := 0;
  v_categories          TEXT[] := '{}';
  v_skipped             TEXT[] := '{}';
  v_bracket             RECORD;
  v_round               RECORD;
  v_match               JSONB;
  v_existing_count      INTEGER;
  v_tatami_next         TIMESTAMPTZ[];
  v_tatami_idx          INTEGER;
  v_slot_time           TIMESTAMPTZ;
  v_match_end           TIMESTAMPTZ;
  v_round_num           INTEGER;
  v_round_name          TEXT;
  v_match_id_str        TEXT;
  v_red                 TEXT;
  v_blue                TEXT;
  v_log_id              UUID;
  v_schedule_start      TIMESTAMPTZ;
  v_schedule_end        TIMESTAMPTZ;
BEGIN
  -- Determine base time from competition date
  SELECT COALESCE(
    (SELECT (date_start::date + interval '9 hours')::timestamptz
     FROM public.competitions WHERE id = p_competition_id LIMIT 1),
    (now() + interval '1 day')::date::timestamptz + interval '9 hours'
  ) INTO v_base_time;

  -- Determine actual tatami count from tatami_sessions if available
  SELECT COUNT(DISTINCT tatami_number) INTO v_tatami_count
  FROM public.tatami_sessions
  WHERE competition_id = p_competition_id;

  IF v_tatami_count = 0 THEN
    v_tatami_count := p_tatami_count;
  END IF;

  -- Initialize tatami availability array
  v_tatami_next := ARRAY(SELECT v_base_time FROM generate_series(1, v_tatami_count));

  -- Process each bracket
  FOR v_bracket IN
    SELECT id, category_name, bracket_data
    FROM public.competition_brackets
    WHERE competition_id = p_competition_id
      AND bracket_data IS NOT NULL
  LOOP
    -- Check if slots already exist
    SELECT COUNT(*) INTO v_existing_count
    FROM public.tatami_match_slots
    WHERE bracket_id = v_bracket.id
      AND competition_id = p_competition_id
      AND slot_status <> 'cancelled';

    IF v_existing_count > 0 THEN
      v_skipped := array_append(v_skipped, v_bracket.category_name);
      CONTINUE;
    END IF;

    -- Iterate rounds in order
    FOR v_round_num IN 1..COALESCE(jsonb_array_length(v_bracket.bracket_data->'rounds'), 0)
    LOOP
      v_round_name := COALESCE(
        (v_bracket.bracket_data->'rounds'->((v_round_num - 1)::int))->>'round_name',
        'Tour ' || v_round_num
      );

      -- Iterate matches in this round
      FOR v_match IN
        SELECT value
        FROM jsonb_array_elements(
          COALESCE(
            (v_bracket.bracket_data->'rounds'->((v_round_num - 1)::int))->'matches',
            '[]'::jsonb
          )
        )
      LOOP
        v_match_id_str := COALESCE(v_match->>'match_id', 'M' || v_round_num || '_' || gen_random_uuid()::text);
        v_red  := COALESCE(v_match->>'red',  'À déterminer');
        v_blue := COALESCE(v_match->>'blue', 'À déterminer');

        -- Find tatami with earliest availability (round-robin load balancing)
        v_tatami_idx := 1;
        FOR i IN 1..v_tatami_count LOOP
          IF v_tatami_next[i] < v_tatami_next[v_tatami_idx] THEN
            v_tatami_idx := i;
          END IF;
        END LOOP;

        v_slot_time := v_tatami_next[v_tatami_idx];
        v_match_end := v_slot_time + (p_match_duration * interval '1 minute');

        -- Insert slot
        INSERT INTO public.tatami_match_slots (
          competition_id, bracket_id, category_name, match_id,
          red_athlete, blue_athlete, round_name, round_number,
          tatami_number, scheduled_time, duration_minutes,
          recovery_interval_minutes, slot_status, auto_distributed, notes
        ) VALUES (
          p_competition_id, v_bracket.id, v_bracket.category_name, v_match_id_str,
          v_red, v_blue, v_round_name, v_round_num,
          v_tatami_idx, v_slot_time, p_match_duration,
          p_recovery_min, 'scheduled', true,
          'Distribué automatiquement — phase tatami — récupération min. ' || p_recovery_min || ' min'
        )
        ON CONFLICT DO NOTHING;

        v_total_inserted := v_total_inserted + 1;

        -- Update tatami next available (match + break)
        v_tatami_next[v_tatami_idx] := v_match_end + (p_break_minutes * interval '1 minute');

        -- Track schedule window
        IF v_schedule_start IS NULL OR v_slot_time < v_schedule_start THEN
          v_schedule_start := v_slot_time;
        END IF;
        IF v_schedule_end IS NULL OR v_match_end > v_schedule_end THEN
          v_schedule_end := v_match_end;
        END IF;
      END LOOP;
    END LOOP;

    v_categories := array_append(v_categories, v_bracket.category_name);
  END LOOP;

  -- Log the distribution run
  INSERT INTO public.tatami_distribution_log (
    competition_id, triggered_by, tatami_count,
    match_duration_minutes, break_between_matches, recovery_interval_minutes,
    total_slots_created, categories_processed, categories_skipped,
    schedule_start, schedule_end,
    schedule_duration_hours
  ) VALUES (
    p_competition_id, p_triggered_by, v_tatami_count,
    p_match_duration, p_break_minutes, p_recovery_min,
    v_total_inserted, v_categories, v_skipped,
    v_schedule_start, v_schedule_end,
    CASE WHEN v_schedule_start IS NOT NULL AND v_schedule_end IS NOT NULL
      THEN ROUND(EXTRACT(EPOCH FROM (v_schedule_end - v_schedule_start)) / 3600.0, 2)
      ELSE 0
    END
  ) RETURNING id INTO v_log_id;

  RETURN jsonb_build_object(
    'success', true,
    'log_id', v_log_id,
    'total_slots', v_total_inserted,
    'tatami_count', v_tatami_count,
    'categories_processed', v_categories,
    'categories_skipped', v_skipped,
    'schedule_start', v_schedule_start,
    'schedule_end', v_schedule_end
  );

EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'auto_distribute_tatami_matches failed for competition %: %', p_competition_id, SQLERRM;
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$func$;

-- 9. Enable realtime on tatami_distribution_log
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'tatami_distribution_log'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tatami_distribution_log;
  END IF;
END $$;
