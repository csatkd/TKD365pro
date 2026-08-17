-- Migration: Staff Account Management Audit Trail
-- Timestamp: 20260507143800

-- 1. Staff account action enum
DROP TYPE IF EXISTS public.staff_account_action CASCADE;
CREATE TYPE public.staff_account_action AS ENUM (
  'invite_sent',
  'invite_resent',
  'invite_revoked',
  'account_activated',
  'account_deactivated',
  'role_changed',
  'account_deleted',
  'account_created',
  'password_reset_sent'
);

-- 2. Staff account audit trail table
CREATE TABLE IF NOT EXISTS public.staff_account_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action public.staff_account_action NOT NULL,
  performed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  target_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  target_email TEXT,
  old_role TEXT,
  new_role TEXT,
  notes TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_staff_account_audit_performed_by ON public.staff_account_audit(performed_by);
CREATE INDEX IF NOT EXISTS idx_staff_account_audit_target_user ON public.staff_account_audit(target_user_id);
CREATE INDEX IF NOT EXISTS idx_staff_account_audit_action ON public.staff_account_audit(action);
CREATE INDEX IF NOT EXISTS idx_staff_account_audit_created_at ON public.staff_account_audit(created_at DESC);

-- 4. Enable RLS
ALTER TABLE public.staff_account_audit ENABLE ROW LEVEL SECURITY;

-- 5. RLS helper function (uses auth metadata to avoid recursion)
CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (
      au.raw_user_meta_data->>'role' IN ('federation', 'ligue', 'maitre')
      OR au.raw_user_meta_data->>'is_super_admin' = 'true'
    )
  )
$$;

-- 6. RLS Policies
DROP POLICY IF EXISTS "staff_admin_manage_audit" ON public.staff_account_audit;
CREATE POLICY "staff_admin_manage_audit"
ON public.staff_account_audit
FOR ALL
TO authenticated
USING (public.is_staff_or_admin())
WITH CHECK (public.is_staff_or_admin());
