-- ─── Club Subscription Billing Plans & Invoices ──────────────────────────────
-- Migration: 20260607142000_club_subscription_billing.sql

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.subscription_billing_cycle CASCADE;
CREATE TYPE public.subscription_billing_cycle AS ENUM ('mensuel', 'trimestriel', 'semestriel', 'annuel');

DROP TYPE IF EXISTS public.subscription_invoice_status CASCADE;
CREATE TYPE public.subscription_invoice_status AS ENUM ('en_attente', 'paye', 'en_retard', 'annule');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.club_subscription_plans (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id           UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  name              TEXT NOT NULL,
  description       TEXT,
  amount            NUMERIC(10,2) NOT NULL DEFAULT 0,
  billing_cycle     public.subscription_billing_cycle NOT NULL DEFAULT 'mensuel',
  is_active         BOOLEAN NOT NULL DEFAULT true,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.club_subscription_invoices (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id           UUID REFERENCES public.club_subscription_plans(id) ON DELETE CASCADE,
  member_id         UUID REFERENCES public.club_members(id) ON DELETE CASCADE,
  club_id           UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  invoice_number    TEXT NOT NULL,
  amount            NUMERIC(10,2) NOT NULL DEFAULT 0,
  due_date          DATE NOT NULL,
  paid_at           TIMESTAMPTZ,
  payment_status    public.subscription_invoice_status NOT NULL DEFAULT 'en_attente',
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_sub_plans_club_id ON public.club_subscription_plans(club_id);
CREATE INDEX IF NOT EXISTS idx_sub_plans_is_active ON public.club_subscription_plans(is_active);
CREATE INDEX IF NOT EXISTS idx_sub_invoices_plan_id ON public.club_subscription_invoices(plan_id);
CREATE INDEX IF NOT EXISTS idx_sub_invoices_member_id ON public.club_subscription_invoices(member_id);
CREATE INDEX IF NOT EXISTS idx_sub_invoices_status ON public.club_subscription_invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_sub_invoices_due_date ON public.club_subscription_invoices(due_date);

-- ─── Updated_at trigger function ──────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_subscription_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sub_plans_updated_at ON public.club_subscription_plans;
CREATE TRIGGER trg_sub_plans_updated_at
  BEFORE UPDATE ON public.club_subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_subscription_updated_at();

DROP TRIGGER IF EXISTS trg_sub_invoices_updated_at ON public.club_subscription_invoices;
CREATE TRIGGER trg_sub_invoices_updated_at
  BEFORE UPDATE ON public.club_subscription_invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_subscription_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.club_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sub_plans_authenticated_all" ON public.club_subscription_plans;
CREATE POLICY "sub_plans_authenticated_all"
  ON public.club_subscription_plans
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "sub_invoices_authenticated_all" ON public.club_subscription_invoices;
CREATE POLICY "sub_invoices_authenticated_all"
  ON public.club_subscription_invoices
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── Demo Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_user_id   UUID;
  v_member_id UUID;
  v_plan1_id  UUID := gen_random_uuid();
  v_plan2_id  UUID := gen_random_uuid();
  v_plan3_id  UUID := gen_random_uuid();
BEGIN
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  SELECT id INTO v_member_id FROM public.club_members LIMIT 1;

  -- Plans
  INSERT INTO public.club_subscription_plans (id, name, description, amount, billing_cycle, is_active, created_by)
  VALUES
    (v_plan1_id, 'Cotisation Mensuelle Standard', 'Accès complet aux entraînements hebdomadaires', 80.00, 'mensuel', true, v_user_id),
    (v_plan2_id, 'Abonnement Trimestriel', 'Formule 3 mois avec réduction 10%', 216.00, 'trimestriel', true, v_user_id),
    (v_plan3_id, 'Abonnement Annuel Compétiteur', 'Accès illimité + frais compétitions inclus', 720.00, 'annuel', true, v_user_id)
  ON CONFLICT (id) DO NOTHING;

  -- Invoices (only if a member exists)
  IF v_member_id IS NOT NULL THEN
    INSERT INTO public.club_subscription_invoices
      (id, plan_id, member_id, invoice_number, amount, due_date, payment_status, paid_at, notes, created_by)
    VALUES
      (gen_random_uuid(), v_plan1_id, v_member_id, 'INV-2026-001', 80.00, '2026-06-01', 'paye', '2026-05-30 10:00:00+00', NULL, v_user_id),
      (gen_random_uuid(), v_plan1_id, v_member_id, 'INV-2026-002', 80.00, '2026-07-01', 'en_attente', NULL, NULL, v_user_id),
      (gen_random_uuid(), v_plan2_id, v_member_id, 'INV-2026-003', 216.00, '2026-04-01', 'en_retard', NULL, 'Relance envoyée le 10/04', v_user_id),
      (gen_random_uuid(), v_plan3_id, v_member_id, 'INV-2026-004', 720.00, '2026-01-15', 'paye', '2026-01-14 09:00:00+00', NULL, v_user_id),
      (gen_random_uuid(), v_plan1_id, v_member_id, 'INV-2026-005', 80.00, '2026-05-01', 'en_retard', NULL, 'Deuxième relance', v_user_id)
    ON CONFLICT (id) DO NOTHING;
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo data insertion skipped: %', SQLERRM;
END $$;
