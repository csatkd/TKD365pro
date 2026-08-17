-- ============================================================
-- Migration: Auth Roles Activation — Fix trigger, RLS, role routing
-- Timestamp: 20260509030000
-- ============================================================

-- 1. Fix handle_new_user trigger to properly handle is_super_admin and all roles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_role public.federation_role;
  v_is_super_admin BOOLEAN;
BEGIN
  -- Safely cast role from metadata, default to athlete
  BEGIN
    v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'athlete')::public.federation_role;
  EXCEPTION WHEN invalid_text_representation THEN
    v_role := 'athlete'::public.federation_role;
  END;

  v_is_super_admin := COALESCE((NEW.raw_user_meta_data->>'is_super_admin')::boolean, false);

  INSERT INTO public.user_profiles (
    id,
    email,
    full_name,
    avatar_url,
    role,
    tkd_code,
    is_active,
    is_super_admin,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', ''),
    v_role,
    COALESCE(NEW.raw_user_meta_data->>'tkd_code', NULL),
    true,
    v_is_super_admin,
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(EXCLUDED.full_name, public.user_profiles.full_name),
    role = COALESCE(EXCLUDED.role, public.user_profiles.role),
    is_super_admin = COALESCE(EXCLUDED.is_super_admin, public.user_profiles.is_super_admin),
    updated_at = now();

  RETURN NEW;
END;
$$;

-- 2. Re-attach trigger
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Ensure is_super_admin function exists and is correct
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
  SELECT 1 FROM public.user_profiles
  WHERE id = auth.uid() AND is_super_admin = true AND is_active = true
)
$$;

-- 4. Helper function: get current user role (used in RLS)
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT role::TEXT FROM public.user_profiles WHERE id = auth.uid() LIMIT 1
$$;

-- 5. Fix RLS policies on user_profiles to allow federation/super_admin to read all
-- Drop old policies first
DROP POLICY IF EXISTS "users_manage_own_user_profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "federation_view_all_profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "super_admin_full_access_profiles" ON public.user_profiles;

-- Own profile: any authenticated user can read/update their own profile
DROP POLICY IF EXISTS "own_profile_access" ON public.user_profiles;
CREATE POLICY "own_profile_access"
ON public.user_profiles
FOR ALL
TO authenticated
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

-- Super admin and federation: can read all profiles
DROP POLICY IF EXISTS "admin_federation_read_all_profiles" ON public.user_profiles;
CREATE POLICY "admin_federation_read_all_profiles"
ON public.user_profiles
FOR SELECT
TO authenticated
USING (
  public.is_super_admin()
  OR EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (
      au.raw_user_meta_data->>'role' IN ('federation', 'ligue')
      OR (au.raw_user_meta_data->>'is_super_admin')::boolean = true
    )
  )
);

-- Super admin: full write access to all profiles
DROP POLICY IF EXISTS "super_admin_write_all_profiles" ON public.user_profiles;
CREATE POLICY "super_admin_write_all_profiles"
ON public.user_profiles
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- 6. Ensure role_permissions table has all 7 roles populated
INSERT INTO public.role_permissions (
  role,
  can_manage_users,
  can_manage_events,
  can_manage_competitions,
  can_manage_grades,
  can_manage_athletes,
  can_manage_clubs,
  can_manage_formations,
  can_manage_documents,
  can_view_reports,
  can_export_data,
  can_send_notifications,
  can_manage_designations,
  description
) VALUES
  ('federation', true, true, true, true, true, true, true, true, true, true, true, true, 'Fédération — accès complet'),
  ('ligue', false, true, true, true, true, true, true, false, true, true, true, true, 'Ligue — gestion régionale'),
  ('club', false, false, false, false, true, true, false, false, false, false, true, false, 'Club — gestion des membres'),
  ('coach', false, false, false, false, true, false, false, false, false, false, true, false, 'Coach — suivi des athlètes'),
  ('arbitre', false, false, false, false, false, false, false, false, false, false, false, false, 'Arbitre — arbitrage des matchs'),
  ('maitre', false, false, false, true, true, false, true, false, false, false, true, false, 'Maître — passages de grades'),
  ('athlete', false, false, false, false, false, false, false, false, false, false, false, false, 'Athlète — espace personnel')
ON CONFLICT (role) DO UPDATE SET
  description = EXCLUDED.description,
  updated_at = now();

-- 7. Ensure updated_at trigger on user_profiles
DROP TRIGGER IF EXISTS on_user_profiles_updated ON public.user_profiles;
CREATE TRIGGER on_user_profiles_updated
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 8. Index for role-based queries
CREATE INDEX IF NOT EXISTS idx_user_profiles_role_active ON public.user_profiles(role, is_active);
CREATE INDEX IF NOT EXISTS idx_user_profiles_is_super_admin ON public.user_profiles(is_super_admin) WHERE is_super_admin = true;
