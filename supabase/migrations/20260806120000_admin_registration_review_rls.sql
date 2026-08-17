-- Migration: Admin Registration Review
-- Adds RLS policy allowing staff/admin to read and update all athlete_competition_entries
-- for the admin registration review tab (belt verification, fee status, approval workflow)

-- Allow staff/admin to read all competition entries (for review queue)
DROP POLICY IF EXISTS "staff_read_all_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "staff_read_all_competition_entries"
  ON public.athlete_competition_entries
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
    OR submitted_by_user_id = auth.uid()
  );

-- Allow staff/admin to update approval status, admin_notes on entries
DROP POLICY IF EXISTS "staff_update_competition_entries_approval" ON public.athlete_competition_entries;
CREATE POLICY "staff_update_competition_entries_approval"
  ON public.athlete_competition_entries
  FOR UPDATE
  TO authenticated
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- Index for faster pending queue queries
CREATE INDEX IF NOT EXISTS idx_ace_submitted_at
  ON public.athlete_competition_entries(submitted_at DESC NULLS LAST);
