-- ─── Trainer Tracking Module ─────────────────────────────────────────────────
-- Tables: trainer_profiles, trainer_availability

-- ─── Types ───────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.trainer_availability_status CASCADE;
CREATE TYPE public.trainer_availability_status AS ENUM ('disponible', 'indisponible', 'sous réserve');

DROP TYPE IF EXISTS public.trainer_expertise CASCADE;
CREATE TYPE public.trainer_expertise AS ENUM ('Kyorugi', 'Poomsae', 'Casse', 'Arbitrage', 'Coaching', 'Multidiscipline');

DROP TYPE IF EXISTS public.trainer_grade CASCADE;
CREATE TYPE public.trainer_grade AS ENUM ('1er Dan', '2ème Dan', '3ème Dan', '4ème Dan', '5ème Dan', '6ème Dan', '7ème Dan', '8ème Dan', '9ème Dan');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.trainer_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  club_name TEXT DEFAULT '',
  grade public.trainer_grade DEFAULT '3ème Dan'::public.trainer_grade,
  expertise public.trainer_expertise[] DEFAULT ARRAY['Kyorugi'::public.trainer_expertise],
  bio TEXT DEFAULT '',
  certifications TEXT DEFAULT '',
  national_license TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.trainer_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES public.trainer_profiles(id) ON DELETE CASCADE,
  date_start TEXT NOT NULL DEFAULT '',
  date_end TEXT NOT NULL DEFAULT '',
  status public.trainer_availability_status NOT NULL DEFAULT 'disponible'::public.trainer_availability_status,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_trainer_profiles_is_active ON public.trainer_profiles(is_active);
CREATE INDEX IF NOT EXISTS idx_trainer_profiles_user_id ON public.trainer_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_trainer_availability_trainer_id ON public.trainer_availability(trainer_id);
CREATE INDEX IF NOT EXISTS idx_trainer_availability_status ON public.trainer_availability(status);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.trainer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "trainer_profiles_public_read" ON public.trainer_profiles;
CREATE POLICY "trainer_profiles_public_read"
ON public.trainer_profiles FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "trainer_profiles_staff_write" ON public.trainer_profiles;
CREATE POLICY "trainer_profiles_staff_write"
ON public.trainer_profiles FOR ALL TO authenticated
USING (created_by = auth.uid())
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "trainer_availability_read" ON public.trainer_availability;
CREATE POLICY "trainer_availability_read"
ON public.trainer_availability FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "trainer_availability_write" ON public.trainer_availability;
CREATE POLICY "trainer_availability_write"
ON public.trainer_availability FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  existing_user_id UUID;
  trainer1_id UUID := gen_random_uuid();
  trainer2_id UUID := gen_random_uuid();
  trainer3_id UUID := gen_random_uuid();
  trainer4_id UUID := gen_random_uuid();
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;

    IF existing_user_id IS NOT NULL THEN
      INSERT INTO public.trainer_profiles (id, full_name, email, phone, club_name, grade, expertise, bio, certifications, national_license, is_active, created_by)
      VALUES
        (trainer1_id, 'Maître Kim Sung-Ho', 'kim.sungho@fat.dz', '+213 555 001 001', 'Centre Technique National', '7ème Dan'::public.trainer_grade, ARRAY['Kyorugi'::public.trainer_expertise, 'Multidiscipline'::public.trainer_expertise], 'Formateur national certifié WT avec 20 ans d''expérience. Spécialiste Kyorugi et préparation physique.', 'Licence Formateur WT Grade A, Certificat Entraîneur National', 'FN-2019-0042', true, existing_user_id),
        (trainer2_id, 'Maître Park Ji-Young', 'park.jiyoung@fat.dz', '+213 555 002 002', 'Club Sportif Oran', '6ème Dan'::public.trainer_grade, ARRAY['Poomsae'::public.trainer_expertise, 'Coaching'::public.trainer_expertise], 'Experte en Poomsae de compétition et formes olympiques. Médaillée aux championnats d''Afrique.', 'Licence Formateur Poomsae WT, Juge International Poomsae', 'FN-2020-0078', true, existing_user_id),
        (trainer3_id, 'Directeur Technique National', 'dtn@fat.dz', '+213 555 003 003', 'Fédération Algérienne de Taekwondo', '8ème Dan'::public.trainer_grade, ARRAY['Arbitrage'::public.trainer_expertise, 'Multidiscipline'::public.trainer_expertise], 'Directeur technique fédéral. Responsable de la formation des arbitres et des cadres techniques.', 'Arbitre International WT Grade A, Formateur Arbitres Certifié', 'FN-2015-0011', true, existing_user_id),
        (trainer4_id, 'Coach Rachid Benali', 'r.benali@fat.dz', '+213 555 004 004', 'Association TKD Constantine', '4ème Dan'::public.trainer_grade, ARRAY['Kyorugi'::public.trainer_expertise, 'Coaching'::public.trainer_expertise], 'Coach spécialisé dans la préparation des jeunes compétiteurs. Formateur régional agréé.', 'Licence Formateur Régional, Certificat Coaching Sportif', 'FR-2022-0134', true, existing_user_id)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.trainer_availability (trainer_id, date_start, date_end, status, notes)
      VALUES
        (trainer1_id, '2026-07-01', '2026-07-31', 'disponible'::public.trainer_availability_status, 'Disponible pour stages nationaux en juillet'),
        (trainer1_id, '2026-08-01', '2026-08-15', 'indisponible'::public.trainer_availability_status, 'Déplacement international — Championnats du Monde'),
        (trainer2_id, '2026-06-15', '2026-07-15', 'disponible'::public.trainer_availability_status, 'Disponible pour stages régionaux et nationaux'),
        (trainer2_id, '2026-07-20', '2026-07-25', 'sous réserve'::public.trainer_availability_status, 'Sous réserve de confirmation du calendrier fédéral'),
        (trainer3_id, '2026-06-01', '2026-06-30', 'indisponible'::public.trainer_availability_status, 'Stage arbitrage en cours — Constantine'),
        (trainer3_id, '2026-07-01', '2026-09-30', 'disponible'::public.trainer_availability_status, 'Disponible pour missions fédérales'),
        (trainer4_id, '2026-06-01', '2026-08-31', 'disponible'::public.trainer_availability_status, 'Disponible toute la saison estivale')
      ON CONFLICT (id) DO NOTHING;
    ELSE
      RAISE NOTICE 'No existing users found. Skipping mock data.';
    END IF;
  ELSE
    RAISE NOTICE 'Table user_profiles does not exist. Skipping mock data.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
