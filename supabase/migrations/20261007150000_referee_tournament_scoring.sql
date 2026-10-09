-- Migration: Referee Tournament Scoring Interface
-- Adds performance indexes and RLS policies for the referee tournament scoring feature

-- ─── Indexes for referee_bouts ────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_referee_bouts_competition_type
  ON public.referee_bouts (competition_id, bout_type);

CREATE INDEX IF NOT EXISTS idx_referee_bouts_status
  ON public.referee_bouts (bout_status);

CREATE INDEX IF NOT EXISTS idx_referee_bouts_tatami
  ON public.referee_bouts (tatami_number);

CREATE INDEX IF NOT EXISTS idx_referee_bouts_created_at
  ON public.referee_bouts (created_at DESC);

-- ─── RLS Policies ─────────────────────────────────────────────────────────────

ALTER TABLE public.referee_bouts ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all bouts (referees, coaches, staff)
DROP POLICY IF EXISTS "authenticated_read_referee_bouts" ON public.referee_bouts;
CREATE POLICY "authenticated_read_referee_bouts"
  ON public.referee_bouts
  FOR SELECT
  TO authenticated
  USING (true);

-- Authenticated users can insert new bouts
DROP POLICY IF EXISTS "authenticated_insert_referee_bouts" ON public.referee_bouts;
CREATE POLICY "authenticated_insert_referee_bouts"
  ON public.referee_bouts
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Authenticated users can update bouts (referees update scores in real-time)
DROP POLICY IF EXISTS "authenticated_update_referee_bouts" ON public.referee_bouts;
CREATE POLICY "authenticated_update_referee_bouts"
  ON public.referee_bouts
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Authenticated users can delete bouts
DROP POLICY IF EXISTS "authenticated_delete_referee_bouts" ON public.referee_bouts;
CREATE POLICY "authenticated_delete_referee_bouts"
  ON public.referee_bouts
  FOR DELETE
  TO authenticated
  USING (true);
