-- ─── Match Result Validation & Publication Module ───────────────────────────
-- Tables: match_result_validations, match_result_audit_trail
-- Allows staff to review, validate, sign, and publish match results

-- ─── Types ───────────────────────────────────────────────────────────────────
DROP TYPE IF EXISTS public.result_validation_status CASCADE;
CREATE TYPE public.result_validation_status AS ENUM (
  'pending_review',
  'under_review',
  'validated',
  'rejected',
  'published'
);

DROP TYPE IF EXISTS public.result_audit_action CASCADE;
CREATE TYPE public.result_audit_action AS ENUM (
  'submitted_for_review',
  'review_started',
  'score_corrected',
  'winner_overridden',
  'protest_noted',
  'validated',
  'rejected',
  'signature_applied',
  'published',
  'unpublished'
);

-- ─── Tables ──────────────────────────────────────────────────────────────────

-- Main validation record per match
CREATE TABLE IF NOT EXISTS public.match_result_validations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_score_id UUID REFERENCES public.match_scores(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  -- Snapshot of match data at time of review
  snapshot_red_name TEXT NOT NULL,
  snapshot_blue_name TEXT NOT NULL,
  snapshot_red_club TEXT,
  snapshot_blue_club TEXT,
  snapshot_score_red INTEGER NOT NULL DEFAULT 0,
  snapshot_score_blue INTEGER NOT NULL DEFAULT 0,
  snapshot_penalties_red INTEGER NOT NULL DEFAULT 0,
  snapshot_penalties_blue INTEGER NOT NULL DEFAULT 0,
  snapshot_winner_side TEXT,
  snapshot_category TEXT,
  snapshot_stage TEXT,
  snapshot_event_type TEXT,
  -- Corrected values (if staff overrides)
  corrected_score_red INTEGER,
  corrected_score_blue INTEGER,
  corrected_penalties_red INTEGER,
  corrected_penalties_blue INTEGER,
  corrected_winner_side TEXT,
  correction_reason TEXT,
  -- Validation workflow
  validation_status public.result_validation_status NOT NULL DEFAULT 'pending_review',
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  protest_flag BOOLEAN NOT NULL DEFAULT FALSE,
  protest_notes TEXT,
  -- Digital signature
  signed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  signed_at TIMESTAMPTZ,
  signature_hash TEXT, -- SHA-256 of (match_score_id + reviewer_id + timestamp + scores)
  signer_name TEXT,
  signer_role TEXT,
  -- Publication
  published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  publication_notes TEXT,
  -- Metadata
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Audit trail: every action on a validation record
CREATE TABLE IF NOT EXISTS public.match_result_audit_trail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  validation_id UUID REFERENCES public.match_result_validations(id) ON DELETE CASCADE,
  match_score_id UUID REFERENCES public.match_scores(id) ON DELETE SET NULL,
  action public.result_audit_action NOT NULL,
  performed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  performer_name TEXT,
  performer_role TEXT,
  old_status public.result_validation_status,
  new_status public.result_validation_status,
  field_changed TEXT,
  old_value TEXT,
  new_value TEXT,
  notes TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_mrv_match_score ON public.match_result_validations(match_score_id);
CREATE INDEX IF NOT EXISTS idx_mrv_competition ON public.match_result_validations(competition_id);
CREATE INDEX IF NOT EXISTS idx_mrv_status ON public.match_result_validations(validation_status);
CREATE INDEX IF NOT EXISTS idx_mrv_reviewed_by ON public.match_result_validations(reviewed_by);
CREATE INDEX IF NOT EXISTS idx_mrv_published_at ON public.match_result_validations(published_at);
CREATE INDEX IF NOT EXISTS idx_mrat_validation ON public.match_result_audit_trail(validation_id);
CREATE INDEX IF NOT EXISTS idx_mrat_performed_by ON public.match_result_audit_trail(performed_by);
CREATE INDEX IF NOT EXISTS idx_mrat_action ON public.match_result_audit_trail(action);
CREATE INDEX IF NOT EXISTS idx_mrat_created_at ON public.match_result_audit_trail(created_at);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_mrv_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mrv_updated_at ON public.match_result_validations;
CREATE TRIGGER trg_mrv_updated_at
  BEFORE UPDATE ON public.match_result_validations
  FOR EACH ROW EXECUTE FUNCTION public.update_mrv_updated_at();

-- ─── Staff/Admin helper function ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_staff_or_admin_results()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
  SELECT 1 FROM auth.users au
  WHERE au.id = auth.uid()
  AND (
    au.raw_user_meta_data->>'role' IN ('federation', 'ligue', 'maitre')
    OR au.raw_app_meta_data->>'is_super_admin' = 'true'
  )
)
$$;

-- ─── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.match_result_validations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_result_audit_trail ENABLE ROW LEVEL SECURITY;

-- Validations: public read, staff write
DROP POLICY IF EXISTS "public_read_match_result_validations" ON public.match_result_validations;
CREATE POLICY "public_read_match_result_validations"
  ON public.match_result_validations FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "staff_write_match_result_validations" ON public.match_result_validations;
CREATE POLICY "staff_write_match_result_validations"
  ON public.match_result_validations FOR ALL TO authenticated
  USING (public.is_staff_or_admin_results())
  WITH CHECK (public.is_staff_or_admin_results());

-- Audit trail: public read, staff write
DROP POLICY IF EXISTS "public_read_match_result_audit_trail" ON public.match_result_audit_trail;
CREATE POLICY "public_read_match_result_audit_trail"
  ON public.match_result_audit_trail FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "staff_write_match_result_audit_trail" ON public.match_result_audit_trail;
CREATE POLICY "staff_write_match_result_audit_trail"
  ON public.match_result_audit_trail FOR ALL TO authenticated
  USING (public.is_staff_or_admin_results())
  WITH CHECK (public.is_staff_or_admin_results());
