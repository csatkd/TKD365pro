-- ─── Mobile Money Payment Types Extension ────────────────────────────────────
-- Adds Orange Money, MTN MoMo, Wave support to existing payment system
-- Extends manual_payments with mobile money specific fields
-- Adds mobile_money_operator, mobile_money_phone, mobile_money_transaction_code

-- Step 1: Add mobile money columns to manual_payments
ALTER TABLE public.manual_payments
  ADD COLUMN IF NOT EXISTS mobile_money_operator TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS mobile_money_phone TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS mobile_money_transaction_code TEXT DEFAULT NULL;

-- Step 2: Add mobile money columns to participation_fees
ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS mobile_money_operator TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS mobile_money_phone TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS mobile_money_transaction_code TEXT DEFAULT NULL;

-- Step 3: Add index for mobile money transaction code lookups
CREATE INDEX IF NOT EXISTS idx_manual_payments_mobile_money_code
  ON public.manual_payments (mobile_money_transaction_code)
  WHERE mobile_money_transaction_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_participation_fees_mobile_money_code
  ON public.participation_fees (mobile_money_transaction_code)
  WHERE mobile_money_transaction_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_manual_payments_payment_method
  ON public.manual_payments (payment_method);

-- Step 4: Add a mobile_money_audit_trail table for tracking mobile money validations
CREATE TABLE IF NOT EXISTS public.mobile_money_audit_trail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_type TEXT NOT NULL CHECK (payment_type IN ('manual_payment', 'participation_fee')),
  payment_id UUID NOT NULL,
  operator TEXT NOT NULL CHECK (operator IN ('orange_money', 'mtn_momo', 'wave')),
  phone_number TEXT NOT NULL,
  transaction_code TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'FCFA',
  validation_status TEXT NOT NULL DEFAULT 'pending' CHECK (validation_status IN ('pending', 'validated', 'rejected')),
  validated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  validated_at TIMESTAMPTZ DEFAULT NULL,
  rejection_reason TEXT DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mobile_money_audit_payment_id
  ON public.mobile_money_audit_trail (payment_id);

CREATE INDEX IF NOT EXISTS idx_mobile_money_audit_operator
  ON public.mobile_money_audit_trail (operator);

CREATE INDEX IF NOT EXISTS idx_mobile_money_audit_status
  ON public.mobile_money_audit_trail (validation_status);

CREATE INDEX IF NOT EXISTS idx_mobile_money_audit_transaction_code
  ON public.mobile_money_audit_trail (transaction_code);

-- Step 5: Enable RLS on audit trail
ALTER TABLE public.mobile_money_audit_trail ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_mobile_money_audit" ON public.mobile_money_audit_trail;
CREATE POLICY "staff_manage_mobile_money_audit"
  ON public.mobile_money_audit_trail
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Step 6: Trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION public.update_mobile_money_audit_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mobile_money_audit_updated_at ON public.mobile_money_audit_trail;
CREATE TRIGGER trg_mobile_money_audit_updated_at
  BEFORE UPDATE ON public.mobile_money_audit_trail
  FOR EACH ROW
  EXECUTE FUNCTION public.update_mobile_money_audit_updated_at();
