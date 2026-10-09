-- Tournament Bracket Management — additive migration
-- Adds missing columns to bracket_generation_sessions and tatami_sessions

-- ─── bracket_generation_sessions: add missing columns ────────────────────────

ALTER TABLE public.bracket_generation_sessions
  ADD COLUMN IF NOT EXISTS discipline TEXT DEFAULT 'kyorugi',
  ADD COLUMN IF NOT EXISTS category_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS seeding_method TEXT DEFAULT 'belt_and_category',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS total_athletes INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_matchups INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS generation_notes TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- ─── bracket_athlete_seeds: add missing columns ───────────────────────────────

ALTER TABLE public.bracket_athlete_seeds
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.bracket_generation_sessions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS athlete_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS athlete_club TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS belt_rank TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS belt_rank_order INTEGER DEFAULT 99,
  ADD COLUMN IF NOT EXISTS weight_category TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS age_category TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS seed_number INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS matchup_slot INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_bye BOOLEAN DEFAULT false;

-- ─── tatami_sessions: add missing columns ────────────────────────────────────

ALTER TABLE public.tatami_sessions
  ADD COLUMN IF NOT EXISTS tatami_number INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS tatami_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS discipline TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS category_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS current_match TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_athletes INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_bgs_competition_id ON public.bracket_generation_sessions(competition_id);
CREATE INDEX IF NOT EXISTS idx_bgs_status ON public.bracket_generation_sessions(status);
CREATE INDEX IF NOT EXISTS idx_bas_session_id ON public.bracket_athlete_seeds(session_id);
CREATE INDEX IF NOT EXISTS idx_bas_competition_id ON public.bracket_athlete_seeds(competition_id);
CREATE INDEX IF NOT EXISTS idx_ts_competition_id ON public.tatami_sessions(competition_id);
CREATE INDEX IF NOT EXISTS idx_ts_status ON public.tatami_sessions(status);

-- ─── RLS: bracket_generation_sessions ────────────────────────────────────────

ALTER TABLE public.bracket_generation_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bgs_staff_all" ON public.bracket_generation_sessions;
CREATE POLICY "bgs_staff_all"
  ON public.bracket_generation_sessions
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── RLS: bracket_athlete_seeds ──────────────────────────────────────────────

ALTER TABLE public.bracket_athlete_seeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bas_staff_all" ON public.bracket_athlete_seeds;
CREATE POLICY "bas_staff_all"
  ON public.bracket_athlete_seeds
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── RLS: tatami_sessions ─────────────────────────────────────────────────────

ALTER TABLE public.tatami_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ts_staff_all" ON public.tatami_sessions;
CREATE POLICY "ts_staff_all"
  ON public.tatami_sessions
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
