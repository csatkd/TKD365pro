-- ─── Audit Timeline & Account Generation Migration ───────────────────────────
-- Timestamp: 20260411230000

-- ─── 1. audit_timeline_events table ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.audit_timeline_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type      TEXT NOT NULL,  -- 'login', 'account_change', 'competition_edit', 'permission_update', 'role_modification'
  actor_id        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_name      TEXT,
  actor_code      TEXT,
  actor_role      TEXT,
  target_id       UUID,
  target_name     TEXT,
  target_type     TEXT,           -- 'user', 'competition', 'role', 'permission'
  description     TEXT NOT NULL,
  ip_address      TEXT,
  metadata        JSONB DEFAULT '{}'::JSONB,
  changes         JSONB,          -- { before: {}, after: {} }
  severity        TEXT DEFAULT 'info', -- 'info', 'warning', 'critical'
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_timeline_event_type ON public.audit_timeline_events(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_timeline_actor_id ON public.audit_timeline_events(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_timeline_created_at ON public.audit_timeline_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_timeline_severity ON public.audit_timeline_events(severity);

-- ─── 2. account_generation_logs table ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.account_generation_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  generated_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  target_email    TEXT NOT NULL,
  target_name     TEXT NOT NULL,
  target_role     TEXT NOT NULL,
  tkd_code        TEXT,
  org_type        TEXT,           -- 'federation', 'ligue', 'club'
  org_name        TEXT,
  temp_password   TEXT,           -- stored temporarily, cleared after first login
  email_sent      BOOLEAN DEFAULT FALSE,
  email_sent_at   TIMESTAMPTZ,
  profile_id      UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_account_gen_generated_by ON public.account_generation_logs(generated_by);
CREATE INDEX IF NOT EXISTS idx_account_gen_created_at ON public.account_generation_logs(created_at DESC);

-- ─── 3. RLS ──────────────────────────────────────────────────────────────────

ALTER TABLE public.audit_timeline_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_generation_logs ENABLE ROW LEVEL SECURITY;

-- Super admin helper (safe: queries auth.users metadata)
CREATE OR REPLACE FUNCTION public.is_super_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND is_super_admin = TRUE
  )
$$;

-- audit_timeline_events: super admin full access, authenticated read
DROP POLICY IF EXISTS "super_admin_manage_audit_timeline" ON public.audit_timeline_events;
CREATE POLICY "super_admin_manage_audit_timeline"
ON public.audit_timeline_events
FOR ALL
TO authenticated
USING (public.is_super_admin_user())
WITH CHECK (public.is_super_admin_user());

DROP POLICY IF EXISTS "authenticated_read_audit_timeline" ON public.audit_timeline_events;
CREATE POLICY "authenticated_read_audit_timeline"
ON public.audit_timeline_events
FOR SELECT
TO authenticated
USING (true);

-- account_generation_logs: super admin only
DROP POLICY IF EXISTS "super_admin_manage_account_gen_logs" ON public.account_generation_logs;
CREATE POLICY "super_admin_manage_account_gen_logs"
ON public.account_generation_logs
FOR ALL
TO authenticated
USING (public.is_super_admin_user())
WITH CHECK (public.is_super_admin_user());

-- ─── 4. Seed sample audit timeline events ────────────────────────────────────
DO $$
DECLARE
  super_admin_id UUID;
BEGIN
  SELECT id INTO super_admin_id FROM public.user_profiles WHERE is_super_admin = TRUE LIMIT 1;

  IF super_admin_id IS NOT NULL THEN
    INSERT INTO public.audit_timeline_events (event_type, actor_id, actor_name, actor_code, actor_role, target_name, target_type, description, ip_address, severity, created_at)
    VALUES
      ('login', super_admin_id, 'Super Administrateur', 'TKD-0001', 'federation', NULL, 'user', 'Connexion réussie au système', '196.203.12.44', 'info', NOW() - INTERVAL '2 hours'),
      ('role_modification', super_admin_id, 'Super Administrateur', 'TKD-0001', 'federation', 'Rôle Arbitre', 'role', 'Modification des permissions du rôle Arbitre — ajout accès Désignations', '196.203.12.44', 'warning', NOW() - INTERVAL '3 hours'),
      ('permission_update', super_admin_id, 'Super Administrateur', 'TKD-0001', 'federation', 'Karim Mansouri', 'user', 'Mise à jour des permissions utilisateur — accès Rapports accordé', '196.203.12.44', 'info', NOW() - INTERVAL '5 hours'),
      ('competition_edit', super_admin_id, 'Super Administrateur', 'TKD-0001', 'federation', 'Championnat National Kyorugi 2026', 'competition', 'Modification de la compétition — dates et catégories mises à jour', '196.203.12.44', 'info', NOW() - INTERVAL '1 day'),
      ('account_change', super_admin_id, 'Super Administrateur', 'TKD-0001', 'federation', 'Sonia Trabelsi', 'user', 'Désactivation du compte utilisateur Sonia Trabelsi', '196.203.12.44', 'critical', NOW() - INTERVAL '2 days'),
      ('login', super_admin_id, 'Super Administrateur', 'TKD-0001', 'federation', NULL, 'user', 'Connexion réussie au système', '196.203.12.44', 'info', NOW() - INTERVAL '3 days')
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Seed data insertion failed: %', SQLERRM;
END $$;
