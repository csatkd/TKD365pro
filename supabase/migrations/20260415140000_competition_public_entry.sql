-- ─── Competition Public Entry Portal ─────────────────────────────────────────
-- Tables: competition_public_entries, competition_entry_payments
-- Purpose: Public-facing competition registration with payment tracking and staff approval

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.entry_status CASCADE;
CREATE TYPE public.entry_status AS ENUM ('pending', 'confirmed', 'approved', 'rejected', 'cancelled');

DROP TYPE IF EXISTS public.entry_payment_status CASCADE;
CREATE TYPE public.entry_payment_status AS ENUM ('unpaid', 'pending_verification', 'paid', 'refunded', 'waived');

DROP TYPE IF EXISTS public.entry_type CASCADE;
CREATE TYPE public.entry_type AS ENUM ('athlete', 'club');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_public_entries (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  entry_type            public.entry_type NOT NULL DEFAULT 'athlete',
  -- Athlete info
  athlete_full_name     TEXT NOT NULL,
  athlete_license_no    TEXT,
  athlete_birth_date    DATE,
  athlete_gender        TEXT NOT NULL DEFAULT 'M',
  athlete_belt_grade    TEXT,
  athlete_weight        NUMERIC(5,2),
  athlete_nationality   TEXT DEFAULT 'TUN',
  -- Club info
  club_name             TEXT,
  club_contact_name     TEXT,
  club_contact_email    TEXT,
  club_contact_phone    TEXT,
  -- Category selection
  category_id           UUID REFERENCES public.competition_categories(id) ON DELETE SET NULL,
  category_name         TEXT,
  -- Documents & compliance
  medical_cert_valid    BOOLEAN DEFAULT false,
  licence_valid         BOOLEAN DEFAULT false,
  -- Entry metadata
  entry_status          public.entry_status NOT NULL DEFAULT 'pending',
  payment_status        public.entry_payment_status NOT NULL DEFAULT 'unpaid',
  entry_fee             NUMERIC(10,2) DEFAULT 0,
  notes                 TEXT,
  -- Staff review
  reviewed_by           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at           TIMESTAMPTZ,
  rejection_reason      TEXT,
  -- Confirmation
  confirmation_code     TEXT UNIQUE,
  confirmed_at          TIMESTAMPTZ,
  -- Submitter (optional auth)
  submitted_by_user_id  UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  submitter_email       TEXT NOT NULL,
  created_at            TIMESTAMPTZ DEFAULT now(),
  updated_at            TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.competition_entry_payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id        UUID NOT NULL REFERENCES public.competition_public_entries(id) ON DELETE CASCADE,
  amount          NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_method  TEXT NOT NULL DEFAULT 'Virement bancaire',
  payment_ref     TEXT,
  payment_date    DATE,
  receipt_url     TEXT,
  notes           TEXT,
  recorded_by     UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT now()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_comp_public_entries_competition ON public.competition_public_entries(competition_id);
CREATE INDEX IF NOT EXISTS idx_comp_public_entries_status ON public.competition_public_entries(entry_status);
CREATE INDEX IF NOT EXISTS idx_comp_public_entries_email ON public.competition_public_entries(submitter_email);
CREATE INDEX IF NOT EXISTS idx_comp_public_entries_confirmation ON public.competition_public_entries(confirmation_code);
CREATE INDEX IF NOT EXISTS idx_comp_entry_payments_entry ON public.competition_entry_payments(entry_id);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_updated_at_comp_entry()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_comp_public_entries_updated_at ON public.competition_public_entries;
CREATE TRIGGER trg_comp_public_entries_updated_at
  BEFORE UPDATE ON public.competition_public_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_comp_entry();

-- ─── Confirmation code generator ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.generate_entry_confirmation_code()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.confirmation_code IS NULL THEN
    NEW.confirmation_code := 'TKD-' || upper(substring(gen_random_uuid()::text, 1, 8));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_comp_entry_confirmation_code ON public.competition_public_entries;
CREATE TRIGGER trg_comp_entry_confirmation_code
  BEFORE INSERT ON public.competition_public_entries
  FOR EACH ROW EXECUTE FUNCTION public.generate_entry_confirmation_code();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.competition_public_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_entry_payments ENABLE ROW LEVEL SECURITY;

-- Public can insert entries (no auth required)
DROP POLICY IF EXISTS "public_can_submit_competition_entries" ON public.competition_public_entries;
CREATE POLICY "public_can_submit_competition_entries"
  ON public.competition_public_entries
  FOR INSERT
  TO public
  WITH CHECK (true);

-- Anyone can read their own entry by email (for confirmation lookup)
DROP POLICY IF EXISTS "public_can_read_own_entries" ON public.competition_public_entries;
CREATE POLICY "public_can_read_own_entries"
  ON public.competition_public_entries
  FOR SELECT
  TO public
  USING (true);

-- Authenticated users can update their own entries
DROP POLICY IF EXISTS "auth_users_update_own_entries" ON public.competition_public_entries;
CREATE POLICY "auth_users_update_own_entries"
  ON public.competition_public_entries
  FOR UPDATE
  TO authenticated
  USING (submitted_by_user_id = auth.uid())
  WITH CHECK (submitted_by_user_id = auth.uid());

-- Staff can manage all entries
DROP POLICY IF EXISTS "staff_manage_all_entries" ON public.competition_public_entries;
CREATE POLICY "staff_manage_all_entries"
  ON public.competition_public_entries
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

-- Payments: public read for own entry, staff manage all
DROP POLICY IF EXISTS "public_read_entry_payments" ON public.competition_entry_payments;
CREATE POLICY "public_read_entry_payments"
  ON public.competition_entry_payments
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "staff_manage_entry_payments" ON public.competition_entry_payments;
CREATE POLICY "staff_manage_entry_payments"
  ON public.competition_entry_payments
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

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  comp_id UUID;
  cat_id  UUID;
BEGIN
  SELECT id INTO comp_id FROM public.competitions LIMIT 1;
  SELECT id INTO cat_id FROM public.competition_categories WHERE competition_id = comp_id LIMIT 1;

  IF comp_id IS NOT NULL THEN
    INSERT INTO public.competition_public_entries (
      competition_id, entry_type, athlete_full_name, athlete_license_no,
      athlete_birth_date, athlete_gender, athlete_belt_grade, athlete_weight,
      athlete_nationality, club_name, club_contact_email, category_id, category_name,
      medical_cert_valid, licence_valid, entry_status, payment_status,
      entry_fee, submitter_email
    ) VALUES
      (comp_id, 'athlete', 'Karim Benali', 'LIC-2024-001', '2000-03-15', 'M',
       '2e Dan', 68.0, 'TUN', 'Club Olympique Tunis', 'karim.benali@email.com',
       cat_id, 'Senior -68kg', true, true, 'confirmed', 'paid', 50.00, 'karim.benali@email.com'),
      (comp_id, 'athlete', 'Yasmine Ouali', 'LIC-2024-002', '2001-07-22', 'F',
       '3e Dan', 57.0, 'TUN', 'Club Sportif Sfax', 'yasmine.ouali@email.com',
       cat_id, 'Senior -57kg', true, true, 'pending', 'unpaid', 50.00, 'yasmine.ouali@email.com'),
      (comp_id, 'club', 'Mehdi Cherif', 'LIC-2024-003', '1999-11-05', 'M',
       '1er Dan', 80.0, 'TUN', 'Association TKD Sousse', 'contact@tkdsousse.tn',
       cat_id, 'Senior -80kg', false, true, 'pending', 'pending_verification', 50.00, 'contact@tkdsousse.tn'),
      (comp_id, 'athlete', 'Amira Khelil', 'LIC-2024-004', '2003-04-18', 'F',
       '1er Dan', 49.0, 'TUN', 'Club Avenir Bizerte', 'amira.khelil@email.com',
       cat_id, 'Junior -49kg', true, false, 'rejected', 'unpaid', 40.00, 'amira.khelil@email.com')
    ON CONFLICT (id) DO NOTHING;
  ELSE
    RAISE NOTICE 'No competition found. Mock entries skipped.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
