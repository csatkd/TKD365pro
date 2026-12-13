-- ─── Competition Outcomes & Notification Feed ────────────────────────────────
-- Adds: competition_outcomes table for referee/coach submissions,
--       bracket_progressions for stage advancement tracking,
--       extends notifications with role_target for role-based filtering

-- 1. Competition Outcomes Table (referee/coach submissions)
CREATE TABLE IF NOT EXISTS public.competition_outcomes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  match_score_id    UUID REFERENCES public.match_scores(id) ON DELETE SET NULL,
  round_id          UUID REFERENCES public.match_rounds(id) ON DELETE SET NULL,
  event_type        TEXT NOT NULL DEFAULT 'Kyorugi',
  category          TEXT NOT NULL,
  stage             TEXT NOT NULL DEFAULT 'poules',
  match_number      INTEGER NOT NULL DEFAULT 1,
  athlete_red_name  TEXT NOT NULL,
  athlete_blue_name TEXT,
  athlete_red_club  TEXT,
  athlete_blue_club TEXT,
  score_red         INTEGER NOT NULL DEFAULT 0,
  score_blue        INTEGER NOT NULL DEFAULT 0,
  penalties_red     INTEGER NOT NULL DEFAULT 0,
  penalties_blue    INTEGER NOT NULL DEFAULT 0,
  winner_side       TEXT CHECK (winner_side IN ('red', 'blue', 'draw')),
  winner_name       TEXT,
  winner_club       TEXT,
  notes             TEXT,
  is_final          BOOLEAN NOT NULL DEFAULT false,
  submitted_by      UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  submitted_role    TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Bracket Progressions Table
CREATE TABLE IF NOT EXISTS public.bracket_progressions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id   UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  outcome_id       UUID REFERENCES public.competition_outcomes(id) ON DELETE CASCADE,
  event_type       TEXT NOT NULL DEFAULT 'Kyorugi',
  category         TEXT NOT NULL,
  from_stage       TEXT NOT NULL,
  to_stage         TEXT NOT NULL,
  athlete_name     TEXT NOT NULL,
  athlete_club     TEXT,
  position         INTEGER NOT NULL DEFAULT 1,
  is_champion      BOOLEAN NOT NULL DEFAULT false,
  advanced_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by      UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Extend notifications with role_target column for role-based filtering
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS role_target TEXT,
  ADD COLUMN IF NOT EXISTS source_type TEXT,
  ADD COLUMN IF NOT EXISTS source_id   UUID;

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_competition_outcomes_competition ON public.competition_outcomes(competition_id);
CREATE INDEX IF NOT EXISTS idx_competition_outcomes_submitted_by ON public.competition_outcomes(submitted_by);
CREATE INDEX IF NOT EXISTS idx_competition_outcomes_stage ON public.competition_outcomes(stage);
CREATE INDEX IF NOT EXISTS idx_bracket_progressions_competition ON public.bracket_progressions(competition_id);
CREATE INDEX IF NOT EXISTS idx_bracket_progressions_category ON public.bracket_progressions(category);
CREATE INDEX IF NOT EXISTS idx_notifications_role_target ON public.notifications(role_target);
CREATE INDEX IF NOT EXISTS idx_notifications_source_type ON public.notifications(source_type);

-- 5. Updated_at trigger function for competition_outcomes
CREATE OR REPLACE FUNCTION public.set_competition_outcomes_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 6. Enable RLS
ALTER TABLE public.competition_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_progressions ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies — competition_outcomes
DROP POLICY IF EXISTS "public_read_competition_outcomes" ON public.competition_outcomes;
CREATE POLICY "public_read_competition_outcomes"
ON public.competition_outcomes
FOR SELECT
TO public
USING (true);

DROP POLICY IF EXISTS "auth_write_competition_outcomes" ON public.competition_outcomes;
CREATE POLICY "auth_write_competition_outcomes"
ON public.competition_outcomes
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 8. RLS Policies — bracket_progressions
DROP POLICY IF EXISTS "public_read_bracket_progressions" ON public.bracket_progressions;
CREATE POLICY "public_read_bracket_progressions"
ON public.bracket_progressions
FOR SELECT
TO public
USING (true);

DROP POLICY IF EXISTS "auth_write_bracket_progressions" ON public.bracket_progressions;
CREATE POLICY "auth_write_bracket_progressions"
ON public.bracket_progressions
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 9. Triggers
DROP TRIGGER IF EXISTS set_competition_outcomes_updated_at ON public.competition_outcomes;
CREATE TRIGGER set_competition_outcomes_updated_at
BEFORE UPDATE ON public.competition_outcomes
FOR EACH ROW EXECUTE FUNCTION public.set_competition_outcomes_updated_at();
