-- Staff Email Verification Tokens
-- Stores short-lived tokens for verifying staff email addresses during account creation

CREATE TABLE IF NOT EXISTS public.staff_email_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES public.federation_staff(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token TEXT NOT NULL,
  verified_at TIMESTAMPTZ DEFAULT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_email_verif_token ON public.staff_email_verifications(token);
CREATE INDEX IF NOT EXISTS idx_staff_email_verif_staff_id ON public.staff_email_verifications(staff_id);
CREATE INDEX IF NOT EXISTS idx_staff_email_verif_email ON public.staff_email_verifications(email);

-- Add email_verified column to federation_staff if not present
ALTER TABLE public.federation_staff
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.staff_email_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_email_verif_open_access" ON public.staff_email_verifications;
CREATE POLICY "staff_email_verif_open_access"
  ON public.staff_email_verifications
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);
