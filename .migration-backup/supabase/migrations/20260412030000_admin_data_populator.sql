-- Admin Data Populator: test credentials, mock events, athlete records, audit logs
-- Timestamp: 20260412030000 (higher than existing 20260412020000)

-- ─── Table: populator_run_logs ────────────────────────────────────────────────
-- Tracks each data population run for audit/demo purposes
CREATE TABLE IF NOT EXISTS public.populator_run_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_type      TEXT NOT NULL,          -- 'credentials' | 'events' | 'athletes' | 'audit_logs' | 'full'
  records_count INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'success', -- 'success' | 'partial' | 'failed'
  notes         TEXT,
  created_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_populator_run_logs_created_at ON public.populator_run_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_populator_run_logs_run_type   ON public.populator_run_logs(run_type);

ALTER TABLE public.populator_run_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_manage_populator_run_logs" ON public.populator_run_logs;
CREATE POLICY "admin_manage_populator_run_logs"
  ON public.populator_run_logs
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
