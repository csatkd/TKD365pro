-- ============================================================
-- Competition athlete registration: club scoping + approval workflow
-- Club admins: register/see only their own club athletes
-- Federation admins (and super admins): see/manage all clubs, approve
-- ============================================================

-- 1. Columns
ALTER TABLE public.competition_athlete_registrations
  ADD COLUMN IF NOT EXISTS club_id UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_car_club_id ON public.competition_athlete_registrations(club_id);
CREATE INDEX IF NOT EXISTS idx_car_registration_status ON public.competition_athlete_registrations(registration_status);

-- 2. Helper functions (before policies)
CREATE OR REPLACE FUNCTION public.get_current_user_club_id()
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

CREATE OR REPLACE FUNCTION public.get_current_user_club_name()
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

CREATE OR REPLACE FUNCTION public.car_is_federation_admin()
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

CREATE OR REPLACE FUNCTION public.car_is_club_admin()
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

-- 3. Trigger: stamp club/owner, enforce club scope and approval rights
CREATE OR REPLACE FUNCTION public.car_enforce_club_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_is_fed BOOLEAN := public.car_is_federation_admin();
  v_club_id UUID := public.get_current_user_club_id();
  v_club_name TEXT := public.get_current_user_club_name();
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT v_is_fed THEN
    -- Club admin: force own club
    IF v_club_id IS NULL THEN
      RAISE EXCEPTION 'Club introuvable pour cet utilisateur';
    END IF;
    NEW.club_id := v_club_id;
    NEW.athlete_club := v_club_name;

    IF TG_OP = 'INSERT' THEN
      -- Club admins can only submit; approval belongs to the federation
      NEW.registration_status := 'pending';
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
    ELSE
      -- Club admins cannot change approval status
      NEW.registration_status := OLD.registration_status;
      NEW.approved_by := OLD.approved_by;
      NEW.approved_at := OLD.approved_at;
      NEW.competition_id := OLD.competition_id;
    END IF;
  ELSE
    IF NEW.club_id IS NULL AND NEW.athlete_club IS NOT NULL AND NEW.athlete_club <> '' THEN
      SELECT c.id INTO NEW.club_id FROM public.clubs c WHERE c.name = NEW.athlete_club LIMIT 1;
    END IF;
    IF NEW.registration_status = 'approved'
       AND (TG_OP = 'INSERT' OR OLD.registration_status IS DISTINCT FROM 'approved') THEN
      NEW.approved_by := auth.uid();
      NEW.approved_at := now();
    ELSIF NEW.registration_status <> 'approved' THEN
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.registered_by := auth.uid();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_car_enforce_club_scope ON public.competition_athlete_registrations;
CREATE TRIGGER trg_car_enforce_club_scope
  BEFORE INSERT OR UPDATE ON public.competition_athlete_registrations
  FOR EACH ROW EXECUTE FUNCTION public.car_enforce_club_scope();

-- 4. Backfill club_id from athlete / club name
UPDATE public.competition_athlete_registrations r
SET club_id = c.id
FROM public.clubs c
WHERE r.club_id IS NULL
  AND r.athlete_club IS NOT NULL
  AND r.athlete_club <> ''
  AND c.name = r.athlete_club;

-- 5. RLS policies: replace the open policies
ALTER TABLE public.competition_athlete_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "car_public_read" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_auth_insert" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_auth_update" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_auth_delete" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_federation_all" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_club_select" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_club_insert" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_club_update" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_club_delete" ON public.competition_athlete_registrations;
DROP POLICY IF EXISTS "car_other_roles_read" ON public.competition_athlete_registrations;

CREATE POLICY "car_federation_all"
  ON public.competition_athlete_registrations
  FOR ALL TO authenticated
  USING (public.car_is_federation_admin())
  WITH CHECK (public.car_is_federation_admin());

CREATE POLICY "car_club_select"
  ON public.competition_athlete_registrations
  FOR SELECT TO authenticated
  USING (public.car_is_club_admin() AND club_id = public.get_current_user_club_id());

CREATE POLICY "car_club_insert"
  ON public.competition_athlete_registrations
  FOR INSERT TO authenticated
  WITH CHECK (public.car_is_club_admin());

CREATE POLICY "car_club_update"
  ON public.competition_athlete_registrations
  FOR UPDATE TO authenticated
  USING (public.car_is_club_admin() AND club_id = public.get_current_user_club_id())
  WITH CHECK (public.car_is_club_admin());

CREATE POLICY "car_club_delete"
  ON public.competition_athlete_registrations
  FOR DELETE TO authenticated
  USING (
    public.car_is_club_admin()
    AND club_id = public.get_current_user_club_id()
    AND registration_status <> 'approved'
  );

-- Other signed-in roles (coach, referee, athlete, ligue...) keep read access
-- to approved registrations so brackets and event pages keep working.
CREATE POLICY "car_other_roles_read"
  ON public.competition_athlete_registrations
  FOR SELECT TO authenticated
  USING (registration_status = 'approved');

-- Public (anon) visitors keep read access to approved registrations only
DROP POLICY IF EXISTS "car_anon_approved_read" ON public.competition_athlete_registrations;
CREATE POLICY "car_anon_approved_read"
  ON public.competition_athlete_registrations
  FOR SELECT TO anon
  USING (registration_status = 'approved');
