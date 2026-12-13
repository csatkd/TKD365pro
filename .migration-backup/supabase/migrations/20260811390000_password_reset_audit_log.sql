-- Migration: password_reset_audit_log
-- Creates audit trail table for password reset events and unlocks locked-out users

-- 1. Create password_reset_audit_log table
CREATE TABLE IF NOT EXISTS public.password_reset_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('reset_requested', 'reset_completed', 'reset_failed', 'account_unlocked')),
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_password_reset_audit_user_id ON public.password_reset_audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_password_reset_audit_email ON public.password_reset_audit_log(email);
CREATE INDEX IF NOT EXISTS idx_password_reset_audit_created_at ON public.password_reset_audit_log(created_at DESC);

-- 3. Add account_locked column to user_profiles if not exists
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS account_locked BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;

-- 4. Enable RLS
ALTER TABLE public.password_reset_audit_log ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies
DROP POLICY IF EXISTS "users_view_own_reset_audit" ON public.password_reset_audit_log;
CREATE POLICY "users_view_own_reset_audit"
  ON public.password_reset_audit_log
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "service_insert_reset_audit" ON public.password_reset_audit_log;
CREATE POLICY "service_insert_reset_audit"
  ON public.password_reset_audit_log
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "anon_insert_reset_audit" ON public.password_reset_audit_log;
CREATE POLICY "anon_insert_reset_audit"
  ON public.password_reset_audit_log
  FOR INSERT
  TO anon
  WITH CHECK (true);
