-- ─── Poomsae Difficulty Level & Technique Quality Scoring Enhancement ─────────
-- Migration: 20260811230000_poomsae_difficulty_technique_scoring.sql
-- Adds difficulty_level and technique_quality columns to poomsae_judge_scores
-- and extends poomsae_round_aggregates with corresponding aggregate columns

-- ── Extend poomsae_judge_scores ───────────────────────────────────────────────
ALTER TABLE public.poomsae_judge_scores
  ADD COLUMN IF NOT EXISTS difficulty_level    numeric(5,2) NOT NULL DEFAULT 0 CHECK (difficulty_level >= 0 AND difficulty_level <= 10),
  ADD COLUMN IF NOT EXISTS technique_quality   numeric(5,2) NOT NULL DEFAULT 0 CHECK (technique_quality >= 0 AND technique_quality <= 10);

-- ── Extend poomsae_round_aggregates ──────────────────────────────────────────
ALTER TABLE public.poomsae_round_aggregates
  ADD COLUMN IF NOT EXISTS raw_difficulty_sum      numeric(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS raw_technique_sum       numeric(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trimmed_difficulty      numeric(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trimmed_technique       numeric(7,2) NOT NULL DEFAULT 0;

-- ── Realtime publication (idempotent) ─────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'poomsae_judge_scores'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.poomsae_judge_scores;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not add poomsae_judge_scores to realtime: %', SQLERRM;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'poomsae_round_aggregates'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.poomsae_round_aggregates;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not add poomsae_round_aggregates to realtime: %', SQLERRM;
END $$;
