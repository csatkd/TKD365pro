-- ─────────────────────────────────────────────────────────────────────────────
-- Staff Athlete Dossier Review — Schema Additions
-- Adds missing review columns to poomsae_registrations
-- kyorugi_registrations already has reviewed_by / reviewed_at
-- ─────────────────────────────────────────────────────────────────────────────

-- Add review columns to poomsae_registrations if not present
ALTER TABLE public.poomsae_registrations
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Add rejection_reason to kyorugi_registrations if not present
ALTER TABLE public.kyorugi_registrations
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_status
  ON public.kyorugi_registrations(registration_status);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_competition
  ON public.kyorugi_registrations(competition_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_age_cat
  ON public.kyorugi_registrations(age_category);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_weight_cat
  ON public.kyorugi_registrations(weight_category);

CREATE INDEX IF NOT EXISTS idx_poomsae_reg_status
  ON public.poomsae_registrations(registration_status);

CREATE INDEX IF NOT EXISTS idx_poomsae_reg_competition
  ON public.poomsae_registrations(competition_id);

CREATE INDEX IF NOT EXISTS idx_poomsae_reg_age_cat
  ON public.poomsae_registrations(age_category);

-- RLS: staff can read and update all registrations
DROP POLICY IF EXISTS "staff_read_kyorugi_registrations" ON public.kyorugi_registrations;
CREATE POLICY "staff_read_kyorugi_registrations"
  ON public.kyorugi_registrations
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_update_kyorugi_registrations" ON public.kyorugi_registrations;
CREATE POLICY "staff_update_kyorugi_registrations"
  ON public.kyorugi_registrations
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "staff_read_poomsae_registrations" ON public.poomsae_registrations;
CREATE POLICY "staff_read_poomsae_registrations"
  ON public.poomsae_registrations
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_update_poomsae_registrations" ON public.poomsae_registrations;
CREATE POLICY "staff_update_poomsae_registrations"
  ON public.poomsae_registrations
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);
