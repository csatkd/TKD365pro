-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: poomsae_pairings_brackets
-- Extends poomsae_match_pairings with performance_type, bracket_side columns
-- and double_elimination format support for Round-Robin, Knockout & Double Elim
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Add performance_type column if missing ────────────────────────────────────
ALTER TABLE public.poomsae_match_pairings
  ADD COLUMN IF NOT EXISTS performance_type text NOT NULL DEFAULT 'solo';

-- ── Add bracket_side column if missing ───────────────────────────────────────
ALTER TABLE public.poomsae_match_pairings
  ADD COLUMN IF NOT EXISTS bracket_side text;

-- ── Extend format CHECK to include double_elimination ────────────────────────
-- Drop old constraint and recreate with extended values
DO $$ BEGIN
  ALTER TABLE public.poomsae_match_pairings
    DROP CONSTRAINT IF EXISTS poomsae_match_pairings_format_check;
EXCEPTION WHEN others THEN NULL; END $$;

ALTER TABLE public.poomsae_match_pairings
  ADD CONSTRAINT poomsae_match_pairings_format_check
  CHECK (format IN ('round_robin', 'knockout', 'double_elimination'));

-- ── Add CHECK constraint for performance_type ────────────────────────────────
DO $$ BEGIN
  ALTER TABLE public.poomsae_match_pairings
    DROP CONSTRAINT IF EXISTS poomsae_match_pairings_performance_type_check;
EXCEPTION WHEN others THEN NULL; END $$;

ALTER TABLE public.poomsae_match_pairings
  ADD CONSTRAINT poomsae_match_pairings_performance_type_check
  CHECK (performance_type IN ('solo', 'paire', 'equipe'));

-- ── Add CHECK constraint for bracket_side ────────────────────────────────────
DO $$ BEGIN
  ALTER TABLE public.poomsae_match_pairings
    DROP CONSTRAINT IF EXISTS poomsae_match_pairings_bracket_side_check;
EXCEPTION WHEN others THEN NULL; END $$;

ALTER TABLE public.poomsae_match_pairings
  ADD CONSTRAINT poomsae_match_pairings_bracket_side_check
  CHECK (bracket_side IS NULL OR bracket_side IN ('winners', 'losers', 'grand_final'));

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_poomsae_match_pairings_competition
  ON public.poomsae_match_pairings(competition_id);

CREATE INDEX IF NOT EXISTS idx_poomsae_match_pairings_category
  ON public.poomsae_match_pairings(competition_id, belt_grade, age_category, gender, performance_type);

CREATE INDEX IF NOT EXISTS idx_poomsae_match_pairings_status
  ON public.poomsae_match_pairings(competition_id, status);

CREATE INDEX IF NOT EXISTS idx_poomsae_match_pairings_bracket_side
  ON public.poomsae_match_pairings(competition_id, bracket_side);

-- ── Updated_at trigger ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_poomsae_pairings_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_poomsae_pairings_updated_at ON public.poomsae_match_pairings;
CREATE TRIGGER trg_poomsae_pairings_updated_at
  BEFORE UPDATE ON public.poomsae_match_pairings
  FOR EACH ROW EXECUTE FUNCTION public.set_poomsae_pairings_updated_at();

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE public.poomsae_match_pairings ENABLE ROW LEVEL SECURITY;

-- Staff and admins can manage pairings
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'poomsae_match_pairings' AND policyname = 'poomsae_pairings_staff_all'
  ) THEN
    CREATE POLICY poomsae_pairings_staff_all ON public.poomsae_match_pairings
      FOR ALL
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND (up.role IN ('federation', 'ligue') OR up.is_super_admin = true OR up.is_admin = true)
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND (up.role IN ('federation', 'ligue') OR up.is_super_admin = true OR up.is_admin = true)
        )
      );
  END IF;
END $$;

-- Public read for spectators
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'poomsae_match_pairings' AND policyname = 'poomsae_pairings_public_read'
  ) THEN
    CREATE POLICY poomsae_pairings_public_read ON public.poomsae_match_pairings
      FOR SELECT
      USING (true);
  END IF;
END $$;
