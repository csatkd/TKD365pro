-- Realtime push for the public results page
-- Adds the tables behind published brackets, live scores, standings and
-- visibility settings to the supabase_realtime publication.
-- Spectators (anon) already have SELECT via RLS, so they receive these changes.

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'bracket_generation_sessions',
    'kyorugi_match_pairings',
    'poomsae_match_pairings',
    'casse_match_pairings',
    'kyorugi_final_results',
    'poomsae_final_results',
    'casse_final_results',
    'public_results_settings'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
      -- Full row on UPDATE/DELETE so spectators can react to unpublish events
      EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', tbl);
    END IF;
  END LOOP;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Realtime publication update skipped: %', SQLERRM;
END $$;

-- Spectators must be able to read final results tables that feed standings
DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
  tables TEXT[] := ARRAY['kyorugi_final_results', 'poomsae_final_results', 'casse_final_results'];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      pol := 'public_read_' || tbl;
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol, tbl);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO anon USING (true)', pol, tbl);
    END IF;
  END LOOP;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Final results public read policy skipped: %', SQLERRM;
END $$;
