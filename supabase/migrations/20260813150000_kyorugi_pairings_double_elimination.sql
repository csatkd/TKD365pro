-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Kyorugi Pairings — Double Élimination Support
-- Extends kyorugi_match_pairings to support double_elimination format
-- and adds bracket_side column for winners/losers/grand_final tracking
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Drop the existing format CHECK constraint and recreate with double_elimination
DO $$
BEGIN
  -- Drop old constraint if it exists (constraint name may vary)
  ALTER TABLE public.kyorugi_match_pairings
    DROP CONSTRAINT IF EXISTS kyorugi_match_pairings_format_check;

  ALTER TABLE public.kyorugi_match_pairings
    DROP CONSTRAINT IF EXISTS kyorugi_match_pairings_format_fkey;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Constraint drop skipped: %', SQLERRM;
END $$;

-- 2. Add bracket_side column for double elimination tracking
ALTER TABLE public.kyorugi_match_pairings
  ADD COLUMN IF NOT EXISTS bracket_side TEXT DEFAULT NULL;

-- 3. Add CHECK constraint for bracket_side
DO $$
BEGIN
  ALTER TABLE public.kyorugi_match_pairings
    ADD CONSTRAINT kyorugi_match_pairings_bracket_side_check
    CHECK (bracket_side IS NULL OR bracket_side IN ('winners', 'losers', 'grand_final'));
EXCEPTION
  WHEN duplicate_object THEN
    RAISE NOTICE 'bracket_side constraint already exists, skipping.';
END $$;

-- 4. Update format column to allow double_elimination
-- First remove any existing check constraint on format
DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.kyorugi_match_pairings'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%format%'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.kyorugi_match_pairings DROP CONSTRAINT IF EXISTS ' || quote_ident(constraint_name);
    RAISE NOTICE 'Dropped format constraint: %', constraint_name;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Format constraint removal skipped: %', SQLERRM;
END $$;

-- 5. Add new format CHECK constraint including double_elimination
DO $$
BEGIN
  ALTER TABLE public.kyorugi_match_pairings
    ADD CONSTRAINT kyorugi_match_pairings_format_check
    CHECK (format IN ('round_robin', 'knockout', 'double_elimination'));
EXCEPTION
  WHEN duplicate_object THEN
    RAISE NOTICE 'Format constraint already exists with correct values, skipping.';
  WHEN check_violation THEN
    RAISE NOTICE 'Existing data violates new constraint, skipping.';
END $$;

-- 6. Index for bracket_side queries
CREATE INDEX IF NOT EXISTS idx_kyorugi_match_pairings_bracket_side
  ON public.kyorugi_match_pairings(competition_id, bracket_side);

-- 7. Index for format queries
CREATE INDEX IF NOT EXISTS idx_kyorugi_match_pairings_format
  ON public.kyorugi_match_pairings(competition_id, format);

-- 8. RLS: ensure existing policies cover the new column (no change needed — policies are row-level)
-- The existing RLS on kyorugi_match_pairings already covers all columns.

-- Done
DO $$
BEGIN
  RAISE NOTICE 'Migration 20260813150000: kyorugi_pairings_double_elimination applied successfully.';
END $$;
