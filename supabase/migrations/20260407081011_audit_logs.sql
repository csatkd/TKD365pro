-- Migration: Audit Logs for Compliance & Accountability
-- Timestamp: 20260407081011

-- ─── 1. ENUMs ────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.audit_action_type CASCADE;
CREATE TYPE public.audit_action_type AS ENUM (
  'create', 'update', 'delete', 'approve', 'reject',
  'login', 'export', 'assign', 'archive'
);

DROP TYPE IF EXISTS public.audit_entity_type CASCADE;
CREATE TYPE public.audit_entity_type AS ENUM (
  'athlete', 'competition', 'grade', 'member', 'club',
  'formation', 'designation', 'user', 'setting'
);

DROP TYPE IF EXISTS public.audit_status CASCADE;
CREATE TYPE public.audit_status AS ENUM ('success', 'warning', 'error', 'info');

-- ─── 2. Table ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL DEFAULT '',
  user_role TEXT NOT NULL DEFAULT '',
  user_avatar TEXT NOT NULL DEFAULT '',
  action_type public.audit_action_type NOT NULL,
  entity_type public.audit_entity_type NOT NULL,
  entity_name TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status public.audit_status NOT NULL DEFAULT 'info'::public.audit_status,
  ip_address TEXT DEFAULT '',
  details JSONB DEFAULT '{}'::JSONB,
  changes JSONB DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_type ON public.audit_logs(action_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_type ON public.audit_logs(entity_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_status ON public.audit_logs(status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- ─── 4. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ─── 5. RLS Policies ─────────────────────────────────────────────────────────

-- All authenticated users can read audit logs (compliance transparency)
DROP POLICY IF EXISTS "audit_logs_read_all" ON public.audit_logs;
CREATE POLICY "audit_logs_read_all"
ON public.audit_logs FOR SELECT TO authenticated USING (true);

-- Only federation staff can insert audit logs
DROP POLICY IF EXISTS "audit_logs_staff_insert" ON public.audit_logs;
CREATE POLICY "audit_logs_staff_insert"
ON public.audit_logs FOR INSERT TO authenticated
WITH CHECK (public.is_federation_staff());

-- No updates or deletes allowed (immutable audit trail)
-- (no UPDATE/DELETE policies = no one can modify or delete logs)

-- ─── 6. Mock Data removed ─────────────────────────────────────────────────────
-- Audit log entries are created automatically by application actions.
