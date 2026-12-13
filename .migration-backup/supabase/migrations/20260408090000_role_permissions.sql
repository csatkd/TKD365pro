-- Migration: Role Permissions Management
-- Timestamp: 20260408090000

-- 1. Role permissions table to store per-role access levels
CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role public.federation_role NOT NULL UNIQUE,
  can_manage_users BOOLEAN DEFAULT false,
  can_manage_events BOOLEAN DEFAULT false,
  can_manage_competitions BOOLEAN DEFAULT false,
  can_manage_grades BOOLEAN DEFAULT false,
  can_manage_athletes BOOLEAN DEFAULT false,
  can_manage_clubs BOOLEAN DEFAULT false,
  can_manage_formations BOOLEAN DEFAULT false,
  can_manage_documents BOOLEAN DEFAULT false,
  can_view_reports BOOLEAN DEFAULT false,
  can_export_data BOOLEAN DEFAULT false,
  can_send_notifications BOOLEAN DEFAULT false,
  can_manage_designations BOOLEAN DEFAULT false,
  description TEXT,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. User access overrides (per-user custom permissions)
CREATE TABLE IF NOT EXISTS public.user_access_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  is_granted BOOLEAN NOT NULL DEFAULT true,
  reason TEXT,
  granted_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, permission_key)
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON public.role_permissions(role);
CREATE INDEX IF NOT EXISTS idx_user_access_overrides_user_id ON public.user_access_overrides(user_id);

-- 4. Updated_at trigger for role_permissions
DROP TRIGGER IF EXISTS on_role_permissions_updated ON public.role_permissions;
CREATE TRIGGER on_role_permissions_updated
  BEFORE UPDATE ON public.role_permissions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 5. Enable RLS
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_access_overrides ENABLE ROW LEVEL SECURITY;

-- 6. Helper function: check if current user is federation admin
CREATE OR REPLACE FUNCTION public.is_federation_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
  SELECT 1 FROM auth.users au
  WHERE au.id = auth.uid()
  AND (au.raw_user_meta_data->>'role' = 'federation')
)
$$;

-- 7. RLS Policies for role_permissions
-- Everyone can read role permissions (needed for enforcement)
DROP POLICY IF EXISTS "all_can_read_role_permissions" ON public.role_permissions;
CREATE POLICY "all_can_read_role_permissions"
ON public.role_permissions
FOR SELECT
TO authenticated
USING (true);

-- Only federation admins can modify role permissions
DROP POLICY IF EXISTS "federation_manage_role_permissions" ON public.role_permissions;
CREATE POLICY "federation_manage_role_permissions"
ON public.role_permissions
FOR ALL
TO authenticated
USING (public.is_federation_admin())
WITH CHECK (public.is_federation_admin());

-- 8. RLS Policies for user_access_overrides
DROP POLICY IF EXISTS "federation_manage_user_access_overrides" ON public.user_access_overrides;
CREATE POLICY "federation_manage_user_access_overrides"
ON public.user_access_overrides
FOR ALL
TO authenticated
USING (public.is_federation_admin())
WITH CHECK (public.is_federation_admin());

DROP POLICY IF EXISTS "users_view_own_access_overrides" ON public.user_access_overrides;
CREATE POLICY "users_view_own_access_overrides"
ON public.user_access_overrides
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- 9. Federation admin can update user roles in user_profiles
DROP POLICY IF EXISTS "federation_update_user_roles" ON public.user_profiles;
CREATE POLICY "federation_update_user_roles"
ON public.user_profiles
FOR UPDATE
TO authenticated
USING (public.is_federation_admin())
WITH CHECK (public.is_federation_admin());

-- 10. Seed default role permissions
DO $$
BEGIN
  INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
  VALUES
    ('federation', true, true, true, true, true, true, true, true, true, true, true, true, 'Accès complet à toutes les fonctionnalités de la plateforme'),
    ('ligue', false, true, true, true, true, false, true, false, true, true, false, true, 'Gestion des événements et compétitions au niveau de la ligue'),
    ('club', false, true, false, false, true, false, false, false, false, false, false, false, 'Gestion des athlètes et événements du club'),
    ('coach', false, false, false, true, true, false, true, false, false, false, false, false, 'Gestion des grades et formations des athlètes'),
    ('arbitre', false, false, true, false, false, false, false, false, false, false, false, true, 'Accès aux compétitions et désignations'),
    ('maitre', false, false, false, true, true, false, true, false, false, false, false, false, 'Gestion des grades et formations'),
    ('athlete', false, false, false, false, false, false, false, false, false, false, false, false, 'Accès en lecture seule au profil et résultats personnels')
  ON CONFLICT (role) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Role permissions seed failed: %', SQLERRM;
END $$;
