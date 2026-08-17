-- Club Finance Tracking: subscriptions, budgets, income/expenses, monthly breakdown

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.club_transaction_type CASCADE;
CREATE TYPE public.club_transaction_type AS ENUM (
  'cotisation', 'budget_alloue', 'revenu', 'depense', 'remboursement', 'subvention'
);

DROP TYPE IF EXISTS public.club_transaction_status CASCADE;
CREATE TYPE public.club_transaction_status AS ENUM (
  'confirme', 'en_attente', 'annule'
);

DROP TYPE IF EXISTS public.club_budget_category CASCADE;
CREATE TYPE public.club_budget_category AS ENUM (
  'cotisations', 'competitions', 'formations', 'equipements', 'location', 'administratif', 'autre'
);

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.club_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  year INT NOT NULL,
  month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
  category public.club_budget_category NOT NULL DEFAULT 'autre'::public.club_budget_category,
  label TEXT NOT NULL,
  allocated_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.club_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  year INT NOT NULL,
  month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
  transaction_date DATE NOT NULL,
  type public.club_transaction_type NOT NULL,
  category public.club_budget_category NOT NULL DEFAULT 'autre'::public.club_budget_category,
  label TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  status public.club_transaction_status NOT NULL DEFAULT 'confirme'::public.club_transaction_status,
  member_id UUID REFERENCES public.club_members(id) ON DELETE SET NULL,
  reference TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_club_budgets_club_year ON public.club_budgets(club_id, year, month);
CREATE INDEX IF NOT EXISTS idx_club_transactions_club_year ON public.club_transactions(club_id, year, month);
CREATE INDEX IF NOT EXISTS idx_club_transactions_type ON public.club_transactions(type);
CREATE INDEX IF NOT EXISTS idx_club_transactions_date ON public.club_transactions(transaction_date);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_budgets_authenticated_all" ON public.club_budgets;
CREATE POLICY "club_budgets_authenticated_all"
ON public.club_budgets FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "club_transactions_authenticated_all" ON public.club_transactions;
CREATE POLICY "club_transactions_authenticated_all"
ON public.club_transactions FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  existing_club_id UUID;
  existing_user_id UUID;
  yr INT := 2026;
BEGIN
  SELECT id INTO existing_club_id FROM public.clubs LIMIT 1;
  SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;

  IF existing_user_id IS NOT NULL THEN

    -- Budgets
    INSERT INTO public.club_budgets (id, club_id, year, month, category, label, allocated_amount, created_by) VALUES
      (gen_random_uuid(), existing_club_id, yr, 1, 'cotisations', 'Cotisations Janvier', 45000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 2, 'cotisations', 'Cotisations Février', 45000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 3, 'cotisations', 'Cotisations Mars', 45000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 4, 'cotisations', 'Cotisations Avril', 45000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 5, 'cotisations', 'Cotisations Mai', 45000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 6, 'cotisations', 'Cotisations Juin', 45000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 1, 'competitions', 'Budget Compétitions Q1', 20000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 4, 'competitions', 'Budget Compétitions Q2', 20000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 1, 'equipements', 'Équipements & Matériel', 15000, existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 1, 'location', 'Location Salle Annuelle', 60000, existing_user_id)
    ON CONFLICT (id) DO NOTHING;

    -- Transactions
    INSERT INTO public.club_transactions (id, club_id, year, month, transaction_date, type, category, label, amount, status, created_by) VALUES
      (gen_random_uuid(), existing_club_id, yr, 1, '2026-01-05', 'cotisation', 'cotisations', 'Cotisation Ahmed Ben Ali', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 1, '2026-01-08', 'cotisation', 'cotisations', 'Cotisation Fatma Trabelsi', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 1, '2026-01-10', 'cotisation', 'cotisations', 'Cotisation Mohamed Khelifi', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 1, '2026-01-15', 'depense', 'location', 'Loyer Salle Janvier', 5000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 1, '2026-01-20', 'depense', 'equipements', 'Achat Protège-tibias x10', 2400, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 2, '2026-02-03', 'cotisation', 'cotisations', 'Cotisation Sonia Mansour', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 2, '2026-02-05', 'cotisation', 'cotisations', 'Cotisation Karim Bouaziz', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 2, '2026-02-10', 'cotisation', 'cotisations', 'Cotisation Leila Hamdi', 1200, 'en_attente', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 2, '2026-02-15', 'depense', 'location', 'Loyer Salle Février', 5000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 2, '2026-02-22', 'depense', 'competitions', 'Frais Inscription Championnat Régional', 3500, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 3, '2026-03-01', 'cotisation', 'cotisations', 'Cotisation Youssef Gharbi', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 3, '2026-03-05', 'cotisation', 'cotisations', 'Cotisation Rim Chaabane', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 3, '2026-03-10', 'revenu', 'competitions', 'Subvention Ligue Régionale', 8000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 3, '2026-03-15', 'depense', 'location', 'Loyer Salle Mars', 5000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 3, '2026-03-20', 'depense', 'formations', 'Formation Arbitres Internes', 1800, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 4, '2026-04-02', 'cotisation', 'cotisations', 'Cotisation Nour Ben Salah', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 4, '2026-04-08', 'cotisation', 'cotisations', 'Cotisation Tarek Mejri', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 4, '2026-04-15', 'depense', 'location', 'Loyer Salle Avril', 5000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 4, '2026-04-18', 'depense', 'competitions', 'Transport Championnat National', 4200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 5, '2026-05-03', 'cotisation', 'cotisations', 'Cotisation Ines Ferchichi', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 5, '2026-05-07', 'cotisation', 'cotisations', 'Cotisation Bilel Dridi', 1200, 'en_attente', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 5, '2026-05-15', 'depense', 'location', 'Loyer Salle Mai', 5000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 5, '2026-05-20', 'revenu', 'autre', 'Don Sponsor Local', 5000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 6, '2026-06-01', 'cotisation', 'cotisations', 'Cotisation Mariem Zouari', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 6, '2026-06-05', 'cotisation', 'cotisations', 'Cotisation Hedi Belhaj', 1200, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 6, '2026-06-10', 'depense', 'location', 'Loyer Salle Juin', 5000, 'confirme', existing_user_id),
      (gen_random_uuid(), existing_club_id, yr, 6, '2026-06-15', 'depense', 'administratif', 'Frais Assurance Annuelle', 3200, 'confirme', existing_user_id)
    ON CONFLICT (id) DO NOTHING;

  ELSE
    RAISE NOTICE 'No user_profiles found. Skipping mock data.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
