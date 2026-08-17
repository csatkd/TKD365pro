-- ─── Belt Exam Results Module ─────────────────────────────────────────────────
-- Adds result columns to belt_exam_candidates and publication tracking to sessions
-- Timestamp: 20260607190000

-- ─── Add result columns to belt_exam_candidates ───────────────────────────────

ALTER TABLE public.belt_exam_candidates
  ADD COLUMN IF NOT EXISTS exam_score     NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS exam_grade     TEXT,
  ADD COLUMN IF NOT EXISTS exam_decision  TEXT CHECK (exam_decision IN ('reçu', 'ajourné', 'absent')),
  ADD COLUMN IF NOT EXISTS result_published BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS belt_promoted  BOOLEAN DEFAULT false;

-- ─── Add publication tracking to belt_exam_sessions ──────────────────────────

ALTER TABLE public.belt_exam_sessions
  ADD COLUMN IF NOT EXISTS results_published    BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS results_published_at TIMESTAMPTZ;

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_belt_exam_candidates_decision ON public.belt_exam_candidates(exam_decision);
CREATE INDEX IF NOT EXISTS idx_belt_exam_candidates_published ON public.belt_exam_candidates(result_published);
CREATE INDEX IF NOT EXISTS idx_belt_exam_sessions_published ON public.belt_exam_sessions(results_published);
