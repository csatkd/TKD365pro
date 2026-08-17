-- ─── Judge Scoring — Round-by-Round Score Entry ──────────────────────────────
-- Migration: 20260609165000_judge_scoring_realtime.sql

-- ── match_round_scores table ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.match_round_scores (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  match_slot_id     uuid REFERENCES public.tatami_match_slots(id) ON DELETE CASCADE,
  tatami_number     integer NOT NULL DEFAULT 1,
  category_name     text,
  red_athlete       text,
  blue_athlete      text,
  round_number      integer NOT NULL DEFAULT 1,  -- 1, 2, 3, 4 (4 = golden point)
  round_label       text NOT NULL DEFAULT 'Round 1',
  red_body_points   integer NOT NULL DEFAULT 0,
  red_head_points   integer NOT NULL DEFAULT 0,
  red_penalties     integer NOT NULL DEFAULT 0,  -- Gam-jeom
  red_round_total   integer GENERATED ALWAYS AS (red_body_points + red_head_points) STORED,
  blue_body_points  integer NOT NULL DEFAULT 0,
  blue_head_points  integer NOT NULL DEFAULT 0,
  blue_penalties    integer NOT NULL DEFAULT 0,
  blue_round_total  integer GENERATED ALWAYS AS (blue_body_points + blue_head_points) STORED,
  is_locked         boolean NOT NULL DEFAULT false,
  entered_by        uuid REFERENCES auth.users(id),
  entered_at        timestamptz DEFAULT now(),
  updated_at        timestamptz DEFAULT now(),
  UNIQUE (match_slot_id, round_number)
);

-- ── match_score_summary table (auto-sync target for staff dashboard) ──────────
CREATE TABLE IF NOT EXISTS public.match_score_summary (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  match_slot_id     uuid REFERENCES public.tatami_match_slots(id) ON DELETE CASCADE UNIQUE,
  tatami_number     integer NOT NULL DEFAULT 1,
  category_name     text,
  red_athlete       text,
  blue_athlete      text,
  red_total_score   integer NOT NULL DEFAULT 0,
  blue_total_score  integer NOT NULL DEFAULT 0,
  red_total_penalties integer NOT NULL DEFAULT 0,
  blue_total_penalties integer NOT NULL DEFAULT 0,
  rounds_completed  integer NOT NULL DEFAULT 0,
  match_status      text NOT NULL DEFAULT 'pending' CHECK (match_status IN ('pending','in_progress','completed','cancelled')),
  winner            text CHECK (winner IN ('red','blue','draw',NULL)),
  decision_type     text,  -- 'points', 'gam_jeom', 'golden_point', 'referee_decision'
  last_updated      timestamptz DEFAULT now(),
  entered_by        uuid REFERENCES auth.users(id)
);

-- ── updated_at trigger ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_match_round_scores_updated_at'
  ) THEN
    CREATE TRIGGER trg_match_round_scores_updated_at
      BEFORE UPDATE ON public.match_round_scores
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END;
$$;

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE public.match_round_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_score_summary ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read/write (idempotent policy creation)
DO $$
BEGIN
  CREATE POLICY "match_round_scores_read"
    ON public.match_round_scores FOR SELECT
    TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE POLICY "match_round_scores_insert"
    ON public.match_round_scores FOR INSERT
    TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE POLICY "match_round_scores_update"
    ON public.match_round_scores FOR UPDATE
    TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE POLICY "match_score_summary_read"
    ON public.match_score_summary FOR SELECT
    TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE POLICY "match_score_summary_upsert"
    ON public.match_score_summary FOR INSERT
    TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE POLICY "match_score_summary_update"
    ON public.match_score_summary FOR UPDATE
    TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_match_round_scores_slot ON public.match_round_scores(match_slot_id);
CREATE INDEX IF NOT EXISTS idx_match_round_scores_comp ON public.match_round_scores(competition_id);
CREATE INDEX IF NOT EXISTS idx_match_score_summary_comp ON public.match_score_summary(competition_id);
CREATE INDEX IF NOT EXISTS idx_match_score_summary_tatami ON public.match_score_summary(tatami_number);

-- ── Enable Realtime ───────────────────────────────────────────────────────────
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.match_round_scores;
EXCEPTION WHEN others THEN NULL;
END;
$$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.match_score_summary;
EXCEPTION WHEN others THEN NULL;
END;
$$;
