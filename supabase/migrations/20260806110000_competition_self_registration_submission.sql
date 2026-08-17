-- Migration: Competition Self-Registration Submission
-- Adds columns to athlete_competition_entries for:
-- - submitted_by_role (athlete/coach)
-- - submitted_by_user_id
-- - belt_verified (boolean)
-- - fee_confirmed (boolean)
-- - admin_approval_status (pending/approved/rejected)
-- - admin_notes
-- - fee_amount (registration fee shown at confirmation)

ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS submitted_by_role TEXT DEFAULT 'athlete',
  ADD COLUMN IF NOT EXISTS submitted_by_user_id UUID,
  ADD COLUMN IF NOT EXISTS belt_verified BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS fee_confirmed BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS admin_approval_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS admin_notes TEXT,
  ADD COLUMN IF NOT EXISTS fee_amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;

-- Index for admin approval queue
CREATE INDEX IF NOT EXISTS idx_ace_admin_approval_status
  ON public.athlete_competition_entries(admin_approval_status);

CREATE INDEX IF NOT EXISTS idx_ace_submitted_by_user
  ON public.athlete_competition_entries(submitted_by_user_id);

CREATE INDEX IF NOT EXISTS idx_ace_submitted_by_role
  ON public.athlete_competition_entries(submitted_by_role);

-- Table for competition fee schedules per category (if not already covered)
-- We'll use competition_fee_schedules which already exists
-- Add competition_id and category_id columns if missing
ALTER TABLE public.competition_fee_schedules
  ADD COLUMN IF NOT EXISTS competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.competition_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fee_label TEXT DEFAULT 'Frais d''inscription',
  ADD COLUMN IF NOT EXISTS amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'XOF',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_cfs_competition_id
  ON public.competition_fee_schedules(competition_id);

-- RLS: Allow authenticated users to read fee schedules
ALTER TABLE public.competition_fee_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_competition_fee_schedules" ON public.competition_fee_schedules;
CREATE POLICY "public_read_competition_fee_schedules"
  ON public.competition_fee_schedules
  FOR SELECT
  TO authenticated
  USING (true);

-- RLS for athlete_competition_entries: allow users to insert their own entries
DROP POLICY IF EXISTS "users_insert_own_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "users_insert_own_competition_entries"
  ON public.athlete_competition_entries
  FOR INSERT
  TO authenticated
  WITH CHECK (submitted_by_user_id = auth.uid());

DROP POLICY IF EXISTS "users_read_own_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "users_read_own_competition_entries"
  ON public.athlete_competition_entries
  FOR SELECT
  TO authenticated
  USING (submitted_by_user_id = auth.uid());

-- Seed sample fee schedules for existing competitions
DO $$
DECLARE
  comp_id UUID;
BEGIN
  SELECT id INTO comp_id FROM public.competitions LIMIT 1;
  IF comp_id IS NOT NULL THEN
    INSERT INTO public.competition_fee_schedules (competition_id, fee_label, amount, currency, is_active)
    VALUES
      (comp_id, 'Frais d''inscription Kyorugi', 5000, 'XOF', true),
      (comp_id, 'Frais d''inscription Poomsae', 4000, 'XOF', true),
      (comp_id, 'Frais d''inscription Cassage', 3500, 'XOF', true)
    ON CONFLICT DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Fee schedule seed skipped: %', SQLERRM;
END $$;
