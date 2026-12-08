-- Live match alerts: allow authenticated users to read kyorugi_matches and
-- stream changes in real time so athletes/coaches get dashboard alerts.

ALTER TABLE public.kyorugi_matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_kyorugi_matches_alerts" ON public.kyorugi_matches;
CREATE POLICY "authenticated_read_kyorugi_matches_alerts"
ON public.kyorugi_matches
FOR SELECT
TO authenticated
USING (true);

CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_comp_status_updated
  ON public.kyorugi_matches(competition_id, match_status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_red_athlete
  ON public.kyorugi_matches(red_athlete_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_blue_athlete
  ON public.kyorugi_matches(blue_athlete_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'kyorugi_matches'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.kyorugi_matches;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Could not add kyorugi_matches to realtime publication: %', SQLERRM;
END $$;
