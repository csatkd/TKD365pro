-- Kyorugi judge scoring enhancement: Gam-Jeom tracking, corner assignment
-- Mirrors Poomsae and Cassé judge workflow patterns

-- Add gam_jeom_count column to kyorugi_judge_scores if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'kyorugi_judge_scores'
      AND column_name = 'gam_jeom_count'
  ) THEN
    ALTER TABLE public.kyorugi_judge_scores
      ADD COLUMN gam_jeom_count INTEGER NOT NULL DEFAULT 0 CHECK (gam_jeom_count >= 0);
  END IF;
END;
$$;

-- Add corner column (red/blue) to kyorugi_judge_scores if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'kyorugi_judge_scores'
      AND column_name = 'corner'
  ) THEN
    ALTER TABLE public.kyorugi_judge_scores
      ADD COLUMN corner TEXT NOT NULL DEFAULT 'red' CHECK (corner IN ('red', 'blue'));
  END IF;
END;
$$;

-- Add gam_jeom_deductions_sum to kyorugi_round_aggregates if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'kyorugi_round_aggregates'
      AND column_name = 'gam_jeom_deductions_sum'
  ) THEN
    ALTER TABLE public.kyorugi_round_aggregates
      ADD COLUMN gam_jeom_deductions_sum NUMERIC(5,2) NOT NULL DEFAULT 0;
  END IF;
END;
$$;

-- Index for corner-based queries
CREATE INDEX IF NOT EXISTS idx_kyorugi_judge_scores_corner
  ON public.kyorugi_judge_scores(corner);
