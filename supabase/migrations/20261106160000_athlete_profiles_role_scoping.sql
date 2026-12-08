-- ============================================================
-- Athlete profile management: role scoping + deactivation
-- Federation admins: manage all athletes
-- Club admins: manage only athletes of their own club
-- Athletes: view and edit only their own profile
-- Deactivation uses athletes.status = 'inactif' (no hard delete for clubs)
-- ============================================================

-- 1. Columns
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS club_id UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deactivated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_athletes_club_id ON public.athletes(club_id);
CREATE INDEX IF NOT EXISTS idx_athletes_user_id_scope ON public.athletes(user_id);
CREATE INDEX IF NOT EXISTS idx_athletes_date_of_birth ON public.athletes(date_of_birth);

-- 2. Backfill club_id from club name
UPDATE public.athletes a
SET club_id = c.id
FROM public.clubs c
WHERE a.club_id IS NULL
  AND a.club IS NOT NULL
  AND a.club <> ''
  AND c.name = a.club;

-- 3. Helper functions (before policies)
CREATE OR REPLACE FUNCTION public.ap_is_federation_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND (up.role::text = 'federation' OR up.is_super_admin = true)
  )
$$;

CREATE OR REPLACE FUNCTION public.ap_is_club_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND up.role::text = 'club'
      AND NULLIF(up.club_id, '') IS NOT NULL
  )
$$;

CREATE OR REPLACE FUNCTION public.ap_current_club_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT NULLIF(up.club_id, '')::uuid
  FROM public.user_profiles up
  WHERE up.id = auth.uid()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.ap_current_club_name()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (SELECT c.name FROM public.clubs c
     JOIN public.user_profiles up ON NULLIF(up.club_id, '')::uuid = c.id
     WHERE up.id = auth.uid() LIMIT 1),
    ''
  )
$$;

-- 4. Trigger: enforce scope, derive age, track deactivation
CREATE OR REPLACE FUNCTION public.ap_enforce_athlete_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_is_fed BOOLEAN := public.ap_is_federation_admin();
  v_is_club BOOLEAN := public.ap_is_club_admin();
  v_club_id UUID := public.ap_current_club_id();
  v_club_name TEXT := public.ap_current_club_name();
BEGIN
  -- Derive age from birth date when provided
  IF NEW.date_of_birth IS NOT NULL THEN
    NEW.age := GREATEST(0, EXTRACT(YEAR FROM age(CURRENT_DATE, NEW.date_of_birth))::int);
  END IF;

  -- Resolve club_id from club name when missing
  IF NEW.club_id IS NULL AND NEW.club IS NOT NULL AND NEW.club <> '' THEN
    SELECT c.id INTO NEW.club_id FROM public.clubs c WHERE c.name = NEW.club LIMIT 1;
  END IF;

  -- Keep club name in sync with club_id
  IF NEW.club_id IS NOT NULL THEN
    SELECT c.name INTO NEW.club FROM public.clubs c WHERE c.id = NEW.club_id LIMIT 1;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT v_is_fed THEN
    IF v_is_club THEN
      -- Club admin: force own club on every write
      NEW.club_id := v_club_id;
      NEW.club := v_club_name;
    ELSE
      -- Athlete self-service: cannot change owner, club or status
      IF TG_OP = 'INSERT' THEN
        NEW.user_id := auth.uid();
        NEW.status := 'actif';
      ELSE
        NEW.user_id := OLD.user_id;
        NEW.club_id := OLD.club_id;
        NEW.club := OLD.club;
        NEW.status := OLD.status;
        NEW.license_no := OLD.license_no;
        NEW.belt := OLD.belt;
      END IF;
    END IF;
  END IF;

  -- Track deactivation
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status::text = 'inactif' AND OLD.status::text IS DISTINCT FROM 'inactif' THEN
      NEW.deactivated_at := now();
      NEW.deactivated_by := auth.uid();
    ELSIF NEW.status::text <> 'inactif' AND OLD.status::text = 'inactif' THEN
      NEW.deactivated_at := NULL;
      NEW.deactivated_by := NULL;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.created_by IS NULL THEN
    NEW.created_by := auth.uid();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ap_enforce_athlete_scope ON public.athletes;
CREATE TRIGGER trg_ap_enforce_athlete_scope
  BEFORE INSERT OR UPDATE ON public.athletes
  FOR EACH ROW EXECUTE FUNCTION public.ap_enforce_athlete_scope();

-- 5. RLS: replace overlapping open policies with role-based ones
ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "athletes_profile_mgmt_all" ON public.athletes;
DROP POLICY IF EXISTS "registry_athletes_write" ON public.athletes;
DROP POLICY IF EXISTS "athletes_insert_staff_or_self" ON public.athletes;
DROP POLICY IF EXISTS "athletes_update_staff_or_self" ON public.athletes;
DROP POLICY IF EXISTS "athletes_delete_admin" ON public.athletes;
DROP POLICY IF EXISTS "athletes_insert_own_profile" ON public.athletes;
DROP POLICY IF EXISTS "athletes_update_own_profile" ON public.athletes;
DROP POLICY IF EXISTS "ap_federation_all" ON public.athletes;
DROP POLICY IF EXISTS "ap_club_insert" ON public.athletes;
DROP POLICY IF EXISTS "ap_club_update" ON public.athletes;
DROP POLICY IF EXISTS "ap_self_insert" ON public.athletes;
DROP POLICY IF EXISTS "ap_self_update" ON public.athletes;
DROP POLICY IF EXISTS "ap_ligue_coach_write" ON public.athletes;

-- Federation admins: full control on all clubs
CREATE POLICY "ap_federation_all"
  ON public.athletes
  FOR ALL TO authenticated
  USING (public.ap_is_federation_admin())
  WITH CHECK (public.ap_is_federation_admin());

-- Club admins: create athletes (trigger forces their own club)
CREATE POLICY "ap_club_insert"
  ON public.athletes
  FOR INSERT TO authenticated
  WITH CHECK (public.ap_is_club_admin());

-- Club admins: edit only athletes of their own club
CREATE POLICY "ap_club_update"
  ON public.athletes
  FOR UPDATE TO authenticated
  USING (public.ap_is_club_admin() AND club_id = public.ap_current_club_id())
  WITH CHECK (public.ap_is_club_admin());

-- Athletes: create and edit only their own profile
CREATE POLICY "ap_self_insert"
  ON public.athletes
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "ap_self_update"
  ON public.athletes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Read access: guarantee a read policy so directories, brackets and
-- registration screens keep working for every signed-in role.
DROP POLICY IF EXISTS "ap_authenticated_read" ON public.athletes;
CREATE POLICY "ap_authenticated_read"
  ON public.athletes
  FOR SELECT TO authenticated
  USING (true);
