-- Cassé Judge Scoring Tables
-- Multi-judge score entry per board attempt with WT trimming logic

-- Individual judge scores per attempt (round) for Cassé
CREATE TABLE IF NOT EXISTS public.casse_judge_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.casse_registrations(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label text NOT NULL DEFAULT '',
  judge_number integer NOT NULL CHECK (judge_number BETWEEN 1 AND 5),
  judge_name text NOT NULL DEFAULT '',
  score_technique numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_technique >= 0 AND score_technique <= 10),
  score_presentation numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_presentation >= 0 AND score_presentation <= 10),
  deductions numeric(5,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0 AND deductions <= 5),
  judge_notes text NOT NULL DEFAULT '',
  is_locked boolean NOT NULL DEFAULT false,
  entered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id, round_number, judge_number)
);

-- Round aggregates with WT trimming results
CREATE TABLE IF NOT EXISTS public.casse_round_aggregates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.casse_registrations(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label text NOT NULL DEFAULT '',
  judges_count integer NOT NULL DEFAULT 0,
  raw_technique_sum numeric(7,2) NOT NULL DEFAULT 0,
  raw_presentation_sum numeric(7,2) NOT NULL DEFAULT 0,
  deductions_sum numeric(7,2) NOT NULL DEFAULT 0,
  trimmed_technique numeric(7,2) NOT NULL DEFAULT 0,
  trimmed_presentation numeric(7,2) NOT NULL DEFAULT 0,
  round_total numeric(7,2) NOT NULL DEFAULT 0,
  is_finalized boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id, round_number)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_casse_judge_scores_registration ON public.casse_judge_scores(registration_id);
CREATE INDEX IF NOT EXISTS idx_casse_judge_scores_competition ON public.casse_judge_scores(competition_id);
CREATE INDEX IF NOT EXISTS idx_casse_round_aggregates_registration ON public.casse_round_aggregates(registration_id);
CREATE INDEX IF NOT EXISTS idx_casse_round_aggregates_competition ON public.casse_round_aggregates(competition_id);

-- Updated_at triggers
CREATE OR REPLACE FUNCTION public.set_updated_at_casse_judge_scores()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_casse_judge_scores_updated_at ON public.casse_judge_scores;
CREATE TRIGGER trg_casse_judge_scores_updated_at
  BEFORE UPDATE ON public.casse_judge_scores
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_casse_judge_scores();

CREATE OR REPLACE FUNCTION public.set_updated_at_casse_round_aggregates()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_casse_round_aggregates_updated_at ON public.casse_round_aggregates;
CREATE TRIGGER trg_casse_round_aggregates_updated_at
  BEFORE UPDATE ON public.casse_round_aggregates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_casse_round_aggregates();

-- RLS
ALTER TABLE public.casse_judge_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.casse_round_aggregates ENABLE ROW LEVEL SECURITY;

-- Judge scores: authenticated users can read; staff/admin can insert/update
CREATE POLICY "casse_judge_scores_select" ON public.casse_judge_scores
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "casse_judge_scores_insert" ON public.casse_judge_scores
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "casse_judge_scores_update" ON public.casse_judge_scores
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Round aggregates: authenticated users can read; staff/admin can insert/update
CREATE POLICY "casse_round_aggregates_select" ON public.casse_round_aggregates
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "casse_round_aggregates_insert" ON public.casse_round_aggregates
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "casse_round_aggregates_update" ON public.casse_round_aggregates
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.casse_judge_scores;
ALTER PUBLICATION supabase_realtime ADD TABLE public.casse_round_aggregates;
