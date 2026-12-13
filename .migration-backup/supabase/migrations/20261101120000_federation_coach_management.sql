-- Migration: Federation coach management (assign coaches to teams across competitions, role control)
-- Timestamp: 20261101120000

-- 1. Helper functions (before policies) --------------------------------------

CREATE OR REPLACE FUNCTION public.is_federation_admin()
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
    AND (up.role IN ('federation'::public.federation_role, 'ligue'::public.federation_role) OR up.is_super_admin = true)
)
$$;

-- 2. Table: coach_team_assignments -------------------------------------------

CREATE TABLE IF NOT EXISTS public.coach_team_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_id UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  team_name TEXT NOT NULL DEFAULT '',
  team_role TEXT NOT NULL DEFAULT 'coach_principal',
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT DEFAULT '',
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_coach_team_assignments_coach_id ON public.coach_team_assignments(coach_id);
CREATE INDEX IF NOT EXISTS idx_coach_team_assignments_competition_id ON public.coach_team_assignments(competition_id);
CREATE INDEX IF NOT EXISTS idx_coach_team_assignments_club_id ON public.coach_team_assignments(club_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_coach_team_assignments_unique
  ON public.coach_team_assignments(coach_id, competition_id, team_name);

-- 3. RLS ----------------------------------------------------------------------

ALTER TABLE public.coach_team_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "federation_admin_manage_coach_team_assignments" ON public.coach_team_assignments;
CREATE POLICY "federation_admin_manage_coach_team_assignments"
ON public.coach_team_assignments
FOR ALL
TO authenticated
USING (public.is_federation_admin())
WITH CHECK (public.is_federation_admin());

DROP POLICY IF EXISTS "coach_read_own_team_assignments" ON public.coach_team_assignments;
CREATE POLICY "coach_read_own_team_assignments"
ON public.coach_team_assignments
FOR SELECT
TO authenticated
USING (coach_id = auth.uid());

-- Federation admins may edit/deactivate coach profiles (non-super-admin coach rows only)
DROP POLICY IF EXISTS "federation_admin_update_coach_profiles" ON public.user_profiles;
CREATE POLICY "federation_admin_update_coach_profiles"
ON public.user_profiles
FOR UPDATE
TO authenticated
USING (
  role = 'coach'::public.federation_role
  AND is_super_admin = false
  AND public.is_federation_admin()
)
WITH CHECK (
  role = 'coach'::public.federation_role
  AND is_super_admin = false
  AND public.is_federation_admin()
);

-- Federation admins may manage coach <-> athlete roster assignments
DROP POLICY IF EXISTS "federation_admin_manage_coach_roster" ON public.coach_athlete_roster;
CREATE POLICY "federation_admin_manage_coach_roster"
ON public.coach_athlete_roster
FOR ALL
TO authenticated
USING (public.is_federation_admin())
WITH CHECK (public.is_federation_admin());

-- 4. Trigger ------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_coach_team_assignments_updated_at ON public.coach_team_assignments;
CREATE TRIGGER trg_coach_team_assignments_updated_at
BEFORE UPDATE ON public.coach_team_assignments
FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 5. Realtime -----------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'coach_team_assignments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.coach_team_assignments;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Realtime publication skipped: %', SQLERRM;
END $$;
