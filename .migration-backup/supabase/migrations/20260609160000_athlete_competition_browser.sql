-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Athlete Competition Browser
-- Timestamp: 20260609160000
-- Purpose: Enable athletes to browse published competitions, view categories,
--          register by category, and track participation fees/payment links
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Ensure competitions table has public read policy for published competitions
DROP POLICY IF EXISTS "athletes_read_published_competitions" ON public.competitions;
CREATE POLICY "athletes_read_published_competitions"
ON public.competitions
FOR SELECT
TO authenticated
USING (published = true);

-- 2. Ensure competition_categories is readable by authenticated users
DROP POLICY IF EXISTS "athletes_read_competition_categories" ON public.competition_categories;
CREATE POLICY "athletes_read_competition_categories"
ON public.competition_categories
FOR SELECT
TO authenticated
USING (true);

-- 3. Allow athletes to insert their own kyorugi_registrations
DROP POLICY IF EXISTS "athletes_insert_own_kyorugi_registrations" ON public.kyorugi_registrations;
CREATE POLICY "athletes_insert_own_kyorugi_registrations"
ON public.kyorugi_registrations
FOR INSERT
TO authenticated
WITH CHECK (submitted_by = auth.uid());

-- 4. Allow athletes to read their own kyorugi_registrations
DROP POLICY IF EXISTS "athletes_read_own_kyorugi_registrations" ON public.kyorugi_registrations;
CREATE POLICY "athletes_read_own_kyorugi_registrations"
ON public.kyorugi_registrations
FOR SELECT
TO authenticated
USING (submitted_by = auth.uid());

-- 5. Allow athletes to insert participation fees for their own registrations
DROP POLICY IF EXISTS "athletes_insert_own_participation_fees" ON public.participation_fees;
CREATE POLICY "athletes_insert_own_participation_fees"
ON public.participation_fees
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

-- 6. Allow athletes to read their own participation fees
DROP POLICY IF EXISTS "athletes_read_own_participation_fees" ON public.participation_fees;
CREATE POLICY "athletes_read_own_participation_fees"
ON public.participation_fees
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- 7. Indexes for performance
CREATE INDEX IF NOT EXISTS idx_competitions_published ON public.competitions(published, status, date_start);
CREATE INDEX IF NOT EXISTS idx_competition_categories_comp_id ON public.competition_categories(competition_id, is_active);
CREATE INDEX IF NOT EXISTS idx_kyorugi_registrations_submitted_by ON public.kyorugi_registrations(submitted_by);
CREATE INDEX IF NOT EXISTS idx_participation_fees_user_id ON public.participation_fees(user_id);

-- 8. Sample published competitions for demonstration
DO $$
DECLARE
  v_user_id UUID;
  v_comp1_id UUID := gen_random_uuid();
  v_comp2_id UUID := gen_random_uuid();
  v_comp3_id UUID := gen_random_uuid();
BEGIN
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;

  -- Insert sample competitions only if competitions table is empty
  IF NOT EXISTS (SELECT 1 FROM public.competitions WHERE published = true LIMIT 1) THEN

    INSERT INTO public.competitions (
      id, name, comp_type, status, date_start, date_end, location, city,
      capacity, participants_count, organizer, organizer_level, level,
      registration_deadline, entry_fee, published, published_at, athlete_limit,
      categories, created_by
    ) VALUES
    (
      v_comp1_id, 'Championnat National Kyorugi 2026', 'Kyorugi', 'à venir',
      '2026-07-15', '2026-07-16', 'Salle Omnisports de Tunis', 'Tunis',
      200, 0, 'Fédération Tunisienne de Taekwondo', 'Fédération', 'National',
      '2026-07-01', 50000, true, now(), 180,
      ARRAY['Senior -58kg H', 'Senior -68kg H', 'Senior -80kg H', 'Senior -58kg F', 'Senior -68kg F'],
      v_user_id
    ),
    (
      v_comp2_id, 'Open Régional Poomsae Sfax 2026', 'Poomsae', 'à venir',
      '2026-08-05', '2026-08-05', 'Complexe Sportif Sfax', 'Sfax',
      150, 0, 'Ligue de Sfax', 'Ligue', 'Régional',
      '2026-07-25', 30000, true, now(), 120,
      ARRAY['Cadet H', 'Cadet F', 'Junior H', 'Junior F', 'Senior H', 'Senior F'],
      v_user_id
    ),
    (
      v_comp3_id, 'Coupe de Cassé — Sousse 2026', 'Casse', 'à venir',
      '2026-09-10', '2026-09-10', 'Salle des Sports Sousse', 'Sousse',
      100, 0, 'Club TKD Sousse', 'Club', 'Régional',
      '2026-09-01', 20000, true, now(), 80,
      ARRAY['Cassé de vitesse', 'Cassé de puissance', 'Cassé artistique'],
      v_user_id
    )
    ON CONFLICT (id) DO NOTHING;

    -- Insert categories for comp1 (Kyorugi)
    INSERT INTO public.competition_categories (
      id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, is_active
    ) VALUES
      (gen_random_uuid(), v_comp1_id, 'Senior Homme -58kg', 'Kyorugi', 'H', 'Senior', 0, 58, '-58kg', 32, true),
      (gen_random_uuid(), v_comp1_id, 'Senior Homme -68kg', 'Kyorugi', 'H', 'Senior', 58, 68, '-68kg', 32, true),
      (gen_random_uuid(), v_comp1_id, 'Senior Homme -80kg', 'Kyorugi', 'H', 'Senior', 68, 80, '-80kg', 32, true),
      (gen_random_uuid(), v_comp1_id, 'Senior Femme -53kg', 'Kyorugi', 'F', 'Senior', 0, 53, '-53kg', 32, true),
      (gen_random_uuid(), v_comp1_id, 'Senior Femme -62kg', 'Kyorugi', 'F', 'Senior', 53, 62, '-62kg', 32, true)
    ON CONFLICT (id) DO NOTHING;

    -- Insert categories for comp2 (Poomsae)
    INSERT INTO public.competition_categories (
      id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, is_active
    ) VALUES
      (gen_random_uuid(), v_comp2_id, 'Cadet Homme', 'Poomsae', 'H', 'Cadet', 0, 999, 'Toutes catégories', 20, true),
      (gen_random_uuid(), v_comp2_id, 'Cadet Femme', 'Poomsae', 'F', 'Cadet', 0, 999, 'Toutes catégories', 20, true),
      (gen_random_uuid(), v_comp2_id, 'Junior Homme', 'Poomsae', 'H', 'Junior', 0, 999, 'Toutes catégories', 20, true),
      (gen_random_uuid(), v_comp2_id, 'Junior Femme', 'Poomsae', 'F', 'Junior', 0, 999, 'Toutes catégories', 20, true),
      (gen_random_uuid(), v_comp2_id, 'Senior Homme', 'Poomsae', 'H', 'Senior', 0, 999, 'Toutes catégories', 20, true),
      (gen_random_uuid(), v_comp2_id, 'Senior Femme', 'Poomsae', 'F', 'Senior', 0, 999, 'Toutes catégories', 20, true)
    ON CONFLICT (id) DO NOTHING;

    -- Insert categories for comp3 (Casse)
    INSERT INTO public.competition_categories (
      id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, is_active
    ) VALUES
      (gen_random_uuid(), v_comp3_id, 'Cassé de vitesse — Mixte', 'Casse', 'Mixte', 'Toutes catégories', 0, 999, 'Toutes catégories', 30, true),
      (gen_random_uuid(), v_comp3_id, 'Cassé de puissance — Mixte', 'Casse', 'Mixte', 'Toutes catégories', 0, 999, 'Toutes catégories', 30, true),
      (gen_random_uuid(), v_comp3_id, 'Cassé artistique — Mixte', 'Casse', 'Mixte', 'Toutes catégories', 0, 999, 'Toutes catégories', 20, true)
    ON CONFLICT (id) DO NOTHING;

  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion skipped: %', SQLERRM;
END $$;
