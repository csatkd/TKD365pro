-- Migration: Athlete Competition Registration Form
-- Adds columns to athlete_competition_entries for:
-- - discipline (kyorugi/poomsae/casse)
-- - licence_url (uploaded licence document)
-- - payment_proof_url (uploaded payment proof)
-- - licence_status (pending/approved/rejected)
-- - payment_proof_status (pending/approved/rejected)

ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS discipline TEXT,
  ADD COLUMN IF NOT EXISTS licence_url TEXT,
  ADD COLUMN IF NOT EXISTS licence_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_proof_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_proof_status TEXT DEFAULT 'pending';

-- Indexes for admin review queue
CREATE INDEX IF NOT EXISTS idx_ace_discipline
  ON public.athlete_competition_entries(discipline);

CREATE INDEX IF NOT EXISTS idx_ace_licence_status
  ON public.athlete_competition_entries(licence_status);

CREATE INDEX IF NOT EXISTS idx_ace_payment_proof_status
  ON public.athlete_competition_entries(payment_proof_status);

-- Storage bucket for competition registration documents (if not exists)
-- Using existing athlete-certificates bucket for uploads

-- RLS: Allow athletes to update their own entries (for document uploads)
DROP POLICY IF EXISTS "users_update_own_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "users_update_own_competition_entries"
  ON public.athlete_competition_entries
  FOR UPDATE
  TO authenticated
  USING (submitted_by_user_id = auth.uid())
  WITH CHECK (submitted_by_user_id = auth.uid());

-- RLS: Allow staff/admin to read all entries for review
DROP POLICY IF EXISTS "staff_read_all_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "staff_read_all_competition_entries"
  ON public.athlete_competition_entries
  FOR SELECT
  TO authenticated
  USING (
    submitted_by_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue', 'club')
    )
  );
