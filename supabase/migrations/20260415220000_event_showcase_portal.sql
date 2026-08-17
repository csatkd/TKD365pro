-- ─── Event Showcase Portal — Schema Additions ───────────────────────────────
-- Timestamp: 20260415220000
-- Purpose: Ensure competitions table has columns needed by the event showcase portal

-- Add missing columns to competitions if they don't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name = 'participants_count'
  ) THEN
    ALTER TABLE public.competitions ADD COLUMN participants_count INTEGER DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name = 'entry_fee'
  ) THEN
    ALTER TABLE public.competitions ADD COLUMN entry_fee NUMERIC(10,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name = 'city'
  ) THEN
    ALTER TABLE public.competitions ADD COLUMN city TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name = 'organizer'
  ) THEN
    ALTER TABLE public.competitions ADD COLUMN organizer TEXT;
  END IF;
END $$;

-- Add missing columns to competition_categories if they don't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competition_categories' AND column_name = 'current_participants'
  ) THEN
    ALTER TABLE public.competition_categories ADD COLUMN current_participants INTEGER DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competition_categories' AND column_name = 'weight_class'
  ) THEN
    ALTER TABLE public.competition_categories ADD COLUMN weight_class TEXT;
  END IF;
END $$;

-- ─── RLS: Allow public read on competitions and competition_categories ─────────

-- competitions: public read
DROP POLICY IF EXISTS "public_read_competitions_showcase" ON public.competitions;
CREATE POLICY "public_read_competitions_showcase"
  ON public.competitions
  FOR SELECT
  TO public
  USING (true);

-- competition_categories: public read
DROP POLICY IF EXISTS "public_read_competition_categories_showcase" ON public.competition_categories;
CREATE POLICY "public_read_competition_categories_showcase"
  ON public.competition_categories
  FOR SELECT
  TO public
  USING (true);

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  comp1_id UUID;
  comp2_id UUID;
  comp3_id UUID;
BEGIN
  -- Upsert showcase competitions
  INSERT INTO public.competitions (
    id, name, comp_type, status, date_start, date_end,
    location, city, level, capacity, participants_count,
    registration_deadline, description, organizer, entry_fee
  ) VALUES
    (
      gen_random_uuid(),
      'Championnat National Kyorugi U18 2026',
      'Kyorugi', 'à venir',
      '2026-05-15', '2026-05-17',
      'Salle Omnisports El Menzah, Tunis', 'Tunis',
      'National', 500, 312,
      '2026-05-05',
      'Le championnat national réunissant les meilleurs athlètes U18 de toutes les ligues du pays. Compétition qualificative pour les championnats arabes.',
      'Fédération Nationale de Taekwondo', 50.00
    ),
    (
      gen_random_uuid(),
      'Open Poomsae Ligue Nord 2026',
      'Poomsae', 'à venir',
      '2026-05-24', '2026-05-24',
      'Complexe Sportif de Bizerte', 'Bizerte',
      'Régional', 300, 148,
      '2026-05-17',
      'Compétition régionale de Poomsae ouverte à tous les clubs de la ligue nord. Catégories individuel, paire et équipe.',
      'Ligue Nord de Taekwondo', 30.00
    ),
    (
      gen_random_uuid(),
      'Grand Prix Kyorugi Senior Sousse',
      'Kyorugi', 'à venir',
      '2026-06-07', '2026-06-08',
      'Palais des Sports de Sousse', 'Sousse',
      'National', 600, 224,
      '2026-05-28',
      'Grand Prix national senior — compétition de référence pour le classement national Kyorugi. Toutes catégories de poids.',
      'Fédération Nationale de Taekwondo', 60.00
    )
  RETURNING id INTO comp1_id;

  -- Get the inserted competition IDs
  SELECT id INTO comp1_id FROM public.competitions WHERE name = 'Championnat National Kyorugi U18 2026' LIMIT 1;
  SELECT id INTO comp2_id FROM public.competitions WHERE name = 'Open Poomsae Ligue Nord 2026' LIMIT 1;
  SELECT id INTO comp3_id FROM public.competitions WHERE name = 'Grand Prix Kyorugi Senior Sousse' LIMIT 1;

  -- Categories for comp1 (Kyorugi U18)
  IF comp1_id IS NOT NULL THEN
    INSERT INTO public.competition_categories (
      competition_id, name, gender, age_group, weight_class, max_participants, current_participants
    ) VALUES
      (comp1_id, 'U18 Masculin -45kg', 'M', 'U18', '-45kg', 60, 38),
      (comp1_id, 'U18 Masculin -55kg', 'M', 'U18', '-55kg', 60, 52),
      (comp1_id, 'U18 Masculin -63kg', 'M', 'U18', '-63kg', 60, 44),
      (comp1_id, 'U18 Masculin +73kg', 'M', 'U18', '+73kg', 40, 28),
      (comp1_id, 'U18 Féminin -42kg', 'F', 'U18', '-42kg', 50, 35),
      (comp1_id, 'U18 Féminin -52kg', 'F', 'U18', '-52kg', 50, 41),
      (comp1_id, 'U18 Féminin -59kg', 'F', 'U18', '-59kg', 50, 37),
      (comp1_id, 'U18 Féminin +59kg', 'F', 'U18', '+59kg', 40, 37)
    ON CONFLICT DO NOTHING;
  END IF;

  -- Categories for comp2 (Poomsae)
  IF comp2_id IS NOT NULL THEN
    INSERT INTO public.competition_categories (
      competition_id, name, gender, age_group, max_participants, current_participants
    ) VALUES
      (comp2_id, 'Individuel Masculin', 'M', 'Toutes catégories', 80, 52),
      (comp2_id, 'Individuel Féminin', 'F', 'Toutes catégories', 80, 48),
      (comp2_id, 'Paire Mixte', 'Mixte', 'Toutes catégories', 40, 22),
      (comp2_id, 'Équipe (3 membres)', 'Mixte', 'Toutes catégories', 30, 26)
    ON CONFLICT DO NOTHING;
  END IF;

  -- Categories for comp3 (Grand Prix Senior)
  IF comp3_id IS NOT NULL THEN
    INSERT INTO public.competition_categories (
      competition_id, name, gender, age_group, weight_class, max_participants, current_participants
    ) VALUES
      (comp3_id, 'Senior Masculin -58kg', 'M', 'Senior', '-58kg', 80, 56),
      (comp3_id, 'Senior Masculin -68kg', 'M', 'Senior', '-68kg', 80, 62),
      (comp3_id, 'Senior Masculin -80kg', 'M', 'Senior', '-80kg', 80, 48),
      (comp3_id, 'Senior Masculin +80kg', 'M', 'Senior', '+80kg', 60, 30),
      (comp3_id, 'Senior Féminin -49kg', 'F', 'Senior', '-49kg', 60, 28),
      (comp3_id, 'Senior Féminin -57kg', 'F', 'Senior', '-57kg', 60, 0)
    ON CONFLICT DO NOTHING;
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion skipped: %', SQLERRM;
END $$;
