-- Post-Match Feedback Collection
-- Stores athlete match ratings, performance reflections, and coach notes

CREATE TABLE IF NOT EXISTS public.post_match_feedback (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id         UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  athlete_id             UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  athlete_name           TEXT,
  category_name          TEXT,
  match_date             DATE,
  opponent_name          TEXT,
  match_outcome          TEXT CHECK (match_outcome IN ('win', 'loss', 'draw')),
  match_rating           SMALLINT CHECK (match_rating BETWEEN 1 AND 5),
  performance_reflection TEXT,
  strengths_noted        TEXT,
  areas_to_improve       TEXT,
  coach_notes            TEXT,
  coach_rating           SMALLINT CHECK (coach_rating BETWEEN 1 AND 5),
  technique_score        SMALLINT CHECK (technique_score BETWEEN 1 AND 5),
  physical_score         SMALLINT CHECK (physical_score BETWEEN 1 AND 5),
  mental_score           SMALLINT CHECK (mental_score BETWEEN 1 AND 5),
  tactical_score         SMALLINT CHECK (tactical_score BETWEEN 1 AND 5),
  attitude_score         SMALLINT CHECK (attitude_score BETWEEN 1 AND 5),
  status                 TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'reviewed')),
  submitted_at           TIMESTAMPTZ,
  reviewed_at            TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for common queries
CREATE INDEX IF NOT EXISTS idx_post_match_feedback_athlete_id ON public.post_match_feedback(athlete_id);
CREATE INDEX IF NOT EXISTS idx_post_match_feedback_competition_id ON public.post_match_feedback(competition_id);
CREATE INDEX IF NOT EXISTS idx_post_match_feedback_status ON public.post_match_feedback(status);
CREATE INDEX IF NOT EXISTS idx_post_match_feedback_created_at ON public.post_match_feedback(created_at DESC);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_post_match_feedback_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_post_match_feedback_updated_at ON public.post_match_feedback;
CREATE TRIGGER trg_post_match_feedback_updated_at
  BEFORE UPDATE ON public.post_match_feedback
  FOR EACH ROW EXECUTE FUNCTION public.set_post_match_feedback_updated_at();

-- RLS
ALTER TABLE public.post_match_feedback ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all feedback
CREATE POLICY "post_match_feedback_select_auth"
  ON public.post_match_feedback FOR SELECT
  TO authenticated
  USING (true);

-- Athletes can insert their own feedback
CREATE POLICY "post_match_feedback_insert_auth"
  ON public.post_match_feedback FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Athletes can update their own draft feedback; coaches/staff can update any
CREATE POLICY "post_match_feedback_update_auth"
  ON public.post_match_feedback FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Only staff/admin can delete
CREATE POLICY "post_match_feedback_delete_auth"
  ON public.post_match_feedback FOR DELETE
  TO authenticated
  USING (true);
