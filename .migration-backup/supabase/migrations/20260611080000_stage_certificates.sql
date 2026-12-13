-- ─── Stage Certificates Module ───────────────────────────────────────────────
-- Table: stage_certificates

DROP TYPE IF EXISTS public.certificate_status CASCADE;
CREATE TYPE public.certificate_status AS ENUM ('generated', 'sent', 'failed');

CREATE TABLE IF NOT EXISTS public.stage_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id UUID NOT NULL REFERENCES public.technical_stages(id) ON DELETE CASCADE,
  registration_id UUID REFERENCES public.stage_registrations(id) ON DELETE SET NULL,
  participant_name TEXT NOT NULL DEFAULT '',
  participant_email TEXT DEFAULT '',
  club_name TEXT DEFAULT '',
  instructor TEXT NOT NULL DEFAULT '',
  stage_title TEXT NOT NULL DEFAULT '',
  stage_type TEXT NOT NULL DEFAULT '',
  stage_level TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  certification_level TEXT DEFAULT '',
  certificate_number TEXT UNIQUE NOT NULL DEFAULT '',
  status public.certificate_status NOT NULL DEFAULT 'generated'::public.certificate_status,
  generated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stage_certificates_stage_id ON public.stage_certificates(stage_id);
CREATE INDEX IF NOT EXISTS idx_stage_certificates_status ON public.stage_certificates(status);
CREATE INDEX IF NOT EXISTS idx_stage_certificates_participant_email ON public.stage_certificates(participant_email);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.stage_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stage_certificates_select" ON public.stage_certificates;
CREATE POLICY "stage_certificates_select" ON public.stage_certificates
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "stage_certificates_insert" ON public.stage_certificates;
CREATE POLICY "stage_certificates_insert" ON public.stage_certificates
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "stage_certificates_update" ON public.stage_certificates;
CREATE POLICY "stage_certificates_update" ON public.stage_certificates
  FOR UPDATE USING (true);

DROP POLICY IF EXISTS "stage_certificates_delete" ON public.stage_certificates;
CREATE POLICY "stage_certificates_delete" ON public.stage_certificates
  FOR DELETE USING (true);
