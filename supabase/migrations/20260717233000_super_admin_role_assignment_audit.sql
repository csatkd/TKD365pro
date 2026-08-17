-- ============================================================
-- Migration: Super Admin Role Assignment & Access Grant Audit
-- Timestamp: 20260717233000
-- ============================================================

-- 1. Create super_admin_access_grants table for dedicated audit trail
CREATE TABLE IF NOT EXISTS public.super_admin_access_grants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  granted_to_id   UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  granted_to_name TEXT NOT NULL DEFAULT '',
  granted_to_email TEXT NOT NULL DEFAULT '',
  granted_to_code TEXT DEFAULT '',
  action          TEXT NOT NULL CHECK (action IN ('grant', 'revoke', 'verify', 'deny')),
  granted_by_id   UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  granted_by_name TEXT NOT NULL DEFAULT '',
  granted_by_email TEXT NOT NULL DEFAULT '',
  reason          TEXT DEFAULT '',
  ip_address      TEXT DEFAULT '',
  metadata        JSONB DEFAULT '{}'::JSONB,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_super_admin_grants_granted_to ON public.super_admin_access_grants(granted_to_id);
CREATE INDEX IF NOT EXISTS idx_super_admin_grants_granted_by ON public.super_admin_access_grants(granted_by_id);
CREATE INDEX IF NOT EXISTS idx_super_admin_grants_action ON public.super_admin_access_grants(action);
CREATE INDEX IF NOT EXISTS idx_super_admin_grants_created_at ON public.super_admin_access_grants(created_at DESC);

-- 3. Enable RLS
ALTER TABLE public.super_admin_access_grants ENABLE ROW LEVEL SECURITY;

-- 4. RLS: only super admins can read/write
DROP POLICY IF EXISTS "super_admin_manage_access_grants" ON public.super_admin_access_grants;
CREATE POLICY "super_admin_manage_access_grants"
ON public.super_admin_access_grants
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- 5. Add verified_super_admin column to user_profiles if not exists
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS super_admin_verified_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS super_admin_granted_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;
