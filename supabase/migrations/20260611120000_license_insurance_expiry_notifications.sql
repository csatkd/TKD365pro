-- License & Insurance Expiry Notification Tracking
-- Tracks which expiry notifications have been sent to avoid duplicates

CREATE TABLE IF NOT EXISTS public.expiry_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id UUID REFERENCES public.athletes(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('license_30', 'license_60', 'insurance_30', 'insurance_60')),
  expiry_date DATE NOT NULL,
  sent_at TIMESTAMPTZ DEFAULT now(),
  sent_to_email TEXT,
  sent_to_club_email TEXT,
  athlete_name TEXT,
  club_name TEXT,
  status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'skipped')),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expiry_notif_athlete ON public.expiry_notification_logs(athlete_id);
CREATE INDEX IF NOT EXISTS idx_expiry_notif_type ON public.expiry_notification_logs(notification_type);
CREATE INDEX IF NOT EXISTS idx_expiry_notif_sent_at ON public.expiry_notification_logs(sent_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_expiry_notif_unique
  ON public.expiry_notification_logs(athlete_id, notification_type, expiry_date);

ALTER TABLE public.expiry_notification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_expiry_notif_logs" ON public.expiry_notification_logs;
CREATE POLICY "staff_manage_expiry_notif_logs"
ON public.expiry_notification_logs
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'super_admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'super_admin')
  )
);

DROP POLICY IF EXISTS "staff_read_expiry_notif_logs" ON public.expiry_notification_logs;
CREATE POLICY "staff_read_expiry_notif_logs"
ON public.expiry_notification_logs
FOR SELECT
TO authenticated
USING (true);
