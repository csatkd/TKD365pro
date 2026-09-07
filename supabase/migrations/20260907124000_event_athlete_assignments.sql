-- ─── Event Athlete Assignments ───────────────────────────────────────────────
-- Junction table: staff can assign/remove specific athletes to each tkd_event
-- before competition, replacing manual self-registration.

CREATE TABLE IF NOT EXISTS public.event_athlete_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    UUID NOT NULL REFERENCES public.tkd_events(id) ON DELETE CASCADE,
  athlete_id  UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  category    TEXT,
  notes       TEXT,
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_event_athlete UNIQUE (event_id, athlete_id)
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_event_athlete_assignments_event_id
  ON public.event_athlete_assignments(event_id);

CREATE INDEX IF NOT EXISTS idx_event_athlete_assignments_athlete_id
  ON public.event_athlete_assignments(athlete_id);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.event_athlete_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "eaa_select_authenticated" ON public.event_athlete_assignments;
CREATE POLICY "eaa_select_authenticated"
  ON public.event_athlete_assignments FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "eaa_insert_staff" ON public.event_athlete_assignments;
CREATE POLICY "eaa_insert_staff"
  ON public.event_athlete_assignments FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'super_admin', 'maitre')
    )
  );

DROP POLICY IF EXISTS "eaa_delete_staff" ON public.event_athlete_assignments;
CREATE POLICY "eaa_delete_staff"
  ON public.event_athlete_assignments FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'super_admin', 'maitre')
    )
  );

DROP POLICY IF EXISTS "eaa_update_staff" ON public.event_athlete_assignments;
CREATE POLICY "eaa_update_staff"
  ON public.event_athlete_assignments FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'super_admin', 'maitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'super_admin', 'maitre')
    )
  );
