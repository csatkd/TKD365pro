-- Migration: Cassé Final Results table
-- Mirrors poomsae_final_results structure adapted for Cassé discipline

CREATE TABLE IF NOT EXISTS public.casse_final_results (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id          uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id         uuid NOT NULL REFERENCES public.casse_registrations(id) ON DELETE CASCADE,
  category_name           text NOT NULL,
  athlete_name            text NOT NULL,
  athlete_club            text NOT NULL DEFAULT '',
  gender                  text NOT NULL DEFAULT '',
  weight_category         text NOT NULL DEFAULT '',
  board_difficulty        text NOT NULL DEFAULT '',
  board_count             integer NOT NULL DEFAULT 0,
  technique_type          text NOT NULL DEFAULT '',
  age_category            text NOT NULL DEFAULT '',
  attempt1_score          numeric(6,2),
  attempt2_score          numeric(6,2),
  attempt3_score          numeric(6,2),
  total_score             numeric(6,2) NOT NULL DEFAULT 0,
  final_rank              integer,
  medal                   text CHECK (medal IN ('gold', 'silver', 'bronze')),
  ranking_points_awarded  integer NOT NULL DEFAULT 0,
  ranking_delta           integer NOT NULL DEFAULT 0,
  previous_rank           integer,
  new_rank                integer,
  notes                   text NOT NULL DEFAULT '',
  published_at            timestamptz,
  published_by            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_casse_final_results_competition ON public.casse_final_results(competition_id);
CREATE INDEX IF NOT EXISTS idx_casse_final_results_category ON public.casse_final_results(competition_id, category_name);
CREATE INDEX IF NOT EXISTS idx_casse_final_results_medal ON public.casse_final_results(medal) WHERE medal IS NOT NULL;

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_casse_final_results_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_casse_final_results_updated_at ON public.casse_final_results;
CREATE TRIGGER trg_casse_final_results_updated_at
  BEFORE UPDATE ON public.casse_final_results
  FOR EACH ROW EXECUTE FUNCTION public.set_casse_final_results_updated_at();

-- RLS
ALTER TABLE public.casse_final_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "casse_final_results_select_all" ON public.casse_final_results;
CREATE POLICY "casse_final_results_select_all"
  ON public.casse_final_results FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "casse_final_results_insert_staff" ON public.casse_final_results;
CREATE POLICY "casse_final_results_insert_staff"
  ON public.casse_final_results FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "casse_final_results_update_staff" ON public.casse_final_results;
CREATE POLICY "casse_final_results_update_staff"
  ON public.casse_final_results FOR UPDATE
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "casse_final_results_delete_staff" ON public.casse_final_results;
CREATE POLICY "casse_final_results_delete_staff"
  ON public.casse_final_results FOR DELETE
  USING (auth.uid() IS NOT NULL);

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.casse_final_results;
