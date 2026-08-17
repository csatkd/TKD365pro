-- ─── Competition Finance Management ─────────────────────────────────────────
-- Adds: competition_invoices, competition_fee_schedules tables
-- Uses existing: participation_fees, competitions, clubs, user_profiles

-- ─── 1. Types ─────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.invoice_status CASCADE;
CREATE TYPE public.invoice_status AS ENUM ('brouillon', 'envoyée', 'payée', 'en_retard', 'annulée');

-- ─── 2. Tables ────────────────────────────────────────────────────────────────

-- Fee schedules per competition (defines expected fees per club/athlete)
CREATE TABLE IF NOT EXISTS public.competition_fee_schedules (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_id           UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  fee_label         TEXT NOT NULL,
  fee_per_athlete   NUMERIC NOT NULL DEFAULT 0 CHECK (fee_per_athlete >= 0),
  athlete_count     INTEGER NOT NULL DEFAULT 0 CHECK (athlete_count >= 0),
  total_expected    NUMERIC GENERATED ALWAYS AS (fee_per_athlete * athlete_count) STORED,
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Invoices issued per competition per club
CREATE TABLE IF NOT EXISTS public.competition_invoices (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number    TEXT NOT NULL,
  competition_id    UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  club_id           UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  issue_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date          DATE,
  athlete_count     INTEGER NOT NULL DEFAULT 0,
  subtotal          NUMERIC NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax_rate          NUMERIC NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  tax_amount        NUMERIC NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount      NUMERIC NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  amount_paid       NUMERIC NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  invoice_status    public.invoice_status NOT NULL DEFAULT 'brouillon'::public.invoice_status,
  payment_method    TEXT,
  payment_date      DATE,
  payment_ref       TEXT,
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_comp_fee_schedules_competition ON public.competition_fee_schedules(competition_id);
CREATE INDEX IF NOT EXISTS idx_comp_fee_schedules_club ON public.competition_fee_schedules(club_id);
CREATE INDEX IF NOT EXISTS idx_comp_invoices_competition ON public.competition_invoices(competition_id);
CREATE INDEX IF NOT EXISTS idx_comp_invoices_club ON public.competition_invoices(club_id);
CREATE INDEX IF NOT EXISTS idx_comp_invoices_status ON public.competition_invoices(invoice_status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_comp_invoices_number ON public.competition_invoices(invoice_number);

-- ─── 4. Functions ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_staff_or_admin_finance()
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
      OR au.raw_app_meta_data->>'role' = 'supabase_admin'
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at_finance()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- ─── 5. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.competition_fee_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_invoices ENABLE ROW LEVEL SECURITY;

-- ─── 6. RLS Policies ─────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "staff_manage_fee_schedules" ON public.competition_fee_schedules;
CREATE POLICY "staff_manage_fee_schedules"
ON public.competition_fee_schedules
FOR ALL
TO authenticated
USING (public.is_staff_or_admin_finance())
WITH CHECK (public.is_staff_or_admin_finance());

DROP POLICY IF EXISTS "staff_manage_invoices" ON public.competition_invoices;
CREATE POLICY "staff_manage_invoices"
ON public.competition_invoices
FOR ALL
TO authenticated
USING (public.is_staff_or_admin_finance())
WITH CHECK (public.is_staff_or_admin_finance());

-- ─── 7. Triggers ─────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS trg_fee_schedules_updated_at ON public.competition_fee_schedules;
CREATE TRIGGER trg_fee_schedules_updated_at
  BEFORE UPDATE ON public.competition_fee_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_finance();

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON public.competition_invoices;
CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.competition_invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_finance();

-- ─── 8. Mock Data ─────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_comp_id   UUID;
  v_user_id   UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competitions'
  ) THEN
    SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  END IF;

  IF v_comp_id IS NOT NULL AND v_user_id IS NOT NULL THEN
    INSERT INTO public.competition_invoices (
      id, invoice_number, competition_id, club_id,
      issue_date, due_date, athlete_count,
      subtotal, tax_rate, tax_amount, total_amount, amount_paid,
      invoice_status, notes, created_by
    ) VALUES
      (gen_random_uuid(), 'INV-2026-001', v_comp_id, NULL,
       CURRENT_DATE, CURRENT_DATE + 30, 12,
       1200, 0, 0, 1200, 1200,
       'payée'::public.invoice_status, 'Championnat National Kyorugi — Club Tunis', v_user_id),
      (gen_random_uuid(), 'INV-2026-002', v_comp_id, NULL,
       CURRENT_DATE, CURRENT_DATE + 30, 8,
       800, 0, 0, 800, 400,
       'envoyée'::public.invoice_status, 'Championnat National Kyorugi — Club Sfax', v_user_id),
      (gen_random_uuid(), 'INV-2026-003', v_comp_id, NULL,
       CURRENT_DATE - 45, CURRENT_DATE - 15, 5,
       500, 0, 0, 500, 0,
       'en_retard'::public.invoice_status, 'Championnat National Kyorugi — Club Sousse', v_user_id),
      (gen_random_uuid(), 'INV-2026-004', v_comp_id, NULL,
       CURRENT_DATE, CURRENT_DATE + 30, 10,
       1000, 0, 0, 1000, 0,
       'brouillon'::public.invoice_status, 'Championnat National Kyorugi — Club Bizerte', v_user_id)
    ON CONFLICT (invoice_number) DO NOTHING;
  ELSE
    RAISE NOTICE 'No competitions or users found — skipping mock invoice data';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
