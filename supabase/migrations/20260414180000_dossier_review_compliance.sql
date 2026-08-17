-- ─── Federation Staff Dossier Review: Compliance Scoring & Inline Feedback ──
-- Adds compliance_score, review_feedback, reviewed_by, reviewed_at columns
-- to club_competition_dossiers for federation staff bulk review workflow.

-- 1. Add compliance & review columns to dossiers
ALTER TABLE public.club_competition_dossiers
  ADD COLUMN IF NOT EXISTS compliance_score       NUMERIC(5,2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS review_feedback        TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS reviewed_by            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at            TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS rejection_reason       TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS compliance_breakdown   JSONB DEFAULT NULL;

-- 2. Index for reviewed_by lookups
CREATE INDEX IF NOT EXISTS idx_club_dossiers_reviewed_by ON public.club_competition_dossiers(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_club_dossiers_reviewed_at ON public.club_competition_dossiers(reviewed_at);

-- 3. Helper function: federation/ligue staff check (for RLS)
CREATE OR REPLACE FUNCTION public.is_federation_or_ligue_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue')
  )
$$;

-- 4. Updated_at trigger already exists from base migration; no need to recreate.

-- 5. No new tables needed — we extend existing club_competition_dossiers.
-- The existing RLS policy "club_manage_own_dossiers" already allows federation/ligue roles full access.
