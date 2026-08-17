-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Live Competition Results Display — Realtime & RLS
-- Timestamp: 20260812090000
-- Purpose: Enable Realtime + public read access for live results display
-- ─────────────────────────────────────────────────────────────────────────────

-- Enable Realtime on key tables (idempotent via publication membership)
DO $$
BEGIN
  -- competition_final_results
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_final_results'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_final_results;
  END IF;

  -- referee_ring_sync (already may exist from previous migration)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'referee_ring_sync'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.referee_ring_sync;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Realtime publication update skipped: %', SQLERRM;
END $$;

-- ── Indexes for performance ────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_competition_final_results_comp_id
  ON public.competition_final_results(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_final_results_category
  ON public.competition_final_results(competition_id, category_name, final_rank);

CREATE INDEX IF NOT EXISTS idx_competition_final_results_medal
  ON public.competition_final_results(competition_id, medal)
  WHERE medal IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_referee_ring_sync_comp_id
  ON public.referee_ring_sync(competition_id);

-- ── RLS: Public read for live display ─────────────────────────────────────────
ALTER TABLE public.competition_final_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_ring_sync ENABLE ROW LEVEL SECURITY;

-- competition_final_results: public read
DROP POLICY IF EXISTS "public_read_competition_final_results" ON public.competition_final_results;
CREATE POLICY "public_read_competition_final_results"
  ON public.competition_final_results
  FOR SELECT
  TO public
  USING (true);

-- competition_final_results: authenticated staff write
DROP POLICY IF EXISTS "staff_write_competition_final_results" ON public.competition_final_results;
CREATE POLICY "staff_write_competition_final_results"
  ON public.competition_final_results
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'maitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'maitre')
    )
  );

-- referee_ring_sync: public read
DROP POLICY IF EXISTS "public_read_referee_ring_sync" ON public.referee_ring_sync;
CREATE POLICY "public_read_referee_ring_sync"
  ON public.referee_ring_sync
  FOR SELECT
  TO public
  USING (true);

-- referee_ring_sync: authenticated write (already handled by referee interface migration)
DROP POLICY IF EXISTS "authenticated_write_referee_ring_sync" ON public.referee_ring_sync;
CREATE POLICY "authenticated_write_referee_ring_sync"
  ON public.referee_ring_sync
  FOR ALL
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
