-- Réservation atomique d'un bilan de médailles par compétition.
-- À exécuter dans Supabase > SQL Editor avant d'utiliser les routes mises à jour.
-- Le statut "sending" est protégé par un bail afin qu'une interruption puisse être reprise.

BEGIN;

CREATE TABLE IF NOT EXISTS public.competition_notification_claims (
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  notification_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'failed', 'sent')),
  claim_token uuid,
  lease_expires_at timestamptz,
  last_error text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_notification_claims_unique
    PRIMARY KEY (competition_id, notification_type)
);

CREATE INDEX IF NOT EXISTS idx_competition_notification_claims_lease
  ON public.competition_notification_claims (status, lease_expires_at);

ALTER TABLE public.competition_notification_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_competition_notification_claims"
  ON public.competition_notification_claims;
CREATE POLICY "staff_manage_competition_notification_claims"
  ON public.competition_notification_claims
  FOR ALL
  TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

REVOKE ALL ON public.competition_notification_claims FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.competition_notification_claims TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
