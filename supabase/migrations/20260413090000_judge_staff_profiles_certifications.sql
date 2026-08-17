-- Migration: Judge Staff Profiles & Certifications
-- Timestamp: 20260413090000

-- ─── Judge profiles table ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.judge_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  club_affiliation TEXT,
  ligue_region TEXT,
  judge_grade TEXT NOT NULL DEFAULT 'national' CHECK (judge_grade IN ('regional', 'national', 'international', 'wtf_certified')),
  specialization TEXT NOT NULL DEFAULT 'kyorugi' CHECK (specialization IN ('kyorugi', 'poomsae', 'both')),
  license_number TEXT,
  license_expiry DATE,
  is_active BOOLEAN DEFAULT true,
  notes TEXT,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_judge_profiles_user ON public.judge_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_judge_profiles_grade ON public.judge_profiles(judge_grade);
CREATE INDEX IF NOT EXISTS idx_judge_profiles_active ON public.judge_profiles(is_active);

-- ─── Judge certifications table ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.judge_certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  judge_profile_id UUID REFERENCES public.judge_profiles(id) ON DELETE CASCADE,
  certification_name TEXT NOT NULL,
  issuing_body TEXT NOT NULL DEFAULT 'FITKD',
  certification_level TEXT NOT NULL DEFAULT 'national' CHECK (certification_level IN ('club', 'regional', 'national', 'continental', 'international')),
  issued_date DATE NOT NULL,
  expiry_date DATE,
  certificate_number TEXT,
  is_valid BOOLEAN DEFAULT true,
  document_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_judge_certifications_judge ON public.judge_certifications(judge_profile_id);
CREATE INDEX IF NOT EXISTS idx_judge_certifications_valid ON public.judge_certifications(is_valid);
CREATE INDEX IF NOT EXISTS idx_judge_certifications_expiry ON public.judge_certifications(expiry_date);

-- ─── Updated_at trigger function ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_judge_staff_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS judge_profiles_updated_at ON public.judge_profiles;
CREATE TRIGGER judge_profiles_updated_at
BEFORE UPDATE ON public.judge_profiles
FOR EACH ROW EXECUTE FUNCTION public.set_judge_staff_updated_at();

DROP TRIGGER IF EXISTS judge_certifications_updated_at ON public.judge_certifications;
CREATE TRIGGER judge_certifications_updated_at
BEFORE UPDATE ON public.judge_certifications
FOR EACH ROW EXECUTE FUNCTION public.set_judge_staff_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.judge_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_certifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "judge_profiles_public_read" ON public.judge_profiles;
CREATE POLICY "judge_profiles_public_read"
ON public.judge_profiles FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "judge_profiles_auth_write" ON public.judge_profiles;
CREATE POLICY "judge_profiles_auth_write"
ON public.judge_profiles FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "judge_certifications_public_read" ON public.judge_certifications;
CREATE POLICY "judge_certifications_public_read"
ON public.judge_certifications FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "judge_certifications_auth_write" ON public.judge_certifications;
CREATE POLICY "judge_certifications_auth_write"
ON public.judge_certifications FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- ─── Sample data ──────────────────────────────────────────────────────────────
DO $$
DECLARE
  j1 UUID := gen_random_uuid();
  j2 UUID := gen_random_uuid();
  j3 UUID := gen_random_uuid();
  j4 UUID := gen_random_uuid();
  j5 UUID := gen_random_uuid();
  comp_id UUID;
BEGIN
  -- Insert judge profiles
  INSERT INTO public.judge_profiles (id, full_name, email, phone, club_affiliation, ligue_region, judge_grade, specialization, license_number, license_expiry, is_active)
  VALUES
    (j1, 'Kouamé Brou Sylvain', 'k.brou@fitkd.ci', '+225 07 11 22 33', 'Club Olympique Abidjan', 'Ligue Abidjan', 'international', 'both', 'FITKD-J-001', '2027-06-30', true),
    (j2, 'Adjoua Marie-Claire', 'a.marie@fitkd.ci', '+225 05 44 55 66', 'Académie TKD Cocody', 'Ligue Abidjan', 'national', 'kyorugi', 'FITKD-J-002', '2026-12-31', true),
    (j3, 'N''Goran Konan Hervé', 'n.konan@fitkd.ci', '+225 01 77 88 99', 'Sporting Club Bouaké', 'Ligue Vallée du Bandama', 'national', 'poomsae', 'FITKD-J-003', '2026-09-30', true),
    (j4, 'Traoré Aminata Bintou', 't.aminata@fitkd.ci', '+225 07 22 33 44', 'Club TKD Yamoussoukro', 'Ligue Lacs', 'regional', 'kyorugi', 'FITKD-J-004', '2025-12-31', true),
    (j5, 'Diallo Mamadou Sékou', 'd.mamadou@fitkd.ci', '+225 05 55 66 77', 'Club TKD San-Pédro', 'Ligue Bas-Sassandra', 'wtf_certified', 'both', 'FITKD-J-005', '2028-03-31', true)
  ON CONFLICT (id) DO NOTHING;

  -- Insert certifications
  INSERT INTO public.judge_certifications (judge_profile_id, certification_name, issuing_body, certification_level, issued_date, expiry_date, certificate_number, is_valid)
  VALUES
    (j1, 'Juge International WT', 'World Taekwondo', 'international', '2022-03-15', '2027-03-15', 'WT-INT-2022-0341', true),
    (j1, 'Arbitre Poomsae Niveau A', 'FITKD', 'national', '2021-07-20', '2026-07-20', 'FITKD-CERT-2021-P001', true),
    (j2, 'Juge National Kyorugi', 'FITKD', 'national', '2023-01-10', '2026-01-10', 'FITKD-CERT-2023-K002', true),
    (j2, 'Formation Anti-Dopage', 'FITKD', 'national', '2023-05-05', '2025-05-05', 'FITKD-AD-2023-002', false),
    (j3, 'Juge National Poomsae', 'FITKD', 'national', '2022-09-18', '2026-09-18', 'FITKD-CERT-2022-P003', true),
    (j4, 'Juge Régional Kyorugi', 'FITKD', 'regional', '2024-02-28', '2025-12-31', 'FITKD-CERT-2024-R004', true),
    (j5, 'Juge WT Certifié', 'World Taekwondo', 'international', '2020-11-01', '2028-03-31', 'WT-CERT-2020-0512', true),
    (j5, 'Superviseur Compétitions', 'FITKD', 'national', '2023-08-15', '2026-08-15', 'FITKD-SUP-2023-005', true)
  ON CONFLICT (id) DO NOTHING;

  -- Link some judge_assignments to judge profiles if competitions exist
  SELECT id INTO comp_id FROM public.competitions LIMIT 1;
  IF comp_id IS NOT NULL THEN
    INSERT INTO public.judge_assignments (competition_id, judge_name, judge_role, tatami_number, session_label, assignment_status, conflict_flag)
    VALUES
      (comp_id, 'Kouamé Brou Sylvain', 'superviseur', 1, 'Matin — Session 1', 'confirmed', false),
      (comp_id, 'Adjoua Marie-Claire', 'juge_central', 1, 'Matin — Session 1', 'confirmed', false),
      (comp_id, 'N''Goran Konan Hervé', 'juge_poomsae', 2, 'Après-midi — Session 1', 'assigned', false),
      (comp_id, 'Traoré Aminata Bintou', 'juge_lateral_1', 1, 'Matin — Session 2', 'assigned', false),
      (comp_id, 'Diallo Mamadou Sékou', 'juge_central', 3, 'Soirée', 'confirmed', false)
    ON CONFLICT (id) DO NOTHING;
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
