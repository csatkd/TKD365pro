-- ─── Federation Competitions Screen Migration ────────────────────────────────
-- Adds: published flag to competitions, federation_competition_audit table

-- 1. Add missing columns to existing competitions table
ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS published BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS athlete_limit INTEGER DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- 2. Federation competition audit log
CREATE TABLE IF NOT EXISTS public.federation_competition_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  previous_data JSONB DEFAULT NULL,
  new_data JSONB DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_competitions_published ON public.competitions(published);
CREATE INDEX IF NOT EXISTS idx_competitions_comp_type ON public.competitions(comp_type);
CREATE INDEX IF NOT EXISTS idx_competitions_created_by ON public.competitions(created_by);
CREATE INDEX IF NOT EXISTS idx_fed_comp_audit_competition_id ON public.federation_competition_audit(competition_id);
CREATE INDEX IF NOT EXISTS idx_fed_comp_audit_actor_id ON public.federation_competition_audit(actor_id);

-- 4. Enable RLS
ALTER TABLE public.federation_competition_audit ENABLE ROW LEVEL SECURITY;

-- 5. Helper function for federation role check
CREATE OR REPLACE FUNCTION public.is_federation_or_ligue()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue')
  )
$$;

-- 6. RLS Policies for federation_competition_audit
DROP POLICY IF EXISTS "fed_comp_audit_select" ON public.federation_competition_audit;
CREATE POLICY "fed_comp_audit_select"
  ON public.federation_competition_audit
  FOR SELECT
  TO authenticated
  USING (public.is_federation_or_ligue());

DROP POLICY IF EXISTS "fed_comp_audit_insert" ON public.federation_competition_audit;
CREATE POLICY "fed_comp_audit_insert"
  ON public.federation_competition_audit
  FOR INSERT
  TO authenticated
  WITH CHECK (actor_id = auth.uid());

-- 7. RLS Policies for competitions (federation can manage all)
DROP POLICY IF EXISTS "federation_manage_competitions" ON public.competitions;
CREATE POLICY "federation_manage_competitions"
  ON public.competitions
  FOR ALL
  TO authenticated
  USING (public.is_federation_or_ligue())
  WITH CHECK (public.is_federation_or_ligue());

DROP POLICY IF EXISTS "competitions_public_read" ON public.competitions;
CREATE POLICY "competitions_public_read"
  ON public.competitions
  FOR SELECT
  TO authenticated
  USING (true);

-- 8. Mock sample competitions for testing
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
      INSERT INTO public.competitions (
        id, name, comp_type, status, date_start, date_end, location, city,
        capacity, athlete_limit, registration_deadline, organizer, organizer_level,
        level, published, created_by, created_at, updated_at
      ) VALUES
        (gen_random_uuid(), 'Championnat National Kyorugi 2026', 'Kyorugi'::public.comp_type,
         'à venir'::public.comp_status, '2026-07-15', '2026-07-17', 'Salle Omnisports de Rabat',
         'Rabat', 500, 200, '2026-06-30', 'Fédération Royale Marocaine de Taekwondo',
         'Fédération', 'National', false, existing_user_id, now(), now()),
        (gen_random_uuid(), 'Coupe Nationale Poomsae 2026', 'Poomsae'::public.comp_type,
         'à venir'::public.comp_status, '2026-08-10', '2026-08-11', 'Complexe Sportif Mohammed V',
         'Casablanca', 300, 150, '2026-07-25', 'Fédération Royale Marocaine de Taekwondo',
         'Fédération', 'National', true, existing_user_id, now(), now()),
        (gen_random_uuid(), 'Tournoi Régional Cassé — Marrakech', 'Casse'::public.comp_type,
         'à venir'::public.comp_status, '2026-06-20', '2026-06-20', 'Salle Guéliz',
         'Marrakech', 120, 60, '2026-06-10', 'Ligue Marrakech-Safi',
         'Ligue', 'Régional', true, existing_user_id, now(), now())
      ON CONFLICT (id) DO NOTHING;
    ELSE
      RAISE NOTICE 'No existing users found. Skipping mock competitions.';
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
