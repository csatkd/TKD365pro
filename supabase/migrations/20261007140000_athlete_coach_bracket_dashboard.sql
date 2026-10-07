-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Athlete / Coach Bracket Dashboard
-- Timestamp: 20261007140000
-- Purpose: Ensure bracket_generation_sessions, bracket_athlete_seeds, and
--          tournament_match_calendar have proper read policies for athletes
--          and coaches to view their bracket positions and match schedules.
-- ─────────────────────────────────────────────────────────────────────────────

-- Allow authenticated users to read bracket generation sessions (view-only)
DROP POLICY IF EXISTS "authenticated_read_bracket_generation_sessions" ON public.bracket_generation_sessions;
CREATE POLICY "authenticated_read_bracket_generation_sessions"
ON public.bracket_generation_sessions
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to read bracket athlete seeds (their position in bracket)
DROP POLICY IF EXISTS "authenticated_read_bracket_athlete_seeds" ON public.bracket_athlete_seeds;
CREATE POLICY "authenticated_read_bracket_athlete_seeds"
ON public.bracket_athlete_seeds
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to read tournament match calendar (upcoming matches & results)
DROP POLICY IF EXISTS "authenticated_read_tournament_match_calendar" ON public.tournament_match_calendar;
CREATE POLICY "authenticated_read_tournament_match_calendar"
ON public.tournament_match_calendar
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to read competitions (for competition selector)
DROP POLICY IF EXISTS "authenticated_read_competitions_dashboard" ON public.competitions;
CREATE POLICY "authenticated_read_competitions_dashboard"
ON public.competitions
FOR SELECT
TO authenticated
USING (true);

-- Index for faster bracket dashboard queries
CREATE INDEX IF NOT EXISTS idx_bracket_gen_sessions_comp_status
  ON public.bracket_generation_sessions(competition_id, bracket_status);

CREATE INDEX IF NOT EXISTS idx_bracket_athlete_seeds_session
  ON public.bracket_athlete_seeds(session_id, seed_number);

CREATE INDEX IF NOT EXISTS idx_tournament_match_calendar_comp_status
  ON public.tournament_match_calendar(competition_id, status, match_date, match_time);
