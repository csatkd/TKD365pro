-- ─── License Registry + Bracket Workflow ────────────────────────────────────
-- 1. Creates license_registry table linked to public_registrations
-- 2. Adds bracket_id FK to bracket_approval_requests for end-to-end workflow
-- Timestamp: 20260614200000

-- ─── 1. License Registry ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.license_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID REFERENCES public.public_registrations(id) ON DELETE CASCADE,
  athlete_name TEXT NOT NULL,
  athlete_email TEXT NOT NULL,
  license_number TEXT NOT NULL UNIQUE,
  discipline TEXT,
  category TEXT,
  belt_grade TEXT,
  club_name TEXT,
  gender TEXT,
  date_of_birth DATE,
  issued_at TIMESTAMPTZ DEFAULT now(),
  issued_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  valid_until DATE,
  license_status TEXT DEFAULT 'active' CHECK (license_status IN ('active', 'suspended', 'expired', 'revoked')),
  pdf_generated BOOLEAN DEFAULT false,
  pdf_generated_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_license_registry_registration ON public.license_registry(registration_id);
CREATE INDEX IF NOT EXISTS idx_license_registry_email ON public.license_registry(athlete_email);
CREATE INDEX IF NOT EXISTS idx_license_registry_number ON public.license_registry(license_number);
CREATE INDEX IF NOT EXISTS idx_license_registry_status ON public.license_registry(license_status);
CREATE INDEX IF NOT EXISTS idx_license_registry_issued ON public.license_registry(issued_at DESC);

-- Enable RLS
ALTER TABLE public.license_registry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_license_registry" ON public.license_registry;
CREATE POLICY "staff_manage_license_registry"
ON public.license_registry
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

DROP POLICY IF EXISTS "athletes_read_own_license" ON public.license_registry;
CREATE POLICY "athletes_read_own_license"
ON public.license_registry
FOR SELECT
TO authenticated
USING (
  athlete_email = (
    SELECT email FROM public.user_profiles WHERE id = auth.uid()
  )
);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.update_license_registry_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_license_registry_updated_at ON public.license_registry;
CREATE TRIGGER trg_license_registry_updated_at
  BEFORE UPDATE ON public.license_registry
  FOR EACH ROW EXECUTE FUNCTION public.update_license_registry_updated_at();

-- ─── 2. Add bracket_id to bracket_approval_requests ──────────────────────────

ALTER TABLE public.bracket_approval_requests
  ADD COLUMN IF NOT EXISTS bracket_id UUID REFERENCES public.competition_brackets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bracket_approval_bracket_id ON public.bracket_approval_requests(bracket_id);

-- ─── 3. Add publication_status to competition_brackets ───────────────────────

ALTER TABLE public.competition_brackets
  ADD COLUMN IF NOT EXISTS publication_status TEXT DEFAULT 'draft' CHECK (publication_status IN ('draft', 'submitted', 'approved', 'published', 'rejected')),
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approval_request_id UUID REFERENCES public.bracket_approval_requests(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_competition_brackets_pub_status ON public.competition_brackets(publication_status);

-- ─── 4. Enable realtime on license_registry ──────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND tablename = 'license_registry'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.license_registry;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not add license_registry to realtime: %', SQLERRM;
END $$;
