-- Competition Timeline Events
-- Stores the chronological schedule for each competition (weigh-in, sessions, ceremonies, etc.)

CREATE TABLE IF NOT EXISTS public.competition_timeline_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  event_label       TEXT NOT NULL,
  event_type        TEXT NOT NULL DEFAULT 'other',
  scheduled_at      TIMESTAMPTZ,
  duration_minutes  INTEGER NOT NULL DEFAULT 60,
  location_detail   TEXT NOT NULL DEFAULT '',
  notes             TEXT NOT NULL DEFAULT '',
  is_confirmed      BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_by        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for fast lookup by competition
CREATE INDEX IF NOT EXISTS idx_competition_timeline_events_competition_id
  ON public.competition_timeline_events(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_timeline_events_scheduled_at
  ON public.competition_timeline_events(scheduled_at);

-- RLS
ALTER TABLE public.competition_timeline_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'competition_timeline_events'
      AND policyname = 'Staff can manage timeline events'
  ) THEN
    CREATE POLICY "Staff can manage timeline events"
      ON public.competition_timeline_events
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;
