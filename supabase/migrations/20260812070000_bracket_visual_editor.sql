-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Bracket Visual Editor — Draws → Tatami Transition
-- Timestamp: 20260812070000
-- Tables: bracket_editor_sessions, bracket_editor_placements, bracket_ring_assignments, bracket_match_order
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Types ──────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.bracket_editor_status CASCADE;
CREATE TYPE public.bracket_editor_status AS ENUM ('draft', 'in_review', 'validated', 'synced');

DROP TYPE IF EXISTS public.ring_assignment_status CASCADE;
CREATE TYPE public.ring_assignment_status AS ENUM ('pending', 'assigned', 'confirmed', 'conflict');

-- ── 2. Tables ─────────────────────────────────────────────────────────────────

-- Main editor session per competition
CREATE TABLE IF NOT EXISTS public.bracket_editor_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    category_id UUID REFERENCES public.competition_categories(id) ON DELETE CASCADE,
    editor_status public.bracket_editor_status DEFAULT 'draft'::public.bracket_editor_status,
    total_rings INTEGER DEFAULT 1,
    total_matches INTEGER DEFAULT 0,
    synced_to_scoreboard BOOLEAN DEFAULT false,
    synced_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Competitor placement within a bracket (drag-drop position)
CREATE TABLE IF NOT EXISTS public.bracket_editor_placements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.bracket_editor_sessions(id) ON DELETE CASCADE,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    category_id UUID REFERENCES public.competition_categories(id) ON DELETE CASCADE,
    athlete_name TEXT NOT NULL,
    athlete_club TEXT,
    athlete_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    seed_position INTEGER NOT NULL DEFAULT 1,
    bracket_slot INTEGER,
    ring_number INTEGER,
    is_bye BOOLEAN DEFAULT false,
    placement_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Ring assignments: which category/match goes to which ring
CREATE TABLE IF NOT EXISTS public.bracket_ring_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.bracket_editor_sessions(id) ON DELETE CASCADE,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    ring_number INTEGER NOT NULL,
    ring_name TEXT,
    category_id UUID REFERENCES public.competition_categories(id) ON DELETE CASCADE,
    category_name TEXT,
    discipline TEXT DEFAULT 'kyorugi',
    assignment_status public.ring_assignment_status DEFAULT 'pending'::public.ring_assignment_status,
    conflict_reason TEXT,
    assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Match order within a ring
CREATE TABLE IF NOT EXISTS public.bracket_match_order (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.bracket_editor_sessions(id) ON DELETE CASCADE,
    ring_assignment_id UUID REFERENCES public.bracket_ring_assignments(id) ON DELETE CASCADE,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    ring_number INTEGER NOT NULL,
    match_sequence INTEGER NOT NULL DEFAULT 1,
    round_name TEXT,
    red_athlete TEXT,
    red_club TEXT,
    blue_athlete TEXT,
    blue_club TEXT,
    estimated_start_time TEXT,
    match_duration_mins INTEGER DEFAULT 3,
    is_locked BOOLEAN DEFAULT false,
    synced_to_tatami BOOLEAN DEFAULT false,
    tatami_session_id UUID REFERENCES public.tatami_sessions(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Scoreboard sync log
CREATE TABLE IF NOT EXISTS public.bracket_scoreboard_sync_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.bracket_editor_sessions(id) ON DELETE CASCADE,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
    synced_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    matches_synced INTEGER DEFAULT 0,
    rings_synced INTEGER DEFAULT 0,
    sync_status TEXT DEFAULT 'success',
    error_message TEXT,
    synced_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ── 3. Indexes ────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_bracket_editor_sessions_competition
ON public.bracket_editor_sessions(competition_id);

CREATE INDEX IF NOT EXISTS idx_bracket_editor_sessions_category
ON public.bracket_editor_sessions(category_id);

CREATE INDEX IF NOT EXISTS idx_bracket_editor_placements_session
ON public.bracket_editor_placements(session_id);

CREATE INDEX IF NOT EXISTS idx_bracket_editor_placements_competition
ON public.bracket_editor_placements(competition_id);

CREATE INDEX IF NOT EXISTS idx_bracket_ring_assignments_session
ON public.bracket_ring_assignments(session_id);

CREATE INDEX IF NOT EXISTS idx_bracket_ring_assignments_competition
ON public.bracket_ring_assignments(competition_id);

CREATE INDEX IF NOT EXISTS idx_bracket_match_order_session
ON public.bracket_match_order(session_id);

CREATE INDEX IF NOT EXISTS idx_bracket_match_order_ring
ON public.bracket_match_order(ring_number, match_sequence);

CREATE INDEX IF NOT EXISTS idx_bracket_scoreboard_sync_session
ON public.bracket_scoreboard_sync_log(session_id);

-- ── 4. Updated_at trigger function ───────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_bracket_editor_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

-- ── 5. Enable RLS ─────────────────────────────────────────────────────────────

ALTER TABLE public.bracket_editor_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_editor_placements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_ring_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_match_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_scoreboard_sync_log ENABLE ROW LEVEL SECURITY;

-- ── 6. RLS Policies ───────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "staff_manage_bracket_editor_sessions" ON public.bracket_editor_sessions;
CREATE POLICY "staff_manage_bracket_editor_sessions"
ON public.bracket_editor_sessions FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_editor_placements" ON public.bracket_editor_placements;
CREATE POLICY "staff_manage_bracket_editor_placements"
ON public.bracket_editor_placements FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_ring_assignments" ON public.bracket_ring_assignments;
CREATE POLICY "staff_manage_bracket_ring_assignments"
ON public.bracket_ring_assignments FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_match_order" ON public.bracket_match_order;
CREATE POLICY "staff_manage_bracket_match_order"
ON public.bracket_match_order FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_scoreboard_sync_log" ON public.bracket_scoreboard_sync_log;
CREATE POLICY "staff_manage_bracket_scoreboard_sync_log"
ON public.bracket_scoreboard_sync_log FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- Public read for scoreboard display
DROP POLICY IF EXISTS "public_read_bracket_match_order" ON public.bracket_match_order;
CREATE POLICY "public_read_bracket_match_order"
ON public.bracket_match_order FOR SELECT TO public
USING (true);

DROP POLICY IF EXISTS "public_read_bracket_ring_assignments" ON public.bracket_ring_assignments;
CREATE POLICY "public_read_bracket_ring_assignments"
ON public.bracket_ring_assignments FOR SELECT TO public
USING (true);

-- ── 7. Triggers ───────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS trg_bracket_editor_sessions_updated_at ON public.bracket_editor_sessions;
CREATE TRIGGER trg_bracket_editor_sessions_updated_at
BEFORE UPDATE ON public.bracket_editor_sessions
FOR EACH ROW EXECUTE FUNCTION public.update_bracket_editor_updated_at();

DROP TRIGGER IF EXISTS trg_bracket_editor_placements_updated_at ON public.bracket_editor_placements;
CREATE TRIGGER trg_bracket_editor_placements_updated_at
BEFORE UPDATE ON public.bracket_editor_placements
FOR EACH ROW EXECUTE FUNCTION public.update_bracket_editor_updated_at();

DROP TRIGGER IF EXISTS trg_bracket_ring_assignments_updated_at ON public.bracket_ring_assignments;
CREATE TRIGGER trg_bracket_ring_assignments_updated_at
BEFORE UPDATE ON public.bracket_ring_assignments
FOR EACH ROW EXECUTE FUNCTION public.update_bracket_editor_updated_at();

DROP TRIGGER IF EXISTS trg_bracket_match_order_updated_at ON public.bracket_match_order;
CREATE TRIGGER trg_bracket_match_order_updated_at
BEFORE UPDATE ON public.bracket_match_order
FOR EACH ROW EXECUTE FUNCTION public.update_bracket_editor_updated_at();

-- ── 8. Realtime ───────────────────────────────────────────────────────────────

ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_editor_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_ring_assignments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_match_order;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_scoreboard_sync_log;
