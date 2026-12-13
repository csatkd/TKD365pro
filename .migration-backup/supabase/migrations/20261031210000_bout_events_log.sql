-- Bout event log: every score / penalty / status / result action with timestamp, actor and athlete tracking
-- Migration: 20261031210000_bout_events_log.sql

CREATE TABLE IF NOT EXISTS public.bout_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bout_id UUID NOT NULL REFERENCES public.referee_bouts(id) ON DELETE CASCADE,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    side TEXT,
    athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    athlete_name TEXT,
    delta INTEGER NOT NULL DEFAULT 0,
    red_score INTEGER NOT NULL DEFAULT 0,
    blue_score INTEGER NOT NULL DEFAULT 0,
    red_gam_jeom INTEGER NOT NULL DEFAULT 0,
    blue_gam_jeom INTEGER NOT NULL DEFAULT 0,
    round_clock_secs INTEGER,
    note TEXT,
    recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    recorded_by_name TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT bout_events_type_check CHECK (
        event_type IN ('point', 'point_removed', 'gam_jeom', 'gam_jeom_removed', 'bout_started', 'bout_saved', 'result_confirmed', 'bout_reopened')
    ),
    CONSTRAINT bout_events_side_check CHECK (side IS NULL OR side IN ('red', 'blue'))
);

CREATE INDEX IF NOT EXISTS idx_bout_events_bout_id ON public.bout_events(bout_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_bout_events_competition_id ON public.bout_events(competition_id);
CREATE INDEX IF NOT EXISTS idx_bout_events_athlete_id ON public.bout_events(athlete_id);

ALTER TABLE public.bout_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_bout_events" ON public.bout_events;
CREATE POLICY "authenticated_read_bout_events"
  ON public.bout_events
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "authenticated_insert_bout_events" ON public.bout_events;
CREATE POLICY "authenticated_insert_bout_events"
  ON public.bout_events
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'bout_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bout_events;
  END IF;
END $$;
