-- ─── Coach Screen Mock Data ──────────────────────────────────────────────────
-- Populates coach_athlete_roster, athlete_competition_entries,
-- athlete_performance_metrics, and poomsae_scores with demo data.

DO $$
DECLARE
  v_athlete_id   UUID;
  v_athlete2_id  UUID;
  v_athlete3_id  UUID;
  v_comp_id      UUID;
BEGIN
  -- ── Ensure coach_athlete_roster has entries ──────────────────────────────
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'athletes'
  ) THEN
    -- Grab up to 3 existing athletes
    SELECT id INTO v_athlete_id  FROM public.athletes ORDER BY created_at LIMIT 1 OFFSET 0;
    SELECT id INTO v_athlete2_id FROM public.athletes ORDER BY created_at LIMIT 1 OFFSET 1;
    SELECT id INTO v_athlete3_id FROM public.athletes ORDER BY created_at LIMIT 1 OFFSET 2;

    IF v_athlete_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'coach_athlete_roster'
    ) THEN
      INSERT INTO public.coach_athlete_roster (id, athlete_id, is_active, notes, assigned_at)
      VALUES
        (gen_random_uuid(), v_athlete_id,  true, 'Athlète principal kyorugi',  now() - interval '30 days'),
        (gen_random_uuid(), v_athlete2_id, true, 'Spécialiste poomsae',        now() - interval '20 days'),
        (gen_random_uuid(), v_athlete3_id, true, 'Catégorie junior',           now() - interval '10 days')
      ON CONFLICT DO NOTHING;
    END IF;

    -- ── athlete_competition_entries mock data ──────────────────────────────
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'athlete_competition_entries'
    ) AND v_athlete_id IS NOT NULL THEN
      INSERT INTO public.athlete_competition_entries
        (id, athlete_id, competition_name, competition_type, competition_date, location, category, result, rank_position, notes)
      VALUES
        (gen_random_uuid(), v_athlete_id,  'Championnat National 2026', 'kyorugi', '2026-03-15', 'Alger',     '-68kg Senior',  'victoire', 1, 'Médaille or'),
        (gen_random_uuid(), v_athlete_id,  'Coupe de la Ligue 2026',    'kyorugi', '2026-02-10', 'Oran',      '-68kg Senior',  'défaite',  3, 'Médaille bronze'),
        (gen_random_uuid(), v_athlete2_id, 'Championnat National 2026', 'poomsae', '2026-03-16', 'Alger',     'Senior Homme',  'victoire', 2, 'Médaille argent'),
        (gen_random_uuid(), v_athlete3_id, 'Tournoi Régional Est',      'kyorugi', '2026-01-20', 'Constantine','-58kg Junior', 'victoire', 1, 'Médaille or')
      ON CONFLICT DO NOTHING;
    END IF;

    -- ── athlete_performance_metrics mock data ──────────────────────────────
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'athlete_performance_metrics'
    ) AND v_athlete_id IS NOT NULL THEN
      INSERT INTO public.athlete_performance_metrics
        (id, athlete_id, period_label, period_month, period_year, wins, losses, draws, total_matches, win_rate, avg_score, poomsae_avg)
      VALUES
        (gen_random_uuid(), v_athlete_id,  'Mars 2026',    3, 2026, 5, 2, 0, 7, 71.43, 12.50, 7.80),
        (gen_random_uuid(), v_athlete_id,  'Février 2026', 2, 2026, 3, 3, 1, 7, 42.86, 10.20, 7.40),
        (gen_random_uuid(), v_athlete2_id, 'Mars 2026',    3, 2026, 4, 1, 0, 5, 80.00,  8.30, 8.60),
        (gen_random_uuid(), v_athlete2_id, 'Février 2026', 2, 2026, 3, 2, 0, 5, 60.00,  7.90, 8.20),
        (gen_random_uuid(), v_athlete3_id, 'Mars 2026',    3, 2026, 6, 1, 0, 7, 85.71, 14.10, 7.10),
        (gen_random_uuid(), v_athlete3_id, 'Février 2026', 2, 2026, 4, 2, 1, 7, 57.14, 11.80, 6.90)
      ON CONFLICT DO NOTHING;
    END IF;

    -- ── poomsae_scores mock data ───────────────────────────────────────────
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'poomsae_scores'
    ) AND v_athlete2_id IS NOT NULL THEN
      SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
      INSERT INTO public.poomsae_scores
        (id, athlete_id, competition_id, judge1_score, judge2_score, judge3_score, total_score, created_at)
      VALUES
        (gen_random_uuid(), v_athlete2_id, v_comp_id, 8.50, 8.70, 8.60, 8.60, now() - interval '5 days'),
        (gen_random_uuid(), v_athlete2_id, v_comp_id, 8.20, 8.40, 8.30, 8.30, now() - interval '15 days'),
        (gen_random_uuid(), v_athlete3_id, v_comp_id, 7.80, 7.90, 7.70, 7.80, now() - interval '5 days')
      ON CONFLICT DO NOTHING;
    END IF;

  ELSE
    RAISE NOTICE 'Table athletes does not exist. Skipping coach screen mock data.';
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Coach screen mock data insertion failed: %', SQLERRM;
END $$;
