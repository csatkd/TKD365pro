-- Migration: Staff Registration Review Dashboard
-- Adds rejection_reason and reviewed_by columns to athlete_competition_entries
-- for staff to document their review decisions

ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- Indexes for staff review queue
CREATE INDEX IF NOT EXISTS idx_ace_admin_approval_status
  ON public.athlete_competition_entries(admin_approval_status);

CREATE INDEX IF NOT EXISTS idx_ace_entry_status
  ON public.athlete_competition_entries(entry_status);

CREATE INDEX IF NOT EXISTS idx_ace_submitted_at
  ON public.athlete_competition_entries(submitted_at DESC);

-- RLS: Allow staff/admin to update entries (approve/reject)
DROP POLICY IF EXISTS "staff_update_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "staff_update_competition_entries"
  ON public.athlete_competition_entries
  FOR UPDATE
  TO authenticated
  USING (
    submitted_by_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue', 'club')
    )
  )
  WITH CHECK (
    submitted_by_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue', 'club')
    )
  );
