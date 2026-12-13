-- ============================================================
-- Club Staff Athlete Management
-- Adds RLS policies so club staff can:
--   1. Read athletes belonging to their club
--   2. Read/write club_competition_registrants for their club
-- ============================================================

-- ── Helper function: get current user's club_id ──────────────────────────────

CREATE OR REPLACE FUNCTION public.get_current_user_club_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT club_id::uuid FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- ── Helper function: get current user's club name ────────────────────────────

CREATE OR REPLACE FUNCTION public.get_current_user_club_name()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (SELECT c.name FROM public.clubs c
     JOIN public.user_profiles up ON up.club_id::uuid = c.id
     WHERE up.id = auth.uid() LIMIT 1),
    (SELECT up.full_name FROM public.user_profiles up WHERE up.id = auth.uid() LIMIT 1),
    ''
  );
$$;

-- ── Helper function: check if user is club/coach/federation/ligue/superadmin ─

CREATE OR REPLACE FUNCTION public.is_club_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role IN ('club', 'coach', 'federation', 'ligue')
  ) OR EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
      AND (au.raw_app_meta_data->>'is_super_admin')::boolean = true
  );
$$;

-- ── RLS: athletes — club staff can read athletes from their club ─────────────

ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_staff_read_own_club_athletes" ON public.athletes;
CREATE POLICY "club_staff_read_own_club_athletes"
ON public.athletes
FOR SELECT
TO authenticated
USING (
  public.is_club_staff()
  AND (
    club = public.get_current_user_club_name()
    OR EXISTS (
      SELECT 1 FROM public.clubs c
      JOIN public.user_profiles up ON up.club_id::uuid = c.id
      WHERE up.id = auth.uid() AND c.name = public.athletes.club
    )
  )
);

-- ── RLS: club_competition_registrants — club staff full access for their club ─

ALTER TABLE public.club_competition_registrants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_staff_manage_own_registrants" ON public.club_competition_registrants;
CREATE POLICY "club_staff_manage_own_registrants"
ON public.club_competition_registrants
FOR ALL
TO authenticated
USING (
  public.is_club_staff()
  AND (
    club_id = public.get_current_user_club_id()
    OR club_id IS NULL
  )
)
WITH CHECK (
  public.is_club_staff()
  AND (
    club_id = public.get_current_user_club_id()
    OR club_id IS NULL
  )
);

-- ── RLS: competitions — all authenticated users can read competitions ─────────

ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_competitions" ON public.competitions;
CREATE POLICY "authenticated_read_competitions"
ON public.competitions
FOR SELECT
TO authenticated
USING (true);

-- ── RLS: clubs — club staff can read their own club ──────────────────────────

ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_staff_read_own_club" ON public.clubs;
CREATE POLICY "club_staff_read_own_club"
ON public.clubs
FOR SELECT
TO authenticated
USING (
  public.is_club_staff()
  AND (
    id = public.get_current_user_club_id()
    OR public.get_current_user_club_id() IS NULL
  )
);

-- ── Indexes for performance ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_athletes_club ON public.athletes(club);
CREATE INDEX IF NOT EXISTS idx_athletes_status ON public.athletes(status);
CREATE INDEX IF NOT EXISTS idx_athletes_license_status ON public.athletes(license_status);
CREATE INDEX IF NOT EXISTS idx_ccr_club_id ON public.club_competition_registrants(club_id);
CREATE INDEX IF NOT EXISTS idx_ccr_athlete_id ON public.club_competition_registrants(athlete_id);
CREATE INDEX IF NOT EXISTS idx_ccr_competition_id ON public.club_competition_registrants(competition_id);
CREATE INDEX IF NOT EXISTS idx_ccr_reg_status ON public.club_competition_registrants(reg_status);
