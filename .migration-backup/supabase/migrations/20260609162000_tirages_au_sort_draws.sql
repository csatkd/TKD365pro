-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Tirages au Sort — Automatic Draw Generation for Kyorugi
-- Timestamp: 20260609162000
-- ─────────────────────────────────────────────────────────────────────────────

-- competition_brackets already exists — add missing RLS policies for draw generation
-- competition_categories already exists — ensure RLS allows staff read access

-- ── RLS: competition_brackets ─────────────────────────────────────────────────
ALTER TABLE public.competition_brackets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_competition_brackets" ON public.competition_brackets;
CREATE POLICY "staff_manage_competition_brackets"
ON public.competition_brackets
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_competition_brackets" ON public.competition_brackets;
CREATE POLICY "public_read_competition_brackets"
ON public.competition_brackets
FOR SELECT
TO public
USING (true);

-- ── RLS: competition_categories ───────────────────────────────────────────────
ALTER TABLE public.competition_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_competition_categories" ON public.competition_categories;
CREATE POLICY "staff_manage_competition_categories"
ON public.competition_categories
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_competition_categories" ON public.competition_categories;
CREATE POLICY "public_read_competition_categories"
ON public.competition_categories
FOR SELECT
TO public
USING (true);

-- ── RLS: competitions ─────────────────────────────────────────────────────────
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_published_competitions" ON public.competitions;
CREATE POLICY "public_read_published_competitions"
ON public.competitions
FOR SELECT
TO public
USING (published = true);

DROP POLICY IF EXISTS "authenticated_read_all_competitions" ON public.competitions;
CREATE POLICY "authenticated_read_all_competitions"
ON public.competitions
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "staff_manage_competitions" ON public.competitions;
CREATE POLICY "staff_manage_competitions"
ON public.competitions
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ── Indexes for draw performance ──────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_competition_brackets_competition_id
ON public.competition_brackets(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_brackets_category_name
ON public.competition_brackets(category_name);

CREATE INDEX IF NOT EXISTS idx_competition_brackets_is_generated
ON public.competition_brackets(is_generated);

CREATE INDEX IF NOT EXISTS idx_competition_categories_competition_id
ON public.competition_categories(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_categories_is_active
ON public.competition_categories(is_active);

-- ── Demo data: add Kyorugi categories to existing competitions if none exist ──
DO $$
DECLARE
  v_comp_id UUID;
  v_user_id UUID;
BEGIN
  -- Get a Kyorugi competition
  SELECT id INTO v_comp_id
  FROM public.competitions
  WHERE comp_type = 'Kyorugi'
  LIMIT 1;

  -- Get any staff user
  SELECT id INTO v_user_id
  FROM public.user_profiles
  LIMIT 1;

  IF v_comp_id IS NOT NULL THEN
    -- Only insert if no categories exist for this competition
    IF NOT EXISTS (
      SELECT 1 FROM public.competition_categories
      WHERE competition_id = v_comp_id
    ) THEN
      INSERT INTO public.competition_categories
        (id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, bracket_type, is_active, sort_order, current_participants, created_by)
      VALUES
        (gen_random_uuid(), v_comp_id, 'Cadet Hommes -45kg',   'Kyorugi', 'H', 'Cadet',  0,  45, '-45 kg',  16, 'single_elimination', true, 1,  8, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Cadet Hommes -51kg',   'Kyorugi', 'H', 'Cadet', 45,  51, '-51 kg',  16, 'single_elimination', true, 2,  6, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Cadet Hommes -57kg',   'Kyorugi', 'H', 'Cadet', 51,  57, '-57 kg',  16, 'single_elimination', true, 3,  5, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Cadet Femmes -42kg',   'Kyorugi', 'F', 'Cadet',  0,  42, '-42 kg',  16, 'single_elimination', true, 4,  7, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Cadet Femmes -49kg',   'Kyorugi', 'F', 'Cadet', 42,  49, '-49 kg',  16, 'single_elimination', true, 5,  4, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Junior Hommes -55kg',  'Kyorugi', 'H', 'Junior', 0,  55, '-55 kg',  32, 'repechage',          true, 6, 12, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Junior Hommes -63kg',  'Kyorugi', 'H', 'Junior',55,  63, '-63 kg',  32, 'repechage',          true, 7, 10, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Junior Hommes -73kg',  'Kyorugi', 'H', 'Junior',63,  73, '-73 kg',  32, 'repechage',          true, 8,  9, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Junior Femmes -52kg',  'Kyorugi', 'F', 'Junior', 0,  52, '-52 kg',  32, 'repechage',          true, 9, 11, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Junior Femmes -59kg',  'Kyorugi', 'F', 'Junior',52,  59, '-59 kg',  32, 'repechage',          true,10,  8, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Hommes -58kg',  'Kyorugi', 'H', 'Senior', 0,  58, '-58 kg',  32, 'repechage',          true,11, 14, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Hommes -68kg',  'Kyorugi', 'H', 'Senior',58,  68, '-68 kg',  32, 'repechage',          true,12, 16, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Hommes -80kg',  'Kyorugi', 'H', 'Senior',68,  80, '-80 kg',  32, 'repechage',          true,13, 13, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Hommes +80kg',  'Kyorugi', 'H', 'Senior',80, 999, '+80 kg',  32, 'repechage',          true,14,  9, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Femmes -49kg',  'Kyorugi', 'F', 'Senior', 0,  49, '-49 kg',  32, 'repechage',          true,15, 12, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Femmes -57kg',  'Kyorugi', 'F', 'Senior',49,  57, '-57 kg',  32, 'repechage',          true,16, 10, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Femmes -67kg',  'Kyorugi', 'F', 'Senior',57,  67, '-67 kg',  32, 'repechage',          true,17,  8, v_user_id),
        (gen_random_uuid(), v_comp_id, 'Senior Femmes +67kg',  'Kyorugi', 'F', 'Senior',67, 999, '+67 kg',  32, 'repechage',          true,18,  6, v_user_id)
      ON CONFLICT (id) DO NOTHING;

      RAISE NOTICE 'Inserted 18 demo Kyorugi categories for competition %', v_comp_id;
    ELSE
      RAISE NOTICE 'Categories already exist for competition %, skipping demo data', v_comp_id;
    END IF;
  ELSE
    RAISE NOTICE 'No Kyorugi competition found. Create one via staff-competition-scheduler first.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo data insertion failed: %', SQLERRM;
END $$;
