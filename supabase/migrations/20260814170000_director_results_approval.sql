-- ─── Director Results Approval ────────────────────────────────────────────────
-- Adds director approval step to official results publication:
-- review final scores → digital signature → publish to athletes and leaderboards

-- 1. ENUM Types
DROP TYPE IF EXISTS public.director_approval_status CASCADE;
CREATE TYPE public.director_approval_status AS ENUM (
  'pending_review',
  'under_review',
  'signed',
  'published',
  'rejected'
);

-- 2. Table
CREATE TABLE IF NOT EXISTS public.director_results_approvals (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id       UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  approval_status      public.director_approval_status NOT NULL DEFAULT 'pending_review',
  director_notes       TEXT,
  signature_hash       TEXT,
  signed_at            TIMESTAMPTZ,
  signed_by            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  published_at         TIMESTAMPTZ,
  published_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  review_started_at    TIMESTAMPTZ,
  rejected_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at           TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_director_results_approvals_competition_id
  ON public.director_results_approvals(competition_id);

CREATE INDEX IF NOT EXISTS idx_director_results_approvals_status
  ON public.director_results_approvals(approval_status);

CREATE INDEX IF NOT EXISTS idx_director_results_approvals_signed_by
  ON public.director_results_approvals(signed_by);

-- 4. Updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_director_approval_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 5. Enable RLS
ALTER TABLE public.director_results_approvals ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies
DROP POLICY IF EXISTS "staff_full_access_director_results_approvals" ON public.director_results_approvals;
CREATE POLICY "staff_full_access_director_results_approvals"
  ON public.director_results_approvals
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 7. Trigger
DROP TRIGGER IF EXISTS trg_director_approval_updated_at ON public.director_results_approvals;
CREATE TRIGGER trg_director_approval_updated_at
  BEFORE UPDATE ON public.director_results_approvals
  FOR EACH ROW
  EXECUTE FUNCTION public.set_director_approval_updated_at();
