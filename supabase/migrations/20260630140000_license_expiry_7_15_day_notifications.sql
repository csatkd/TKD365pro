-- ─── License Expiry Notifications: 7 & 15 Day Windows ──────────────────────
-- Extends expiry_notification_logs to support 7 and 15-day windows
-- Adds in-app notification trigger function for license/insurance expiry alerts
-- Adds athlete self-read policy on notifications table

-- Step 0: Ensure expiry_notification_logs exists (idempotent)
CREATE TABLE IF NOT EXISTS public.expiry_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id UUID REFERENCES public.athletes(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL,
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
    AND up.role IN ('federation', 'ligue')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue')
  )
);

DROP POLICY IF EXISTS "staff_read_expiry_notif_logs" ON public.expiry_notification_logs;
CREATE POLICY "staff_read_expiry_notif_logs"
ON public.expiry_notification_logs
FOR SELECT
TO authenticated
USING (true);

-- Step 1: Extend the CHECK constraint on notification_type to include 7 and 15 day windows
ALTER TABLE public.expiry_notification_logs
  DROP CONSTRAINT IF EXISTS expiry_notification_logs_notification_type_check;

ALTER TABLE public.expiry_notification_logs
  ADD CONSTRAINT expiry_notification_logs_notification_type_check
    CHECK (notification_type IN (
      'license_7', 'license_15', 'license_30', 'license_60',
      'insurance_7', 'insurance_15', 'insurance_30', 'insurance_60'
    ));

-- Step 2: Drop old unique index and recreate (already covers all types now)
DROP INDEX IF EXISTS idx_expiry_notif_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_expiry_notif_unique
  ON public.expiry_notification_logs(athlete_id, notification_type, expiry_date);

-- Step 3: Function to insert an in-app notification for an athlete's license/insurance expiry
CREATE OR REPLACE FUNCTION public.create_license_expiry_inapp_notification(
  p_athlete_user_id UUID,
  p_athlete_name    TEXT,
  p_expiry_type     TEXT,   -- 'license' or 'insurance'
  p_days_left       INT,
  p_expiry_date     DATE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_notif_id UUID;
  v_title    TEXT;
  v_message  TEXT;
  v_type     TEXT := 'license_expiry';
BEGIN
  IF p_expiry_type = 'license' THEN
    v_title   := '⚠️ Licence expire dans ' || p_days_left || ' jour(s)';
    v_message := 'Votre licence fédérale expire le ' || to_char(p_expiry_date, 'DD/MM/YYYY') ||
                 '. Renouvelez-la avant l''échéance pour rester en règle.';
  ELSE
    v_title   := '⚠️ Assurance expire dans ' || p_days_left || ' jour(s)';
    v_message := 'Votre assurance fédérale expire le ' || to_char(p_expiry_date, 'DD/MM/YYYY') ||
                 '. Renouvelez-la avant l''échéance pour rester couvert(e).';
    v_type    := 'insurance_expiry';
  END IF;

  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    message,
    is_read,
    created_at,
    metadata
  ) VALUES (
    p_athlete_user_id,
    v_type,
    v_title,
    v_message,
    false,
    now(),
    jsonb_build_object(
      'athlete_name', p_athlete_name,
      'expiry_date',  p_expiry_date::TEXT,
      'days_left',    p_days_left,
      'expiry_type',  p_expiry_type,
      'action_url',   '/athlete-license-renewal'
    )
  )
  RETURNING id INTO v_notif_id;

  RETURN v_notif_id;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'create_license_expiry_inapp_notification failed: %', SQLERRM;
    RETURN NULL;
END;
$$;

-- Step 4: Ensure athletes can read their own notifications (add policy if missing)
DROP POLICY IF EXISTS "athletes_read_own_notifications" ON public.notifications;
CREATE POLICY "athletes_read_own_notifications"
ON public.notifications
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- Step 5: Add metadata column to notifications if not present (for action_url etc.)
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT NULL;
