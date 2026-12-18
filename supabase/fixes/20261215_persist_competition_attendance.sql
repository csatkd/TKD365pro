-- Persist day-of attendance separately from generic tkd_events check-ins.
-- Requires public.is_staff_user(), which is defined by the existing role-access fix.
-- Idempotent for repeated application; does not modify existing attendance data.

BEGIN;

CREATE TABLE IF NOT EXISTS public.competition_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  entry_id uuid REFERENCES public.athlete_competition_entries(id) ON DELETE CASCADE,
  kyorugi_registration_id uuid REFERENCES public.kyorugi_registrations(id) ON DELETE CASCADE,
  discipline text NOT NULL CHECK (discipline IN ('kyorugi', 'poomsae', 'casse')),
  attendance_status text NOT NULL DEFAULT 'pending'
    CHECK (attendance_status IN ('checked_in', 'absent', 'pending', 'withdrawn')),
  marked_at timestamptz NOT NULL DEFAULT now(),
  marked_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_attendance_one_registration
    CHECK ((entry_id IS NOT NULL) <> (kyorugi_registration_id IS NOT NULL)),
  CONSTRAINT competition_attendance_entry_unique
    UNIQUE (competition_id, entry_id, discipline),
  CONSTRAINT competition_attendance_kyorugi_registration_unique
    UNIQUE (competition_id, kyorugi_registration_id, discipline)
);

ALTER TABLE public.competition_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS competition_attendance_staff_select ON public.competition_attendance;
DROP POLICY IF EXISTS competition_attendance_staff_insert ON public.competition_attendance;
DROP POLICY IF EXISTS competition_attendance_staff_update ON public.competition_attendance;

CREATE POLICY competition_attendance_staff_select
  ON public.competition_attendance FOR SELECT TO authenticated
  USING (public.is_staff_user());

CREATE POLICY competition_attendance_staff_insert
  ON public.competition_attendance FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user());

CREATE POLICY competition_attendance_staff_update
  ON public.competition_attendance FOR UPDATE TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

REVOKE ALL ON public.competition_attendance FROM PUBLIC, anon;
-- Anonymous SELECT is granted only so schema probes can validate columns; with no anon policy, RLS returns no rows.
GRANT SELECT ON public.competition_attendance TO anon;
GRANT SELECT, INSERT, UPDATE ON public.competition_attendance TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
