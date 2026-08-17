-- Migration: Federation Staff Management
-- Timestamp: 20260408050000

-- ─── 1. ENUMs ────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.staff_role CASCADE;
CREATE TYPE public.staff_role AS ENUM ('federation', 'ligue', 'club');

DROP TYPE IF EXISTS public.staff_status CASCADE;
CREATE TYPE public.staff_status AS ENUM ('actif', 'inactif', 'suspendu');

-- ─── 2. Tables ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.federation_staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  role public.staff_role NOT NULL DEFAULT 'club'::public.staff_role,
  position TEXT NOT NULL DEFAULT '',
  entity_name TEXT NOT NULL DEFAULT '',
  status public.staff_status DEFAULT 'actif'::public.staff_status,
  -- Permissions
  perm_manage_athletes BOOLEAN DEFAULT false,
  perm_manage_competitions BOOLEAN DEFAULT false,
  perm_manage_grades BOOLEAN DEFAULT false,
  perm_manage_formations BOOLEAN DEFAULT false,
  perm_manage_clubs BOOLEAN DEFAULT false,
  perm_manage_staff BOOLEAN DEFAULT false,
  perm_view_reports BOOLEAN DEFAULT false,
  perm_export_data BOOLEAN DEFAULT false,
  -- Audit
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_federation_staff_email ON public.federation_staff(email);
CREATE INDEX IF NOT EXISTS idx_federation_staff_role ON public.federation_staff(role);
CREATE INDEX IF NOT EXISTS idx_federation_staff_status ON public.federation_staff(status);
CREATE INDEX IF NOT EXISTS idx_federation_staff_created_by ON public.federation_staff(created_by);

-- ─── 4. Updated_at trigger ───────────────────────────────────────────────────

DROP TRIGGER IF EXISTS set_federation_staff_updated_at ON public.federation_staff;
CREATE TRIGGER set_federation_staff_updated_at
  BEFORE UPDATE ON public.federation_staff
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ─── 5. RLS ───────────────────────────────────────────────────────────────────

ALTER TABLE public.federation_staff ENABLE ROW LEVEL SECURITY;

-- Helper: check if current user is federation admin
CREATE OR REPLACE FUNCTION public.is_federation_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'federation'
  )
$$;

-- Federation admins can manage all staff
DROP POLICY IF EXISTS "federation_admin_manage_staff" ON public.federation_staff;
CREATE POLICY "federation_admin_manage_staff"
ON public.federation_staff
FOR ALL
TO authenticated
USING (public.is_federation_admin())
WITH CHECK (public.is_federation_admin());

-- All authenticated users can view staff
DROP POLICY IF EXISTS "authenticated_view_staff" ON public.federation_staff;
CREATE POLICY "authenticated_view_staff"
ON public.federation_staff
FOR SELECT
TO authenticated
USING (true);

-- ─── 6. Mock Data removed ─────────────────────────────────────────────────────
-- Federation staff records are created through the application UI.
