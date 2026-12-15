-- TKD365 — journal durable des notifications de médailles par destinataire.
-- À exécuter dans Supabase > SQL Editor avant d'utiliser les routes mises à jour.
-- Le script est additif et idempotent; il ne modifie ni ne supprime les données existantes.

BEGIN;

CREATE TABLE IF NOT EXISTS public.competition_notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  recipient_email text,
  notification_type text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('in_app', 'email')),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  lease_expires_at timestamptz,
  last_error text,
  provider_message_id text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_notification_deliveries_unique
    UNIQUE (competition_id, notification_type, recipient_user_id, channel),
  CONSTRAINT competition_notification_deliveries_email_check
    CHECK (channel <> 'email' OR recipient_email IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_comp_notification_deliveries_retry
  ON public.competition_notification_deliveries
    (competition_id, notification_type, status, lease_expires_at);

ALTER TABLE public.competition_notification_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_comp_notification_deliveries"
  ON public.competition_notification_deliveries;
CREATE POLICY "staff_manage_comp_notification_deliveries"
  ON public.competition_notification_deliveries
  FOR ALL
  TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

REVOKE ALL ON public.competition_notification_deliveries FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.competition_notification_deliveries TO authenticated;

-- Staff can verify an interrupted in-app delivery without exposing other inbox rows.
DROP POLICY IF EXISTS "staff_read_club_medal_delivery_notifications" ON public.notifications;
CREATE POLICY "staff_read_club_medal_delivery_notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    source_type = 'competition_club_medal_summary'
    AND public.is_staff_user()
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
