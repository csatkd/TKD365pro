-- ─── Tournament Bracket Configuration ────────────────────────────────────────
-- Tables: bracket_configs, bracket_pools, bracket_rounds
-- Purpose: Pre-competition bracket setup with seeding algorithm, pool assignment, round structure

-- ─── Types ───────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.bracket_config_status CASCADE;
CREATE TYPE public.bracket_config_status AS ENUM ('draft', 'ready', 'locked', 'active');

DROP TYPE IF EXISTS public.seeding_algorithm CASCADE;
CREATE TYPE public.seeding_algorithm AS ENUM (
  'ranking_points',
  'belt_rank',
  'weight_category',
  'belt_and_category',
  'random',
  'manual'
);

DROP TYPE IF EXISTS public.bracket_format CASCADE;
CREATE TYPE public.bracket_format AS ENUM (
  'single_elimination',
  'double_elimination',
  'round_robin',
  'pool_then_elimination',
  'repechage'
);

DROP TYPE IF EXISTS public.pool_status CASCADE;
CREATE TYPE public.pool_status AS ENUM ('pending', 'seeded', 'locked', 'active', 'completed');

DROP TYPE IF EXISTS public.round_type CASCADE;
CREATE TYPE public.round_type AS ENUM (
  'pool_play',
  'round_of_64',
  'round_of_32',
  'round_of_16',
  'quarterfinal',
  'semifinal',
  'bronze_final',
  'final',
  'repechage_round'
);

-- ─── Core Tables ─────────────────────────────────────────────────────────────

-- Master bracket configuration per competition + discipline + category
CREATE TABLE IF NOT EXISTS public.bracket_configs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline          TEXT NOT NULL CHECK (discipline IN ('kyorugi', 'poomsae', 'casse')),
  category_name       TEXT NOT NULL,
  bracket_format      public.bracket_format NOT NULL DEFAULT 'single_elimination',
  seeding_algorithm   public.seeding_algorithm NOT NULL DEFAULT 'ranking_points',
  config_status       public.bracket_config_status NOT NULL DEFAULT 'draft',
  total_pools         INTEGER NOT NULL DEFAULT 1 CHECK (total_pools >= 1 AND total_pools <= 32),
  athletes_per_pool   INTEGER NOT NULL DEFAULT 8 CHECK (athletes_per_pool >= 2 AND athletes_per_pool <= 64),
  total_rounds        INTEGER NOT NULL DEFAULT 3 CHECK (total_rounds >= 1 AND total_rounds <= 8),
  allow_byes          BOOLEAN NOT NULL DEFAULT true,
  notes               TEXT,
  locked_at           TIMESTAMPTZ,
  locked_by           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_by          UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Pool assignment: each pool within a bracket config
CREATE TABLE IF NOT EXISTS public.bracket_pools (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bracket_config_id   UUID REFERENCES public.bracket_configs(id) ON DELETE CASCADE,
  pool_number         INTEGER NOT NULL CHECK (pool_number >= 1),
  pool_label          TEXT NOT NULL,
  discipline          TEXT NOT NULL,
  weight_min          NUMERIC(5,1),
  weight_max          NUMERIC(5,1),
  age_category        TEXT,
  gender              TEXT CHECK (gender IN ('M', 'F', 'Mixed')),
  ring_number         INTEGER,
  pool_status         public.pool_status NOT NULL DEFAULT 'pending',
  athlete_count       INTEGER NOT NULL DEFAULT 0,
  seeded_at           TIMESTAMPTZ,
  notes               TEXT,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (bracket_config_id, pool_number)
);

-- Pool athlete seeds: ordered athlete list per pool
CREATE TABLE IF NOT EXISTS public.bracket_pool_seeds (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id             UUID REFERENCES public.bracket_pools(id) ON DELETE CASCADE,
  bracket_config_id   UUID REFERENCES public.bracket_configs(id) ON DELETE CASCADE,
  athlete_name        TEXT NOT NULL,
  athlete_club        TEXT,
  belt_rank           TEXT,
  belt_rank_order     INTEGER NOT NULL DEFAULT 0,
  weight_kg           NUMERIC(5,1),
  ranking_points      INTEGER NOT NULL DEFAULT 0,
  seed_number         INTEGER NOT NULL,
  matchup_slot        INTEGER NOT NULL DEFAULT 1,
  is_bye              BOOLEAN NOT NULL DEFAULT false,
  is_withdrawn        BOOLEAN NOT NULL DEFAULT false,
  notes               TEXT,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (pool_id, seed_number)
);

-- Round structure: defines each round within a bracket config
CREATE TABLE IF NOT EXISTS public.bracket_round_configs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bracket_config_id   UUID REFERENCES public.bracket_configs(id) ON DELETE CASCADE,
  round_number        INTEGER NOT NULL CHECK (round_number >= 1),
  round_label         TEXT NOT NULL,
  round_type          public.round_type NOT NULL DEFAULT 'round_of_16',
  scheduled_start     TIMESTAMPTZ,
  duration_minutes    INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes >= 5 AND duration_minutes <= 480),
  ring_number         INTEGER,
  max_matches         INTEGER,
  notes               TEXT,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (bracket_config_id, round_number)
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_bracket_configs_competition_id ON public.bracket_configs(competition_id);
CREATE INDEX IF NOT EXISTS idx_bracket_configs_discipline ON public.bracket_configs(discipline);
CREATE INDEX IF NOT EXISTS idx_bracket_configs_status ON public.bracket_configs(config_status);
CREATE INDEX IF NOT EXISTS idx_bracket_pools_config_id ON public.bracket_pools(bracket_config_id);
CREATE INDEX IF NOT EXISTS idx_bracket_pool_seeds_pool_id ON public.bracket_pool_seeds(pool_id);
CREATE INDEX IF NOT EXISTS idx_bracket_pool_seeds_config_id ON public.bracket_pool_seeds(bracket_config_id);
CREATE INDEX IF NOT EXISTS idx_bracket_round_configs_config_id ON public.bracket_round_configs(bracket_config_id);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.bracket_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_pool_seeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_round_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_bracket_configs" ON public.bracket_configs;
CREATE POLICY "staff_manage_bracket_configs"
ON public.bracket_configs FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_pools" ON public.bracket_pools;
CREATE POLICY "staff_manage_bracket_pools"
ON public.bracket_pools FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_pool_seeds" ON public.bracket_pool_seeds;
CREATE POLICY "staff_manage_bracket_pool_seeds"
ON public.bracket_pool_seeds FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_round_configs" ON public.bracket_round_configs;
CREATE POLICY "staff_manage_bracket_round_configs"
ON public.bracket_round_configs FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- ─── Realtime ────────────────────────────────────────────────────────────────

ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_configs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_pools;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_pool_seeds;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_round_configs;

-- ─── Mock Data ───────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_competition_id UUID;
  v_user_id UUID;
  v_config_id UUID;
  v_pool_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competitions'
  ) THEN
    SELECT id INTO v_competition_id FROM public.competitions LIMIT 1;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  END IF;

  IF v_competition_id IS NOT NULL AND v_user_id IS NOT NULL THEN
    v_config_id := gen_random_uuid();

    INSERT INTO public.bracket_configs (
      id, competition_id, discipline, category_name, bracket_format,
      seeding_algorithm, config_status, total_pools, athletes_per_pool,
      total_rounds, allow_byes, notes, created_by
    ) VALUES (
      v_config_id, v_competition_id, 'kyorugi', '-68kg Hommes Senior',
      'single_elimination', 'ranking_points', 'draft',
      2, 8, 4, true,
      'Configuration initiale bracket Kyorugi -68kg', v_user_id
    ) ON CONFLICT (id) DO NOTHING;

    -- Pool A
    v_pool_id := gen_random_uuid();
    INSERT INTO public.bracket_pools (
      id, bracket_config_id, pool_number, pool_label, discipline,
      weight_min, weight_max, age_category, gender, ring_number, pool_status
    ) VALUES (
      v_pool_id, v_config_id, 1, 'Poule A', 'kyorugi',
      63.01, 68.00, 'Senior', 'M', 1, 'pending'
    ) ON CONFLICT (bracket_config_id, pool_number) DO NOTHING;

    -- Seeds for Pool A
    INSERT INTO public.bracket_pool_seeds (
      pool_id, bracket_config_id, athlete_name, athlete_club,
      belt_rank, belt_rank_order, weight_kg, ranking_points, seed_number, matchup_slot
    ) VALUES
      (v_pool_id, v_config_id, 'Karim Benali', 'Club Alger Centre', '1er Dan', 10, 67.2, 850, 1, 1),
      (v_pool_id, v_config_id, 'Mehdi Ouali', 'Club Oran TKD', '2e Dan', 11, 66.8, 720, 2, 2),
      (v_pool_id, v_config_id, 'Yacine Hamdi', 'Club Constantine', '1er Dan', 10, 67.5, 680, 3, 3),
      (v_pool_id, v_config_id, 'Sofiane Kaci', 'Club Annaba', '1er Dan', 10, 65.9, 610, 4, 4)
    ON CONFLICT (pool_id, seed_number) DO NOTHING;

    -- Rounds
    INSERT INTO public.bracket_round_configs (
      bracket_config_id, round_number, round_label, round_type, duration_minutes, ring_number
    ) VALUES
      (v_config_id, 1, 'Quarts de Finale', 'quarterfinal', 45, 1),
      (v_config_id, 2, 'Demi-Finales', 'semifinal', 45, 1),
      (v_config_id, 3, 'Finale Bronze', 'bronze_final', 45, 1),
      (v_config_id, 4, 'Finale', 'final', 60, 1)
    ON CONFLICT (bracket_config_id, round_number) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
