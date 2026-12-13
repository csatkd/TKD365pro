-- Kyorugi Final Results Publisher
-- Mirrors poomsae_final_results and casse_final_results tables

CREATE TABLE IF NOT EXISTS public.kyorugi_final_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  athlete_name TEXT NOT NULL DEFAULT '',
  athlete_club TEXT NOT NULL DEFAULT '',
  athlete_gender TEXT NOT NULL DEFAULT 'H',
  weight_category TEXT NOT NULL DEFAULT '',
  age_category TEXT NOT NULL DEFAULT '',
  belt_grade TEXT NOT NULL DEFAULT '',
  round1_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  round2_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  round3_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  total_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  final_rank INTEGER,
  medal TEXT CHECK (medal IN ('gold','silver','bronze')),
  ranking_points_awarded INTEGER NOT NULL DEFAULT 0,
  ranking_delta INTEGER NOT NULL DEFAULT 0,
  previous_rank INTEGER,
  new_rank INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registration_id)
);

CREATE INDEX IF NOT EXISTS idx_kyorugi_final_results_comp ON public.kyorugi_final_results(competition_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_final_results_reg ON public.kyorugi_final_results(registration_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_final_results_category ON public.kyorugi_final_results(category_name);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_kyorugi_final_results_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'kyorugi_final_results_updated_at') THEN
    CREATE TRIGGER kyorugi_final_results_updated_at
      BEFORE UPDATE ON public.kyorugi_final_results
      FOR EACH ROW EXECUTE FUNCTION public.set_kyorugi_final_results_updated_at();
  END IF;
END;
$$;

-- RLS
ALTER TABLE public.kyorugi_final_results ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_final_results' AND policyname = 'kyorugi_final_results_select') THEN
    CREATE POLICY kyorugi_final_results_select ON public.kyorugi_final_results FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_final_results' AND policyname = 'kyorugi_final_results_insert') THEN
    CREATE POLICY kyorugi_final_results_insert ON public.kyorugi_final_results FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'kyorugi_final_results' AND policyname = 'kyorugi_final_results_update') THEN
    CREATE POLICY kyorugi_final_results_update ON public.kyorugi_final_results FOR UPDATE USING (auth.uid() IS NOT NULL);
  END IF;
END;
$$;

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.kyorugi_final_results;
