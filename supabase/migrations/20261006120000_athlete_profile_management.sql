-- Athlete Profile Management Page
-- Ensures all required columns, indexes, and RLS policies are in place
-- for the dedicated athlete profile management page

-- ── Ensure athletes table has needed columns ──────────────────────────────────
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS federation_notes TEXT,
  ADD COLUMN IF NOT EXISTS last_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT;

-- ── Ensure athlete_belt_history has all needed columns ────────────────────────
ALTER TABLE public.athlete_belt_history
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- ── Ensure generated_credentials has revoked_by column ───────────────────────
ALTER TABLE public.generated_credentials
  ADD COLUMN IF NOT EXISTS revoked_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- ── Indexes for performance ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_athletes_name_mgmt ON public.athletes(name);
CREATE INDEX IF NOT EXISTS idx_athletes_license_no_mgmt ON public.athletes(license_no);
CREATE INDEX IF NOT EXISTS idx_athletes_club_mgmt ON public.athletes(club);
CREATE INDEX IF NOT EXISTS idx_athletes_belt_mgmt ON public.athletes(belt);
CREATE INDEX IF NOT EXISTS idx_athletes_status_mgmt ON public.athletes(status);
CREATE INDEX IF NOT EXISTS idx_athlete_belt_history_athlete_id ON public.athlete_belt_history(athlete_id);
CREATE INDEX IF NOT EXISTS idx_generated_credentials_recipient ON public.generated_credentials(recipient_name);
CREATE INDEX IF NOT EXISTS idx_generated_credentials_template ON public.generated_credentials(template_id);

-- ── Enable RLS ────────────────────────────────────────────────────────────────
ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_belt_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credential_templates ENABLE ROW LEVEL SECURITY;

-- ── RLS Policies — athletes ───────────────────────────────────────────────────
DROP POLICY IF EXISTS "athletes_profile_mgmt_all" ON public.athletes;
CREATE POLICY "athletes_profile_mgmt_all"
ON public.athletes
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ── RLS Policies — athlete_belt_history ──────────────────────────────────────
DROP POLICY IF EXISTS "belt_history_authenticated_all" ON public.athlete_belt_history;
CREATE POLICY "belt_history_authenticated_all"
ON public.athlete_belt_history
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ── RLS Policies — credential_templates ──────────────────────────────────────
DROP POLICY IF EXISTS "credential_templates_read_all" ON public.credential_templates;
CREATE POLICY "credential_templates_read_all"
ON public.credential_templates
FOR SELECT
TO authenticated
USING (true);

-- ── RLS Policies — generated_credentials ─────────────────────────────────────
DROP POLICY IF EXISTS "generated_credentials_authenticated_all" ON public.generated_credentials;
CREATE POLICY "generated_credentials_authenticated_all"
ON public.generated_credentials
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ── Ensure credential_templates has sample data ───────────────────────────────
DO $$
DECLARE
  existing_user_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;

    IF existing_user_id IS NOT NULL THEN
      INSERT INTO public.credential_templates (id, name, template_type, description, created_by, created_at, updated_at)
      VALUES
        (gen_random_uuid(), 'Licence Fédérale', 'certificate', 'Certificat de licence fédérale annuelle', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Badge Compétiteur', 'badge', 'Badge officiel pour les compétitions nationales', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Accréditation Nationale', 'accreditation', 'Accréditation pour les événements nationaux', existing_user_id, now(), now())
      ON CONFLICT (id) DO NOTHING;
    ELSE
      RAISE NOTICE 'No existing users found. Skipping credential template sample data.';
    END IF;
  ELSE
    RAISE NOTICE 'Table user_profiles does not exist. Skipping sample data.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
