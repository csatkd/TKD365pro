-- ─── Referee Scoring Interface ───────────────────────────────────────────────
-- Tables: referee_bouts, referee_poomsae_scores, referee_casse_scores

-- ─── Types ───────────────────────────────────────────────────────────────────
DROP TYPE IF EXISTS public.bout_type CASCADE;
CREATE TYPE public.bout_type AS ENUM ('kyorugi', 'poomsae', 'casse');

DROP TYPE IF EXISTS public.bout_status CASCADE;
CREATE TYPE public.bout_status AS ENUM ('pending', 'in_progress', 'paused', 'completed', 'cancelled');

DROP TYPE IF EXISTS public.bout_winner CASCADE;
CREATE TYPE public.bout_winner AS ENUM ('red', 'blue', 'draw', 'none');

-- ─── Core Bout Table ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.referee_bouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    round_id UUID REFERENCES public.match_rounds(id) ON DELETE SET NULL,
    bout_type public.bout_type NOT NULL DEFAULT 'kyorugi',
    bout_status public.bout_status NOT NULL DEFAULT 'pending',
    tatami_number INTEGER NOT NULL DEFAULT 1,
    tatami_name TEXT,
    category_name TEXT,
    round_name TEXT,
    -- Kyorugi / Cassé fields (red vs blue)
    red_athlete_name TEXT,
    red_athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    red_club TEXT,
    red_score INTEGER NOT NULL DEFAULT 0,
    red_gam_jeom INTEGER NOT NULL DEFAULT 0,
    blue_athlete_name TEXT,
    blue_athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    blue_club TEXT,
    blue_score INTEGER NOT NULL DEFAULT 0,
    blue_gam_jeom INTEGER NOT NULL DEFAULT 0,
    winner public.bout_winner NOT NULL DEFAULT 'none',
    -- Timer
    duration_secs INTEGER NOT NULL DEFAULT 120,
    time_remaining_secs INTEGER NOT NULL DEFAULT 120,
    is_running BOOLEAN NOT NULL DEFAULT false,
    -- Referee info
    referee_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    referee_name TEXT,
    notes TEXT,
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Poomsae Judge Scores ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.referee_poomsae_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bout_id UUID REFERENCES public.referee_bouts(id) ON DELETE CASCADE,
    athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    athlete_name TEXT NOT NULL,
    athlete_club TEXT,
    poomsae_name TEXT,
    -- Scoring dimensions
    accuracy_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    presentation_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    deduction NUMERIC(5,2) NOT NULL DEFAULT 0,
    final_score NUMERIC(5,2) GENERATED ALWAYS AS (accuracy_score + presentation_score - deduction) STORED,
    rank_position INTEGER,
    judge_name TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Cassé (Breaking) Scores ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.referee_casse_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bout_id UUID REFERENCES public.referee_bouts(id) ON DELETE CASCADE,
    athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    athlete_name TEXT NOT NULL,
    athlete_club TEXT,
    technique_name TEXT,
    -- Scoring dimensions
    power_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    technique_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    difficulty_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    deduction NUMERIC(5,2) NOT NULL DEFAULT 0,
    final_score NUMERIC(5,2) GENERATED ALWAYS AS (power_score + technique_score + difficulty_score - deduction) STORED,
    rank_position INTEGER,
    judge_name TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_referee_bouts_competition ON public.referee_bouts(competition_id);
CREATE INDEX IF NOT EXISTS idx_referee_bouts_type ON public.referee_bouts(bout_type);
CREATE INDEX IF NOT EXISTS idx_referee_bouts_status ON public.referee_bouts(bout_status);
CREATE INDEX IF NOT EXISTS idx_referee_bouts_tatami ON public.referee_bouts(tatami_number);
CREATE INDEX IF NOT EXISTS idx_referee_bouts_referee ON public.referee_bouts(referee_id);
CREATE INDEX IF NOT EXISTS idx_referee_poomsae_bout ON public.referee_poomsae_scores(bout_id);
CREATE INDEX IF NOT EXISTS idx_referee_casse_bout ON public.referee_casse_scores(bout_id);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_referee_bout_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_referee_bouts_updated_at ON public.referee_bouts;
CREATE TRIGGER trg_referee_bouts_updated_at
    BEFORE UPDATE ON public.referee_bouts
    FOR EACH ROW EXECUTE FUNCTION public.update_referee_bout_updated_at();

DROP TRIGGER IF EXISTS trg_referee_poomsae_updated_at ON public.referee_poomsae_scores;
CREATE TRIGGER trg_referee_poomsae_updated_at
    BEFORE UPDATE ON public.referee_poomsae_scores
    FOR EACH ROW EXECUTE FUNCTION public.update_referee_bout_updated_at();

DROP TRIGGER IF EXISTS trg_referee_casse_updated_at ON public.referee_casse_scores;
CREATE TRIGGER trg_referee_casse_updated_at
    BEFORE UPDATE ON public.referee_casse_scores
    FOR EACH ROW EXECUTE FUNCTION public.update_referee_bout_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.referee_bouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_poomsae_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_casse_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_referee_bouts" ON public.referee_bouts;
CREATE POLICY "public_read_referee_bouts" ON public.referee_bouts FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_referee_bouts" ON public.referee_bouts;
CREATE POLICY "auth_write_referee_bouts" ON public.referee_bouts FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_referee_poomsae_scores" ON public.referee_poomsae_scores;
CREATE POLICY "public_read_referee_poomsae_scores" ON public.referee_poomsae_scores FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_referee_poomsae_scores" ON public.referee_poomsae_scores;
CREATE POLICY "auth_write_referee_poomsae_scores" ON public.referee_poomsae_scores FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_referee_casse_scores" ON public.referee_casse_scores;
CREATE POLICY "public_read_referee_casse_scores" ON public.referee_casse_scores FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_referee_casse_scores" ON public.referee_casse_scores;
CREATE POLICY "auth_write_referee_casse_scores" ON public.referee_casse_scores FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Sample Data ─────────────────────────────────────────────────────────────
DO $$
DECLARE
    comp_id UUID;
    bout1_id UUID := gen_random_uuid();
    bout2_id UUID := gen_random_uuid();
    bout3_id UUID := gen_random_uuid();
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'competitions'
    ) THEN
        SELECT id INTO comp_id FROM public.competitions LIMIT 1;

        IF comp_id IS NOT NULL THEN
            INSERT INTO public.referee_bouts (
                id, competition_id, bout_type, bout_status, tatami_number, tatami_name,
                category_name, round_name,
                red_athlete_name, red_club, red_score, red_gam_jeom,
                blue_athlete_name, blue_club, blue_score, blue_gam_jeom,
                referee_name, duration_secs, time_remaining_secs, is_running
            ) VALUES
            (bout1_id, comp_id, 'kyorugi', 'pending', 1, 'Tatami A',
             'Senior H -80kg', 'Quart de finale',
             'Kim Tae-yang', 'Club Paris TKD', 0, 0,
             'Martin Dupont', 'Club Lyon TKD', 0, 0,
             'Arbitre Centrale', 120, 120, false),
            (bout2_id, comp_id, 'poomsae', 'pending', 2, 'Tatami B',
             'Junior F Poomsae', 'Finale',
             NULL, NULL, 0, 0,
             NULL, NULL, 0, 0,
             'Juge Principal', 180, 180, false),
            (bout3_id, comp_id, 'casse', 'pending', 3, 'Tatami C',
             'Senior Cassé', 'Qualification',
             NULL, NULL, 0, 0,
             NULL, NULL, 0, 0,
             'Juge Cassé', 300, 300, false)
            ON CONFLICT (id) DO NOTHING;

            INSERT INTO public.referee_poomsae_scores (
                bout_id, athlete_name, athlete_club, poomsae_name,
                accuracy_score, presentation_score, deduction, judge_name
            ) VALUES
            (bout2_id, 'Sophie Martin', 'Club Marseille TKD', 'Taegeuk 5',
             7.5, 7.2, 0.0, 'Juge Principal'),
            (bout2_id, 'Emma Leroy', 'Club Bordeaux TKD', 'Taegeuk 6',
             7.8, 7.6, 0.1, 'Juge Principal')
            ON CONFLICT (id) DO NOTHING;

            INSERT INTO public.referee_casse_scores (
                bout_id, athlete_name, athlete_club, technique_name,
                power_score, technique_score, difficulty_score, deduction, judge_name
            ) VALUES
            (bout3_id, 'Lucas Bernard', 'Club Nice TKD', 'Coup de pied retourné',
             8.0, 7.5, 6.5, 0.0, 'Juge Cassé'),
            (bout3_id, 'Thomas Petit', 'Club Toulouse TKD', 'Double coup de pied',
             7.5, 8.0, 7.0, 0.5, 'Juge Cassé')
            ON CONFLICT (id) DO NOTHING;
        END IF;
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
