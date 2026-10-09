-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Coach & Referee Interface — RLS Policies
-- Ensures coaches and referees can access match scores, tatami slots, rankings
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── match_scores: coaches/referees can read; referees can write ──────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'match_scores' AND policyname = 'coach_referee_read_match_scores'
  ) THEN
    CREATE POLICY "coach_referee_read_match_scores"
      ON public.match_scores
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'coach', 'federation', 'ligue', 'club', 'maitre')
        )
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'match_scores' AND policyname = 'referee_write_match_scores'
  ) THEN
    CREATE POLICY "referee_write_match_scores"
      ON public.match_scores
      FOR UPDATE
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'federation', 'ligue')
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'federation', 'ligue')
        )
      );
  END IF;
END $$;

-- ─── tatami_match_slots: coaches/referees can read; referees can update ───────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tatami_match_slots' AND policyname = 'coach_referee_read_tatami_slots'
  ) THEN
    CREATE POLICY "coach_referee_read_tatami_slots"
      ON public.tatami_match_slots
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'coach', 'federation', 'ligue', 'club', 'maitre')
        )
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tatami_match_slots' AND policyname = 'referee_update_tatami_slots'
  ) THEN
    CREATE POLICY "referee_update_tatami_slots"
      ON public.tatami_match_slots
      FOR UPDATE
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'federation', 'ligue')
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'federation', 'ligue')
        )
      );
  END IF;
END $$;

-- ─── poomsae_rankings: coaches/referees can read ──────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'poomsae_rankings' AND policyname = 'coach_referee_read_poomsae_rankings'
  ) THEN
    CREATE POLICY "coach_referee_read_poomsae_rankings"
      ON public.poomsae_rankings
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'coach', 'federation', 'ligue', 'club', 'maitre')
        )
      );
  END IF;
END $$;

-- ─── match_rounds: coaches/referees can read ─────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'match_rounds' AND policyname = 'coach_referee_read_match_rounds'
  ) THEN
    CREATE POLICY "coach_referee_read_match_rounds"
      ON public.match_rounds
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
            AND up.role IN ('arbitre', 'coach', 'federation', 'ligue', 'club', 'maitre')
        )
      );
  END IF;
END $$;
