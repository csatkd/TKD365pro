-- Migration: Public Spectator View — RLS public read policies
-- Ensures anonymous/public users can read live scores, tatami sessions, leaderboards, and medal standings

-- ─── club_medal_leaderboard: public read ─────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename  = 'club_medal_leaderboard'
      AND policyname = 'public_read_club_medal_leaderboard'
  ) THEN
    CREATE POLICY public_read_club_medal_leaderboard
      ON public.club_medal_leaderboard
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- ─── event_leaderboards: public read (published only) ────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename  = 'event_leaderboards'
      AND policyname = 'public_read_event_leaderboards_published'
  ) THEN
    CREATE POLICY public_read_event_leaderboards_published
      ON public.event_leaderboards
      FOR SELECT
      USING (is_published = true);
  END IF;
END $$;

-- ─── tatami_sessions: public read ────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename  = 'tatami_sessions'
      AND policyname = 'public_read_tatami_sessions'
  ) THEN
    CREATE POLICY public_read_tatami_sessions
      ON public.tatami_sessions
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- ─── kyorugi_matches: public read ────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename  = 'kyorugi_matches'
      AND policyname = 'public_read_kyorugi_matches'
  ) THEN
    CREATE POLICY public_read_kyorugi_matches
      ON public.kyorugi_matches
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- ─── competitions: public read ────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename  = 'competitions'
      AND policyname = 'public_read_competitions_spectator'
  ) THEN
    CREATE POLICY public_read_competitions_spectator
      ON public.competitions
      FOR SELECT
      USING (true);
  END IF;
END $$;
