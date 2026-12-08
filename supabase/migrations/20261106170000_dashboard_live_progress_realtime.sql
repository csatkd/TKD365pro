-- Dashboard live competition progress: make sure match and bracket tables stream
-- changes in real time and are indexed for the dashboard queries.

-- 1. Indexes ---------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_status_updated
  ON public.kyorugi_matches(match_status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_bracket_matches_comp_status
  ON public.bracket_matches(competition_id, status);

CREATE INDEX IF NOT EXISTS idx_competition_brackets_comp_updated
  ON public.competition_brackets(competition_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_coach_athlete_roster_coach_active
  ON public.coach_athlete_roster(coach_id, is_active);

-- 2. Read access for the dashboard (SELECT only, no write changes) ---------------

ALTER TABLE public.kyorugi_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_brackets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_kyorugi_matches_alerts" ON public.kyorugi_matches;
CREATE POLICY "authenticated_read_kyorugi_matches_alerts"
ON public.kyorugi_matches
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "bracket_matches_select_all" ON public.bracket_matches;
CREATE POLICY "bracket_matches_select_all"
ON public.bracket_matches
FOR SELECT
USING (true);

DROP POLICY IF EXISTS "public_read_competition_brackets" ON public.competition_brackets;
CREATE POLICY "public_read_competition_brackets"
ON public.competition_brackets
FOR SELECT
TO public
USING (true);

-- 3. Realtime publication --------------------------------------------------------

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['kyorugi_matches', 'bracket_matches', 'competition_brackets']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      BEGIN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      EXCEPTION
        WHEN OTHERS THEN
          RAISE NOTICE 'Could not add % to realtime publication: %', t, SQLERRM;
      END;
    END IF;
  END LOOP;
END $$;

-- Full row images so UPDATE events carry every column (scores, winner, status)
ALTER TABLE public.kyorugi_matches REPLICA IDENTITY FULL;
ALTER TABLE public.bracket_matches REPLICA IDENTITY FULL;
ALTER TABLE public.competition_brackets REPLICA IDENTITY FULL;
