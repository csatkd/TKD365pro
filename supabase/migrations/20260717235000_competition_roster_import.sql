-- ─── Competition Roster Import Table ─────────────────────────────────────────
-- Stores athlete roster rows imported during competition creation wizard

CREATE TABLE IF NOT EXISTS public.competition_roster_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  license_no TEXT,
  club_name TEXT,
  belt TEXT,
  category TEXT,
  gender TEXT,
  birth_date DATE,
  email TEXT,
  phone TEXT,
  import_status TEXT DEFAULT 'ok',
  imported_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_competition_roster_imports_competition_id
  ON public.competition_roster_imports(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_roster_imports_license_no
  ON public.competition_roster_imports(license_no);

ALTER TABLE public.competition_roster_imports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_roster_imports" ON public.competition_roster_imports;
CREATE POLICY "staff_manage_roster_imports"
  ON public.competition_roster_imports
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (
          up.role IN ('federation'::public.federation_role, 'ligue'::public.federation_role)
          OR up.is_super_admin = true
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (
          up.role IN ('federation'::public.federation_role, 'ligue'::public.federation_role)
          OR up.is_super_admin = true
        )
    )
  );

DROP POLICY IF EXISTS "public_read_roster_imports" ON public.competition_roster_imports;
CREATE POLICY "public_read_roster_imports"
  ON public.competition_roster_imports
  FOR SELECT
  TO authenticated
  USING (true);
