-- ─────────────────────────────────────────────────────────────────────────────
-- Bracket Match Auto-Advance: link referee_bouts to bracket_matches
-- Migration: 20260806160000
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add bout_id column to bracket_matches for direct bout→bracket linking
ALTER TABLE public.bracket_matches
  ADD COLUMN IF NOT EXISTS bout_id uuid REFERENCES public.referee_bouts(id) ON DELETE SET NULL;

-- 2. Add match_position and round_number for ordering
ALTER TABLE public.bracket_matches
  ADD COLUMN IF NOT EXISTS match_position integer,
  ADD COLUMN IF NOT EXISTS round_number integer;

-- 3. Index for fast bout_id lookups
CREATE INDEX IF NOT EXISTS idx_bracket_matches_bout_id
  ON public.bracket_matches(bout_id)
  WHERE bout_id IS NOT NULL;

-- 4. Index for competition + category + status queries (used by auto-advance)
CREATE INDEX IF NOT EXISTS idx_bracket_matches_comp_cat_status
  ON public.bracket_matches(competition_id, category_name, status);

-- 5. Index for next_match_id lookups
CREATE INDEX IF NOT EXISTS idx_bracket_matches_next_match_id
  ON public.bracket_matches(next_match_id)
  WHERE next_match_id IS NOT NULL;

-- 6. Table to track bracket advancement events for audit/realtime
CREATE TABLE IF NOT EXISTS public.bracket_advancement_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  bracket_match_id uuid REFERENCES public.bracket_matches(id) ON DELETE CASCADE,
  bout_id         uuid REFERENCES public.referee_bouts(id) ON DELETE SET NULL,
  winner_name     text NOT NULL,
  loser_name      text,
  next_match_id   uuid REFERENCES public.bracket_matches(id) ON DELETE SET NULL,
  advanced_at     timestamptz NOT NULL DEFAULT now(),
  advanced_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  category_name   text,
  round_name      text
);

ALTER TABLE public.bracket_advancement_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bracket_advancement_log_select" ON public.bracket_advancement_log;
DROP POLICY IF EXISTS "bracket_advancement_log_insert" ON public.bracket_advancement_log;

CREATE POLICY "bracket_advancement_log_select"
  ON public.bracket_advancement_log FOR SELECT
  USING (true);

CREATE POLICY "bracket_advancement_log_insert"
  ON public.bracket_advancement_log FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- 7. Enable realtime on bracket_matches (for live bracket updates)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bracket_matches'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_matches;
  END IF;
END $$;

-- 8. Enable realtime on bracket_advancement_log
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bracket_advancement_log'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_advancement_log;
  END IF;
END $$;
