-- ─── Club Management Module ──────────────────────────────────────────────────
-- Tables: club_members, club_formations, club_affiliations
-- Timestamp: 20260408130000

-- ─── Types ───────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.club_member_status CASCADE;
CREATE TYPE public.club_member_status AS ENUM ('actif', 'inactif', 'suspendu', 'en_attente');

DROP TYPE IF EXISTS public.club_formation_status CASCADE;
CREATE TYPE public.club_formation_status AS ENUM ('planifiée', 'en cours', 'terminée', 'annulée');

DROP TYPE IF EXISTS public.affiliation_status CASCADE;
CREATE TYPE public.affiliation_status AS ENUM ('active', 'expirée', 'en_attente', 'suspendue');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.club_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  belt_grade TEXT DEFAULT 'blanche',
  member_status public.club_member_status DEFAULT 'actif'::public.club_member_status,
  license_no TEXT,
  date_of_birth DATE,
  gender TEXT,
  joined_at DATE DEFAULT CURRENT_DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.club_formations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  organizer_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  formation_type TEXT DEFAULT 'technique',
  formation_status public.club_formation_status DEFAULT 'planifiée'::public.club_formation_status,
  formation_date DATE,
  start_time TIME,
  end_time TIME,
  location TEXT,
  max_participants INT DEFAULT 20,
  registered_count INT DEFAULT 0,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.club_affiliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  ligue_id UUID REFERENCES public.ligues(id) ON DELETE SET NULL,
  affiliation_year INT NOT NULL,
  affiliation_status public.affiliation_status DEFAULT 'active'::public.affiliation_status,
  affiliation_date DATE DEFAULT CURRENT_DATE,
  expiry_date DATE,
  license_count INT DEFAULT 0,
  fee_paid BOOLEAN DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_club_members_club_id ON public.club_members(club_id);
CREATE INDEX IF NOT EXISTS idx_club_members_user_id ON public.club_members(user_id);
CREATE INDEX IF NOT EXISTS idx_club_members_status ON public.club_members(member_status);
CREATE INDEX IF NOT EXISTS idx_club_formations_club_id ON public.club_formations(club_id);
CREATE INDEX IF NOT EXISTS idx_club_formations_date ON public.club_formations(formation_date);
CREATE INDEX IF NOT EXISTS idx_club_affiliations_club_id ON public.club_affiliations(club_id);

-- ─── Updated_at trigger function ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_updated_at_club_mgmt()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_club_members_updated_at ON public.club_members;
CREATE TRIGGER trg_club_members_updated_at
  BEFORE UPDATE ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_club_mgmt();

DROP TRIGGER IF EXISTS trg_club_formations_updated_at ON public.club_formations;
CREATE TRIGGER trg_club_formations_updated_at
  BEFORE UPDATE ON public.club_formations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_club_mgmt();

DROP TRIGGER IF EXISTS trg_club_affiliations_updated_at ON public.club_affiliations;
CREATE TRIGGER trg_club_affiliations_updated_at
  BEFORE UPDATE ON public.club_affiliations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_club_mgmt();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_formations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_affiliations ENABLE ROW LEVEL SECURITY;

-- club_members policies
DROP POLICY IF EXISTS "club_members_select" ON public.club_members;
CREATE POLICY "club_members_select"
  ON public.club_members FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_members_insert" ON public.club_members;
CREATE POLICY "club_members_insert"
  ON public.club_members FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "club_members_update" ON public.club_members;
CREATE POLICY "club_members_update"
  ON public.club_members FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "club_members_delete" ON public.club_members;
CREATE POLICY "club_members_delete"
  ON public.club_members FOR DELETE TO authenticated USING (true);

-- club_formations policies
DROP POLICY IF EXISTS "club_formations_select" ON public.club_formations;
CREATE POLICY "club_formations_select"
  ON public.club_formations FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_formations_insert" ON public.club_formations;
CREATE POLICY "club_formations_insert"
  ON public.club_formations FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "club_formations_update" ON public.club_formations;
CREATE POLICY "club_formations_update"
  ON public.club_formations FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "club_formations_delete" ON public.club_formations;
CREATE POLICY "club_formations_delete"
  ON public.club_formations FOR DELETE TO authenticated USING (true);

-- club_affiliations policies
DROP POLICY IF EXISTS "club_affiliations_select" ON public.club_affiliations;
CREATE POLICY "club_affiliations_select"
  ON public.club_affiliations FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_affiliations_insert" ON public.club_affiliations;
CREATE POLICY "club_affiliations_insert"
  ON public.club_affiliations FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "club_affiliations_update" ON public.club_affiliations;
CREATE POLICY "club_affiliations_update"
  ON public.club_affiliations FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "club_affiliations_delete" ON public.club_affiliations;
CREATE POLICY "club_affiliations_delete"
  ON public.club_affiliations FOR DELETE TO authenticated USING (true);

-- ─── Mock Data removed ────────────────────────────────────────────────────────
-- Club members, formations, and affiliations are created through the application UI.
