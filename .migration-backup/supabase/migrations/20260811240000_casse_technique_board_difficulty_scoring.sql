-- Migration: Cassé judge scoring enhancements
-- Adds technique execution sub-scores, board difficulty feedback, and live aggregate columns

-- Add technique execution and board difficulty columns to casse_judge_scores
ALTER TABLE public.casse_judge_scores
  ADD COLUMN IF NOT EXISTS technique_execution    numeric(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS technique_power        numeric(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS technique_speed        numeric(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS board_difficulty_score numeric(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS board_feedback         text DEFAULT '';

-- Add aggregate columns to casse_round_aggregates
ALTER TABLE public.casse_round_aggregates
  ADD COLUMN IF NOT EXISTS raw_execution_sum        numeric(7,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS raw_board_difficulty_sum numeric(7,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trimmed_execution        numeric(7,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trimmed_board_difficulty numeric(7,2) DEFAULT 0;

-- Enable realtime for casse_judge_scores if not already
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'casse_judge_scores'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.casse_judge_scores;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'casse_round_aggregates'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.casse_round_aggregates;
  END IF;
END $$;
