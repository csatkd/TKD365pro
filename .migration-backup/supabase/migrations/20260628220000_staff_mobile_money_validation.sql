-- ─── Staff Mobile Money Payment Validation ───────────────────────────────────
-- Adds payment_validation_decisions table for staff approve/reject audit trail
-- Links to participation_fees (athlete renewals) and manual_payments

-- Step 1: Create payment_validation_decisions table
CREATE TABLE IF NOT EXISTS public.payment_validation_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Source reference
  source_table TEXT NOT NULL CHECK (source_table IN ('participation_fees', 'manual_payments')),
  payment_id UUID NOT NULL,
  -- Payment snapshot at time of decision
  operator TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  transaction_code TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'FCFA',
  -- Decision
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  rejection_reason TEXT DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  -- Staff who made the decision
  decided_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pvd_payment_id
  ON public.payment_validation_decisions (payment_id);

CREATE INDEX IF NOT EXISTS idx_pvd_source_table
  ON public.payment_validation_decisions (source_table);

CREATE INDEX IF NOT EXISTS idx_pvd_decided_by
  ON public.payment_validation_decisions (decided_by);

CREATE INDEX IF NOT EXISTS idx_pvd_decision
  ON public.payment_validation_decisions (decision);

CREATE INDEX IF NOT EXISTS idx_pvd_decided_at
  ON public.payment_validation_decisions (decided_at DESC);

-- Step 2: Enable RLS
ALTER TABLE public.payment_validation_decisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_payment_validation_decisions" ON public.payment_validation_decisions;
CREATE POLICY "staff_manage_payment_validation_decisions"
  ON public.payment_validation_decisions
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Step 3: Add validated_by / rejected_by columns to participation_fees for quick status lookup
ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS validated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL DEFAULT NULL;

ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS validated_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT DEFAULT NULL;

-- Step 4: View — pending mobile money payments (participation_fees with renewal)
CREATE OR REPLACE VIEW public.staff_pending_mobile_money AS
SELECT
  pf.id,
  'participation_fees' AS source_table,
  a.name AS athlete_name,
  a.license_no,
  pf.renewal_type,
  pf.label,
  pf.amount_due,
  pf.amount_paid,
  pf.payment_status,
  pf.mobile_money_operator AS operator,
  pf.mobile_money_phone AS phone_number,
  pf.mobile_money_transaction_code AS transaction_code,
  pf.paid_date,
  pf.created_at,
  pf.validated_by,
  pf.validated_at,
  pf.rejection_reason,
  up.full_name AS validated_by_name
FROM public.participation_fees pf
LEFT JOIN public.athletes a ON a.id = pf.renewal_athlete_id
LEFT JOIN public.user_profiles up ON up.id = pf.validated_by
WHERE pf.mobile_money_transaction_code IS NOT NULL
  AND pf.renewal_type IS NOT NULL
ORDER BY pf.created_at DESC;
