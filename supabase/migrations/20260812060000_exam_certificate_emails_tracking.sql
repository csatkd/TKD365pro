-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: exam_certificate_emails_tracking
-- Tracks license + belt grade certificate emails sent after exam approval
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.exam_certificate_emails (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id        uuid        NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  candidate_id      uuid        NOT NULL,
  email             text        NOT NULL,
  full_name         text        NOT NULL,
  target_belt       text        NOT NULL,
  licence_no        text,
  sent_at           timestamptz NOT NULL DEFAULT now(),
  resend_email_id   text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, candidate_id)
);

-- Index for quick lookup by session
CREATE INDEX IF NOT EXISTS idx_exam_cert_emails_session
  ON public.exam_certificate_emails (session_id);

-- RLS
ALTER TABLE public.exam_certificate_emails ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'exam_certificate_emails'
      AND policyname = 'staff_manage_exam_cert_emails'
  ) THEN
    CREATE POLICY staff_manage_exam_cert_emails
      ON public.exam_certificate_emails
      FOR ALL
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid()
            AND role IN ('federation', 'ligue', 'maitre')
        )
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'exam_certificate_emails'
      AND policyname = 'athlete_read_own_cert_emails'
  ) THEN
    CREATE POLICY athlete_read_own_cert_emails
      ON public.exam_certificate_emails
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid()
            AND email = exam_certificate_emails.email
        )
      );
  END IF;
END $$;
