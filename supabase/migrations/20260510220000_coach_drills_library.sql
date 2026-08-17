-- ─── Coach Drills Library ────────────────────────────────────────────────────
-- Adds training_drills table for the dedicated coach portal drills library.

-- ── 1. Types ──────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.drill_discipline CASCADE;
CREATE TYPE public.drill_discipline AS ENUM ('kyorugi', 'poomsae', 'casse', 'physique', 'tactique', 'mixte');

DROP TYPE IF EXISTS public.drill_difficulty CASCADE;
CREATE TYPE public.drill_difficulty AS ENUM ('débutant', 'intermédiaire', 'avancé', 'élite');

-- ── 2. Table ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.training_drills (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  title           TEXT NOT NULL,
  description     TEXT,
  discipline      public.drill_discipline NOT NULL DEFAULT 'mixte',
  difficulty      public.drill_difficulty NOT NULL DEFAULT 'intermédiaire',
  duration_min    INTEGER DEFAULT 15,
  objectives      TEXT,
  equipment       TEXT,
  instructions    TEXT,
  tags            TEXT[],
  is_public       BOOLEAN DEFAULT false,
  usage_count     INTEGER DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now()
);

-- ── 3. Indexes ────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_training_drills_coach_id   ON public.training_drills(coach_id);
CREATE INDEX IF NOT EXISTS idx_training_drills_discipline ON public.training_drills(discipline);
CREATE INDEX IF NOT EXISTS idx_training_drills_difficulty ON public.training_drills(difficulty);
CREATE INDEX IF NOT EXISTS idx_training_drills_is_public  ON public.training_drills(is_public);

-- ── 4. RLS ────────────────────────────────────────────────────────────────────

ALTER TABLE public.training_drills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coaches_manage_own_drills" ON public.training_drills;
CREATE POLICY "coaches_manage_own_drills"
  ON public.training_drills
  FOR ALL
  TO authenticated
  USING (coach_id = auth.uid() OR is_public = true)
  WITH CHECK (coach_id = auth.uid());

-- ── 5. Mock Data ──────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_coach_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO v_coach_id FROM public.user_profiles LIMIT 1;

    IF v_coach_id IS NOT NULL THEN
      INSERT INTO public.training_drills
        (id, coach_id, title, description, discipline, difficulty, duration_min, objectives, equipment, instructions, tags, is_public, usage_count)
      VALUES
        (gen_random_uuid(), v_coach_id,
         'Enchaînement Ap Chagi — 3 coups',
         'Série de trois coups de pied ap chagi en déplacement avant, travail de la précision et de la vitesse.',
         'kyorugi', 'intermédiaire', 10,
         'Améliorer la précision du coup de pied frontal et la coordination en déplacement',
         'Cibles de frappe, protège-pieds',
         '1. Position de garde. 2. Ap chagi pied droit. 3. Pas en avant. 4. Ap chagi pied gauche. 5. Répéter 10 fois.',
         ARRAY['ap chagi', 'déplacement', 'précision'],
         true, 12),

        (gen_random_uuid(), v_coach_id,
         'Circuit Physique — Explosivité',
         'Circuit de 5 exercices pour développer la puissance explosive des membres inférieurs.',
         'physique', 'avancé', 20,
         'Développer la puissance explosive et la résistance musculaire',
         'Cônes, banc pliométrique',
         '1. Squats sautés x15. 2. Fentes alternées x20. 3. Montées de genoux x30s. 4. Box jumps x10. 5. Sprint 10m x5. Repos 90s entre séries.',
         ARRAY['explosivité', 'circuit', 'pliométrie'],
         true, 8),

        (gen_random_uuid(), v_coach_id,
         'Taegeuk Il Jang — Décomposition',
         'Travail détaillé de la première poomsae officielle, section par section.',
         'poomsae', 'débutant', 25,
         'Maîtriser les mouvements de base de Taegeuk Il Jang avec précision',
         'Aucun',
         '1. Révision des 18 mouvements. 2. Travail par blocs de 4 mouvements. 3. Exécution complète lente. 4. Exécution à vitesse normale.',
         ARRAY['taegeuk', 'poomsae', 'débutant'],
         true, 20),

        (gen_random_uuid(), v_coach_id,
         'Sparring Tactique — Contre-attaque',
         'Exercice de sparring contrôlé axé sur les contre-attaques après esquive.',
         'kyorugi', 'avancé', 15,
         'Développer les réflexes de contre-attaque et la lecture du combat',
         'Protections complètes, protège-dents',
         '1. Attaquant lance une attaque prédéfinie. 2. Défenseur esquive. 3. Défenseur contre-attaque immédiatement. 4. Alterner les rôles toutes les 2 minutes.',
         ARRAY['sparring', 'contre-attaque', 'tactique'],
         false, 5),

        (gen_random_uuid(), v_coach_id,
         'Casse — Planche de Pin',
         'Technique de casse sur planche de pin avec coup de pied retourné.',
         'casse', 'intermédiaire', 12,
         'Maîtriser la technique de casse avec coup de pied retourné (dwi chagi)',
         'Planches de pin, supports de casse',
         '1. Échauffement des hanches. 2. Travail de la technique sans casse x10. 3. Casse sur planche souple x5. 4. Casse sur planche standard.',
         ARRAY['casse', 'dwi chagi', 'technique'],
         true, 7),

        (gen_random_uuid(), v_coach_id,
         'Travail de Pieds — Agilité Latérale',
         'Exercices d''agilité latérale pour améliorer les déplacements défensifs.',
         'physique', 'intermédiaire', 15,
         'Améliorer la vitesse de déplacement latéral et la réactivité défensive',
         'Échelle de coordination, cônes',
         '1. Échelle de coordination latérale x5. 2. Shuffle entre cônes x8. 3. Réaction sur signal visuel x10. 4. Intégration en sparring.',
         ARRAY['agilité', 'déplacement', 'défense'],
         true, 15),

        (gen_random_uuid(), v_coach_id,
         'Poomsae Taegeuk Sam Jang — Rythme',
         'Travail du rythme et de la respiration sur Taegeuk Sam Jang.',
         'poomsae', 'intermédiaire', 20,
         'Maîtriser le rythme et la respiration dans Taegeuk Sam Jang',
         'Aucun',
         '1. Exécution lente avec focus respiration. 2. Marquage des temps forts. 3. Exécution à rythme normal. 4. Correction individuelle.',
         ARRAY['taegeuk', 'rythme', 'respiration'],
         false, 9),

        (gen_random_uuid(), v_coach_id,
         'Mixte — Préparation Compétition',
         'Séance complète de préparation à la compétition combinant technique, physique et mental.',
         'mixte', 'élite', 45,
         'Simuler les conditions de compétition et préparer mentalement les athlètes',
         'Équipement complet de compétition',
         '1. Échauffement 10min. 2. Technique spécifique 10min. 3. Sparring simulation 15min. 4. Récupération active 5min. 5. Visualisation mentale 5min.',
         ARRAY['compétition', 'simulation', 'mental'],
         false, 3)
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Drills mock data insertion failed: %', SQLERRM;
END $$;
