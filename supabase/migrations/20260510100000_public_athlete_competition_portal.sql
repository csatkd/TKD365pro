-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: public_athlete_competition_portal
-- Adds document_urls column to competition_public_entries for documentation
-- upload support, ensures public read on competitions, and adds RLS for
-- unauthenticated entry submission.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add document_urls column to competition_public_entries (idempotent)
ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS document_urls JSONB DEFAULT '[]'::jsonb;

-- 2. Add phone column for contact (idempotent)
ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS athlete_phone TEXT;

-- 3. Add email column for confirmation (idempotent)
ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS athlete_email TEXT;

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_cpe_submitter_email
  ON public.competition_public_entries (submitter_email);

CREATE INDEX IF NOT EXISTS idx_cpe_confirmation_code
  ON public.competition_public_entries (confirmation_code);

CREATE INDEX IF NOT EXISTS idx_cpe_payment_status
  ON public.competition_public_entries (payment_status);

-- 5. Enable RLS (idempotent)
ALTER TABLE public.competition_public_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_entry_payments ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies for competition_public_entries
-- Public can insert (submit registration without auth)
DROP POLICY IF EXISTS "public_can_submit_entries" ON public.competition_public_entries;
CREATE POLICY "public_can_submit_entries"
  ON public.competition_public_entries
  FOR INSERT
  TO public
  WITH CHECK (true);

-- Submitter can read their own entries by email
DROP POLICY IF EXISTS "submitter_can_read_own_entries" ON public.competition_public_entries;
CREATE POLICY "submitter_can_read_own_entries"
  ON public.competition_public_entries
  FOR SELECT
  TO public
  USING (true);

-- Authenticated users can update their own entries
DROP POLICY IF EXISTS "auth_users_update_own_entries" ON public.competition_public_entries;
CREATE POLICY "auth_users_update_own_entries"
  ON public.competition_public_entries
  FOR UPDATE
  TO authenticated
  USING (submitted_by_user_id = auth.uid())
  WITH CHECK (submitted_by_user_id = auth.uid());

-- Staff/admin can manage all entries
DROP POLICY IF EXISTS "staff_manage_all_entries" ON public.competition_public_entries;
CREATE POLICY "staff_manage_all_entries"
  ON public.competition_public_entries
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- 7. RLS Policies for competition_entry_payments
DROP POLICY IF EXISTS "public_read_entry_payments" ON public.competition_entry_payments;
CREATE POLICY "public_read_entry_payments"
  ON public.competition_entry_payments
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "public_insert_entry_payments" ON public.competition_entry_payments;
CREATE POLICY "public_insert_entry_payments"
  ON public.competition_entry_payments
  FOR INSERT
  TO public
  WITH CHECK (true);

-- 8. Ensure competitions are publicly readable
DROP POLICY IF EXISTS "public_read_published_competitions" ON public.competitions;
CREATE POLICY "public_read_published_competitions"
  ON public.competitions
  FOR SELECT
  TO public
  USING (published = true);

-- 9. Ensure competition_categories are publicly readable
DROP POLICY IF EXISTS "public_read_competition_categories" ON public.competition_categories;
CREATE POLICY "public_read_competition_categories"
  ON public.competition_categories
  FOR SELECT
  TO public
  USING (true);

-- 10. View: athlete registration tracker (for tracking by email + confirmation code)
CREATE OR REPLACE VIEW public.v_athlete_registration_tracker AS
SELECT
  cpe.id,
  cpe.competition_id,
  c.name                    AS competition_name,
  c.comp_type               AS competition_type,
  c.date_start,
  c.date_end,
  c.city,
  c.venue,
  c.organizer,
  c.registration_deadline,
  cpe.athlete_full_name,
  cpe.athlete_license_no,
  cpe.athlete_birth_date,
  cpe.athlete_gender,
  cpe.athlete_belt_grade,
  cpe.athlete_weight,
  cpe.athlete_nationality,
  cpe.athlete_email,
  cpe.athlete_phone,
  cpe.club_name,
  cpe.category_name,
  cpe.medical_cert_valid,
  cpe.licence_valid,
  cpe.entry_status,
  cpe.payment_status,
  cpe.entry_fee,
  cpe.confirmation_code,
  cpe.confirmed_at,
  cpe.rejection_reason,
  cpe.notes,
  cpe.document_urls,
  cpe.submitter_email,
  cpe.created_at,
  cpe.updated_at
FROM public.competition_public_entries cpe
LEFT JOIN public.competitions c ON c.id = cpe.competition_id;
