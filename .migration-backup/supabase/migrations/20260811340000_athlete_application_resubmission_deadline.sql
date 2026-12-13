-- Migration: Athlete Application Status Dashboard
-- Adds resubmission_deadline column to athlete_competition_entries
-- so staff can set a deadline for athletes to resubmit rejected applications

ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS resubmission_deadline TIMESTAMPTZ;

-- Index for deadline queries
CREATE INDEX IF NOT EXISTS idx_ace_resubmission_deadline
  ON public.athlete_competition_entries(resubmission_deadline)
  WHERE resubmission_deadline IS NOT NULL;

-- RLS: Allow athletes to read their own entries (including rejection info)
DROP POLICY IF EXISTS "athlete_read_own_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "athlete_read_own_competition_entries"
  ON public.athlete_competition_entries
  FOR SELECT
  TO authenticated
  USING (submitted_by_user_id = auth.uid());
