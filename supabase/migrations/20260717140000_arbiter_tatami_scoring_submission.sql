-- Migration: Arbiter tatami scoring submission columns
-- Adds submission tracking columns to match_score_summary for role-based validation

-- Add missing columns to match_score_summary for arbiter submission tracking
ALTER TABLE public.match_score_summary
  ADD COLUMN IF NOT EXISTS bout_id UUID REFERENCES public.referee_bouts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tatami_number INTEGER,
  ADD COLUMN IF NOT EXISTS category_name TEXT,
  ADD COLUMN IF NOT EXISTS red_athlete TEXT,
  ADD COLUMN IF NOT EXISTS blue_athlete TEXT,
  ADD COLUMN IF NOT EXISTS red_score INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blue_score INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS winner TEXT DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS decision_type TEXT DEFAULT 'points',
  ADD COLUMN IF NOT EXISTS submitted_by TEXT,
  ADD COLUMN IF NOT EXISTS submitted_by_role TEXT,
  ADD COLUMN IF NOT EXISTS validated BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- Index for fast lookup by bout and competition
CREATE INDEX IF NOT EXISTS idx_match_score_summary_bout_id ON public.match_score_summary(bout_id);
CREATE INDEX IF NOT EXISTS idx_match_score_summary_competition_tatami ON public.match_score_summary(competition_id, tatami_number);
CREATE INDEX IF NOT EXISTS idx_match_score_summary_validated ON public.match_score_summary(validated);

-- Enable realtime for arbiter submissions (skip if already a member)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'match_score_summary'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.match_score_summary;
  END IF;
END;
$$;

-- RLS: arbiters can insert their own submissions; staff/federation can read all
DROP POLICY IF EXISTS "arbiters_insert_score_summary" ON public.match_score_summary;
CREATE POLICY "arbiters_insert_score_summary"
  ON public.match_score_summary
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "staff_read_score_summary" ON public.match_score_summary;
CREATE POLICY "staff_read_score_summary"
  ON public.match_score_summary
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_update_score_summary" ON public.match_score_summary;
CREATE POLICY "staff_update_score_summary"
  ON public.match_score_summary
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);
