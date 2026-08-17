-- ─── Participation Fees Migration ────────────────────────────────────────────
-- Fee management without online payment: amounts owed, payment statuses, reports

-- 1. Types
DROP TYPE IF EXISTS public.fee_payment_status CASCADE;
CREATE TYPE public.fee_payment_status AS ENUM ('en_attente', 'payé', 'exonéré', 'annulé');

DROP TYPE IF EXISTS public.fee_type CASCADE;
CREATE TYPE public.fee_type AS ENUM ('inscription_evenement', 'licence', 'affiliation_club', 'autre');

-- 2. Core Table
CREATE TABLE IF NOT EXISTS public.participation_fees (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id          UUID REFERENCES public.tkd_events(id) ON DELETE SET NULL,
  athlete_id        UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  user_id           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  club_id           UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  fee_type          public.fee_type NOT NULL DEFAULT 'inscription_evenement',
  label             TEXT NOT NULL,
  amount_due        NUMERIC(10, 2) NOT NULL DEFAULT 0,
  amount_paid       NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_status    public.fee_payment_status NOT NULL DEFAULT 'en_attente',
  due_date          DATE,
  paid_date         DATE,
  payment_method    TEXT,
  receipt_number    TEXT,
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_participation_fees_event_id ON public.participation_fees(event_id);
CREATE INDEX IF NOT EXISTS idx_participation_fees_athlete_id ON public.participation_fees(athlete_id);
CREATE INDEX IF NOT EXISTS idx_participation_fees_club_id ON public.participation_fees(club_id);
CREATE INDEX IF NOT EXISTS idx_participation_fees_status ON public.participation_fees(payment_status);
CREATE INDEX IF NOT EXISTS idx_participation_fees_user_id ON public.participation_fees(user_id);

-- 4. Updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_participation_fees_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- 5. Enable RLS
ALTER TABLE public.participation_fees ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies
DROP POLICY IF EXISTS "admins_manage_participation_fees" ON public.participation_fees;
CREATE POLICY "admins_manage_participation_fees"
ON public.participation_fees
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'club')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'club')
  )
);

DROP POLICY IF EXISTS "athletes_view_own_fees" ON public.participation_fees;
CREATE POLICY "athletes_view_own_fees"
ON public.participation_fees
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- 7. Trigger
DROP TRIGGER IF EXISTS trg_participation_fees_updated_at ON public.participation_fees;
CREATE TRIGGER trg_participation_fees_updated_at
BEFORE UPDATE ON public.participation_fees
FOR EACH ROW EXECUTE FUNCTION public.set_participation_fees_updated_at();

-- 8. Mock Data removed
-- Participation fees are created through the application UI.
