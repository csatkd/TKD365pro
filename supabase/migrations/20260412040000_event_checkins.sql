-- ─── Event Check-ins Migration ────────────────────────────────────────────────
-- Table: event_checkins
-- Purpose: Log athlete on-site presence via QR scan or manual entry
-- Timestamp: 20260412040000

-- 1. Create event_checkins table
CREATE TABLE IF NOT EXISTS public.event_checkins (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id        UUID REFERENCES public.tkd_events(id) ON DELETE CASCADE,
  athlete_id      UUID REFERENCES public.athletes(id) ON DELETE CASCADE,
  license_no      TEXT NOT NULL,
  athlete_name    TEXT NOT NULL,
  club            TEXT,
  belt            TEXT,
  checkin_method  TEXT NOT NULL DEFAULT 'qr',   -- 'qr' | 'manual'
  checkin_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checkout_at     TIMESTAMPTZ,
  session_label   TEXT,                          -- e.g. 'Pesée', 'Compétition', 'Formation'
  notes           TEXT,
  verified_by     UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_event_checkins_event_id    ON public.event_checkins(event_id);
CREATE INDEX IF NOT EXISTS idx_event_checkins_athlete_id  ON public.event_checkins(athlete_id);
CREATE INDEX IF NOT EXISTS idx_event_checkins_license_no  ON public.event_checkins(license_no);
CREATE INDEX IF NOT EXISTS idx_event_checkins_checkin_at  ON public.event_checkins(checkin_at);

-- 3. Enable RLS
ALTER TABLE public.event_checkins ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
DROP POLICY IF EXISTS "authenticated_read_event_checkins" ON public.event_checkins;
CREATE POLICY "authenticated_read_event_checkins"
  ON public.event_checkins
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "authenticated_insert_event_checkins" ON public.event_checkins;
CREATE POLICY "authenticated_insert_event_checkins"
  ON public.event_checkins
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_update_event_checkins" ON public.event_checkins;
CREATE POLICY "authenticated_update_event_checkins"
  ON public.event_checkins
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_delete_event_checkins" ON public.event_checkins;
CREATE POLICY "authenticated_delete_event_checkins"
  ON public.event_checkins
  FOR DELETE
  TO authenticated
  USING (true);
