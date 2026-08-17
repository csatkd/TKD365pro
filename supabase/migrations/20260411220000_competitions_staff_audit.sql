-- ─── Admin Competitions Table ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.admin_competitions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  TEXT NOT NULL,
  type                  TEXT NOT NULL DEFAULT 'Kyorugi',
  status                TEXT NOT NULL DEFAULT 'brouillon',
  date_start            DATE NOT NULL,
  date_end              DATE,
  registration_deadline DATE,
  venue                 TEXT,
  city                  TEXT NOT NULL,
  level                 TEXT NOT NULL DEFAULT 'National',
  organizer             TEXT NOT NULL,
  bracket_type          TEXT NOT NULL DEFAULT 'élimination_directe',
  categories            JSONB NOT NULL DEFAULT '[]'::jsonb,
  entry_fee             NUMERIC(10,3) NOT NULL DEFAULT 0,
  description           TEXT,
  max_participants      INTEGER NOT NULL DEFAULT 0,
  participants_count    INTEGER NOT NULL DEFAULT 0,
  created_by            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS
ALTER TABLE public.admin_competitions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'admin_competitions' AND policyname = 'super_admin_all_competitions'
  ) THEN
    CREATE POLICY super_admin_all_competitions ON public.admin_competitions
      FOR ALL
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid() AND is_super_admin = true
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid() AND is_super_admin = true
        )
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'admin_competitions' AND policyname = 'public_read_published_competitions'
  ) THEN
    CREATE POLICY public_read_published_competitions ON public.admin_competitions
      FOR SELECT
      USING (status = 'publié');
  END IF;
END $$;

-- ─── Permission Overrides Column on user_profiles ─────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'permission_overrides'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN permission_overrides JSONB NOT NULL DEFAULT '[]'::jsonb;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'phone'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN phone TEXT;
  END IF;
END $$;

-- ─── Audit Role Logs Table ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.audit_role_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action        TEXT NOT NULL,           -- 'create_role' | 'update_role' | 'delete_role' | 'update_permissions'
  role_id       UUID,
  role_name     TEXT,
  role_label    TEXT,
  actor_id      UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_name    TEXT,
  actor_code    TEXT,
  changes       JSONB,                   -- { before: {...}, after: {...} }
  module_key    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS
ALTER TABLE public.audit_role_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'audit_role_logs' AND policyname = 'super_admin_read_audit_logs'
  ) THEN
    CREATE POLICY super_admin_read_audit_logs ON public.audit_role_logs
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid() AND is_super_admin = true
        )
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'audit_role_logs' AND policyname = 'super_admin_insert_audit_logs'
  ) THEN
    CREATE POLICY super_admin_insert_audit_logs ON public.audit_role_logs
      FOR INSERT
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid() AND is_super_admin = true
        )
      );
  END IF;
END $$;

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_admin_competitions_status ON public.admin_competitions(status);
CREATE INDEX IF NOT EXISTS idx_admin_competitions_type ON public.admin_competitions(type);
CREATE INDEX IF NOT EXISTS idx_admin_competitions_date_start ON public.admin_competitions(date_start);
CREATE INDEX IF NOT EXISTS idx_audit_role_logs_role_id ON public.audit_role_logs(role_id);
CREATE INDEX IF NOT EXISTS idx_audit_role_logs_actor_id ON public.audit_role_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_role_logs_created_at ON public.audit_role_logs(created_at DESC);
