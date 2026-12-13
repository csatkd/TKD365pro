-- ─── Public Registration Portal ─────────────────────────────────────────────
-- Tables: public_registrations, public_club_join_requests
-- Timestamp: 20260414190000

-- ─── Types ───────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.public_reg_role CASCADE;
CREATE TYPE public.public_reg_role AS ENUM ('athlete', 'coach');

DROP TYPE IF EXISTS public.public_reg_status CASCADE;
CREATE TYPE public.public_reg_status AS ENUM ('pending', 'approved', 'rejected', 'contacted');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.public_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role public.public_reg_role NOT NULL DEFAULT 'athlete'::public.public_reg_role,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  date_of_birth DATE,
  gender TEXT,
  belt_grade TEXT,
  club_id UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  club_name_manual TEXT,
  license_no TEXT,
  notes TEXT,
  registration_status public.public_reg_status DEFAULT 'pending'::public.public_reg_status,
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.public_club_join_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  role public.public_reg_role NOT NULL DEFAULT 'athlete'::public.public_reg_role,
  belt_grade TEXT,
  message TEXT,
  request_status public.public_reg_status DEFAULT 'pending'::public.public_reg_status,
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_public_registrations_email ON public.public_registrations(email);
CREATE INDEX IF NOT EXISTS idx_public_registrations_status ON public.public_registrations(registration_status);
CREATE INDEX IF NOT EXISTS idx_public_registrations_club_id ON public.public_registrations(club_id);
CREATE INDEX IF NOT EXISTS idx_public_registrations_user_id ON public.public_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_public_club_join_requests_club_id ON public.public_club_join_requests(club_id);
CREATE INDEX IF NOT EXISTS idx_public_club_join_requests_email ON public.public_club_join_requests(email);
CREATE INDEX IF NOT EXISTS idx_public_club_join_requests_status ON public.public_club_join_requests(request_status);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_public_reg_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_public_registrations_updated_at ON public.public_registrations;
CREATE TRIGGER trg_public_registrations_updated_at
  BEFORE UPDATE ON public.public_registrations
  FOR EACH ROW EXECUTE FUNCTION public.set_public_reg_updated_at();

DROP TRIGGER IF EXISTS trg_public_club_join_requests_updated_at ON public.public_club_join_requests;
CREATE TRIGGER trg_public_club_join_requests_updated_at
  BEFORE UPDATE ON public.public_club_join_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_public_reg_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.public_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_club_join_requests ENABLE ROW LEVEL SECURITY;

-- Public registrations: anyone can insert, authenticated users can read their own
DROP POLICY IF EXISTS "public_registrations_insert_anon" ON public.public_registrations;
CREATE POLICY "public_registrations_insert_anon"
  ON public.public_registrations FOR INSERT
  TO anon
  WITH CHECK (true);

DROP POLICY IF EXISTS "public_registrations_insert_auth" ON public.public_registrations;
CREATE POLICY "public_registrations_insert_auth"
  ON public.public_registrations FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "public_registrations_select_own" ON public.public_registrations;
CREATE POLICY "public_registrations_select_own"
  ON public.public_registrations FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "public_registrations_select_staff" ON public.public_registrations;
CREATE POLICY "public_registrations_select_staff"
  ON public.public_registrations FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue', 'club', 'coach')
    )
  );

DROP POLICY IF EXISTS "public_registrations_update_staff" ON public.public_registrations;
CREATE POLICY "public_registrations_update_staff"
  ON public.public_registrations FOR UPDATE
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

-- Club join requests: anyone can insert, club/federation staff can read
DROP POLICY IF EXISTS "public_club_join_requests_insert_anon" ON public.public_club_join_requests;
CREATE POLICY "public_club_join_requests_insert_anon"
  ON public.public_club_join_requests FOR INSERT
  TO anon
  WITH CHECK (true);

DROP POLICY IF EXISTS "public_club_join_requests_insert_auth" ON public.public_club_join_requests;
CREATE POLICY "public_club_join_requests_insert_auth"
  ON public.public_club_join_requests FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "public_club_join_requests_select_staff" ON public.public_club_join_requests;
CREATE POLICY "public_club_join_requests_select_staff"
  ON public.public_club_join_requests FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue', 'club', 'coach')
    )
  );

DROP POLICY IF EXISTS "public_club_join_requests_update_staff" ON public.public_club_join_requests;
CREATE POLICY "public_club_join_requests_update_staff"
  ON public.public_club_join_requests FOR UPDATE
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
