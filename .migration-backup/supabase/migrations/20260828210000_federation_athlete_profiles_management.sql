-- Federation Athlete Profiles Management
-- Adds indexes and RLS policies to support federation staff athlete management page

-- Ensure athletes table has needed columns (add if missing)
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS federation_notes TEXT,
  ADD COLUMN IF NOT EXISTS last_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_athletes_name ON public.athletes(name);
CREATE INDEX IF NOT EXISTS idx_athletes_license_no ON public.athletes(license_no);
CREATE INDEX IF NOT EXISTS idx_athletes_club ON public.athletes(club);
CREATE INDEX IF NOT EXISTS idx_athletes_belt ON public.athletes(belt);
CREATE INDEX IF NOT EXISTS idx_athletes_status ON public.athletes(status);
CREATE INDEX IF NOT EXISTS idx_athletes_license_status ON public.athletes(license_status);
CREATE INDEX IF NOT EXISTS idx_athletes_ligue ON public.athletes(ligue);

-- Enable RLS
ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;

-- RLS Policies
DROP POLICY IF EXISTS "athletes_federation_staff_all" ON public.athletes;
CREATE POLICY "athletes_federation_staff_all"
ON public.athletes
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Sample athlete data for demonstration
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
      INSERT INTO public.athletes (
        id, name, license_no, club, ligue, belt, status, age, gender,
        weight, category, coach, phone, email, join_date,
        license_status, license_expiry_date, created_by,
        created_at, updated_at
      ) VALUES
        (gen_random_uuid(), 'Ahmed Benali', 'TKD-2024-001', 'Club Atlas Casablanca', 'Ligue Casablanca',
         'bleue', 'actif', 17, 'H', '58', 'Cadet -58kg', 'Hassan Alami',
         '+212600000001', 'ahmed.benali@email.com', '2022-09-01',
         'active', '2025-12-31', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Fatima Zahra Idrissi', 'TKD-2024-002', 'Club Atlas Casablanca', 'Ligue Casablanca',
         'verte', 'actif', 19, 'F', '49', 'Junior -49kg', 'Hassan Alami',
         '+212600000002', 'fatima.idrissi@email.com', '2021-09-01',
         'active', '2025-12-31', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Youssef Tazi', 'TKD-2024-003', 'Club Marrakech TKD', 'Ligue Marrakech',
         'rouge', 'actif', 22, 'H', '68', 'Senior -68kg', 'Karim Bennis',
         '+212600000003', 'youssef.tazi@email.com', '2019-09-01',
         'active', '2025-12-31', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Sara Moussaoui', 'TKD-2024-004', 'Club Rabat Champions', 'Ligue Rabat',
         '1dan', 'actif', 24, 'F', '57', 'Senior -57kg', 'Nadia Cherkaoui',
         '+212600000004', 'sara.moussaoui@email.com', '2018-09-01',
         'active', '2025-12-31', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Khalid Ouhssain', 'TKD-2024-005', 'Club Fes TKD', 'Ligue Fes',
         'bleue', 'inactif', 16, 'H', '45', 'Cadet -45kg', 'Omar Filali',
         '+212600000005', 'khalid.ouhssain@email.com', '2023-01-15',
         'expired', '2024-12-31', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Nadia Berrada', 'TKD-2024-006', 'Club Agadir TKD', 'Ligue Souss',
         'orange', 'actif', 14, 'F', '37', 'Minime -37kg', 'Aicha Lahlou',
         '+212600000006', 'nadia.berrada@email.com', '2023-06-01',
         'active', '2025-12-31', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Mehdi Lahlou', 'TKD-2024-007', 'Club Tanger Elite', 'Ligue Nord',
         '2dan', 'actif', 28, 'H', '80', 'Senior -80kg', 'Rachid Mansouri',
         '+212600000007', 'mehdi.lahlou@email.com', '2015-09-01',
         'active', '2025-12-31', existing_user_id, now(), now()),
        (gen_random_uuid(), 'Zineb Alaoui', 'TKD-2024-008', 'Club Meknes TKD', 'Ligue Meknes',
         'rouge', 'suspendu', 21, 'F', '62', 'Senior -62kg', 'Fatima Zahra Benali',
         '+212600000008', 'zineb.alaoui@email.com', '2020-09-01',
         'suspended', '2025-12-31', existing_user_id, now(), now())
      ON CONFLICT (license_no) DO NOTHING;
    ELSE
      RAISE NOTICE 'No existing users found. Skipping sample athlete data.';
    END IF;
  ELSE
    RAISE NOTICE 'Table user_profiles does not exist. Skipping sample athlete data.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
