-- ─── Federation Payment Admin: Manual Verification, Receipts & Audit Trail ───

-- 1. ENUM TYPES
DROP TYPE IF EXISTS public.payment_method_type CASCADE;
CREATE TYPE public.payment_method_type AS ENUM ('cash', 'mobile_money', 'bank_transfer', 'cheque', 'other');

DROP TYPE IF EXISTS public.verification_status CASCADE;
CREATE TYPE public.verification_status AS ENUM ('pending', 'verified', 'rejected', 'override');

-- 2. TABLES

-- Payment verifications: manual cash/mobile money verification records
CREATE TABLE IF NOT EXISTS public.payment_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participation_fee_id UUID REFERENCES public.participation_fees(id) ON DELETE SET NULL,
    athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
    verifier_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    payment_method public.payment_method_type NOT NULL DEFAULT 'cash',
    amount_declared NUMERIC(10,2) NOT NULL DEFAULT 0,
    amount_verified NUMERIC(10,2),
    currency TEXT NOT NULL DEFAULT 'TND',
    reference_number TEXT,
    payer_name TEXT,
    payer_phone TEXT,
    verification_status public.verification_status NOT NULL DEFAULT 'pending',
    verification_notes TEXT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Payment receipts: uploaded receipt files linked to verifications
CREATE TABLE IF NOT EXISTS public.payment_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    verification_id UUID REFERENCES public.payment_verifications(id) ON DELETE CASCADE,
    uploader_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER,
    mime_type TEXT,
    storage_bucket TEXT NOT NULL DEFAULT 'federation-documents',
    uploaded_at TIMESTAMPTZ DEFAULT now()
);

-- Payment status overrides: federation admin overrides payment status
CREATE TABLE IF NOT EXISTS public.payment_status_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participation_fee_id UUID REFERENCES public.participation_fees(id) ON DELETE SET NULL,
    verification_id UUID REFERENCES public.payment_verifications(id) ON DELETE SET NULL,
    overridden_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    previous_status TEXT NOT NULL,
    new_status TEXT NOT NULL,
    override_reason TEXT NOT NULL,
    override_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Payment admin audit trail: full audit log for all admin actions
CREATE TABLE IF NOT EXISTS public.payment_admin_audit_trail (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    action_type TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID,
    previous_value JSONB,
    new_value JSONB,
    ip_address TEXT,
    user_agent TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. INDEXES
CREATE INDEX IF NOT EXISTS idx_payment_verifications_athlete ON public.payment_verifications(athlete_id);
CREATE INDEX IF NOT EXISTS idx_payment_verifications_competition ON public.payment_verifications(competition_id);
CREATE INDEX IF NOT EXISTS idx_payment_verifications_status ON public.payment_verifications(verification_status);
CREATE INDEX IF NOT EXISTS idx_payment_verifications_verifier ON public.payment_verifications(verifier_id);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_verification ON public.payment_receipts(verification_id);
CREATE INDEX IF NOT EXISTS idx_payment_status_overrides_fee ON public.payment_status_overrides(participation_fee_id);
CREATE INDEX IF NOT EXISTS idx_payment_admin_audit_actor ON public.payment_admin_audit_trail(actor_id);
CREATE INDEX IF NOT EXISTS idx_payment_admin_audit_entity ON public.payment_admin_audit_trail(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_payment_admin_audit_created ON public.payment_admin_audit_trail(created_at DESC);

-- 4. FUNCTIONS (before RLS policies)
CREATE OR REPLACE FUNCTION public.is_federation_admin_or_super()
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

CREATE OR REPLACE FUNCTION public.update_payment_verification_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- 5. ENABLE RLS
ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_status_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_admin_audit_trail ENABLE ROW LEVEL SECURITY;

-- 6. RLS POLICIES

-- payment_verifications
DROP POLICY IF EXISTS "federation_manage_payment_verifications" ON public.payment_verifications;
CREATE POLICY "federation_manage_payment_verifications"
ON public.payment_verifications
FOR ALL
TO authenticated
USING (public.is_federation_admin_or_super())
WITH CHECK (public.is_federation_admin_or_super());

-- payment_receipts
DROP POLICY IF EXISTS "federation_manage_payment_receipts" ON public.payment_receipts;
CREATE POLICY "federation_manage_payment_receipts"
ON public.payment_receipts
FOR ALL
TO authenticated
USING (public.is_federation_admin_or_super())
WITH CHECK (public.is_federation_admin_or_super());

-- payment_status_overrides
DROP POLICY IF EXISTS "federation_manage_payment_overrides" ON public.payment_status_overrides;
CREATE POLICY "federation_manage_payment_overrides"
ON public.payment_status_overrides
FOR ALL
TO authenticated
USING (public.is_federation_admin_or_super())
WITH CHECK (public.is_federation_admin_or_super());

-- payment_admin_audit_trail
DROP POLICY IF EXISTS "federation_view_payment_audit" ON public.payment_admin_audit_trail;
CREATE POLICY "federation_view_payment_audit"
ON public.payment_admin_audit_trail
FOR SELECT
TO authenticated
USING (public.is_federation_admin_or_super());

DROP POLICY IF EXISTS "federation_insert_payment_audit" ON public.payment_admin_audit_trail;
CREATE POLICY "federation_insert_payment_audit"
ON public.payment_admin_audit_trail
FOR INSERT
TO authenticated
WITH CHECK (actor_id = auth.uid());

-- 7. TRIGGERS
DROP TRIGGER IF EXISTS trg_payment_verifications_updated_at ON public.payment_verifications;
CREATE TRIGGER trg_payment_verifications_updated_at
BEFORE UPDATE ON public.payment_verifications
FOR EACH ROW EXECUTE FUNCTION public.update_payment_verification_timestamp();

-- 8. MOCK DATA
DO $$
DECLARE
    fed_user_id UUID;
    athlete_id UUID;
    comp_id UUID;
    fee_id UUID;
    verif_id UUID;
BEGIN
    SELECT id INTO fed_user_id FROM public.user_profiles WHERE role IN ('federation', 'ligue') LIMIT 1;
    SELECT id INTO athlete_id FROM public.athletes LIMIT 1;
    SELECT id INTO comp_id FROM public.competitions LIMIT 1;
    SELECT id INTO fee_id FROM public.participation_fees LIMIT 1;

    IF fed_user_id IS NOT NULL THEN
        INSERT INTO public.payment_verifications (
            id, participation_fee_id, athlete_id, competition_id, verifier_id,
            payment_method, amount_declared, amount_verified, currency,
            reference_number, payer_name, payer_phone,
            verification_status, verification_notes, verified_at
        ) VALUES
        (
            gen_random_uuid(), fee_id, athlete_id, comp_id, fed_user_id,
            'cash', 50.00, 50.00, 'TND',
            'CASH-2026-001', 'Ahmed Ben Ali', '+216 22 345 678',
            'verified', 'Paiement especes verifie en main propre', now() - interval '2 days'
        ),
        (
            gen_random_uuid(), fee_id, athlete_id, comp_id, fed_user_id,
            'mobile_money', 75.00, NULL, 'TND',
            'MM-D17-20260509', 'Sonia Trabelsi', '+216 55 987 654',
            'pending', 'En attente de confirmation operateur', NULL
        ),
        (
            gen_random_uuid(), fee_id, athlete_id, comp_id, fed_user_id,
            'mobile_money', 60.00, 60.00, 'TND',
            'MM-OO-20260508', 'Karim Mansour', '+216 98 112 233',
            'verified', 'Virement mobile confirme', now() - interval '1 day'
        ),
        (
            gen_random_uuid(), fee_id, athlete_id, comp_id, fed_user_id,
            'cash', 45.00, 45.00, 'TND',
            'CASH-2026-002', 'Leila Hamdi', '+216 20 445 566',
            'rejected', 'Montant insuffisant - manque 5 TND', NULL
        )
        ON CONFLICT (id) DO NOTHING;

        -- Audit trail entries
        INSERT INTO public.payment_admin_audit_trail (
            id, actor_id, action_type, entity_type, entity_id,
            previous_value, new_value, notes
        ) VALUES
        (
            gen_random_uuid(), fed_user_id, 'VERIFY_PAYMENT', 'payment_verification', gen_random_uuid(),
            '{"status": "pending"}'::jsonb, '{"status": "verified", "amount": 50.00}'::jsonb,
            'Verification manuelle paiement especes'
        ),
        (
            gen_random_uuid(), fed_user_id, 'STATUS_OVERRIDE', 'participation_fee', gen_random_uuid(),
            '{"payment_status": "unpaid"}'::jsonb, '{"payment_status": "paid"}'::jsonb,
            'Override administratif - paiement confirme hors systeme'
        )
        ON CONFLICT (id) DO NOTHING;
    ELSE
        RAISE NOTICE 'No federation user found. Skipping mock data.';
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
