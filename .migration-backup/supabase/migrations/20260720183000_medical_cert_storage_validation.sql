-- Medical Certificate Storage & Validation
-- Adds real storage columns to public_registrations and event_registrations

-- 1. Add medical cert columns to public_registrations
ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS medical_cert_url       TEXT,
  ADD COLUMN IF NOT EXISTS medical_cert_expiry    DATE,
  ADD COLUMN IF NOT EXISTS medical_cert_status    TEXT DEFAULT 'missing';

-- 2. Add medical cert columns to event_registrations (competition enrollment)
ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS medical_cert_url       TEXT,
  ADD COLUMN IF NOT EXISTS medical_cert_expiry    DATE,
  ADD COLUMN IF NOT EXISTS medical_cert_status    TEXT DEFAULT 'missing';

-- 3. Indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_public_reg_medical_cert_status
  ON public.public_registrations (medical_cert_status);

CREATE INDEX IF NOT EXISTS idx_event_reg_medical_cert_status
  ON public.event_registrations (medical_cert_status);

-- 4. Storage bucket RLS policies for athlete-certificates
-- (bucket already exists, add policies if missing)

DROP POLICY IF EXISTS "athletes_upload_own_cert" ON storage.objects;
CREATE POLICY "athletes_upload_own_cert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'athlete-certificates'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "athletes_read_own_cert" ON storage.objects;
CREATE POLICY "athletes_read_own_cert"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'athlete-certificates'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "athletes_update_own_cert" ON storage.objects;
CREATE POLICY "athletes_update_own_cert"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'athlete-certificates'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "staff_read_all_certs" ON storage.objects;
CREATE POLICY "staff_read_all_certs"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'athlete-certificates'
  );
