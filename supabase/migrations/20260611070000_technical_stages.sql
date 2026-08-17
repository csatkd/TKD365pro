-- ─── Technical Stages Module ─────────────────────────────────────────────────
-- Tables: technical_stages, stage_registrations

-- ─── Types ───────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.stage_status CASCADE;
CREATE TYPE public.stage_status AS ENUM ('planifié', 'en cours', 'terminé', 'annulé');

DROP TYPE IF EXISTS public.stage_type CASCADE;
CREATE TYPE public.stage_type AS ENUM ('Kyorugi', 'Poomsae', 'Casse', 'Arbitrage', 'Coaching', 'Multidiscipline');

DROP TYPE IF EXISTS public.stage_level CASCADE;
CREATE TYPE public.stage_level AS ENUM ('Club', 'Régional', 'National', 'International');

DROP TYPE IF EXISTS public.stage_registration_status CASCADE;
CREATE TYPE public.stage_registration_status AS ENUM ('en attente', 'confirmé', 'présent', 'absent', 'annulé');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.technical_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  stage_type public.stage_type NOT NULL DEFAULT 'Kyorugi'::public.stage_type,
  level public.stage_level NOT NULL DEFAULT 'Régional'::public.stage_level,
  status public.stage_status NOT NULL DEFAULT 'planifié'::public.stage_status,
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  organizer TEXT NOT NULL DEFAULT '',
  instructor TEXT NOT NULL DEFAULT '',
  max_participants INTEGER NOT NULL DEFAULT 30,
  description TEXT NOT NULL DEFAULT '',
  certification_level TEXT DEFAULT '',
  price NUMERIC(10,2) DEFAULT 0,
  target_audience TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.stage_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id UUID NOT NULL REFERENCES public.technical_stages(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  participant_name TEXT NOT NULL DEFAULT '',
  participant_email TEXT DEFAULT '',
  club_name TEXT DEFAULT '',
  belt_level TEXT DEFAULT '',
  role_label TEXT DEFAULT '',
  status public.stage_registration_status NOT NULL DEFAULT 'en attente'::public.stage_registration_status,
  notes TEXT DEFAULT '',
  registered_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_technical_stages_status ON public.technical_stages(status);
CREATE INDEX IF NOT EXISTS idx_technical_stages_stage_type ON public.technical_stages(stage_type);
CREATE INDEX IF NOT EXISTS idx_technical_stages_created_by ON public.technical_stages(created_by);
CREATE INDEX IF NOT EXISTS idx_stage_registrations_stage_id ON public.stage_registrations(stage_id);
CREATE INDEX IF NOT EXISTS idx_stage_registrations_user_id ON public.stage_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_stage_registrations_status ON public.stage_registrations(status);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.technical_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stages_public_read" ON public.technical_stages;
CREATE POLICY "stages_public_read"
ON public.technical_stages FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "stages_staff_write" ON public.technical_stages;
CREATE POLICY "stages_staff_write"
ON public.technical_stages FOR ALL TO authenticated
USING (created_by = auth.uid())
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "stage_registrations_read" ON public.stage_registrations;
CREATE POLICY "stage_registrations_read"
ON public.stage_registrations FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "stage_registrations_manage_own" ON public.stage_registrations;
CREATE POLICY "stage_registrations_manage_own"
ON public.stage_registrations FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  existing_user_id UUID;
  stage1_id UUID := gen_random_uuid();
  stage2_id UUID := gen_random_uuid();
  stage3_id UUID := gen_random_uuid();
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;

    IF existing_user_id IS NOT NULL THEN
      INSERT INTO public.technical_stages (id, title, stage_type, level, status, start_date, end_date, location, organizer, instructor, max_participants, description, certification_level, price, target_audience, created_by)
      VALUES
        (stage1_id, 'Stage Kyorugi — Techniques Avancées', 'Kyorugi'::public.stage_type, 'National'::public.stage_level, 'planifié'::public.stage_status, '2026-07-15', '2026-07-17', 'Palais des Sports, Alger', 'Fédération Algérienne de Taekwondo', 'Maître Kim Sung-Ho', 40, 'Stage intensif de 3 jours axé sur les techniques de combat avancées, la stratégie de match et la préparation physique spécifique au Kyorugi.', 'Certificat National Kyorugi Avancé', 5000, 'Ceintures noires 1er à 4ème Dan, compétiteurs nationaux', existing_user_id),
        (stage2_id, 'Stage Poomsae — Formes Olympiques', 'Poomsae'::public.stage_type, 'Régional'::public.stage_level, 'en cours'::public.stage_status, '2026-06-10', '2026-06-12', 'Salle Omnisports, Oran', 'Ligue de Taekwondo d''Oran', 'Maître Park Ji-Young', 25, 'Formation approfondie sur les formes olympiques Taegeuk et Poomsae de compétition. Accent sur la précision technique et l''expression artistique.', 'Certificat Régional Poomsae', 3500, 'Ceintures bleues et supérieures, tous niveaux compétition', existing_user_id),
        (stage3_id, 'Stage Arbitrage — Certification Nationale', 'Arbitrage'::public.stage_type, 'National'::public.stage_level, 'terminé'::public.stage_status, '2026-05-20', '2026-05-22', 'Centre Technique National, Constantine', 'Commission Arbitrage FAT', 'Directeur Technique National', 20, 'Stage de formation et certification pour arbitres nationaux. Programme théorique et pratique conforme aux règles WT.', 'Licence Arbitre National Grade B', 2000, 'Arbitres régionaux souhaitant obtenir la certification nationale', existing_user_id)
      ON CONFLICT (id) DO NOTHING;

      -- Add some registrations for stage 1
      INSERT INTO public.stage_registrations (stage_id, user_id, participant_name, participant_email, club_name, belt_level, role_label, status, notes)
      VALUES
        (stage1_id, existing_user_id, 'Ahmed Benali', 'ahmed.benali@example.com', 'Club Olympique Alger', '2ème Dan', 'Athlète', 'confirmé'::public.stage_registration_status, 'Compétiteur national catégorie -80kg'),
        (stage1_id, existing_user_id, 'Fatima Zahra Khelil', 'fz.khelil@example.com', 'Club Sportif Oran', '1er Dan', 'Athlète', 'en attente'::public.stage_registration_status, ''),
        (stage2_id, existing_user_id, 'Karim Messaoudi', 'k.messaoudi@example.com', 'Association TKD Constantine', 'Ceinture Bleue', 'Athlète', 'présent'::public.stage_registration_status, 'Participant actif')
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
