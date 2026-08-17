-- ─── TKD Events Migration ────────────────────────────────────────────────────
-- Dedicated events table for Kyorugi / Poomsae / Casse events
-- Separate from competitions — focused on event management with scheduling,
-- participant limits, and file attachments via event_files table.

-- ─── Types ───────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.tkd_event_type CASCADE;
CREATE TYPE public.tkd_event_type AS ENUM ('Kyorugi', 'Poomsae', 'Casse');

DROP TYPE IF EXISTS public.tkd_event_status CASCADE;
CREATE TYPE public.tkd_event_status AS ENUM ('brouillon', 'publié', 'en cours', 'terminé', 'annulé');

DROP TYPE IF EXISTS public.tkd_event_level CASCADE;
CREATE TYPE public.tkd_event_level AS ENUM ('Local', 'Régional', 'National', 'International');

-- ─── Table ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.tkd_events (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                 TEXT NOT NULL,
  event_type            public.tkd_event_type NOT NULL DEFAULT 'Kyorugi',
  event_status          public.tkd_event_status NOT NULL DEFAULT 'brouillon',
  event_level           public.tkd_event_level NOT NULL DEFAULT 'Régional',
  description           TEXT,
  date_start            DATE NOT NULL,
  date_end              DATE,
  time_start            TIME,
  time_end              TIME,
  registration_deadline DATE,
  venue                 TEXT,
  city                  TEXT,
  address               TEXT,
  organizer             TEXT,
  organizer_level       TEXT DEFAULT 'Fédération',
  participant_limit     INTEGER DEFAULT 0,
  participants_count    INTEGER DEFAULT 0,
  categories            TEXT[] DEFAULT ARRAY[]::TEXT[],
  contact_email         TEXT,
  contact_phone         TEXT,
  notes                 TEXT,
  created_by            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_tkd_events_event_type   ON public.tkd_events(event_type);
CREATE INDEX IF NOT EXISTS idx_tkd_events_event_status ON public.tkd_events(event_status);
CREATE INDEX IF NOT EXISTS idx_tkd_events_date_start   ON public.tkd_events(date_start);
CREATE INDEX IF NOT EXISTS idx_tkd_events_created_by   ON public.tkd_events(created_by);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_tkd_events_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tkd_events_updated_at ON public.tkd_events;
CREATE TRIGGER trg_tkd_events_updated_at
  BEFORE UPDATE ON public.tkd_events
  FOR EACH ROW EXECUTE FUNCTION public.set_tkd_events_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.tkd_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tkd_events_select_all" ON public.tkd_events;
CREATE POLICY "tkd_events_select_all"
  ON public.tkd_events FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "tkd_events_insert_auth" ON public.tkd_events;
CREATE POLICY "tkd_events_insert_auth"
  ON public.tkd_events FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "tkd_events_update_auth" ON public.tkd_events;
CREATE POLICY "tkd_events_update_auth"
  ON public.tkd_events FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "tkd_events_delete_auth" ON public.tkd_events;
CREATE POLICY "tkd_events_delete_auth"
  ON public.tkd_events FOR DELETE
  TO authenticated
  USING (true);

-- ─── Mock Data removed ────────────────────────────────────────────────────────
-- Events are created through the application UI.
