-- Migration: TKD Federation Data Tables
-- Timestamp: 20260407071407

-- ─── 1. ENUMs ────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.athlete_status CASCADE;
CREATE TYPE public.athlete_status AS ENUM ('actif', 'inactif', 'suspendu');

DROP TYPE IF EXISTS public.belt_id CASCADE;
CREATE TYPE public.belt_id AS ENUM ('blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan');

DROP TYPE IF EXISTS public.comp_type CASCADE;
CREATE TYPE public.comp_type AS ENUM ('Kyorugi', 'Poomsae', 'Casse');

DROP TYPE IF EXISTS public.comp_status CASCADE;
CREATE TYPE public.comp_status AS ENUM ('à venir', 'en cours', 'terminée');

DROP TYPE IF EXISTS public.formation_status CASCADE;
CREATE TYPE public.formation_status AS ENUM ('planifiée', 'en cours', 'terminée', 'annulée');

DROP TYPE IF EXISTS public.formation_type CASCADE;
CREATE TYPE public.formation_type AS ENUM ('Arbitrage', 'Coaching', 'Poomsae', 'Kyorugi', 'Casse', 'Maître');

DROP TYPE IF EXISTS public.formation_discipline CASCADE;
CREATE TYPE public.formation_discipline AS ENUM ('Kyorugi', 'Poomsae', 'Casse', 'Toutes');

DROP TYPE IF EXISTS public.formation_level CASCADE;
CREATE TYPE public.formation_level AS ENUM ('Régional', 'National', 'International');

DROP TYPE IF EXISTS public.entity_status CASCADE;
CREATE TYPE public.entity_status AS ENUM ('actif', 'inactif', 'suspendu');

-- ─── 2. Tables ────────────────────────────────────────────────────────────────

-- Ligues
CREATE TABLE IF NOT EXISTS public.ligues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL DEFAULT '',
  federation TEXT NOT NULL DEFAULT 'Fédération Tunisienne de Taekwondo',
  pays TEXT NOT NULL DEFAULT 'Tunisie',
  status public.entity_status DEFAULT 'actif'::public.entity_status,
  clubs_count INTEGER DEFAULT 0,
  members_count INTEGER DEFAULT 0,
  president TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Clubs
CREATE TABLE IF NOT EXISTS public.clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  ligue_id UUID REFERENCES public.ligues(id) ON DELETE SET NULL,
  ligue_name TEXT NOT NULL DEFAULT '',
  federation TEXT NOT NULL DEFAULT 'Fédération Tunisienne de Taekwondo',
  pays TEXT NOT NULL DEFAULT 'Tunisie',
  status public.entity_status DEFAULT 'actif'::public.entity_status,
  members_count INTEGER DEFAULT 0,
  athletes_count INTEGER DEFAULT 0,
  coaches_count INTEGER DEFAULT 0,
  arbitres_count INTEGER DEFAULT 0,
  president TEXT NOT NULL DEFAULT '',
  founded TEXT DEFAULT '',
  disciplines TEXT[] DEFAULT ARRAY[]::TEXT[],
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Athletes
CREATE TABLE IF NOT EXISTS public.athletes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  license_no TEXT NOT NULL UNIQUE,
  club TEXT NOT NULL DEFAULT '',
  ligue TEXT NOT NULL DEFAULT '',
  belt public.belt_id DEFAULT 'blanche'::public.belt_id,
  status public.athlete_status DEFAULT 'actif'::public.athlete_status,
  age INTEGER DEFAULT 0,
  gender TEXT DEFAULT 'H',
  coach TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  join_date TEXT DEFAULT '',
  weight TEXT DEFAULT '',
  category TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Competitions
CREATE TABLE IF NOT EXISTS public.competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  comp_type public.comp_type DEFAULT 'Kyorugi'::public.comp_type,
  status public.comp_status DEFAULT 'à venir'::public.comp_status,
  date_start TEXT DEFAULT '',
  date_end TEXT DEFAULT '',
  date_display TEXT DEFAULT '',
  location TEXT DEFAULT '',
  venue TEXT DEFAULT '',
  city TEXT DEFAULT '',
  capacity INTEGER DEFAULT 0,
  participants INTEGER DEFAULT 0,
  organizer TEXT DEFAULT '',
  organizer_level TEXT DEFAULT 'Fédération',
  level TEXT DEFAULT 'Régional',
  categories TEXT[] DEFAULT ARRAY[]::TEXT[],
  registration_deadline TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Formations
CREATE TABLE IF NOT EXISTS public.formations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  formation_type public.formation_type DEFAULT 'Arbitrage'::public.formation_type,
  discipline public.formation_discipline DEFAULT 'Toutes'::public.formation_discipline,
  level public.formation_level DEFAULT 'Régional'::public.formation_level,
  status public.formation_status DEFAULT 'planifiée'::public.formation_status,
  start_date TEXT DEFAULT '',
  end_date TEXT DEFAULT '',
  location TEXT DEFAULT '',
  ligue TEXT DEFAULT '',
  organizer TEXT DEFAULT '',
  max_attendees INTEGER DEFAULT 30,
  description TEXT DEFAULT '',
  instructor TEXT DEFAULT '',
  certification_level TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_athletes_license ON public.athletes(license_no);
CREATE INDEX IF NOT EXISTS idx_athletes_club ON public.athletes(club);
CREATE INDEX IF NOT EXISTS idx_athletes_status ON public.athletes(status);
CREATE INDEX IF NOT EXISTS idx_competitions_status ON public.competitions(status);
CREATE INDEX IF NOT EXISTS idx_competitions_type ON public.competitions(comp_type);
CREATE INDEX IF NOT EXISTS idx_formations_status ON public.formations(status);
CREATE INDEX IF NOT EXISTS idx_clubs_ligue_id ON public.clubs(ligue_id);
CREATE INDEX IF NOT EXISTS idx_clubs_status ON public.clubs(status);

-- ─── 4. Helper function for federation role check ─────────────────────────────

CREATE OR REPLACE FUNCTION public.is_federation_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
  SELECT 1 FROM auth.users au
  WHERE au.id = auth.uid()
  AND (
    au.raw_user_meta_data->>'role' IN ('federation', 'ligue', 'club', 'coach', 'maitre')
    OR au.raw_app_meta_data->>'role' IN ('federation', 'ligue', 'club', 'coach', 'maitre')
  )
)
$$;

-- ─── 5. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ligues ENABLE ROW LEVEL SECURITY;

-- ─── 6. RLS Policies ─────────────────────────────────────────────────────────

-- Athletes: all authenticated users can read; staff can write
DROP POLICY IF EXISTS "athletes_read_all" ON public.athletes;
CREATE POLICY "athletes_read_all"
ON public.athletes FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "athletes_staff_insert" ON public.athletes;
CREATE POLICY "athletes_staff_insert"
ON public.athletes FOR INSERT TO authenticated
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "athletes_staff_update" ON public.athletes;
CREATE POLICY "athletes_staff_update"
ON public.athletes FOR UPDATE TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "athletes_staff_delete" ON public.athletes;
CREATE POLICY "athletes_staff_delete"
ON public.athletes FOR DELETE TO authenticated
USING (public.is_federation_staff());

-- Competitions
DROP POLICY IF EXISTS "competitions_read_all" ON public.competitions;
CREATE POLICY "competitions_read_all"
ON public.competitions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "competitions_staff_insert" ON public.competitions;
CREATE POLICY "competitions_staff_insert"
ON public.competitions FOR INSERT TO authenticated
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "competitions_staff_update" ON public.competitions;
CREATE POLICY "competitions_staff_update"
ON public.competitions FOR UPDATE TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "competitions_staff_delete" ON public.competitions;
CREATE POLICY "competitions_staff_delete"
ON public.competitions FOR DELETE TO authenticated
USING (public.is_federation_staff());

-- Formations
DROP POLICY IF EXISTS "formations_read_all" ON public.formations;
CREATE POLICY "formations_read_all"
ON public.formations FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "formations_staff_insert" ON public.formations;
CREATE POLICY "formations_staff_insert"
ON public.formations FOR INSERT TO authenticated
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "formations_staff_update" ON public.formations;
CREATE POLICY "formations_staff_update"
ON public.formations FOR UPDATE TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "formations_staff_delete" ON public.formations;
CREATE POLICY "formations_staff_delete"
ON public.formations FOR DELETE TO authenticated
USING (public.is_federation_staff());

-- Clubs
DROP POLICY IF EXISTS "clubs_read_all" ON public.clubs;
CREATE POLICY "clubs_read_all"
ON public.clubs FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "clubs_staff_insert" ON public.clubs;
CREATE POLICY "clubs_staff_insert"
ON public.clubs FOR INSERT TO authenticated
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "clubs_staff_update" ON public.clubs;
CREATE POLICY "clubs_staff_update"
ON public.clubs FOR UPDATE TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "clubs_staff_delete" ON public.clubs;
CREATE POLICY "clubs_staff_delete"
ON public.clubs FOR DELETE TO authenticated
USING (public.is_federation_staff());

-- Ligues
DROP POLICY IF EXISTS "ligues_read_all" ON public.ligues;
CREATE POLICY "ligues_read_all"
ON public.ligues FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "ligues_staff_insert" ON public.ligues;
CREATE POLICY "ligues_staff_insert"
ON public.ligues FOR INSERT TO authenticated
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "ligues_staff_update" ON public.ligues;
CREATE POLICY "ligues_staff_update"
ON public.ligues FOR UPDATE TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "ligues_staff_delete" ON public.ligues;
CREATE POLICY "ligues_staff_delete"
ON public.ligues FOR DELETE TO authenticated
USING (public.is_federation_staff());

-- ─── 7. Updated_at triggers ───────────────────────────────────────────────────

DROP TRIGGER IF EXISTS on_athletes_updated ON public.athletes;
CREATE TRIGGER on_athletes_updated
  BEFORE UPDATE ON public.athletes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS on_competitions_updated ON public.competitions;
CREATE TRIGGER on_competitions_updated
  BEFORE UPDATE ON public.competitions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS on_formations_updated ON public.formations;
CREATE TRIGGER on_formations_updated
  BEFORE UPDATE ON public.formations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS on_clubs_updated ON public.clubs;
CREATE TRIGGER on_clubs_updated
  BEFORE UPDATE ON public.clubs
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS on_ligues_updated ON public.ligues;
CREATE TRIGGER on_ligues_updated
  BEFORE UPDATE ON public.ligues
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
