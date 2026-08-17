-- ─── Athlete Renewal Payment Tracking ───────────────────────────────────────
-- Links athlete licence/insurance renewal to mobile money payment transactions
-- Adds renewal_type column to participation_fees for licence/insurance renewals
-- Adds athlete_renewal_payments view for easy querying

-- Step 1: Add renewal_type to participation_fees if not present
ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS renewal_type TEXT DEFAULT NULL
    CHECK (renewal_type IN ('licence', 'assurance', 'licence_assurance', NULL));

ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS renewal_athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL DEFAULT NULL;

ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS renewal_triggered BOOLEAN DEFAULT FALSE;

ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS renewal_triggered_at TIMESTAMPTZ DEFAULT NULL;

-- Step 2: Index for renewal queries
CREATE INDEX IF NOT EXISTS idx_participation_fees_renewal_type
  ON public.participation_fees (renewal_type)
  WHERE renewal_type IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_participation_fees_renewal_athlete
  ON public.participation_fees (renewal_athlete_id)
  WHERE renewal_athlete_id IS NOT NULL;

-- Step 3: Add payment_type to mobile_money_audit_trail to support renewal
-- (extends existing CHECK constraint safely)
ALTER TABLE public.mobile_money_audit_trail
  DROP CONSTRAINT IF EXISTS mobile_money_audit_trail_payment_type_check;

ALTER TABLE public.mobile_money_audit_trail
  ADD CONSTRAINT mobile_money_audit_trail_payment_type_check
    CHECK (payment_type IN ('manual_payment', 'participation_fee', 'athlete_renewal'));

-- Step 4: View for athlete renewal payments
CREATE OR REPLACE VIEW public.athlete_renewal_payments AS
SELECT
  pf.id,
  pf.renewal_athlete_id AS athlete_id,
  a.name AS athlete_name,
  a.license_no,
  pf.renewal_type,
  pf.label,
  pf.amount_due,
  pf.amount_paid,
  pf.payment_status,
  pf.payment_method,
  pf.mobile_money_operator,
  pf.mobile_money_phone,
  pf.mobile_money_transaction_code,
  pf.renewal_triggered,
  pf.renewal_triggered_at,
  pf.paid_date,
  pf.created_at
FROM public.participation_fees pf
LEFT JOIN public.athletes a ON a.id = pf.renewal_athlete_id
WHERE pf.renewal_type IS NOT NULL
ORDER BY pf.created_at DESC;
