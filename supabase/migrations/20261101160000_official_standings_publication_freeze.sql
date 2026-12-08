-- Official standings publication & freeze
-- Federation admins publish official standings + medals per category,
-- freezing the provisional rankings (snapshot is immutable until unfrozen).

-- 1. Helper: federation admin check
CREATE OR REPLACE FUNCTION public.osp_is_federation_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND (up.role::text = 'federation' OR up.is_super_admin = true)
  )
$$;

-- 2. Publications table (one row per competition + discipline + category)
CREATE TABLE IF NOT EXISTS public.competition_standings_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline TEXT NOT NULL DEFAULT 'Kyorugi',
  category_key TEXT NOT NULL,
  category_label TEXT NOT NULL DEFAULT '',
  weight_category TEXT NOT NULL DEFAULT '',
  age_category TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'H',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'unfrozen')),
  is_frozen BOOLEAN NOT NULL DEFAULT true,
  standings JSONB NOT NULL DEFAULT '[]'::jsonb,
  matches_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  frozen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unfrozen_at TIMESTAMPTZ,
  unfrozen_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unfreeze_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (competition_id, discipline, category_key)
);

CREATE INDEX IF NOT EXISTS idx_csp_competition ON public.competition_standings_publications(competition_id);
CREATE INDEX IF NOT EXISTS idx_csp_frozen ON public.competition_standings_publications(competition_id, is_frozen);

CREATE OR REPLACE FUNCTION public.set_csp_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_csp_updated_at ON public.competition_standings_publications;
CREATE TRIGGER trg_csp_updated_at
  BEFORE UPDATE ON public.competition_standings_publications
  FOR EACH ROW EXECUTE FUNCTION public.set_csp_updated_at();

-- 3. Guard: a frozen snapshot cannot be altered except to unfreeze / re-publish by admin
CREATE OR REPLACE FUNCTION public.csp_guard_frozen()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.is_frozen = true AND NEW.is_frozen = true THEN
    IF NEW.standings IS DISTINCT FROM OLD.standings
       OR NEW.matches_count IS DISTINCT FROM OLD.matches_count THEN
      RAISE EXCEPTION 'Classement gelé: dégelez la catégorie avant de modifier le classement officiel.';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' AND OLD.is_frozen = true THEN
    RAISE EXCEPTION 'Classement gelé: suppression impossible.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_csp_guard_frozen ON public.competition_standings_publications;
CREATE TRIGGER trg_csp_guard_frozen
  BEFORE UPDATE OR DELETE ON public.competition_standings_publications
  FOR EACH ROW EXECUTE FUNCTION public.csp_guard_frozen();

-- 4. Guard: live match results of a frozen category cannot change provisional rankings
CREATE OR REPLACE FUNCTION public.csp_guard_frozen_pairings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key TEXT;
BEGIN
  v_key := COALESCE(NEW.weight_category, '') || '|' || COALESCE(NEW.age_category, '') || '|' || COALESCE(NEW.gender, '');
  IF EXISTS (
    SELECT 1 FROM public.competition_standings_publications p
    WHERE p.competition_id = NEW.competition_id
      AND p.discipline = 'Kyorugi'
      AND p.category_key = v_key
      AND p.is_frozen = true
  ) AND (
    NEW.winner_name IS DISTINCT FROM OLD.winner_name
    OR NEW.score_athlete1 IS DISTINCT FROM OLD.score_athlete1
    OR NEW.score_athlete2 IS DISTINCT FROM OLD.score_athlete2
    OR NEW.status IS DISTINCT FROM OLD.status
  ) THEN
    RAISE EXCEPTION 'Classement officiel gelé pour cette catégorie: résultats de combat verrouillés.';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'kyorugi_match_pairings'
  ) THEN
    DROP TRIGGER IF EXISTS trg_csp_guard_frozen_pairings ON public.kyorugi_match_pairings;
    CREATE TRIGGER trg_csp_guard_frozen_pairings
      BEFORE UPDATE ON public.kyorugi_match_pairings
      FOR EACH ROW EXECUTE FUNCTION public.csp_guard_frozen_pairings();
  END IF;
END $$;

-- 5. RLS
ALTER TABLE public.competition_standings_publications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "csp_public_read" ON public.competition_standings_publications;
CREATE POLICY "csp_public_read"
  ON public.competition_standings_publications
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "csp_admin_insert" ON public.competition_standings_publications;
CREATE POLICY "csp_admin_insert"
  ON public.competition_standings_publications
  FOR INSERT
  TO authenticated
  WITH CHECK (public.osp_is_federation_admin());

DROP POLICY IF EXISTS "csp_admin_update" ON public.competition_standings_publications;
CREATE POLICY "csp_admin_update"
  ON public.competition_standings_publications
  FOR UPDATE
  TO authenticated
  USING (public.osp_is_federation_admin())
  WITH CHECK (public.osp_is_federation_admin());

DROP POLICY IF EXISTS "csp_admin_delete" ON public.competition_standings_publications;
CREATE POLICY "csp_admin_delete"
  ON public.competition_standings_publications
  FOR DELETE
  TO authenticated
  USING (public.osp_is_federation_admin());

-- 6. Realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_standings_publications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_standings_publications;
  END IF;
END $$;
