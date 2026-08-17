-- ============================================================
-- Migration: Super Admin Roles Panel — Custom Roles + Granular Module Permissions
-- Timestamp: 20260411210000
-- ============================================================

-- 1. Create custom_roles table for super admin to manage roles
CREATE TABLE IF NOT EXISTS public.custom_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT 'bg-blue-100 text-blue-700 border-blue-200',
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. Create role_module_permissions table for granular per-module permissions
CREATE TABLE IF NOT EXISTS public.role_module_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.custom_roles(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL,
  can_view BOOLEAN NOT NULL DEFAULT false,
  can_create BOOLEAN NOT NULL DEFAULT false,
  can_edit BOOLEAN NOT NULL DEFAULT false,
  can_delete BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(role_id, module_key)
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_custom_roles_name ON public.custom_roles(name);
CREATE INDEX IF NOT EXISTS idx_custom_roles_is_system ON public.custom_roles(is_system);
CREATE INDEX IF NOT EXISTS idx_role_module_permissions_role_id ON public.role_module_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_module_permissions_module_key ON public.role_module_permissions(module_key);

-- 4. Updated_at trigger for custom_roles
DROP TRIGGER IF EXISTS on_custom_roles_updated ON public.custom_roles;
CREATE TRIGGER on_custom_roles_updated
  BEFORE UPDATE ON public.custom_roles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 5. Updated_at trigger for role_module_permissions
DROP TRIGGER IF EXISTS on_role_module_permissions_updated ON public.role_module_permissions;
CREATE TRIGGER on_role_module_permissions_updated
  BEFORE UPDATE ON public.role_module_permissions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 6. Enable RLS
ALTER TABLE public.custom_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_module_permissions ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies for custom_roles
-- All authenticated users can read roles
DROP POLICY IF EXISTS "all_can_read_custom_roles" ON public.custom_roles;
CREATE POLICY "all_can_read_custom_roles"
ON public.custom_roles
FOR SELECT
TO authenticated
USING (true);

-- Only super admin can create/update/delete roles
DROP POLICY IF EXISTS "super_admin_manage_custom_roles" ON public.custom_roles;
CREATE POLICY "super_admin_manage_custom_roles"
ON public.custom_roles
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- 8. RLS Policies for role_module_permissions
-- All authenticated users can read module permissions
DROP POLICY IF EXISTS "all_can_read_role_module_permissions" ON public.role_module_permissions;
CREATE POLICY "all_can_read_role_module_permissions"
ON public.role_module_permissions
FOR SELECT
TO authenticated
USING (true);

-- Only super admin can manage module permissions
DROP POLICY IF EXISTS "super_admin_manage_role_module_permissions" ON public.role_module_permissions;
CREATE POLICY "super_admin_manage_role_module_permissions"
ON public.role_module_permissions
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- 9. Seed system roles (mirrors existing federation_role enum)
DO $$
BEGIN
  INSERT INTO public.custom_roles (name, label, description, color, is_system)
  VALUES
    ('federation', 'Fédération', 'Accès complet à toutes les fonctionnalités de la plateforme', 'bg-primary-100 text-primary-700 border-primary-200', true),
    ('ligue', 'Ligue', 'Gestion des événements et compétitions au niveau de la ligue', 'bg-blue-100 text-blue-700 border-blue-200', true),
    ('club', 'Club', 'Gestion des athlètes et événements du club', 'bg-secondary-100 text-secondary-700 border-secondary-200', true),
    ('coach', 'Coach', 'Gestion des grades et formations des athlètes', 'bg-purple-100 text-purple-700 border-purple-200', true),
    ('arbitre', 'Arbitre', 'Accès aux compétitions et désignations', 'bg-amber-100 text-amber-700 border-amber-200', true),
    ('maitre', 'Maître', 'Gestion des grades et formations', 'bg-red-100 text-red-700 border-red-200', true),
    ('athlete', 'Athlète', 'Accès en lecture seule au profil et résultats personnels', 'bg-navy-100 text-navy-700 border-navy-200', true)
  ON CONFLICT (name) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Custom roles seed failed: %', SQLERRM;
END $$;

-- 10. Seed default module permissions for federation (super admin) role
DO $$
DECLARE
  fed_role_id UUID;
  modules TEXT[] := ARRAY['users','clubs','notifications','events','competitions','designations','kyorugi','poomsae','athletes','grades','formations','documents','reports','exports','messaging'];
  mod TEXT;
BEGIN
  SELECT id INTO fed_role_id FROM public.custom_roles WHERE name = 'federation' LIMIT 1;
  IF fed_role_id IS NOT NULL THEN
    FOREACH mod IN ARRAY modules LOOP
      INSERT INTO public.role_module_permissions (role_id, module_key, can_view, can_create, can_edit, can_delete)
      VALUES (fed_role_id, mod, true, true, true, true)
      ON CONFLICT (role_id, module_key) DO NOTHING;
    END LOOP;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Module permissions seed failed: %', SQLERRM;
END $$;
