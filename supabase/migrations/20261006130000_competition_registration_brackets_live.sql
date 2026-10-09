-- ============================================================
-- Competition Registration, Bracket Generation & Live Results
-- ============================================================

-- Table: competition_athlete_registrations
-- Stores athlete registrations per competition, grouped by category and belt level
CREATE TABLE IF NOT EXISTS public.competition_athlete_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  athlete_name TEXT NOT NULL,
  athlete_license TEXT,
  athlete_club TEXT DEFAULT '',
  belt_level TEXT NOT NULL DEFAULT 'blanche',
  age_category TEXT NOT NULL DEFAULT '',
  weight_category TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'H' CHECK (gender = ANY (ARRAY['H', 'F', 'Mixte'])),
  discipline TEXT NOT NULL DEFAULT 'kyorugi' CHECK (discipline = ANY (ARRAY['kyorugi', 'poomsae', 'casse'])),
  registration_status TEXT NOT NULL DEFAULT 'pending' CHECK (registration_status = ANY (ARRAY['pending', 'approved', 'rejected', 'waitlisted'])),
  notes TEXT DEFAULT '',
  registered_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_car_competition_id ON public.competition_athlete_registrations(competition_id);
CREATE INDEX IF NOT EXISTS idx_car_athlete_id ON public.competition_athlete_registrations(athlete_id);
CREATE INDEX IF NOT EXISTS idx_car_belt_level ON public.competition_athlete_registrations(belt_level);
CREATE INDEX IF NOT EXISTS idx_car_age_category ON public.competition_athlete_registrations(age_category);
CREATE INDEX IF NOT EXISTS idx_car_discipline ON public.competition_athlete_registrations(discipline);

ALTER TABLE public.competition_athlete_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "car_public_read" ON public.competition_athlete_registrations;
CREATE POLICY "car_public_read"
  ON public.competition_athlete_registrations
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "car_auth_insert" ON public.competition_athlete_registrations;
CREATE POLICY "car_auth_insert"
  ON public.competition_athlete_registrations
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "car_auth_update" ON public.competition_athlete_registrations;
CREATE POLICY "car_auth_update"
  ON public.competition_athlete_registrations
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "car_auth_delete" ON public.competition_athlete_registrations;
CREATE POLICY "car_auth_delete"
  ON public.competition_athlete_registrations
  FOR DELETE TO authenticated USING (true);

-- Enable realtime on key tables
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_athlete_registrations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_athlete_registrations;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'kyorugi_match_pairings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.kyorugi_match_pairings;
  END IF;
END $$;

-- Seed sample registrations if competitions exist
DO $$
DECLARE
  v_comp_id UUID;
  v_athlete_id UUID;
  v_athlete_name TEXT;
  v_athlete_license TEXT;
  v_athlete_club TEXT;
  v_athlete_belt TEXT;
BEGIN
  SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
  IF v_comp_id IS NULL THEN
    RAISE NOTICE 'No competitions found, skipping seed data';
    RETURN;
  END IF;

  -- Insert sample registrations using existing athletes if available
  FOR v_athlete_id, v_athlete_name, v_athlete_license, v_athlete_club, v_athlete_belt IN
    SELECT id, name, license_no, club, belt::text FROM public.athletes LIMIT 6
  LOOP
    INSERT INTO public.competition_athlete_registrations (
      competition_id, athlete_id, athlete_name, athlete_license, athlete_club,
      belt_level, age_category, weight_category, gender, discipline, registration_status
    ) VALUES (
      v_comp_id,
      v_athlete_id,
      v_athlete_name,
      COALESCE(v_athlete_license, ''),
      COALESCE(v_athlete_club, ''),
      COALESCE(v_athlete_belt, 'blanche'),
      CASE WHEN (SELECT age FROM public.athletes WHERE id = v_athlete_id) < 14 THEN 'Cadet'
           WHEN (SELECT age FROM public.athletes WHERE id = v_athlete_id) < 18 THEN 'Junior'
           ELSE 'Senior' END,
      CASE WHEN (SELECT gender FROM public.athletes WHERE id = v_athlete_id) = 'H' THEN '-68kg'
           ELSE '-57kg' END,
      COALESCE((SELECT gender FROM public.athletes WHERE id = v_athlete_id), 'H'),
      'kyorugi',
      'approved'
    )
    ON CONFLICT (id) DO NOTHING;
  END LOOP;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Seed data insertion failed: %', SQLERRM;
END $$;
