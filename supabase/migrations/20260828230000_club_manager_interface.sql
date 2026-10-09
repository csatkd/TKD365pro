-- Club Manager Interface Migration
-- Adds indexes and RLS policies to support club manager interface queries

-- ─── Indexes for performance ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_athletes_club ON public.athletes(club);
CREATE INDEX IF NOT EXISTS idx_athletes_status ON public.athletes(status);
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

    -- Sample federal rankings (using actual columns: athlete_name, athlete_club, total_points, kyorugi_points, poomsae_points, casse_points, rank_position, rank_delta)
    INSERT INTO public.athlete_federal_rankings (id, athlete_name, athlete_club, total_points, kyorugi_points, poomsae_points, casse_points, rank_position, rank_delta)
    VALUES
      (gen_random_uuid(), 'Amadou Diallo', 'Club TKD Dakar', 1250, 1250, 0, 0, 3, 1),
      (gen_random_uuid(), 'Fatou Ndiaye', 'Club TKD Dakar', 890, 0, 890, 0, 7, 0),
      (gen_random_uuid(), 'Ibrahima Sow', 'Club TKD Dakar', 640, 640, 0, 0, 12, 2),
      (gen_random_uuid(), 'Mariama Bah', 'Club TKD Dakar', 720, 0, 0, 720, 5, -1),
      (gen_random_uuid(), 'Ousmane Camara', 'Club TKD Dakar', 1480, 0, 1480, 0, 2, 1)
    ON CONFLICT (athlete_name) DO NOTHING;

    -- Sample season club rankings (using actual columns: season, club_name, rank_position, medals_total, athletes_count)
    INSERT INTO public.season_club_rankings (id, season, club_name, rank_position, medals_total, athletes_count)
    VALUES
      (gen_random_uuid(), '2025-2026', 'Club TKD Dakar', 4, 15, 28),
      (gen_random_uuid(), '2024-2025', 'Club TKD Dakar', 6, 10, 24),
      (gen_random_uuid(), '2023-2024', 'Club TKD Dakar', 8, 7, 20)
    ON CONFLICT (id) DO NOTHING;

    -- Sample tatami assignments
    SELECT id INTO comp_id FROM public.competitions LIMIT 1;

    IF comp_id IS NOT NULL THEN
      INSERT INTO public.athlete_tatami_assignments (id, athlete_name, athlete_club, competition_id, tatami_number, discipline, match_time, category, status)
      VALUES
        (gen_random_uuid(), 'Amadou Diallo', 'Club TKD Dakar', comp_id, 1, 'kyorugi', NOW() + INTERVAL '2 days', '-68kg Senior', 'scheduled'),
        (gen_random_uuid(), 'Fatou Ndiaye', 'Club TKD Dakar', comp_id, 3, 'poomsae', NOW() + INTERVAL '2 days 1 hour', 'Féminin Senior', 'scheduled'),
        (gen_random_uuid(), 'Ibrahima Sow', 'Club TKD Dakar', comp_id, 2, 'kyorugi', NOW() + INTERVAL '2 days 4 hours', '-58kg Junior', 'scheduled')
      ON CONFLICT (id) DO NOTHING;
    END IF;

  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Club manager interface sample data insertion skipped: %', SQLERRM;
END $$;
