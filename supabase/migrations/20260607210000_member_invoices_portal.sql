-- ─── Member Invoices Portal ──────────────────────────────────────────────────
-- Migration: 20260607210000_member_invoices_portal.sql
-- Adds a member_invoices table for the private member invoice portal

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.member_invoice_status CASCADE;
CREATE TYPE public.member_invoice_status AS ENUM ('en_attente', 'paye', 'en_retard', 'annule', 'exonere');

DROP TYPE IF EXISTS public.member_invoice_type CASCADE;
CREATE TYPE public.member_invoice_type AS ENUM (
  'cotisation_annuelle',
  'licence',
  'inscription_competition',
  'inscription_examen',
  'frais_formation',
  'autre'
);

-- ─── Table ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.member_invoices (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  invoice_number    TEXT NOT NULL,
  label             TEXT NOT NULL,
  invoice_type      public.member_invoice_type NOT NULL DEFAULT 'autre',
  amount_due        NUMERIC(10,2) NOT NULL DEFAULT 0,
  amount_paid       NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_status    public.member_invoice_status NOT NULL DEFAULT 'en_attente',
  due_date          DATE,
  paid_at           TIMESTAMPTZ,
  payment_link      TEXT,
  payment_method    TEXT,
  receipt_number    TEXT,
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_member_invoices_user_id ON public.member_invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_member_invoices_status ON public.member_invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_member_invoices_due_date ON public.member_invoices(due_date);
CREATE INDEX IF NOT EXISTS idx_member_invoices_type ON public.member_invoices(invoice_type);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_member_invoice_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_member_invoices_updated_at ON public.member_invoices;
CREATE TRIGGER trg_member_invoices_updated_at
  BEFORE UPDATE ON public.member_invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_member_invoice_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.member_invoices ENABLE ROW LEVEL SECURITY;

-- Members can view their own invoices
DROP POLICY IF EXISTS "members_view_own_invoices" ON public.member_invoices;
CREATE POLICY "members_view_own_invoices"
  ON public.member_invoices
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Staff/admin can manage all invoices
DROP POLICY IF EXISTS "staff_manage_all_member_invoices" ON public.member_invoices;
CREATE POLICY "staff_manage_all_member_invoices"
  ON public.member_invoices
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- ─── Demo Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  existing_user_id UUID;
  admin_user_id    UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO existing_user_id FROM public.user_profiles WHERE role = 'athlete' LIMIT 1;
    SELECT id INTO admin_user_id FROM public.user_profiles WHERE role IN ('federation', 'ligue') LIMIT 1;

    IF existing_user_id IS NULL THEN
      SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;
    END IF;

    IF existing_user_id IS NOT NULL THEN
      INSERT INTO public.member_invoices (
        id, user_id, invoice_number, label, invoice_type,
        amount_due, amount_paid, payment_status, due_date, paid_at,
        payment_link, receipt_number, notes, created_by
      ) VALUES
        (
          gen_random_uuid(), existing_user_id, 'FAC-2026-001',
          'Cotisation annuelle 2026', 'cotisation_annuelle',
          120.00, 120.00, 'paye',
          '2026-01-31', '2026-01-15',
          NULL, 'REC-2026-001', 'Cotisation réglée en ligne', admin_user_id
        ),
        (
          gen_random_uuid(), existing_user_id, 'FAC-2026-002',
          'Licence fédérale 2026', 'licence',
          45.00, 0.00, 'en_attente',
          '2026-07-15', NULL,
          'https://pay.stripe.com/demo-link-licence-2026', NULL,
          'Renouvellement licence saison 2026', admin_user_id
        ),
        (
          gen_random_uuid(), existing_user_id, 'FAC-2026-003',
          'Inscription Championnat Régional Kyorugi', 'inscription_competition',
          35.00, 0.00, 'en_retard',
          '2026-05-01', NULL,
          'https://pay.stripe.com/demo-link-champ-regional', NULL,
          'Frais inscription Championnat Régional — Kyorugi -68kg', admin_user_id
        ),
        (
          gen_random_uuid(), existing_user_id, 'FAC-2026-004',
          'Examen de passage — Ceinture Bleue', 'inscription_examen',
          25.00, 25.00, 'paye',
          '2026-04-10', '2026-04-08',
          NULL, 'REC-2026-004', 'Examen passage grade — session avril 2026', admin_user_id
        ),
        (
          gen_random_uuid(), existing_user_id, 'FAC-2026-005',
          'Stage technique été 2026', 'frais_formation',
          80.00, 0.00, 'en_attente',
          '2026-08-01', NULL,
          'https://pay.stripe.com/demo-link-stage-ete', NULL,
          'Stage technique intensif — juillet 2026', admin_user_id
        )
      ON CONFLICT (id) DO NOTHING;
    ELSE
      RAISE NOTICE 'No user found for demo member invoices data.';
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo data insertion failed: %', SQLERRM;
END $$;
