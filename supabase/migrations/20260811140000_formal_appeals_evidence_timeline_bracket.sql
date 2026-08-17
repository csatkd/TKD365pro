-- ─────────────────────────────────────────────────────────────────────────────
-- Formal Appeals: Evidence Files, Timeline Events & Bracket State Binding
-- Migration: 20260811140000
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add formal appeal evidence storage paths (separate from dispute evidence)
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_evidence_files JSONB DEFAULT '[]'::jsonb;

-- 2. Add formal appeal submission timestamp (distinct from protest creation)
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS formal_appeal_submitted_at TIMESTAMPTZ;

-- 3. Add appeal hearing date (scheduled review date)
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_hearing_date TIMESTAMPTZ;

-- 4. Add appeal outcome binding flag (marks decision as binding/enforceable)
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_outcome_binding BOOLEAN DEFAULT FALSE;

-- 5. Add bracket_match_id reference for direct bracket state linking
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_bracket_match_id UUID REFERENCES public.bracket_matches(id) ON DELETE SET NULL;

-- 6. Add bracket state snapshot at time of appeal (for audit)
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_state_snapshot JSONB DEFAULT '{}'::jsonb;

-- 7. Create formal_appeal_timeline_events table
CREATE TABLE IF NOT EXISTS public.formal_appeal_timeline_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id      UUID NOT NULL REFERENCES public.competition_protests(id) ON DELETE CASCADE,
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  event_type      TEXT NOT NULL CHECK (event_type IN (
    'appeal_submitted',
    'evidence_uploaded',
    'evidence_removed',
    'hearing_scheduled',
    'under_review',
    'decision_rendered',
    'bracket_updated',
    'parties_notified',
    'escalated',
    'withdrawn',
    'note_added'
  )),
  event_label     TEXT NOT NULL,
  event_detail    TEXT,
  actor_id        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name      TEXT,
  metadata        JSONB DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Indexes
CREATE INDEX IF NOT EXISTS idx_formal_appeal_timeline_dispute_id
  ON public.formal_appeal_timeline_events(dispute_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_formal_appeal_timeline_competition_id
  ON public.formal_appeal_timeline_events(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_protests_appeal_bracket
  ON public.competition_protests(appeal_bracket_match_id)
  WHERE appeal_bracket_match_id IS NOT NULL;

-- 9. Enable RLS
ALTER TABLE public.formal_appeal_timeline_events ENABLE ROW LEVEL SECURITY;

-- 10. RLS Policies
DROP POLICY IF EXISTS "formal_appeal_timeline_select" ON public.formal_appeal_timeline_events;
CREATE POLICY "formal_appeal_timeline_select"
  ON public.formal_appeal_timeline_events FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "formal_appeal_timeline_insert" ON public.formal_appeal_timeline_events;
CREATE POLICY "formal_appeal_timeline_insert"
  ON public.formal_appeal_timeline_events FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "formal_appeal_timeline_delete" ON public.formal_appeal_timeline_events;
CREATE POLICY "formal_appeal_timeline_delete"
  ON public.formal_appeal_timeline_events FOR DELETE
  USING (true);
