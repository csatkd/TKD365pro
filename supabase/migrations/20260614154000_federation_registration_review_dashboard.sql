-- Federation Registration Review Dashboard
-- Adds rejection_reason and license_generated_at columns to public_registrations
-- These columns support the staff review workflow: approve/reject/generate license

-- Add rejection_reason column (separate from review_notes for clarity)
ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Add license_generated_at to track when license was issued post-approval
ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS license_generated_at TIMESTAMPTZ;

-- Index for fast filtering by status (staff dashboard primary query)
CREATE INDEX IF NOT EXISTS idx_public_registrations_status
  ON public.public_registrations (registration_status);

-- Index for created_at ordering
CREATE INDEX IF NOT EXISTS idx_public_registrations_created_at
  ON public.public_registrations (created_at DESC);

-- RLS: Allow federation/ligue staff to read and update all registrations
-- (existing RLS policies are preserved; we add staff-specific policies)

DROP POLICY IF EXISTS "staff_can_read_all_public_registrations" ON public.public_registrations;
CREATE POLICY "staff_can_read_all_public_registrations"
  ON public.public_registrations
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_can_update_public_registrations" ON public.public_registrations;
CREATE POLICY "staff_can_update_public_registrations"
  ON public.public_registrations
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "anyone_can_insert_public_registrations" ON public.public_registrations;
CREATE POLICY "anyone_can_insert_public_registrations"
  ON public.public_registrations
  FOR INSERT
  TO public
  WITH CHECK (true);
