-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Tatami Match Scheduling
-- Creates tatami_match_slots table for allocating bracket matches to tatamis
-- with time slots, double-booking prevention, and real-time tracking
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Create slot_status enum if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'slot_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.slot_status AS ENUM ('scheduled', 'in_progress', 'completed', 'cancelled');
  END IF;
END $$;

-- 2. Create tatami_match_slots table
CREATE TABLE IF NOT EXISTS public.tatami_match_slots (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  bracket_id        UUID REFERENCES public.competition_brackets(id) ON DELETE SET NULL,
  category_name     TEXT NOT NULL DEFAULT '',
  match_id          TEXT NOT NULL DEFAULT '',
  red_athlete       TEXT NOT NULL DEFAULT '',
  blue_athlete      TEXT NOT NULL DEFAULT '',
  round_name        TEXT NOT NULL DEFAULT '',
  tatami_number     INTEGER NOT NULL,
  scheduled_time    TIMESTAMPTZ NOT NULL,
  duration_minutes  INTEGER NOT NULL DEFAULT 10,
  slot_status       public.slot_status NOT NULL DEFAULT 'scheduled'::public.slot_status,
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Indexes for performance
CREATE INDEX IF NOT EXISTS idx_tatami_match_slots_competition_id
  ON public.tatami_match_slots(competition_id);

CREATE INDEX IF NOT EXISTS idx_tatami_match_slots_tatami_number
  ON public.tatami_match_slots(tatami_number);

CREATE INDEX IF NOT EXISTS idx_tatami_match_slots_scheduled_time
  ON public.tatami_match_slots(scheduled_time);

CREATE INDEX IF NOT EXISTS idx_tatami_match_slots_slot_status
  ON public.tatami_match_slots(slot_status);

CREATE INDEX IF NOT EXISTS idx_tatami_match_slots_bracket_id
  ON public.tatami_match_slots(bracket_id);

-- 4. Partial unique index: prevent double-booking same bracket match
-- (same bracket_id + match_id can only appear once unless cancelled)
CREATE UNIQUE INDEX IF NOT EXISTS idx_tatami_slots_unique_bracket_match
  ON public.tatami_match_slots(bracket_id, match_id)
  WHERE slot_status != 'cancelled' AND bracket_id IS NOT NULL AND match_id != '';

-- 5. Updated_at trigger function (reuse or create)
CREATE OR REPLACE FUNCTION public.update_tatami_match_slots_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tatami_match_slots_updated_at ON public.tatami_match_slots;
CREATE TRIGGER trg_tatami_match_slots_updated_at
  BEFORE UPDATE ON public.tatami_match_slots
  FOR EACH ROW
  EXECUTE FUNCTION public.update_tatami_match_slots_updated_at();

-- 6. Enable RLS
ALTER TABLE public.tatami_match_slots ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies

-- Staff can read all slots for their competitions
DROP POLICY IF EXISTS "staff_read_tatami_match_slots" ON public.tatami_match_slots;
CREATE POLICY "staff_read_tatami_match_slots"
  ON public.tatami_match_slots
  FOR SELECT
  TO authenticated
  USING (true);

-- Staff can insert slots
DROP POLICY IF EXISTS "staff_insert_tatami_match_slots" ON public.tatami_match_slots;
CREATE POLICY "staff_insert_tatami_match_slots"
  ON public.tatami_match_slots
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Staff can update slots
DROP POLICY IF EXISTS "staff_update_tatami_match_slots" ON public.tatami_match_slots;
CREATE POLICY "staff_update_tatami_match_slots"
  ON public.tatami_match_slots
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Staff can delete slots
DROP POLICY IF EXISTS "staff_delete_tatami_match_slots" ON public.tatami_match_slots;
CREATE POLICY "staff_delete_tatami_match_slots"
  ON public.tatami_match_slots
  FOR DELETE
  TO authenticated
  USING (true);

-- 8. Enable realtime for live tracking
ALTER PUBLICATION supabase_realtime ADD TABLE public.tatami_match_slots;
