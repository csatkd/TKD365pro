-- Migration: judge_scorer_interface
-- Ensures live_match_scores table has required columns for judge/scorer real-time interface
-- and enables realtime on scoring tables

-- Add missing columns to live_match_scores if they don't exist
ALTER TABLE public.live_match_scores
  ADD COLUMN IF NOT EXISTS tatami_number INTEGER,
  ADD COLUMN IF NOT EXISTS discipline TEXT DEFAULT 'kyorugi',
  ADD COLUMN IF NOT EXISTS athlete_name TEXT,
  ADD COLUMN IF NOT EXISTS score_data JSONB,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- Partial unique index for upsert on live_match_scores
CREATE UNIQUE INDEX IF NOT EXISTS idx_live_match_scores_comp_tatami_disc
  ON public.live_match_scores (competition_id, tatami_number, discipline)
  WHERE competition_id IS NOT NULL AND tatami_number IS NOT NULL AND discipline IS NOT NULL;

-- Index for fast lookup by competition
CREATE INDEX IF NOT EXISTS idx_live_match_scores_competition_id
  ON public.live_match_scores (competition_id);

-- RLS for live_match_scores
ALTER TABLE public.live_match_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "judge_scorer_read_live_scores" ON public.live_match_scores;
CREATE POLICY "judge_scorer_read_live_scores"
  ON public.live_match_scores
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "judge_scorer_write_live_scores" ON public.live_match_scores;
CREATE POLICY "judge_scorer_write_live_scores"
  ON public.live_match_scores
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Ensure kyorugi_judge_scores has upsert conflict target
CREATE UNIQUE INDEX IF NOT EXISTS idx_kyorugi_judge_scores_reg_round_judge
  ON public.kyorugi_judge_scores (registration_id, round_number, judge_number)
  WHERE registration_id IS NOT NULL;

-- Ensure poomsae_judge_scores has upsert conflict target
CREATE UNIQUE INDEX IF NOT EXISTS idx_poomsae_judge_scores_reg_round_judge
  ON public.poomsae_judge_scores (registration_id, round_number, judge_number)
  WHERE registration_id IS NOT NULL;

-- Ensure casse_judge_scores has upsert conflict target
CREATE UNIQUE INDEX IF NOT EXISTS idx_casse_judge_scores_reg_round_judge
  ON public.casse_judge_scores (registration_id, round_number, judge_number)
  WHERE registration_id IS NOT NULL;
