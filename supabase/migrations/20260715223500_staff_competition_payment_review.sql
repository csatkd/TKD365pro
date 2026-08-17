-- ─── Staff Competition Payment Review ────────────────────────────────────────
-- View for staff to review, approve/reject athlete payment submissions
-- before competition enrollment is finalized.
-- Uses existing: competition_public_entries, competition_entry_payments, competitions, competition_categories

-- Step 1: Add review columns to competition_public_entries if not present
ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS payment_reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL DEFAULT NULL;

ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS payment_reviewed_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS payment_rejection_reason TEXT DEFAULT NULL;

-- Step 2: Create view for staff payment review queue
CREATE OR REPLACE VIEW public.staff_competition_payment_review AS
SELECT
  cpe.id,
  cpe.competition_id,
  c.name AS competition_name,
  c.date_start AS competition_date,
  c.venue,
  cpe.entry_type,
  cpe.athlete_full_name,
  cpe.athlete_license_no,
  cpe.athlete_birth_date,
  cpe.athlete_gender,
  cpe.athlete_belt_grade,
  cpe.athlete_weight,
  cpe.club_name,
  cpe.club_contact_name,
  cpe.club_contact_email,
  cpe.club_contact_phone,
  cpe.category_id,
  cpe.category_name,
  cpe.entry_status,
  cpe.payment_status,
  cpe.entry_fee,
  cpe.medical_cert_valid,
  cpe.licence_valid,
  cpe.notes,
  cpe.rejection_reason AS entry_rejection_reason,
  cpe.reviewed_by,
  cpe.reviewed_at,
  cpe.payment_reviewed_by,
  cpe.payment_reviewed_at,
  cpe.payment_rejection_reason,
  cpe.submitter_email,
  cpe.submitted_by_user_id,
  cpe.created_at,
  cpe.updated_at,
  -- Payment details from competition_entry_payments (latest payment)
  ep.id AS payment_id,
  ep.amount AS payment_amount,
  ep.payment_method,
  ep.payment_ref,
  ep.payment_date,
  ep.receipt_url,
  ep.notes AS payment_notes,
  ep.recorded_by AS payment_recorded_by,
  ep.created_at AS payment_submitted_at,
  -- Reviewer name
  up_reviewer.full_name AS payment_reviewed_by_name
FROM public.competition_public_entries cpe
LEFT JOIN public.competitions c ON c.id = cpe.competition_id
LEFT JOIN LATERAL (
  SELECT * FROM public.competition_entry_payments
  WHERE entry_id = cpe.id
  ORDER BY created_at DESC
  LIMIT 1
) ep ON true
LEFT JOIN public.user_profiles up_reviewer ON up_reviewer.id = cpe.payment_reviewed_by
WHERE cpe.payment_status IN ('pending_verification', 'paid', 'unpaid')
  OR cpe.entry_status IN ('pending', 'confirmed', 'approved', 'rejected')
ORDER BY cpe.created_at DESC;

-- Step 3: Index for performance
CREATE INDEX IF NOT EXISTS idx_cpe_payment_status
  ON public.competition_public_entries (payment_status);

CREATE INDEX IF NOT EXISTS idx_cpe_entry_status
  ON public.competition_public_entries (entry_status);

CREATE INDEX IF NOT EXISTS idx_cpe_competition_id
  ON public.competition_public_entries (competition_id);

CREATE INDEX IF NOT EXISTS idx_cep_entry_id
  ON public.competition_entry_payments (entry_id);
