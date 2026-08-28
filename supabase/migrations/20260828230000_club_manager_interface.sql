-- Club Manager Interface Migration
-- Adds indexes and RLS policies to support club manager interface queries

-- ─── Indexes for performance ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_athletes_club_name ON public.athletes(club_name);
CREATE INDEX IF NOT EXISTS idx_athletes_status ON public.athletes(status);
CREATE INDEX IF NOT EXISTS idx_athlete_federal_rankings_discipline ON public.athlete_federal_rankings(discipline);
CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_discipline ON public.athlete_tatami_assignments(discipline);
CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_match_time ON public.athlete_tatami_assignments(match_time);
CREATE INDEX IF NOT EXISTS idx_participation_fees_payment_status ON public.participation_fees(payment_status);
CREATE INDEX IF NOT EXISTS idx_season_club_rankings_season ON public.season_club_rankings(season);

-- ─── RLS: athlete_federal_rankings ───────────────────────────────────────────

ALTER TABLE public.athlete_federal_rankings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_managers_read_federal_rankings" ON public.athlete_federal_rankings;
CREATE POLICY "club_managers_read_federal_rankings"
ON public.athlete_federal_rankings
FOR SELECT
TO authenticated
USING (true);

-- ─── RLS: season_club_rankings ────────────────────────────────────────────────

ALTER TABLE public.season_club_rankings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_managers_read_season_club_rankings" ON public.season_club_rankings;
CREATE POLICY "club_managers_read_season_club_rankings"
ON public.season_club_rankings
FOR SELECT
TO authenticated
USING (true);

-- ─── Sample data for club manager interface ───────────────────────────────────

DO $$
DECLARE
  existing_user_id UUID;
  comp_id UUID;
BEGIN
  -- Get an existing user for sample data
  SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;

  IF existing_user_id IS NOT NULL THEN

    -- Sample federal rankings
    INSERT INTO public.athlete_federal_rankings (id, athlete_name, belt_grade, discipline, category, rank, points, trend)
    VALUES
      (gen_random_uuid(), 'Amadou Diallo', 'noire', 'kyorugi', '-68kg Senior', 3, 1250, 'up'),
      (gen_random_uuid(), 'Fatou Ndiaye', 'rouge', 'poomsae', 'Féminin Senior', 7, 890, 'stable'),
      (gen_random_uuid(), 'Ibrahima Sow', 'bleue', 'kyorugi', '-58kg Junior', 12, 640, 'up'),
      (gen_random_uuid(), 'Mariama Bah', 'verte', 'casse', 'Féminin Cadet', 5, 720, 'down'),
      (gen_random_uuid(), 'Ousmane Camara', 'noire', 'poomsae', 'Masculin Senior', 2, 1480, 'up')
    ON CONFLICT (id) DO NOTHING;

    -- Sample season club rankings
    INSERT INTO public.season_club_rankings (id, season, rank, total_points, gold_medals, silver_medals, bronze_medals)
    VALUES
      (gen_random_uuid(), '2025-2026', 4, 3840, 3, 5, 7),
      (gen_random_uuid(), '2024-2025', 6, 2950, 2, 3, 5),
      (gen_random_uuid(), '2023-2024', 8, 2100, 1, 2, 4)
    ON CONFLICT (id) DO NOTHING;

    -- Sample tatami assignments
    SELECT id INTO comp_id FROM public.competitions LIMIT 1;

    IF comp_id IS NOT NULL THEN
      INSERT INTO public.athlete_tatami_assignments (id, athlete_name, athlete_club, competition_id, competition_title, tatami_number, discipline, match_time, category, status)
      VALUES
        (gen_random_uuid(), 'Amadou Diallo', 'Club TKD Dakar', comp_id, 'Championnat National 2026', 'T-1', 'kyorugi', NOW() + INTERVAL '2 days 09:00', '-68kg Senior', 'scheduled'),
        (gen_random_uuid(), 'Fatou Ndiaye', 'Club TKD Dakar', comp_id, 'Championnat National 2026', 'T-3', 'poomsae', NOW() + INTERVAL '2 days 10:30', 'Féminin Senior', 'scheduled'),
        (gen_random_uuid(), 'Ibrahima Sow', 'Club TKD Dakar', comp_id, 'Championnat National 2026', 'T-2', 'kyorugi', NOW() + INTERVAL '2 days 14:00', '-58kg Junior', 'scheduled')
      ON CONFLICT (id) DO NOTHING;
    END IF;

  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Club manager interface sample data insertion skipped: %', SQLERRM;
END $$;
