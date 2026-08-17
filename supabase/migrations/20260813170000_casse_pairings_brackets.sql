-- ─── Cassé Pairings — Double Élimination & Bracket Side ─────────────────────
-- Migration: 20260813170000_casse_pairings_brackets.sql
-- Extends casse_match_pairings with double_elimination format and bracket_side

-- ── Add bracket_side column if not exists ────────────────────────────────────
ALTER TABLE public.casse_match_pairings
  ADD COLUMN IF NOT EXISTS bracket_side text DEFAULT NULL
  CHECK (bracket_side IN ('winners', 'losers', 'grand_final'));

-- ── Extend format CHECK constraint to include double_elimination ──────────────
ALTER TABLE public.casse_match_pairings
  DROP CONSTRAINT IF EXISTS casse_match_pairings_format_check;

ALTER TABLE public.casse_match_pairings
  ADD CONSTRAINT casse_match_pairings_format_check
  CHECK (format IN ('round_robin', 'knockout', 'double_elimination'));

-- ── Index for bracket_side ────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_casse_pairings_bracket_side ON public.casse_match_pairings(bracket_side);
