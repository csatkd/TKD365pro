-- ─── Kyorugi Tied Match Workflow ─────────────────────────────────────────────
-- Tracks the 3-phase tied match resolution: equal rounds → golden point → arbitre decision

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tied_match_phase') THEN
    CREATE TYPE public.tied_match_phase AS ENUM (
      'rounds',
      'golden_point',
      'arbitre_decision',
      'resolved'
    );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'arbitre_decision_type') THEN
    CREATE TYPE public.arbitre_decision_type AS ENUM (
      'priority',
      'benefit_point'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.kyorugi_tied_match_workflow (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id              UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  match_ref                   TEXT NOT NULL DEFAULT '',
  red_athlete                 TEXT NOT NULL DEFAULT '',
  blue_athlete                TEXT NOT NULL DEFAULT '',
  red_club                    TEXT NOT NULL DEFAULT '',
  blue_club                   TEXT NOT NULL DEFAULT '',
  category                    TEXT NOT NULL DEFAULT '',
  tatami                      INTEGER NOT NULL DEFAULT 1,

  -- Phase tracking
  phase                       public.tied_match_phase NOT NULL DEFAULT 'rounds',

  -- Round scores (JSON array of {round, red, blue, tied})
  round_scores                JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Golden point
  golden_point_red            INTEGER NOT NULL DEFAULT 0,
  golden_point_blue           INTEGER NOT NULL DEFAULT 0,
  golden_point_duration_secs  INTEGER NOT NULL DEFAULT 120,
  golden_point_running        BOOLEAN NOT NULL DEFAULT FALSE,

  -- Arbitre decision
  arbitre_decision_type       public.arbitre_decision_type,
  arbitre_winner              TEXT CHECK (arbitre_winner IN ('red', 'blue')),
  arbitre_justification       TEXT NOT NULL DEFAULT '',

  -- Resolution
  final_winner                TEXT CHECK (final_winner IN ('red', 'blue')),
  resolved_at                 TIMESTAMPTZ,

  -- Metadata
  created_by                  UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_kyorugi_tied_match_competition
  ON public.kyorugi_tied_match_workflow(competition_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_tied_match_phase
  ON public.kyorugi_tied_match_workflow(phase);

CREATE INDEX IF NOT EXISTS idx_kyorugi_tied_match_created_at
  ON public.kyorugi_tied_match_workflow(created_at DESC);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_kyorugi_tied_match_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_kyorugi_tied_match_updated_at ON public.kyorugi_tied_match_workflow;
CREATE TRIGGER trg_kyorugi_tied_match_updated_at
  BEFORE UPDATE ON public.kyorugi_tied_match_workflow
  FOR EACH ROW EXECUTE FUNCTION public.set_kyorugi_tied_match_updated_at();

-- RLS
ALTER TABLE public.kyorugi_tied_match_workflow ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kyorugi_tied_match_staff_all" ON public.kyorugi_tied_match_workflow;
CREATE POLICY "kyorugi_tied_match_staff_all"
  ON public.kyorugi_tied_match_workflow
  FOR ALL
  USING (true)
  WITH CHECK (true);
