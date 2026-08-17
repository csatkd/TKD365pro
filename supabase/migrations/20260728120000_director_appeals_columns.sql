-- Migration: Director Appeals Columns
-- Adds final decision fields for federation directors/national authorities

DO $$
BEGIN
  -- director_decision: upheld, dismissed, partial
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'competition_protests' AND column_name = 'director_decision'
  ) THEN
    ALTER TABLE public.competition_protests
      ADD COLUMN director_decision TEXT CHECK (director_decision IN ('upheld', 'dismissed', 'partial'));
  END IF;

  -- director_rationale: official justification text
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'competition_protests' AND column_name = 'director_rationale'
  ) THEN
    ALTER TABLE public.competition_protests
      ADD COLUMN director_rationale TEXT;
  END IF;

  -- director_decided_by: user id of the director who made the decision
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'competition_protests' AND column_name = 'director_decided_by'
  ) THEN
    ALTER TABLE public.competition_protests
      ADD COLUMN director_decided_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  -- director_decided_at: timestamp of the final decision
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'competition_protests' AND column_name = 'director_decided_at'
  ) THEN
    ALTER TABLE public.competition_protests
      ADD COLUMN director_decided_at TIMESTAMPTZ;
  END IF;

  -- parties_notified: whether all parties have been notified
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'competition_protests' AND column_name = 'parties_notified'
  ) THEN
    ALTER TABLE public.competition_protests
      ADD COLUMN parties_notified BOOLEAN DEFAULT FALSE;
  END IF;

  -- parties_notified_at: timestamp of notification
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'competition_protests' AND column_name = 'parties_notified_at'
  ) THEN
    ALTER TABLE public.competition_protests
      ADD COLUMN parties_notified_at TIMESTAMPTZ;
  END IF;
END $$;

-- Index for quick lookup of escalated disputes awaiting director decision
CREATE INDEX IF NOT EXISTS idx_competition_protests_director_decision
  ON public.competition_protests (status, director_decision)
  WHERE status = 'escalated';
