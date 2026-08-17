-- ─── Competition Categories & Rules ──────────────────────────────────────────
-- Extends existing competitions, competition_brackets, kyorugi_categories,
-- and judge_assignments tables with dedicated design-phase tables.

-- 1. Competition Categories (weight/age divisions per competition)
CREATE TABLE IF NOT EXISTS public.competition_categories (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  comp_type         TEXT NOT NULL DEFAULT 'Kyorugi',
  gender            TEXT NOT NULL DEFAULT 'H' CHECK (gender = ANY (ARRAY['H','F','Mixte'])),
  age_group         TEXT NOT NULL DEFAULT 'Senior',
  weight_min        NUMERIC NOT NULL DEFAULT 0,
  weight_max        NUMERIC NOT NULL DEFAULT 999,
  weight_label      TEXT NOT NULL DEFAULT '',
  max_participants  INTEGER NOT NULL DEFAULT 32,
  bracket_type      TEXT NOT NULL DEFAULT 'single_elimination',
  is_active         BOOLEAN NOT NULL DEFAULT true,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Competition Participation Rules
CREATE TABLE IF NOT EXISTS public.competition_rules (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  rule_type             TEXT NOT NULL DEFAULT 'eligibility'
                          CHECK (rule_type = ANY (ARRAY[
                            'eligibility','registration','conduct',
                            'weigh_in','bracket','protest','general'
                          ])),
  title                 TEXT NOT NULL,
  description           TEXT NOT NULL DEFAULT '',
  is_mandatory          BOOLEAN NOT NULL DEFAULT true,
  sort_order            INTEGER NOT NULL DEFAULT 0,
  created_by            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_comp_categories_competition_id
  ON public.competition_categories(competition_id);

CREATE INDEX IF NOT EXISTS idx_comp_rules_competition_id
  ON public.competition_rules(competition_id);

-- 4. Enable RLS
ALTER TABLE public.competition_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_rules ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies
DROP POLICY IF EXISTS "staff_manage_competition_categories" ON public.competition_categories;
CREATE POLICY "staff_manage_competition_categories"
  ON public.competition_categories FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_competition_rules" ON public.competition_rules;
CREATE POLICY "staff_manage_competition_rules"
  ON public.competition_rules FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- 6. Sample data for FITKD competitions
DO $$
DECLARE
  comp_id UUID;
  staff_id UUID;
BEGIN
  -- Get an existing staff user
  SELECT id INTO staff_id FROM public.user_profiles LIMIT 1;

  -- Insert a sample competition if none exist
  IF NOT EXISTS (SELECT 1 FROM public.competitions LIMIT 1) THEN
    INSERT INTO public.competitions (
      id, name, comp_type, status, date_start, date_end, date_display,
      location, venue, city, capacity, participants, organizer,
      organizer_level, level, categories, registration_deadline, created_by
    ) VALUES (
      gen_random_uuid(),
      'Championnat National FITKD 2026',
      'Kyorugi',
      'à venir',
      '2026-05-10',
      '2026-05-11',
      '10–11 Mai 2026',
      'Abidjan — Palais des Sports',
      'Palais des Sports de Treichville',
      'Abidjan',
      600,
      0,
      'FITKD',
      'Fédération',
      'National',
      ARRAY['Senior', 'Junior', 'Cadet'],
      '2026-04-30',
      staff_id
    ) ON CONFLICT (id) DO NOTHING;
  END IF;

  -- Get a competition id
  SELECT id INTO comp_id FROM public.competitions LIMIT 1;

  IF comp_id IS NOT NULL THEN
    -- Sample categories
    INSERT INTO public.competition_categories (
      competition_id, name, comp_type, gender, age_group,
      weight_min, weight_max, weight_label, max_participants,
      bracket_type, sort_order, created_by
    ) VALUES
      (comp_id, 'Senior Homme -68kg',  'Kyorugi', 'H', 'Senior',  58, 68,  '-68kg', 32, 'single_elimination', 1, staff_id),
      (comp_id, 'Senior Homme -80kg',  'Kyorugi', 'H', 'Senior',  68, 80,  '-80kg', 32, 'single_elimination', 2, staff_id),
      (comp_id, 'Senior Homme +80kg',  'Kyorugi', 'H', 'Senior',  80, 999, '+80kg', 16, 'single_elimination', 3, staff_id),
      (comp_id, 'Senior Femme -62kg',  'Kyorugi', 'F', 'Senior',  53, 62,  '-62kg', 32, 'single_elimination', 4, staff_id),
      (comp_id, 'Senior Femme -73kg',  'Kyorugi', 'F', 'Senior',  62, 73,  '-73kg', 32, 'single_elimination', 5, staff_id),
      (comp_id, 'Junior Homme -55kg',  'Kyorugi', 'H', 'Junior',  48, 55,  '-55kg', 16, 'repechage',          6, staff_id),
      (comp_id, 'Junior Femme -52kg',  'Kyorugi', 'F', 'Junior',  46, 52,  '-52kg', 16, 'repechage',          7, staff_id),
      (comp_id, 'Cadet Homme -45kg',   'Kyorugi', 'H', 'Cadet',   41, 45,  '-45kg', 16, 'single_elimination', 8, staff_id),
      (comp_id, 'Individuel Senior H', 'Poomsae', 'H', 'Senior',   0, 999, 'Open',  32, 'round_robin',        9, staff_id),
      (comp_id, 'Individuel Senior F', 'Poomsae', 'F', 'Senior',   0, 999, 'Open',  32, 'round_robin',       10, staff_id)
    ON CONFLICT (id) DO NOTHING;

    -- Sample participation rules
    INSERT INTO public.competition_rules (
      competition_id, rule_type, title, description, is_mandatory, sort_order, created_by
    ) VALUES
      (comp_id, 'eligibility',   'Licence FITKD valide',
        'Tout participant doit être titulaire d''une licence FITKD en cours de validité pour l''année 2026.',
        true, 1, staff_id),
      (comp_id, 'eligibility',   'Certificat médical',
        'Un certificat médical de non contre-indication à la pratique du taekwondo datant de moins de 3 mois est obligatoire.',
        true, 2, staff_id),
      (comp_id, 'registration',  'Délai d''inscription',
        'Les inscriptions doivent être soumises au plus tard 10 jours avant la date de compétition. Aucune inscription tardive ne sera acceptée.',
        true, 3, staff_id),
      (comp_id, 'registration',  'Frais d''inscription',
        'Les frais d''inscription s''élèvent à 5 000 FCFA par catégorie. Le paiement doit être effectué avant validation.',
        true, 4, staff_id),
      (comp_id, 'weigh_in',      'Pesée officielle',
        'La pesée officielle se déroule la veille de la compétition de 18h00 à 20h00. Une seconde pesée est autorisée le matin de la compétition.',
        true, 5, staff_id),
      (comp_id, 'weigh_in',      'Tolérance de poids',
        'Une tolérance de 0,5 kg est accordée lors de la pesée du matin de la compétition uniquement.',
        false, 6, staff_id),
      (comp_id, 'conduct',       'Tenue réglementaire',
        'Le dobok homologué WT est obligatoire. Les protections (casque, plastron PSS, protège-tibias, protège-pieds) doivent être conformes aux normes WT.',
        true, 7, staff_id),
      (comp_id, 'protest',       'Procédure de protestation',
        'Toute protestation doit être déposée dans les 10 minutes suivant la décision. Un dépôt de garantie de 10 000 FCFA est requis.',
        true, 8, staff_id),
      (comp_id, 'bracket',       'Format des tableaux',
        'Les tableaux sont générés par tirage au sort électronique. Les têtes de série sont placées selon le classement national FITKD.',
        true, 9, staff_id),
      (comp_id, 'general',       'Comportement sportif',
        'Tout comportement antisportif entraîne une disqualification immédiate et peut faire l''objet d''une sanction disciplinaire fédérale.',
        true, 10, staff_id)
    ON CONFLICT (id) DO NOTHING;
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
