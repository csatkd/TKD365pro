-- ─── Tournament Match Calendar ───────────────────────────────────────────────
-- Allows federation staff to schedule match times, rings, and athlete pairings
-- against the bracket pools created in bracket_generation_sessions.

DROP TYPE IF EXISTS public.tournament_match_status CASCADE;
CREATE TYPE public.tournament_match_status AS ENUM (
  'scheduled',
  'in_progress',
  'completed',
  'postponed',
  'cancelled'
);

CREATE TABLE IF NOT EXISTS public.tournament_match_calendar (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  bracket_session_id  UUID REFERENCES public.bracket_generation_sessions(id) ON DELETE SET NULL,
  pool_label          TEXT NOT NULL DEFAULT '',
  discipline          TEXT NOT NULL DEFAULT 'kyorugi',
  ring_number         TEXT NOT NULL DEFAULT 'Ring 1',
  match_date          DATE NOT NULL,
  match_time          TIME NOT NULL DEFAULT '09:00:00',
  round_label         TEXT NOT NULL DEFAULT 'Tour de qualification',
  match_number        INTEGER NOT NULL DEFAULT 1,
  athlete_a_name      TEXT NOT NULL DEFAULT '',
  athlete_a_club      TEXT NOT NULL DEFAULT '',
  athlete_b_name      TEXT NOT NULL DEFAULT '',
  athlete_b_club      TEXT NOT NULL DEFAULT '',
  status              public.tournament_match_status NOT NULL DEFAULT 'scheduled',
  notes               TEXT NOT NULL DEFAULT '',
  created_by          UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_tmc_competition_id
  ON public.tournament_match_calendar(competition_id);

CREATE INDEX IF NOT EXISTS idx_tmc_bracket_session_id
  ON public.tournament_match_calendar(bracket_session_id);

CREATE INDEX IF NOT EXISTS idx_tmc_match_date
  ON public.tournament_match_calendar(match_date);

CREATE INDEX IF NOT EXISTS idx_tmc_ring_number
  ON public.tournament_match_calendar(ring_number);

CREATE INDEX IF NOT EXISTS idx_tmc_status
  ON public.tournament_match_calendar(status);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.tmc_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tmc_updated_at_trigger ON public.tournament_match_calendar;
CREATE TRIGGER tmc_updated_at_trigger
  BEFORE UPDATE ON public.tournament_match_calendar
  FOR EACH ROW EXECUTE FUNCTION public.tmc_set_updated_at();

-- RLS
ALTER TABLE public.tournament_match_calendar ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tmc_public_read" ON public.tournament_match_calendar;
CREATE POLICY "tmc_public_read"
  ON public.tournament_match_calendar
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "tmc_staff_insert" ON public.tournament_match_calendar;
CREATE POLICY "tmc_staff_insert"
  ON public.tournament_match_calendar
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "tmc_staff_update" ON public.tournament_match_calendar;
CREATE POLICY "tmc_staff_update"
  ON public.tournament_match_calendar
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "tmc_staff_delete" ON public.tournament_match_calendar;
CREATE POLICY "tmc_staff_delete"
  ON public.tournament_match_calendar
  FOR DELETE
  TO authenticated
  USING (true);

-- Sample data (uses existing competitions and bracket sessions if available)
DO $$
DECLARE
  v_competition_id UUID;
  v_bracket_session_id UUID;
  v_user_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competitions'
  ) THEN
    SELECT id INTO v_competition_id FROM public.competitions LIMIT 1;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'bracket_generation_sessions'
  ) THEN
    SELECT id INTO v_bracket_session_id
    FROM public.bracket_generation_sessions
    WHERE competition_id = v_competition_id
    LIMIT 1;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  END IF;

  IF v_competition_id IS NOT NULL THEN
    INSERT INTO public.tournament_match_calendar (
      competition_id, bracket_session_id, pool_label, discipline,
      ring_number, match_date, match_time, round_label, match_number,
      athlete_a_name, athlete_a_club, athlete_b_name, athlete_b_club,
      status, notes, created_by
    ) VALUES
    (
      v_competition_id, v_bracket_session_id, '-58kg H Senior', 'kyorugi',
      'Ring 1', CURRENT_DATE + 1, '09:00', 'Tour de qualification', 1,
      'Ali Benali', 'Club Alger Centre', 'Karim Meziane', 'Club Oran Nord',
      'scheduled', '', v_user_id
    ),
    (
      v_competition_id, v_bracket_session_id, '-58kg H Senior', 'kyorugi',
      'Ring 1', CURRENT_DATE + 1, '09:30', 'Tour de qualification', 2,
      'Yacine Hamdi', 'Club Constantine', 'Sofiane Aït', 'Club Tizi Ouzou',
      'scheduled', '', v_user_id
    ),
    (
      v_competition_id, v_bracket_session_id, '-49kg F Senior', 'kyorugi',
      'Ring 2', CURRENT_DATE + 1, '09:00', 'Tour de qualification', 1,
      'Amira Boudiaf', 'Club Alger Centre', 'Sara Khelil', 'Club Annaba',
      'scheduled', '', v_user_id
    ),
    (
      v_competition_id, v_bracket_session_id, 'Senior H Individuel', 'poomsae',
      'Ring 3', CURRENT_DATE + 1, '10:00', 'Tour de qualification', 1,
      'Riad Ferhat', 'Club Blida', 'Nassim Oukaci', 'Club Sétif',
      'scheduled', 'Poomsae imposé: Taegeuk 7', v_user_id
    ),
    (
      v_competition_id, v_bracket_session_id, '-58kg H Senior', 'kyorugi',
      'Ring 1', CURRENT_DATE + 1, '14:00', 'Quarts de finale', 3,
      'Ali Benali', 'Club Alger Centre', 'Yacine Hamdi', 'Club Constantine',
      'scheduled', '', v_user_id
    )
    ON CONFLICT (id) DO NOTHING;
  ELSE
    RAISE NOTICE 'No competition found. Skipping sample data.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
