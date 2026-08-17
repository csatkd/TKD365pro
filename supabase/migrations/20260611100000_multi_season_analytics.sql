-- Multi-Season Analytics Dashboard
-- Tables: season_analytics_snapshots, season_club_rankings, season_athlete_rankings

-- ─── Season Analytics Snapshots ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.season_analytics_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season TEXT NOT NULL UNIQUE,
  total_licenses INTEGER NOT NULL DEFAULT 0,
  new_licenses INTEGER NOT NULL DEFAULT 0,
  renewed_licenses INTEGER NOT NULL DEFAULT 0,
  total_athletes INTEGER NOT NULL DEFAULT 0,
  total_clubs INTEGER NOT NULL DEFAULT 0,
  total_competitions INTEGER NOT NULL DEFAULT 0,
  total_participants INTEGER NOT NULL DEFAULT 0,
  gold_medals INTEGER NOT NULL DEFAULT 0,
  silver_medals INTEGER NOT NULL DEFAULT 0,
  bronze_medals INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Season Club Rankings ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.season_club_rankings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season TEXT NOT NULL,
  club_name TEXT NOT NULL,
  ligue TEXT NOT NULL DEFAULT '',
  athletes_count INTEGER NOT NULL DEFAULT 0,
  medals_total INTEGER NOT NULL DEFAULT 0,
  podium_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  performance_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  rank_position INTEGER NOT NULL DEFAULT 0,
  prev_rank INTEGER,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Season Athlete Rankings ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.season_athlete_rankings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season TEXT NOT NULL,
  athlete_name TEXT NOT NULL,
  club_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  total_points INTEGER NOT NULL DEFAULT 0,
  gold INTEGER NOT NULL DEFAULT 0,
  silver INTEGER NOT NULL DEFAULT 0,
  bronze INTEGER NOT NULL DEFAULT 0,
  competitions_count INTEGER NOT NULL DEFAULT 0,
  rank_position INTEGER NOT NULL DEFAULT 0,
  prev_rank INTEGER,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ───────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_season_snapshots_season ON public.season_analytics_snapshots(season);
CREATE INDEX IF NOT EXISTS idx_season_club_rankings_season ON public.season_club_rankings(season);
CREATE INDEX IF NOT EXISTS idx_season_club_rankings_rank ON public.season_club_rankings(season, rank_position);
CREATE INDEX IF NOT EXISTS idx_season_athlete_rankings_season ON public.season_athlete_rankings(season);
CREATE INDEX IF NOT EXISTS idx_season_athlete_rankings_rank ON public.season_athlete_rankings(season, rank_position);

-- ─── RLS ───────────────────────────────────────────────────────────────────────

ALTER TABLE public.season_analytics_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_club_rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_athlete_rankings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "snapshots_read_authenticated" ON public.season_analytics_snapshots;
CREATE POLICY "snapshots_read_authenticated"
  ON public.season_analytics_snapshots FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "snapshots_write_authenticated" ON public.season_analytics_snapshots;
CREATE POLICY "snapshots_write_authenticated"
  ON public.season_analytics_snapshots FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "club_rankings_read_authenticated" ON public.season_club_rankings;
CREATE POLICY "club_rankings_read_authenticated"
  ON public.season_club_rankings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_rankings_write_authenticated" ON public.season_club_rankings;
CREATE POLICY "club_rankings_write_authenticated"
  ON public.season_club_rankings FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "athlete_rankings_read_authenticated" ON public.season_athlete_rankings;
CREATE POLICY "athlete_rankings_read_authenticated"
  ON public.season_athlete_rankings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "athlete_rankings_write_authenticated" ON public.season_athlete_rankings;
CREATE POLICY "athlete_rankings_write_authenticated"
  ON public.season_athlete_rankings FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ─── Demo Data ─────────────────────────────────────────────────────────────────

DO $$
BEGIN
  -- Season snapshots
  INSERT INTO public.season_analytics_snapshots
    (season, total_licenses, new_licenses, renewed_licenses, total_athletes, total_clubs, total_competitions, total_participants, gold_medals, silver_medals, bronze_medals)
  VALUES
    ('2022-2023', 4820, 680, 4140, 4820, 87, 18, 3240, 180, 180, 360),
    ('2023-2024', 5340, 820, 4520, 5340, 94, 22, 3890, 220, 220, 440),
    ('2024-2025', 6120, 1040, 5080, 6120, 102, 27, 4610, 270, 270, 540),
    ('2025-2026', 6890, 1180, 5710, 6890, 112, 31, 5280, 310, 310, 620)
  ON CONFLICT (season) DO NOTHING;

  -- Club rankings 2025-2026
  INSERT INTO public.season_club_rankings
    (season, club_name, ligue, athletes_count, medals_total, podium_rate, performance_score, rank_position, prev_rank)
  VALUES
    ('2025-2026', 'Étoile Tunis TKD', 'Tunis', 148, 34, 23.0, 96.4, 1, 1),
    ('2025-2026', 'Académie Sfax', 'Sfax', 132, 28, 21.2, 91.7, 2, 3),
    ('2025-2026', 'Sousse Champions', 'Sousse', 119, 24, 20.2, 88.2, 3, 2),
    ('2025-2026', 'Bizerte Elite', 'Nord', 104, 19, 18.3, 83.5, 4, 6),
    ('2025-2026', 'Nabeul Sport', 'Cap Bon', 97, 16, 16.5, 79.8, 5, 4),
    ('2025-2026', 'Monastir TKD', 'Centre', 88, 14, 15.9, 76.3, 6, 7),
    ('2025-2026', 'Gafsa Martial', 'Sud-Ouest', 76, 11, 14.5, 71.9, 7, 5),
    ('2025-2026', 'Ariana Academy', 'Tunis', 71, 9, 12.7, 68.4, 8, 8)
  ON CONFLICT (id) DO NOTHING;

  -- Club rankings 2024-2025
  INSERT INTO public.season_club_rankings
    (season, club_name, ligue, athletes_count, medals_total, podium_rate, performance_score, rank_position, prev_rank)
  VALUES
    ('2024-2025', 'Étoile Tunis TKD', 'Tunis', 138, 30, 21.7, 93.1, 1, 1),
    ('2024-2025', 'Sousse Champions', 'Sousse', 112, 22, 19.6, 86.4, 2, 2),
    ('2024-2025', 'Académie Sfax', 'Sfax', 124, 24, 19.4, 84.9, 3, 4),
    ('2024-2025', 'Nabeul Sport', 'Cap Bon', 91, 15, 16.5, 78.2, 4, 3),
    ('2024-2025', 'Gafsa Martial', 'Sud-Ouest', 72, 13, 18.1, 74.6, 5, 6),
    ('2024-2025', 'Bizerte Elite', 'Nord', 96, 14, 14.6, 72.3, 6, 5),
    ('2024-2025', 'Monastir TKD', 'Centre', 80, 11, 13.8, 69.1, 7, 8),
    ('2024-2025', 'Ariana Academy', 'Tunis', 66, 8, 12.1, 65.7, 8, 7)
  ON CONFLICT (id) DO NOTHING;

  -- Athlete rankings 2025-2026
  INSERT INTO public.season_athlete_rankings
    (season, athlete_name, club_name, category, total_points, gold, silver, bronze, competitions_count, rank_position, prev_rank)
  VALUES
    ('2025-2026', 'Youssef Ben Ali', 'Étoile Tunis TKD', 'Kyorugi -68kg', 1240, 4, 2, 1, 8, 1, 2),
    ('2025-2026', 'Mariem Trabelsi', 'Académie Sfax', 'Kyorugi -57kg', 1180, 3, 3, 2, 9, 2, 1),
    ('2025-2026', 'Khalil Mansouri', 'Sousse Champions', 'Poomsae Senior', 1090, 3, 2, 1, 7, 3, 4),
    ('2025-2026', 'Sana Bouazizi', 'Bizerte Elite', 'Kyorugi -49kg', 980, 2, 3, 2, 8, 4, 3),
    ('2025-2026', 'Amine Chaabane', 'Nabeul Sport', 'Kyorugi -80kg', 920, 2, 2, 3, 7, 5, 6),
    ('2025-2026', 'Rania Jebali', 'Monastir TKD', 'Poomsae Junior', 870, 2, 2, 2, 6, 6, 5)
  ON CONFLICT (id) DO NOTHING;

  -- Athlete rankings 2024-2025
  INSERT INTO public.season_athlete_rankings
    (season, athlete_name, club_name, category, total_points, gold, silver, bronze, competitions_count, rank_position, prev_rank)
  VALUES
    ('2024-2025', 'Mariem Trabelsi', 'Académie Sfax', 'Kyorugi -57kg', 1120, 3, 2, 2, 8, 1, 1),
    ('2024-2025', 'Youssef Ben Ali', 'Étoile Tunis TKD', 'Kyorugi -68kg', 1060, 3, 1, 2, 7, 2, 3),
    ('2024-2025', 'Sana Bouazizi', 'Bizerte Elite', 'Kyorugi -49kg', 940, 2, 3, 1, 7, 3, 2),
    ('2024-2025', 'Khalil Mansouri', 'Sousse Champions', 'Poomsae Senior', 890, 2, 2, 2, 6, 4, 5),
    ('2024-2025', 'Rania Jebali', 'Monastir TKD', 'Poomsae Junior', 820, 2, 1, 3, 6, 5, 4),
    ('2024-2025', 'Amine Chaabane', 'Nabeul Sport', 'Kyorugi -80kg', 780, 1, 3, 2, 6, 6, 7)
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo data insertion failed: %', SQLERRM;
END $$;
