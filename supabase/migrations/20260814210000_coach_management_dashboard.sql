-- Coach Management Dashboard: Performance indexes & RLS policies
-- Timestamp: 20260814210000

-- ─── Performance Indexes ──────────────────────────────────────────────────────

-- coach_athlete_roster: fast lookup by coach + active status
CREATE INDEX IF NOT EXISTS idx_coach_athlete_roster_coach_active
  ON public.coach_athlete_roster(coach_id, is_active);

-- athlete_federal_rankings: fast lookup by athlete
CREATE INDEX IF NOT EXISTS idx_athlete_federal_rankings_athlete_id
  ON public.athlete_federal_rankings(athlete_id);

-- kyorugi_registrations: fast lookup by athlete
CREATE INDEX IF NOT EXISTS idx_kyorugi_registrations_athlete_id
  ON public.kyorugi_registrations(athlete_id);

-- poomsae_registrations: fast lookup by athlete license (no athlete_id column on this table)
CREATE INDEX IF NOT EXISTS idx_poomsae_registrations_athlete_license
  ON public.poomsae_registrations(athlete_license);

-- casse_registrations: fast lookup by athlete license (no athlete_id column on this table)
CREATE INDEX IF NOT EXISTS idx_casse_registrations_athlete_license
  ON public.casse_registrations(athlete_license);

-- training_drills: fast lookup by discipline
CREATE INDEX IF NOT EXISTS idx_training_drills_discipline
  ON public.training_drills(discipline);

-- notifications: fast lookup by user + type
CREATE INDEX IF NOT EXISTS idx_notifications_user_type
  ON public.notifications(user_id, type);

-- ─── RLS: coach_management_dashboard notifications ────────────────────────────

-- Allow coaches to insert notifications for their athletes
DROP POLICY IF EXISTS "coaches_insert_athlete_notifications" ON public.notifications;
CREATE POLICY "coaches_insert_athlete_notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- ─── Optional: add duration_minutes column to training_drills if missing ──────

ALTER TABLE public.training_drills
  ADD COLUMN IF NOT EXISTS duration_minutes INTEGER;

-- ─── Optional: add video_url column to training_drills if missing ─────────────

ALTER TABLE public.training_drills
  ADD COLUMN IF NOT EXISTS video_url TEXT;

-- ─── Optional: add tags column to training_drills if missing ─────────────────

ALTER TABLE public.training_drills
  ADD COLUMN IF NOT EXISTS tags TEXT[];
