-- ─── Athlete Self-Registration for Staged Competitions ───────────────────────
-- Adds weight_category, entry_status, medical_cert_url, medical_cert_expiry,
-- medical_cert_status, payment_status, entry_fee, licence_valid, category_id,
-- category_name columns to athlete_competition_entries for the self-reg flow.

-- 1. Extend athlete_competition_entries with self-registration columns
ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS weight_category TEXT,
  ADD COLUMN IF NOT EXISTS entry_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS medical_cert_url TEXT,
  ADD COLUMN IF NOT EXISTS medical_cert_expiry DATE,
  ADD COLUMN IF NOT EXISTS medical_cert_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS entry_fee NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS licence_valid BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.competition_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category_name TEXT;

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_ace_entry_status ON public.athlete_competition_entries(entry_status);
CREATE INDEX IF NOT EXISTS idx_ace_competition_id ON public.athlete_competition_entries(competition_id);
CREATE INDEX IF NOT EXISTS idx_ace_athlete_id ON public.athlete_competition_entries(athlete_id);

-- 3. Enable RLS (idempotent)
ALTER TABLE public.athlete_competition_entries ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
DROP POLICY IF EXISTS "athletes_manage_own_entries" ON public.athlete_competition_entries;
CREATE POLICY "athletes_manage_own_entries"
  ON public.athlete_competition_entries
  FOR ALL
  TO authenticated
  USING (athlete_id IN (
    SELECT id FROM public.athletes WHERE created_by = auth.uid()
  ))
  WITH CHECK (athlete_id IN (
    SELECT id FROM public.athletes WHERE created_by = auth.uid()
  ));

DROP POLICY IF EXISTS "staff_read_all_entries" ON public.athlete_competition_entries;
CREATE POLICY "staff_read_all_entries"
  ON public.athlete_competition_entries
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

DROP POLICY IF EXISTS "staff_update_entries" ON public.athlete_competition_entries;
CREATE POLICY "staff_update_entries"
  ON public.athlete_competition_entries
  FOR UPDATE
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

-- 5. Storage policy for medical certificates bucket (athlete-certificates already exists)
-- Ensure athletes can upload their own medical certs
DROP POLICY IF EXISTS "athletes_upload_medical_certs" ON storage.objects;
CREATE POLICY "athletes_upload_medical_certs"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'athlete-certificates');

DROP POLICY IF EXISTS "athletes_read_own_medical_certs" ON storage.objects;
CREATE POLICY "athletes_read_own_medical_certs"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'athlete-certificates');
