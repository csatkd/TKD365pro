-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: competition_registration_reminders
-- Adds: competition_registration_reminder_logs table for J-7 and J-3 reminders
--       create_competition_registration_inapp_notification() DB function
--       RLS policies for staff and athletes
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Step 1: Create reminder logs table ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.competition_registration_reminder_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  competition_name    TEXT,
  registration_deadline DATE,
  notification_type   TEXT NOT NULL,  -- 'reg_7' | 'reg_3'
  sent_at             TIMESTAMPTZ DEFAULT now(),
  sent_to_email       TEXT,
  sent_to_club_email  TEXT,
  athlete_id          UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  athlete_name        TEXT,
  club_id             UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  club_name           TEXT,
  status              TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'skipped')),
  error_message       TEXT,
  created_at          TIMESTAMPTZ DEFAULT now()
);

-- ── Step 2: Indexes ───────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_comp_reg_reminder_competition
  ON public.competition_registration_reminder_logs(competition_id);
CREATE INDEX IF NOT EXISTS idx_comp_reg_reminder_athlete
  ON public.competition_registration_reminder_logs(athlete_id);
CREATE INDEX IF NOT EXISTS idx_comp_reg_reminder_type
  ON public.competition_registration_reminder_logs(notification_type);
CREATE INDEX IF NOT EXISTS idx_comp_reg_reminder_sent_at
  ON public.competition_registration_reminder_logs(sent_at DESC);

-- Unique index to prevent duplicate reminders per athlete+competition+type
CREATE UNIQUE INDEX IF NOT EXISTS idx_comp_reg_reminder_unique
  ON public.competition_registration_reminder_logs(competition_id, notification_type, athlete_id);

-- ── Step 3: Enable RLS ────────────────────────────────────────────────────────
ALTER TABLE public.competition_registration_reminder_logs ENABLE ROW LEVEL SECURITY;

-- ── Step 4: RLS Policies ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS "staff_manage_comp_reg_reminder_logs" ON public.competition_registration_reminder_logs;
CREATE POLICY "staff_manage_comp_reg_reminder_logs"
ON public.competition_registration_reminder_logs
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

DROP POLICY IF EXISTS "all_read_comp_reg_reminder_logs" ON public.competition_registration_reminder_logs;
CREATE POLICY "all_read_comp_reg_reminder_logs"
ON public.competition_registration_reminder_logs
FOR SELECT
TO authenticated
USING (true);

-- ── Step 5: In-app notification function for competition registration reminders ─
CREATE OR REPLACE FUNCTION public.create_competition_registration_inapp_notification(
  p_athlete_user_id   UUID,
  p_athlete_name      TEXT,
  p_competition_name  TEXT,
  p_competition_id    UUID,
  p_days_left         INT,
  p_deadline          DATE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_notif_id UUID;
  v_title    TEXT;
  v_message  TEXT;
BEGIN
  v_title   := '⏰ Clôture inscription dans ' || p_days_left || ' jour(s) — ' || p_competition_name;
  v_message := 'La date limite d''inscription à la compétition « ' || p_competition_name ||
               ' » est le ' || to_char(p_deadline, 'DD/MM/YYYY') ||
               '. Il vous reste ' || p_days_left || ' jour(s) pour vous inscrire.';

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
    'competition_registration_reminder',
    v_title,
    v_message,
    false,
    now(),
    jsonb_build_object(
      'athlete_name',      p_athlete_name,
      'competition_id',    p_competition_id::TEXT,
      'competition_name',  p_competition_name,
      'deadline',          p_deadline::TEXT,
      'days_left',         p_days_left,
      'action_url',        '/athlete-competition-browser'
    )
  )
  RETURNING id INTO v_notif_id;

  RETURN v_notif_id;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'create_competition_registration_inapp_notification failed: %', SQLERRM;
    RETURN NULL;
END;
$$;
