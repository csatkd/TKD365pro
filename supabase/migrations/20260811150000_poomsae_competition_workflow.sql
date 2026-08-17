-- ─── Poomsae Competition Workflow ────────────────────────────────────────────
-- Migration: 20260811150000_poomsae_competition_workflow.sql
-- Extends the Kyorugi model to Poomsae: registrations, judge scoring, final results

-- ── poomsae_registrations ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.poomsae_registrations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_name             text NOT NULL DEFAULT '',
  registrant_type       text NOT NULL DEFAULT 'individual' CHECK (registrant_type IN ('individual', 'pair', 'team')),
  athlete_name          text NOT NULL DEFAULT '',
  athlete_license       text DEFAULT '',
  athlete_dob           date DEFAULT NULL,
  athlete_gender        text NOT NULL DEFAULT 'H' CHECK (athlete_gender IN ('H', 'F')),
  belt_grade            text DEFAULT '',
  age_category          text DEFAULT '',
  poomsae_pattern       text DEFAULT '',
  id_photo_url          text DEFAULT NULL,
  coach1_name           text DEFAULT '',
  coach1_license        text DEFAULT '',
  coach2_name           text DEFAULT '',
  coach2_license        text DEFAULT '',
  team_name             text DEFAULT '',
  team_members          jsonb DEFAULT '[]'::jsonb,
  pair_partner_name     text DEFAULT '',
  pair_partner_license  text DEFAULT '',
  registration_status   text NOT NULL DEFAULT 'pending' CHECK (registration_status IN ('pending', 'approved', 'rejected', 'waitlisted')),
  payment_status        text NOT NULL DEFAULT 'en_attente' CHECK (payment_status IN ('en_attente', 'payé', 'exonéré', 'remboursé')),
  notes                 text DEFAULT '',
  submitted_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at           timestamptz DEFAULT NULL,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_poomsae_reg_competition ON public.poomsae_registrations(competition_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_reg_status ON public.poomsae_registrations(registration_status);
CREATE INDEX IF NOT EXISTS idx_poomsae_reg_club ON public.poomsae_registrations(club_name);
CREATE INDEX IF NOT EXISTS idx_poomsae_reg_athlete ON public.poomsae_registrations(athlete_name);

ALTER TABLE public.poomsae_registrations ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "poomsae_reg_read" ON public.poomsae_registrations FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "poomsae_reg_insert" ON public.poomsae_registrations FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "poomsae_reg_update" ON public.poomsae_registrations FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "poomsae_reg_delete" ON public.poomsae_registrations FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- ── poomsae_judge_scores ──────────────────────────────────────────────────────
-- Multi-judge scoring per round: accuracy + presentation per judge, then aggregated
CREATE TABLE IF NOT EXISTS public.poomsae_judge_scores (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id     uuid REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  round_number        integer NOT NULL DEFAULT 1,
  round_label         text NOT NULL DEFAULT 'Préliminaires',
  judge_number        integer NOT NULL DEFAULT 1,  -- 1..5 judges
  judge_name          text DEFAULT '',
  score_accuracy      numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_accuracy >= 0 AND score_accuracy <= 10),
  score_presentation  numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_presentation >= 0 AND score_presentation <= 10),
  deductions          numeric(5,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  judge_notes         text DEFAULT '',
  is_locked           boolean NOT NULL DEFAULT false,
  entered_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  entered_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now(),
  UNIQUE (registration_id, round_number, judge_number)
);

CREATE INDEX IF NOT EXISTS idx_poomsae_judge_scores_reg ON public.poomsae_judge_scores(registration_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_judge_scores_comp ON public.poomsae_judge_scores(competition_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_judge_scores_round ON public.poomsae_judge_scores(round_number);

ALTER TABLE public.poomsae_judge_scores ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "poomsae_judge_scores_read" ON public.poomsae_judge_scores FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "poomsae_judge_scores_insert" ON public.poomsae_judge_scores FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "poomsae_judge_scores_update" ON public.poomsae_judge_scores FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- ── poomsae_round_aggregates ──────────────────────────────────────────────────
-- Aggregated score per athlete per round (after dropping highest/lowest judge scores)
CREATE TABLE IF NOT EXISTS public.poomsae_round_aggregates (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id       uuid REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  round_number          integer NOT NULL DEFAULT 1,
  round_label           text NOT NULL DEFAULT 'Préliminaires',
  judges_count          integer NOT NULL DEFAULT 0,
  raw_accuracy_sum      numeric(7,2) NOT NULL DEFAULT 0,
  raw_presentation_sum  numeric(7,2) NOT NULL DEFAULT 0,
  deductions_sum        numeric(7,2) NOT NULL DEFAULT 0,
  -- After dropping highest + lowest (WT standard for 5 judges)
  trimmed_accuracy      numeric(7,2) NOT NULL DEFAULT 0,
  trimmed_presentation  numeric(7,2) NOT NULL DEFAULT 0,
  round_total           numeric(7,2) NOT NULL DEFAULT 0,
  is_finalized          boolean NOT NULL DEFAULT false,
  computed_at           timestamptz DEFAULT now(),
  UNIQUE (registration_id, round_number)
);

CREATE INDEX IF NOT EXISTS idx_poomsae_agg_reg ON public.poomsae_round_aggregates(registration_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_agg_comp ON public.poomsae_round_aggregates(competition_id);

ALTER TABLE public.poomsae_round_aggregates ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "poomsae_agg_read" ON public.poomsae_round_aggregates FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "poomsae_agg_write" ON public.poomsae_round_aggregates FOR ALL TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- ── poomsae_final_results ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.poomsae_final_results (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id          uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id         uuid REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  category_name           text NOT NULL DEFAULT '',
  registrant_type         text NOT NULL DEFAULT 'individual',
  athlete_name            text NOT NULL DEFAULT '',
  athlete_club            text DEFAULT '',
  belt_grade              text DEFAULT '',
  age_category            text DEFAULT '',
  poomsae_pattern         text DEFAULT '',
  prelim_score            numeric(7,2) DEFAULT NULL,
  semifinal_score         numeric(7,2) DEFAULT NULL,
  final_score             numeric(7,2) DEFAULT NULL,
  total_score             numeric(7,2) NOT NULL DEFAULT 0,
  deductions_total        numeric(7,2) NOT NULL DEFAULT 0,
  final_rank              integer DEFAULT NULL,
  medal                   text DEFAULT NULL CHECK (medal IN ('gold', 'silver', 'bronze', NULL)),
  ranking_points_awarded  integer NOT NULL DEFAULT 0,
  ranking_delta           integer NOT NULL DEFAULT 0,
  previous_rank           integer DEFAULT NULL,
  new_rank                integer DEFAULT NULL,
  notification_sent       boolean NOT NULL DEFAULT false,
  notes                   text DEFAULT '',
  published_at            timestamptz DEFAULT NULL,
  published_by            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at              timestamptz DEFAULT now(),
  updated_at              timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_poomsae_final_comp ON public.poomsae_final_results(competition_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_final_rank ON public.poomsae_final_results(final_rank);
CREATE INDEX IF NOT EXISTS idx_poomsae_final_category ON public.poomsae_final_results(category_name);
CREATE INDEX IF NOT EXISTS idx_poomsae_final_athlete ON public.poomsae_final_results(athlete_name);

ALTER TABLE public.poomsae_final_results ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "poomsae_final_read" ON public.poomsae_final_results FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "poomsae_final_write" ON public.poomsae_final_results FOR ALL TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- ── updated_at triggers ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_poomsae_reg_updated_at') THEN
    CREATE TRIGGER trg_poomsae_reg_updated_at
      BEFORE UPDATE ON public.poomsae_registrations
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END; $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_poomsae_judge_scores_updated_at') THEN
    CREATE TRIGGER trg_poomsae_judge_scores_updated_at
      BEFORE UPDATE ON public.poomsae_judge_scores
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END; $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_poomsae_final_updated_at') THEN
    CREATE TRIGGER trg_poomsae_final_updated_at
      BEFORE UPDATE ON public.poomsae_final_results
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END; $$;

-- ── Realtime ──────────────────────────────────────────────────────────────────
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.poomsae_registrations;
EXCEPTION WHEN others THEN NULL; END; $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.poomsae_judge_scores;
EXCEPTION WHEN others THEN NULL; END; $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.poomsae_round_aggregates;
EXCEPTION WHEN others THEN NULL; END; $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.poomsae_final_results;
EXCEPTION WHEN others THEN NULL; END; $$;
