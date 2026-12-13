-- ─── Referee Management Module ───────────────────────────────────────────────
-- Tables: referee_assignments, referee_performance_ratings

-- ─── Types ───────────────────────────────────────────────────────────────────
DROP TYPE IF EXISTS public.assignment_status CASCADE;
CREATE TYPE public.assignment_status AS ENUM ('pending', 'confirmed', 'declined', 'completed');

DROP TYPE IF EXISTS public.referee_role_type CASCADE;
CREATE TYPE public.referee_role_type AS ENUM ('arbitre_central', 'arbitre_lateral', 'juge_poomsae', 'superviseur');

-- ─── Tables ──────────────────────────────────────────────────────────────────

-- Referee assignments: links referees to match rounds / competitions
CREATE TABLE IF NOT EXISTS public.referee_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referee_id UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    round_id UUID REFERENCES public.match_rounds(id) ON DELETE SET NULL,
    referee_role public.referee_role_type NOT NULL DEFAULT 'arbitre_central',
    assignment_status public.assignment_status NOT NULL DEFAULT 'pending',
    assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,
    match_date DATE,
    location TEXT,
    notes TEXT,
    assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Referee performance ratings: post-match evaluations
CREATE TABLE IF NOT EXISTS public.referee_performance_ratings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referee_id UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    assignment_id UUID REFERENCES public.referee_assignments(id) ON DELETE CASCADE,
    rated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    technical_score NUMERIC(3,1) NOT NULL DEFAULT 0 CHECK (technical_score >= 0 AND technical_score <= 10),
    impartiality_score NUMERIC(3,1) NOT NULL DEFAULT 0 CHECK (impartiality_score >= 0 AND impartiality_score <= 10),
    communication_score NUMERIC(3,1) NOT NULL DEFAULT 0 CHECK (communication_score >= 0 AND communication_score <= 10),
    overall_score NUMERIC(3,1) GENERATED ALWAYS AS (ROUND((technical_score + impartiality_score + communication_score) / 3.0, 1)) STORED,
    comments TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_referee_assignments_referee ON public.referee_assignments(referee_id);
CREATE INDEX IF NOT EXISTS idx_referee_assignments_competition ON public.referee_assignments(competition_id);
CREATE INDEX IF NOT EXISTS idx_referee_assignments_status ON public.referee_assignments(assignment_status);
CREATE INDEX IF NOT EXISTS idx_referee_performance_referee ON public.referee_performance_ratings(referee_id);
CREATE INDEX IF NOT EXISTS idx_referee_performance_assignment ON public.referee_performance_ratings(assignment_id);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_referee_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_referee_assignments_updated_at ON public.referee_assignments;
CREATE TRIGGER trg_referee_assignments_updated_at
    BEFORE UPDATE ON public.referee_assignments
    FOR EACH ROW EXECUTE FUNCTION public.update_referee_updated_at();

DROP TRIGGER IF EXISTS trg_referee_performance_updated_at ON public.referee_performance_ratings;
CREATE TRIGGER trg_referee_performance_updated_at
    BEFORE UPDATE ON public.referee_performance_ratings
    FOR EACH ROW EXECUTE FUNCTION public.update_referee_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.referee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_performance_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_referee_assignments" ON public.referee_assignments;
CREATE POLICY "public_read_referee_assignments" ON public.referee_assignments FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_referee_assignments" ON public.referee_assignments;
CREATE POLICY "auth_write_referee_assignments" ON public.referee_assignments FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_referee_performance" ON public.referee_performance_ratings;
CREATE POLICY "public_read_referee_performance" ON public.referee_performance_ratings FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_referee_performance" ON public.referee_performance_ratings;
CREATE POLICY "auth_write_referee_performance" ON public.referee_performance_ratings FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Mock Data removed ────────────────────────────────────────────────────────
-- Referee assignments and ratings are created through the application UI.
