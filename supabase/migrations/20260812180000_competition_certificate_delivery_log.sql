-- ─── Competition Certificate Delivery Log ────────────────────────────────────
-- Tracks athlete certificate generation and email delivery status
-- triggered on results publication gate approval.

CREATE TABLE IF NOT EXISTS public.competition_certificate_delivery_log (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  athlete_name        TEXT NOT NULL,
  athlete_email       TEXT,
  athlete_club        TEXT,
  category_name       TEXT NOT NULL,
  event_type          TEXT NOT NULL,
  medal               TEXT CHECK (medal IN ('gold', 'silver', 'bronze')),
  final_rank          INTEGER NOT NULL,
  certificate_type    TEXT NOT NULL DEFAULT 'competition_result',
  email_status        TEXT NOT NULL DEFAULT 'queued' CHECK (email_status IN ('queued', 'sent', 'failed', 'skipped')),
  resend_email_id     TEXT,
  error_message       TEXT,
  queued_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at             TIMESTAMPTZ,
  approved_by         TEXT,
  competition_name    TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ccdl_competition_id
  ON public.competition_certificate_delivery_log (competition_id);

CREATE INDEX IF NOT EXISTS idx_ccdl_email_status
  ON public.competition_certificate_delivery_log (email_status);

CREATE INDEX IF NOT EXISTS idx_ccdl_athlete_email
  ON public.competition_certificate_delivery_log (athlete_email);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_ccdl_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ccdl_updated_at ON public.competition_certificate_delivery_log;
CREATE TRIGGER trg_ccdl_updated_at
  BEFORE UPDATE ON public.competition_certificate_delivery_log
  FOR EACH ROW EXECUTE FUNCTION public.set_ccdl_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.competition_certificate_delivery_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ccdl_public_read" ON public.competition_certificate_delivery_log;
CREATE POLICY "ccdl_public_read"
  ON public.competition_certificate_delivery_log
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "ccdl_auth_write" ON public.competition_certificate_delivery_log;
CREATE POLICY "ccdl_auth_write"
  ON public.competition_certificate_delivery_log
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
