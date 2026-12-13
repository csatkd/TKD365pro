-- Admin Event Configuration: Ensure indexes for efficient queries
-- Tables used: competitions, tatami_sessions, judge_assignments, competition_categories, competition_rules, judge_profiles

-- Indexes for tatami_sessions queries by competition
CREATE INDEX IF NOT EXISTS idx_tatami_sessions_competition_id ON public.tatami_sessions(competition_id);
CREATE INDEX IF NOT EXISTS idx_tatami_sessions_tatami_number ON public.tatami_sessions(competition_id, tatami_number);

-- Indexes for judge_assignments queries by competition
CREATE INDEX IF NOT EXISTS idx_judge_assignments_competition_id ON public.judge_assignments(competition_id);

-- Indexes for competition_categories queries
CREATE INDEX IF NOT EXISTS idx_competition_categories_competition_sort ON public.competition_categories(competition_id, sort_order);

-- Indexes for competition_rules queries
CREATE INDEX IF NOT EXISTS idx_competition_rules_competition_sort ON public.competition_rules(competition_id, sort_order);

-- Indexes for judge_profiles active lookup
CREATE INDEX IF NOT EXISTS idx_judge_profiles_active_name ON public.judge_profiles(is_active, full_name);

-- RLS policies for judge_assignments (admin staff can manage)
ALTER TABLE public.judge_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_judge_assignments" ON public.judge_assignments;
CREATE POLICY "staff_manage_judge_assignments"
ON public.judge_assignments
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- RLS policies for tatami_sessions (staff can manage)
ALTER TABLE public.tatami_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_tatami_sessions" ON public.tatami_sessions;
CREATE POLICY "staff_manage_tatami_sessions"
ON public.tatami_sessions
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- RLS policies for competition_categories (staff can manage)
ALTER TABLE public.competition_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_competition_categories" ON public.competition_categories;
CREATE POLICY "staff_manage_competition_categories"
ON public.competition_categories
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- RLS policies for competition_rules (staff can manage)
ALTER TABLE public.competition_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_competition_rules" ON public.competition_rules;
CREATE POLICY "staff_manage_competition_rules"
ON public.competition_rules
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- RLS for competitions (staff can read/update)
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_competitions" ON public.competitions;
CREATE POLICY "staff_manage_competitions"
ON public.competitions
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- RLS for judge_profiles (authenticated can read)
ALTER TABLE public.judge_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_read_judge_profiles" ON public.judge_profiles;
CREATE POLICY "authenticated_read_judge_profiles"
ON public.judge_profiles
FOR SELECT
TO authenticated
USING (true);
