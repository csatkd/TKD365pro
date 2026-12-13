-- ============================================================
-- Kyorugi Registration Review Hub
-- Adds review_notes and athlete_email to kyorugi_registrations
-- Adds staff RLS policies for review workflow
-- ============================================================

-- 1. Add missing columns to kyorugi_registrations
ALTER TABLE public.kyorugi_registrations
  ADD COLUMN IF NOT EXISTS review_notes TEXT,
  ADD COLUMN IF NOT EXISTS athlete_email TEXT;

-- 2. Indexes for filtering by status, weight/age category
CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_status
  ON public.kyorugi_registrations(registration_status);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_weight_cat
  ON public.kyorugi_registrations(weight_category);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_age_cat
  ON public.kyorugi_registrations(age_category);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_competition
  ON public.kyorugi_registrations(competition_id);

-- 3. Helper function: check if current user is federation/ligue staff
CREATE OR REPLACE FUNCTION public.is_federation_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue')
  )
  OR public.is_super_admin()
$$;

-- 4. RLS: staff can read all kyorugi registrations
DROP POLICY IF EXISTS "staff_read_kyorugi_registrations" ON public.kyorugi_registrations;
CREATE POLICY "staff_read_kyorugi_registrations"
  ON public.kyorugi_registrations
  FOR SELECT
  TO authenticated
  USING (
    submitted_by = auth.uid()
    OR public.is_federation_staff()
  );

-- 5. RLS: staff can update (approve/reject) kyorugi registrations
DROP POLICY IF EXISTS "staff_update_kyorugi_registrations" ON public.kyorugi_registrations;
CREATE POLICY "staff_update_kyorugi_registrations"
  ON public.kyorugi_registrations
  FOR UPDATE
  TO authenticated
  USING (public.is_federation_staff())
  WITH CHECK (public.is_federation_staff());

-- 6. RLS: authenticated users can insert their own registrations
DROP POLICY IF EXISTS "users_insert_kyorugi_registrations" ON public.kyorugi_registrations;
CREATE POLICY "users_insert_kyorugi_registrations"
  ON public.kyorugi_registrations
  FOR INSERT
  TO authenticated
  WITH CHECK (submitted_by = auth.uid() OR public.is_federation_staff());
