-- Allow coaches and officials with accreditation badges to be checked in
-- without inventing athlete records or losing the badge holder's identity.
-- Existing athlete attendance rows keep the default athlete role.
-- Existing row-level security policies are intentionally unchanged.

BEGIN;

ALTER TABLE public.event_checkins
  ALTER COLUMN license_no DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS holder_role text NOT NULL DEFAULT 'athlete',
  ADD COLUMN IF NOT EXISTS badge_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.event_checkins'::regclass
      AND conname = 'event_checkins_holder_role_check'
  ) THEN
    ALTER TABLE public.event_checkins
      ADD CONSTRAINT event_checkins_holder_role_check
      CHECK (holder_role IN ('athlete', 'coach', 'officiel'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.event_checkins'::regclass
      AND conname = 'event_checkins_badge_id_fkey'
  ) THEN
    ALTER TABLE public.event_checkins
      ADD CONSTRAINT event_checkins_badge_id_fkey
      FOREIGN KEY (badge_id)
      REFERENCES public.accreditation_badges(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS event_checkins_one_active_badge_event_session
  ON public.event_checkins (
    event_id,
    badge_id,
    (COALESCE(session_label, ''))
  )
  WHERE checkout_at IS NULL
    AND event_id IS NOT NULL
    AND badge_id IS NOT NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';
