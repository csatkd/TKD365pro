-- Public results publication: read-only access for spectators and external viewers
-- Opens brackets, match scores, pairings and final results to anonymous users.
-- Brackets are only exposed once validated/published (draft brackets stay private).

-- ─── bracket_generation_sessions: public read of published brackets only ─────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'bracket_generation_sessions'
  ) THEN
    ALTER TABLE public.bracket_generation_sessions ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "public_read_published_bracket_sessions" ON public.bracket_generation_sessions;
    CREATE POLICY "public_read_published_bracket_sessions"
      ON public.bracket_generation_sessions
      FOR SELECT
      TO anon
      USING (published_at IS NOT NULL OR status = 'published'::public.bracket_gen_status);
  END IF;
END $$;

-- ─── match_scores: public read ───────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'match_scores'
  ) THEN
    ALTER TABLE public.match_scores ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "public_read_match_scores" ON public.match_scores;
    CREATE POLICY "public_read_match_scores"
      ON public.match_scores
      FOR SELECT
      TO anon
      USING (true);
  END IF;
END $$;

-- ─── bracket_matches: public read (anon) ─────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'bracket_matches'
  ) THEN
    ALTER TABLE public.bracket_matches ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "public_read_bracket_matches_anon" ON public.bracket_matches;
    CREATE POLICY "public_read_bracket_matches_anon"
      ON public.bracket_matches
      FOR SELECT
      TO anon
      USING (true);
  END IF;
END $$;

-- ─── poomsae_match_pairings: public read ─────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'poomsae_match_pairings'
  ) THEN
    ALTER TABLE public.poomsae_match_pairings ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "public_read_poomsae_pairings" ON public.poomsae_match_pairings;
    CREATE POLICY "public_read_poomsae_pairings"
      ON public.poomsae_match_pairings
      FOR SELECT
      TO anon
      USING (true);
  END IF;
END $$;

-- ─── casse_match_pairings: public read ───────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'casse_match_pairings'
  ) THEN
    ALTER TABLE public.casse_match_pairings ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "public_read_casse_pairings" ON public.casse_match_pairings;
    CREATE POLICY "public_read_casse_pairings"
      ON public.casse_match_pairings
      FOR SELECT
      TO anon
      USING (true);
  END IF;
END $$;

-- ─── competition_final_results: public read (anon + authenticated) ───────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competition_final_results'
  ) THEN
    ALTER TABLE public.competition_final_results ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "public_read_competition_final_results" ON public.competition_final_results;
    CREATE POLICY "public_read_competition_final_results"
      ON public.competition_final_results
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END $$;

-- ─── official_final_standings (view): grant read to anon ─────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'official_final_standings'
  ) THEN
    GRANT SELECT ON public.official_final_standings TO anon, authenticated;
  END IF;
END $$;
