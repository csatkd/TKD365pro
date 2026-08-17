-- ─── Match Results Module ────────────────────────────────────────────────────
-- Tables: match_rounds, match_scores, poomsae_rankings, match_brackets

-- ─── Types ───────────────────────────────────────────────────────────────────
DROP TYPE IF EXISTS public.match_event_type CASCADE;
CREATE TYPE public.match_event_type AS ENUM ('Kyorugi', 'Poomsae');

DROP TYPE IF EXISTS public.match_round_status CASCADE;
CREATE TYPE public.match_round_status AS ENUM ('pending', 'in_progress', 'completed');

DROP TYPE IF EXISTS public.bracket_stage CASCADE;
CREATE TYPE public.bracket_stage AS ENUM ('poules', 'quarts', 'demis', 'finale', 'petite_finale');

-- ─── Tables ──────────────────────────────────────────────────────────────────

-- Match rounds: one round per competition category/pool
CREATE TABLE IF NOT EXISTS public.match_rounds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    event_type public.match_event_type NOT NULL,
    category TEXT NOT NULL,
    stage public.bracket_stage NOT NULL DEFAULT 'poules',
    round_number INTEGER NOT NULL DEFAULT 1,
    status public.match_round_status NOT NULL DEFAULT 'pending',
    notes TEXT,
    created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Match scores: individual match between two athletes (Kyorugi)
CREATE TABLE IF NOT EXISTS public.match_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id UUID REFERENCES public.match_rounds(id) ON DELETE CASCADE,
    match_number INTEGER NOT NULL DEFAULT 1,
    athlete_red_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    athlete_blue_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    athlete_red_name TEXT NOT NULL,
    athlete_blue_name TEXT NOT NULL,
    athlete_red_club TEXT,
    athlete_blue_club TEXT,
    score_red INTEGER NOT NULL DEFAULT 0,
    score_blue INTEGER NOT NULL DEFAULT 0,
    penalties_red INTEGER NOT NULL DEFAULT 0,
    penalties_blue INTEGER NOT NULL DEFAULT 0,
    winner_side TEXT CHECK (winner_side IN ('red', 'blue', 'draw')),
    winner_athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    duration_seconds INTEGER,
    notes TEXT,
    recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Poomsae rankings: scored by judges
CREATE TABLE IF NOT EXISTS public.poomsae_rankings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id UUID REFERENCES public.match_rounds(id) ON DELETE CASCADE,
    athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    athlete_name TEXT NOT NULL,
    athlete_club TEXT,
    poomsae_name TEXT NOT NULL,
    score_accuracy NUMERIC(5,2) NOT NULL DEFAULT 0,
    score_presentation NUMERIC(5,2) NOT NULL DEFAULT 0,
    score_total NUMERIC(5,2) GENERATED ALWAYS AS (score_accuracy + score_presentation) STORED,
    deductions NUMERIC(5,2) NOT NULL DEFAULT 0,
    final_score NUMERIC(5,2),
    rank_position INTEGER,
    notes TEXT,
    recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Bracket display: tracks bracket progression
CREATE TABLE IF NOT EXISTS public.match_brackets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    event_type public.match_event_type NOT NULL,
    category TEXT NOT NULL,
    stage public.bracket_stage NOT NULL,
    position INTEGER NOT NULL,
    athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    athlete_name TEXT,
    athlete_club TEXT,
    is_winner BOOLEAN DEFAULT FALSE,
    match_score_id UUID REFERENCES public.match_scores(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_match_rounds_competition ON public.match_rounds(competition_id);
CREATE INDEX IF NOT EXISTS idx_match_rounds_event_type ON public.match_rounds(event_type);
CREATE INDEX IF NOT EXISTS idx_match_scores_round ON public.match_scores(round_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_rankings_round ON public.poomsae_rankings(round_id);
CREATE INDEX IF NOT EXISTS idx_match_brackets_competition ON public.match_brackets(competition_id);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_match_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_match_rounds_updated_at ON public.match_rounds;
CREATE TRIGGER trg_match_rounds_updated_at
    BEFORE UPDATE ON public.match_rounds
    FOR EACH ROW EXECUTE FUNCTION public.update_match_updated_at();

DROP TRIGGER IF EXISTS trg_match_scores_updated_at ON public.match_scores;
CREATE TRIGGER trg_match_scores_updated_at
    BEFORE UPDATE ON public.match_scores
    FOR EACH ROW EXECUTE FUNCTION public.update_match_updated_at();

DROP TRIGGER IF EXISTS trg_poomsae_rankings_updated_at ON public.poomsae_rankings;
CREATE TRIGGER trg_poomsae_rankings_updated_at
    BEFORE UPDATE ON public.poomsae_rankings
    FOR EACH ROW EXECUTE FUNCTION public.update_match_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.match_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_brackets ENABLE ROW LEVEL SECURITY;

-- Public read, authenticated write
DROP POLICY IF EXISTS "public_read_match_rounds" ON public.match_rounds;
CREATE POLICY "public_read_match_rounds" ON public.match_rounds FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_match_rounds" ON public.match_rounds;
CREATE POLICY "auth_write_match_rounds" ON public.match_rounds FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_match_scores" ON public.match_scores;
CREATE POLICY "public_read_match_scores" ON public.match_scores FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_match_scores" ON public.match_scores;
CREATE POLICY "auth_write_match_scores" ON public.match_scores FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_poomsae_rankings" ON public.poomsae_rankings;
CREATE POLICY "public_read_poomsae_rankings" ON public.poomsae_rankings FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_poomsae_rankings" ON public.poomsae_rankings;
CREATE POLICY "auth_write_poomsae_rankings" ON public.poomsae_rankings FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_match_brackets" ON public.match_brackets;
CREATE POLICY "public_read_match_brackets" ON public.match_brackets FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_match_brackets" ON public.match_brackets;
CREATE POLICY "auth_write_match_brackets" ON public.match_brackets FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Mock Data removed ────────────────────────────────────────────────────────
-- Match results are recorded through the application UI.
