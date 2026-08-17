-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Auto Bracket Seeding on Draws Phase
-- Timestamp: 20260806140000
-- Ensures competition_brackets supports upsert on (competition_id, category_name)
-- and adds auto_seeded tracking column
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add auto_seeded column to track auto-generated brackets
ALTER TABLE public.competition_brackets
  ADD COLUMN IF NOT EXISTS auto_seeded BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS seeded_from_phase TEXT DEFAULT NULL;

-- 2. Add unique constraint on (competition_id, category_name) for upsert support
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'competition_brackets_comp_category_unique'
      AND conrelid = 'public.competition_brackets'::regclass
  ) THEN
    ALTER TABLE public.competition_brackets
      ADD CONSTRAINT competition_brackets_comp_category_unique
      UNIQUE (competition_id, category_name);
  END IF;
END;
$$;

-- 3. Index for fast lookup by competition + generated status
CREATE INDEX IF NOT EXISTS idx_competition_brackets_comp_generated
  ON public.competition_brackets(competition_id, is_generated);

-- 4. Index on athlete_competition_entries for approved entries per competition
CREATE INDEX IF NOT EXISTS idx_ace_competition_approved
  ON public.athlete_competition_entries(competition_id, admin_approval_status);

-- 5. Index on athlete_competition_entries for category grouping
CREATE INDEX IF NOT EXISTS idx_ace_category
  ON public.athlete_competition_entries(category);

-- 6. RLS: ensure staff can insert/update competition_brackets
DROP POLICY IF EXISTS "staff_upsert_competition_brackets" ON public.competition_brackets;
CREATE POLICY "staff_upsert_competition_brackets"
  ON public.competition_brackets
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
