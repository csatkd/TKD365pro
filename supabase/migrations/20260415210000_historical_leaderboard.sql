-- ─── Historical Leaderboard ────────────────────────────────────────────────────
-- Persistent rankings aggregated across all competitions

CREATE TABLE IF NOT EXISTS public.historical_leaderboard (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id            UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  athlete_name          TEXT NOT NULL,
  club_name             TEXT,
  ligue_name            TEXT,
  belt_level            TEXT NOT NULL DEFAULT 'Ceinture Noire',
  category_name         TEXT NOT NULL,
  competition_type      TEXT NOT NULL DEFAULT 'Kyorugi',
  gender                TEXT NOT NULL DEFAULT 'Mixte',
  age_group             TEXT NOT NULL DEFAULT 'Senior',
  weight_class          TEXT,
  total_points          INTEGER NOT NULL DEFAULT 0,
  gold_medals           INTEGER NOT NULL DEFAULT 0,
  silver_medals         INTEGER NOT NULL DEFAULT 0,
  bronze_medals         INTEGER NOT NULL DEFAULT 0,
  total_competitions    INTEGER NOT NULL DEFAULT 0,
  wins                  INTEGER NOT NULL DEFAULT 0,
  losses                INTEGER NOT NULL DEFAULT 0,
  win_rate              NUMERIC(5,2) NOT NULL DEFAULT 0,
  rank_position         INTEGER NOT NULL DEFAULT 1,
  previous_rank         INTEGER,
  rank_delta            INTEGER NOT NULL DEFAULT 0,
  season                TEXT NOT NULL DEFAULT '2025-2026',
  last_competition_date DATE,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_historical_lb_athlete ON public.historical_leaderboard(athlete_id);
CREATE INDEX IF NOT EXISTS idx_historical_lb_comp_type ON public.historical_leaderboard(competition_type);
CREATE INDEX IF NOT EXISTS idx_historical_lb_belt ON public.historical_leaderboard(belt_level);
CREATE INDEX IF NOT EXISTS idx_historical_lb_category ON public.historical_leaderboard(category_name);
CREATE INDEX IF NOT EXISTS idx_historical_lb_season ON public.historical_leaderboard(season);
CREATE INDEX IF NOT EXISTS idx_historical_lb_rank ON public.historical_leaderboard(rank_position);

ALTER TABLE public.historical_leaderboard ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_historical_leaderboard" ON public.historical_leaderboard;
CREATE POLICY "public_read_historical_leaderboard"
  ON public.historical_leaderboard
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "authenticated_manage_historical_leaderboard" ON public.historical_leaderboard;
CREATE POLICY "authenticated_manage_historical_leaderboard"
  ON public.historical_leaderboard
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── Mock Data ────────────────────────────────────────────────────────────────
DO $$
DECLARE
  existing_athlete_id UUID;
BEGIN
  SELECT id INTO existing_athlete_id FROM public.athletes LIMIT 1;

  -- Kyorugi Senior -58kg
  INSERT INTO public.historical_leaderboard
    (athlete_name, club_name, ligue_name, belt_level, category_name, competition_type, gender, age_group, weight_class, total_points, gold_medals, silver_medals, bronze_medals, total_competitions, wins, losses, win_rate, rank_position, previous_rank, rank_delta, season, last_competition_date)
  VALUES
    ('Karim Benali',      'Club Olympique Alger',   'Ligue Alger',   'Ceinture Noire 1er Dan', '-58kg Senior Hommes', 'Kyorugi', 'Hommes', 'Senior', '-58kg', 420, 5, 2, 1, 12, 28, 6,  82.35, 1, 2,  1, '2025-2026', '2026-03-15'),
    ('Yacine Meziane',    'Taekwondo Club Oran',    'Ligue Oran',    'Ceinture Noire 2e Dan',  '-58kg Senior Hommes', 'Kyorugi', 'Hommes', 'Senior', '-58kg', 380, 4, 3, 2, 11, 25, 8,  75.76, 2, 1, -1, '2025-2026', '2026-03-15'),
    ('Sofiane Hadjadj',   'AS Constantine TKD',     'Ligue Constantine', 'Ceinture Noire 1er Dan', '-58kg Senior Hommes', 'Kyorugi', 'Hommes', 'Senior', '-58kg', 310, 3, 2, 3, 10, 20, 10, 66.67, 3, 3,  0, '2025-2026', '2026-02-20'),
    ('Riad Bensalem',     'Club Annaba TKD',        'Ligue Annaba',  'Ceinture Noire 1er Dan', '-58kg Senior Hommes', 'Kyorugi', 'Hommes', 'Senior', '-58kg', 260, 2, 3, 1, 9,  18, 12, 60.00, 4, 5,  1, '2025-2026', '2026-02-10'),
    ('Hamza Touati',      'TKD Club Blida',         'Ligue Blida',   'Ceinture Noire 1er Dan', '-58kg Senior Hommes', 'Kyorugi', 'Hommes', 'Senior', '-58kg', 210, 2, 1, 2, 8,  15, 13, 53.57, 5, 4, -1, '2025-2026', '2026-01-25'),
    -- Kyorugi Senior -49kg Femmes
    ('Nadia Cherif',      'Club Olympique Alger',   'Ligue Alger',   'Ceinture Noire 2e Dan',  '-49kg Senior Femmes', 'Kyorugi', 'Femmes', 'Senior', '-49kg', 450, 6, 1, 1, 13, 30, 5,  85.71, 1, 1,  0, '2025-2026', '2026-03-15'),
    ('Amina Boudiaf',     'Taekwondo Club Oran',    'Ligue Oran',    'Ceinture Noire 1er Dan', '-49kg Senior Femmes', 'Kyorugi', 'Femmes', 'Senior', '-49kg', 390, 4, 2, 2, 11, 26, 7,  78.79, 2, 3,  1, '2025-2026', '2026-03-10'),
    ('Sara Khelifi',      'AS Constantine TKD',     'Ligue Constantine', 'Ceinture Noire 1er Dan', '-49kg Senior Femmes', 'Kyorugi', 'Femmes', 'Senior', '-49kg', 340, 3, 3, 1, 10, 22, 9,  71.00, 3, 2, -1, '2025-2026', '2026-02-20'),
    -- Poomsae Individuel Senior
    ('Omar Belhadj',      'Club Olympique Alger',   'Ligue Alger',   'Ceinture Noire 3e Dan',  'Poomsae Individuel Senior', 'Poomsae', 'Hommes', 'Senior', NULL, 510, 7, 2, 0, 14, 35, 4,  89.74, 1, 1,  0, '2025-2026', '2026-03-12'),
    ('Fatima Zerrouki',   'TKD Club Sétif',         'Ligue Sétif',   'Ceinture Noire 2e Dan',  'Poomsae Individuel Senior', 'Poomsae', 'Femmes', 'Senior', NULL, 460, 5, 3, 1, 12, 29, 6,  82.86, 2, 2,  0, '2025-2026', '2026-03-12'),
    ('Bilal Mansouri',    'Taekwondo Club Oran',    'Ligue Oran',    'Ceinture Noire 2e Dan',  'Poomsae Individuel Senior', 'Poomsae', 'Hommes', 'Senior', NULL, 400, 4, 2, 2, 11, 24, 8,  75.00, 3, 4,  1, '2025-2026', '2026-02-28'),
    -- Kyorugi Junior -55kg
    ('Amine Rahmani',     'Club Annaba TKD',        'Ligue Annaba',  'Ceinture Noire 1er Dan', '-55kg Junior Hommes', 'Kyorugi', 'Hommes', 'Junior', '-55kg', 280, 3, 2, 1, 9,  19, 8,  70.37, 1, 2,  1, '2025-2026', '2026-03-05'),
    ('Zakaria Boudali',   'AS Constantine TKD',     'Ligue Constantine', 'Ceinture Noire 1er Dan', '-55kg Junior Hommes', 'Kyorugi', 'Hommes', 'Junior', '-55kg', 240, 2, 3, 2, 8,  16, 10, 61.54, 2, 1, -1, '2025-2026', '2026-02-25'),
    ('Ilyes Saadi',       'Club Olympique Alger',   'Ligue Alger',   'Ceinture Noire 1er Dan', '-55kg Junior Hommes', 'Kyorugi', 'Hommes', 'Junior', '-55kg', 200, 2, 1, 2, 7,  14, 11, 56.00, 3, 3,  0, '2025-2026', '2026-02-10'),
    -- Poomsae Équipe Senior
    ('Équipe Alger A',    'Club Olympique Alger',   'Ligue Alger',   'Ceinture Noire',         'Poomsae Équipe Senior', 'Poomsae', 'Mixte', 'Senior', NULL, 380, 4, 2, 1, 10, 22, 7,  75.86, 1, 1,  0, '2025-2026', '2026-03-12'),
    ('Équipe Oran B',     'Taekwondo Club Oran',    'Ligue Oran',    'Ceinture Noire',         'Poomsae Équipe Senior', 'Poomsae', 'Mixte', 'Senior', NULL, 320, 3, 2, 2, 9,  18, 9,  66.67, 2, 3,  1, '2025-2026', '2026-03-12')
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
