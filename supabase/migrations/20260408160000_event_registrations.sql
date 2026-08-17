-- ─── Event Registrations Migration ───────────────────────────────────────────
-- Public-facing event discovery and registration requests

-- 1. Types
DROP TYPE IF EXISTS public.registration_status CASCADE;
CREATE TYPE public.registration_status AS ENUM ('pending', 'approved', 'rejected', 'waitlisted');

DROP TYPE IF EXISTS public.registrant_type CASCADE;
CREATE TYPE public.registrant_type AS ENUM ('athlete', 'club', 'team');

-- 2. Core Table
CREATE TABLE IF NOT EXISTS public.event_registrations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id            UUID NOT NULL REFERENCES public.tkd_events(id) ON DELETE CASCADE,
  registrant_type     public.registrant_type NOT NULL DEFAULT 'athlete',
  -- Registrant info (public submission — may or may not be linked to a user)
  user_id             UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  full_name           TEXT NOT NULL,
  email               TEXT NOT NULL,
  phone               TEXT,
  club_name           TEXT,
  license_number      TEXT,
  belt_grade          TEXT,
  weight_category     TEXT,
  age_category        TEXT,
  gender              TEXT,
  -- Club-specific fields
  club_representative TEXT,
  num_athletes        INTEGER DEFAULT 1,
  athlete_names       TEXT[],
  -- Registration metadata
  registration_status public.registration_status NOT NULL DEFAULT 'pending',
  notes               TEXT,
  submitted_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  reviewed_at         TIMESTAMPTZ,
  reviewed_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_id ON public.event_registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_event_registrations_user_id ON public.event_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_event_registrations_email ON public.event_registrations(email);
CREATE INDEX IF NOT EXISTS idx_event_registrations_status ON public.event_registrations(registration_status);

-- 4. Updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_event_registration_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- 5. Enable RLS
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies
-- Public can INSERT (submit registration requests without being logged in)
DROP POLICY IF EXISTS "public_can_submit_registrations" ON public.event_registrations;
CREATE POLICY "public_can_submit_registrations"
ON public.event_registrations
FOR INSERT
TO public
WITH CHECK (true);

-- Authenticated users can view their own registrations
DROP POLICY IF EXISTS "users_view_own_registrations" ON public.event_registrations;
CREATE POLICY "users_view_own_registrations"
ON public.event_registrations
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- Federation/ligue/club admins can view all registrations for their events
DROP POLICY IF EXISTS "admins_view_all_registrations" ON public.event_registrations;
CREATE POLICY "admins_view_all_registrations"
ON public.event_registrations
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

-- 7. Trigger
DROP TRIGGER IF EXISTS trg_event_registrations_updated_at ON public.event_registrations;
CREATE TRIGGER trg_event_registrations_updated_at
BEFORE UPDATE ON public.event_registrations
FOR EACH ROW EXECUTE FUNCTION public.set_event_registration_updated_at();

-- 8. Mock Data removed
-- Event registrations are created through the application UI.
