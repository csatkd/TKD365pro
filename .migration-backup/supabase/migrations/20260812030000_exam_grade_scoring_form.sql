-- ─── Exam Grade Scoring Form ─────────────────────────────────────────────────
-- Tables: exam_score_entries, exam_score_deductions, exam_score_audit_trail,
--         exam_candidate_round_aggregates, exam_final_rankings
-- Timestamp: 20260812030000

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.exam_pass_fail_decision CASCADE;
CREATE TYPE public.exam_pass_fail_decision AS ENUM (
  'réussi',
  'échoué',
  'en_attente'
);

-- ─── Tables ───────────────────────────────────────────────────────────────────

-- Per-judge, per-round score entry
CREATE TABLE IF NOT EXISTS public.exam_score_entries (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id          UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  candidate_id        UUID NOT NULL REFERENCES public.exam_session_candidates(id) ON DELETE CASCADE,
  judge_id            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  judge_name          TEXT NOT NULL,
  round_number        INTEGER NOT NULL DEFAULT 1,
  technique_score     NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (technique_score >= 0 AND technique_score <= 10),
  presentation_score  NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (presentation_score >= 0 AND presentation_score <= 10),
  difficulty_score    NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (difficulty_score >= 0 AND difficulty_score <= 10),
  total_score         NUMERIC(5,2) GENERATED ALWAYS AS (technique_score + presentation_score + difficulty_score) STORED,
  notes               TEXT,
  submitted_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  submitted_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (session_id, candidate_id, judge_name, round_number)
);

-- Deductions per candidate per round
CREATE TABLE IF NOT EXISTS public.exam_score_deductions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  candidate_id    UUID NOT NULL REFERENCES public.exam_session_candidates(id) ON DELETE CASCADE,
  round_number    INTEGER NOT NULL DEFAULT 1,
  deduction_type  TEXT NOT NULL,
  deduction_value NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (deduction_value >= 0 AND deduction_value <= 10),
  reason          TEXT,
  applied_by      UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Per-candidate, per-round aggregated scores (updated by trigger)
CREATE TABLE IF NOT EXISTS public.exam_candidate_round_aggregates (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id              UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  candidate_id            UUID NOT NULL REFERENCES public.exam_session_candidates(id) ON DELETE CASCADE,
  round_number            INTEGER NOT NULL DEFAULT 1,
  judge_count             INTEGER NOT NULL DEFAULT 0,
  avg_technique           NUMERIC(5,2) NOT NULL DEFAULT 0,
  avg_presentation        NUMERIC(5,2) NOT NULL DEFAULT 0,
  avg_difficulty          NUMERIC(5,2) NOT NULL DEFAULT 0,
  avg_total               NUMERIC(5,2) NOT NULL DEFAULT 0,
  total_deductions        NUMERIC(5,2) NOT NULL DEFAULT 0,
  net_score               NUMERIC(5,2) NOT NULL DEFAULT 0,
  updated_at              TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (session_id, candidate_id, round_number)
);

-- Final rankings per session (pass/fail decision + overall rank)
CREATE TABLE IF NOT EXISTS public.exam_final_rankings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id          UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  candidate_id        UUID NOT NULL REFERENCES public.exam_session_candidates(id) ON DELETE CASCADE,
  total_rounds        INTEGER NOT NULL DEFAULT 1,
  overall_score       NUMERIC(6,2) NOT NULL DEFAULT 0,
  rank_position       INTEGER,
  decision            public.exam_pass_fail_decision DEFAULT 'en_attente',
  decision_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  decision_at         TIMESTAMPTZ,
  decision_notes      TEXT,
  published           BOOLEAN DEFAULT false,
  published_at        TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (session_id, candidate_id)
);

-- Audit trail for all scoring actions
CREATE TABLE IF NOT EXISTS public.exam_score_audit_trail (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  candidate_id    UUID REFERENCES public.exam_session_candidates(id) ON DELETE SET NULL,
  action_type     TEXT NOT NULL,
  action_detail   JSONB NOT NULL DEFAULT '{}',
  performed_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  performed_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_exam_score_entries_session ON public.exam_score_entries(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_score_entries_candidate ON public.exam_score_entries(candidate_id);
CREATE INDEX IF NOT EXISTS idx_exam_score_deductions_candidate ON public.exam_score_deductions(candidate_id);
CREATE INDEX IF NOT EXISTS idx_exam_round_aggregates_session ON public.exam_candidate_round_aggregates(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_final_rankings_session ON public.exam_final_rankings(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_score_audit_session ON public.exam_score_audit_trail(session_id);

-- ─── Functions ────────────────────────────────────────────────────────────────

-- Recompute round aggregate for a candidate+round after any score change
CREATE OR REPLACE FUNCTION public.recompute_exam_round_aggregate(
  p_session_id   UUID,
  p_candidate_id UUID,
  p_round        INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_judge_count     INTEGER;
  v_avg_technique   NUMERIC(5,2);
  v_avg_presentation NUMERIC(5,2);
  v_avg_difficulty  NUMERIC(5,2);
  v_avg_total       NUMERIC(5,2);
  v_total_deductions NUMERIC(5,2);
  v_net_score       NUMERIC(5,2);
BEGIN
  SELECT
    COUNT(*),
    COALESCE(AVG(technique_score), 0),
    COALESCE(AVG(presentation_score), 0),
    COALESCE(AVG(difficulty_score), 0),
    COALESCE(AVG(total_score), 0)
  INTO v_judge_count, v_avg_technique, v_avg_presentation, v_avg_difficulty, v_avg_total
  FROM public.exam_score_entries
  WHERE session_id = p_session_id
    AND candidate_id = p_candidate_id
    AND round_number = p_round;

  SELECT COALESCE(SUM(deduction_value), 0)
  INTO v_total_deductions
  FROM public.exam_score_deductions
  WHERE session_id = p_session_id
    AND candidate_id = p_candidate_id
    AND round_number = p_round;

  v_net_score := GREATEST(0, v_avg_total - v_total_deductions);

  INSERT INTO public.exam_candidate_round_aggregates
    (session_id, candidate_id, round_number, judge_count, avg_technique, avg_presentation, avg_difficulty, avg_total, total_deductions, net_score, updated_at)
  VALUES
    (p_session_id, p_candidate_id, p_round, v_judge_count, v_avg_technique, v_avg_presentation, v_avg_difficulty, v_avg_total, v_total_deductions, v_net_score, CURRENT_TIMESTAMP)
  ON CONFLICT (session_id, candidate_id, round_number)
  DO UPDATE SET
    judge_count = EXCLUDED.judge_count,
    avg_technique = EXCLUDED.avg_technique,
    avg_presentation = EXCLUDED.avg_presentation,
    avg_difficulty = EXCLUDED.avg_difficulty,
    avg_total = EXCLUDED.avg_total,
    total_deductions = EXCLUDED.total_deductions,
    net_score = EXCLUDED.net_score,
    updated_at = CURRENT_TIMESTAMP;

  -- Recompute final ranking overall score
  INSERT INTO public.exam_final_rankings
    (session_id, candidate_id, total_rounds, overall_score, updated_at)
  SELECT
    p_session_id,
    p_candidate_id,
    COUNT(DISTINCT round_number),
    COALESCE(SUM(net_score), 0),
    CURRENT_TIMESTAMP
  FROM public.exam_candidate_round_aggregates
  WHERE session_id = p_session_id AND candidate_id = p_candidate_id
  ON CONFLICT (session_id, candidate_id)
  DO UPDATE SET
    total_rounds = EXCLUDED.total_rounds,
    overall_score = EXCLUDED.overall_score,
    updated_at = CURRENT_TIMESTAMP;

  -- Recompute rank positions within session
  WITH ranked AS (
    SELECT candidate_id,
           ROW_NUMBER() OVER (ORDER BY overall_score DESC) AS rn
    FROM public.exam_final_rankings
    WHERE session_id = p_session_id
  )
  UPDATE public.exam_final_rankings efr
  SET rank_position = ranked.rn
  FROM ranked
  WHERE efr.session_id = p_session_id
    AND efr.candidate_id = ranked.candidate_id;
END;
$$;

-- Trigger function: auto-recompute on score insert/update
CREATE OR REPLACE FUNCTION public.trg_recompute_exam_aggregate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM public.recompute_exam_round_aggregate(NEW.session_id, NEW.candidate_id, NEW.round_number);
  RETURN NEW;
END;
$$;

-- ─── Enable RLS ───────────────────────────────────────────────────────────────

ALTER TABLE public.exam_score_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_score_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_candidate_round_aggregates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_final_rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_score_audit_trail ENABLE ROW LEVEL SECURITY;

-- ─── RLS Policies ─────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "staff_manage_exam_score_entries" ON public.exam_score_entries;
CREATE POLICY "staff_manage_exam_score_entries"
ON public.exam_score_entries FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_exam_score_deductions" ON public.exam_score_deductions;
CREATE POLICY "staff_manage_exam_score_deductions"
ON public.exam_score_deductions FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_read_exam_round_aggregates" ON public.exam_candidate_round_aggregates;
CREATE POLICY "staff_read_exam_round_aggregates"
ON public.exam_candidate_round_aggregates FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_exam_final_rankings" ON public.exam_final_rankings;
CREATE POLICY "staff_manage_exam_final_rankings"
ON public.exam_final_rankings FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "staff_read_exam_score_audit" ON public.exam_score_audit_trail;
CREATE POLICY "staff_read_exam_score_audit"
ON public.exam_score_audit_trail FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- ─── Triggers ─────────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS trg_exam_score_entries_aggregate ON public.exam_score_entries;
CREATE TRIGGER trg_exam_score_entries_aggregate
AFTER INSERT OR UPDATE ON public.exam_score_entries
FOR EACH ROW EXECUTE FUNCTION public.trg_recompute_exam_aggregate();

-- ─── Realtime ─────────────────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'exam_score_entries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_score_entries;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not add exam_score_entries to realtime: %', SQLERRM;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'exam_candidate_round_aggregates'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_candidate_round_aggregates;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not add exam_candidate_round_aggregates to realtime: %', SQLERRM;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'exam_final_rankings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_final_rankings;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not add exam_final_rankings to realtime: %', SQLERRM;
END $$;
