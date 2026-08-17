-- Kyorugi multi-judge round-by-round scoring tables
-- Points, Ripostes, Déductions per judge per round with WT trimming logic

CREATE TABLE IF NOT EXISTS public.kyorugi_judge_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label TEXT NOT NULL DEFAULT '',
  judge_number INTEGER NOT NULL CHECK (judge_number BETWEEN 1 AND 5),
  judge_name TEXT NOT NULL DEFAULT '',
  score_points INTEGER NOT NULL DEFAULT 0 CHECK (score_points >= 0),
  score_ripostes INTEGER NOT NULL DEFAULT 0 CHECK (score_ripostes >= 0),
  deductions NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  judge_notes TEXT NOT NULL DEFAULT '',
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  entered_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registration_id, round_number, judge_number)
);

CREATE TABLE IF NOT EXISTS public.kyorugi_round_aggregates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label TEXT NOT NULL DEFAULT '',
  judges_count INTEGER NOT NULL DEFAULT 0,
  raw_points_sum INTEGER NOT NULL DEFAULT 0,
  raw_ripostes_sum INTEGER NOT NULL DEFAULT 0,
  deductions_sum NUMERIC(5,2) NOT NULL DEFAULT 0,
  trimmed_points INTEGER NOT NULL DEFAULT 0,
  trimmed_ripostes INTEGER NOT NULL DEFAULT 0,
  round_total NUMERIC(8,2) NOT NULL DEFAULT 0,
  is_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registration_id, round_number)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_kyorugi_judge_scores_reg ON public.kyorugi_judge_scores(registration_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_judge_scores_comp ON public.kyorugi_judge_scores(competition_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_round_aggregates_reg ON public.kyorugi_round_aggregates(registration_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_round_aggregates_comp ON public.kyorugi_round_aggregates(competition_id);

-- Updated_at triggers
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'kyorugi_judge_scores_updated_at') THEN
    CREATE TRIGGER kyorugi_judge_scores_updated_at
      BEFORE UPDATE ON public.kyorugi_judge_scores
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'kyorugi_round_aggregates_updated_at') THEN
    CREATE TRIGGER kyorugi_round_aggregates_updated_at
      BEFORE UPDATE ON public.kyorugi_round_aggregates
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END;
$$;

-- RLS
ALTER TABLE public.kyorugi_judge_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_round_aggregates ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_judge_scores' AND policyname = 'kyorugi_judge_scores_select') THEN
    CREATE POLICY kyorugi_judge_scores_select ON public.kyorugi_judge_scores FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_judge_scores' AND policyname = 'kyorugi_judge_scores_insert') THEN
    CREATE POLICY kyorugi_judge_scores_insert ON public.kyorugi_judge_scores FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_judge_scores' AND policyname = 'kyorugi_judge_scores_update') THEN
    CREATE POLICY kyorugi_judge_scores_update ON public.kyorugi_judge_scores FOR UPDATE USING (auth.uid() IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_round_aggregates' AND policyname = 'kyorugi_round_aggregates_select') THEN
    CREATE POLICY kyorugi_round_aggregates_select ON public.kyorugi_round_aggregates FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_round_aggregates' AND policyname = 'kyorugi_round_aggregates_insert') THEN
    CREATE POLICY kyorugi_round_aggregates_insert ON public.kyorugi_round_aggregates FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_round_aggregates' AND policyname = 'kyorugi_round_aggregates_update') THEN
    CREATE POLICY kyorugi_round_aggregates_update ON public.kyorugi_round_aggregates FOR UPDATE USING (auth.uid() IS NOT NULL);
  END IF;
END;
$$;

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.kyorugi_judge_scores;
ALTER PUBLICATION supabase_realtime ADD TABLE public.kyorugi_round_aggregates;
