-- Medical Incidents on Tatami — Staff Reporting Screen
-- Handles injury, disqualification, abandonment with bracket auto-advance and medical team notification

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.medical_incident_type CASCADE;
CREATE TYPE public.medical_incident_type AS ENUM (
  'injury',
  'disqualification',
  'abandonment'
);

DROP TYPE IF EXISTS public.medical_incident_status CASCADE;
CREATE TYPE public.medical_incident_status AS ENUM (
  'reported',
  'medical_notified',
  'bracket_advanced',
  'resolved'
);

-- ─── Table ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.medical_incidents (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  tatami_number         INTEGER NOT NULL,
  match_id              TEXT,
  incident_type         public.medical_incident_type NOT NULL,
  incident_status       public.medical_incident_status DEFAULT 'reported'::public.medical_incident_status,
  affected_athlete_name TEXT NOT NULL,
  affected_athlete_id   UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  opponent_athlete_name TEXT,
  opponent_athlete_id   UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  category_name         TEXT,
  round_name            TEXT,
  discipline            TEXT DEFAULT 'kyorugi',
  description           TEXT NOT NULL,
  medical_notes         TEXT,
  reported_by           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reported_by_name      TEXT,
  medical_team_notified BOOLEAN DEFAULT FALSE,
  notification_sent_at  TIMESTAMPTZ,
  bracket_advanced      BOOLEAN DEFAULT FALSE,
  bracket_advanced_at   TIMESTAMPTZ,
  winner_athlete_name   TEXT,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_medical_incidents_competition_id ON public.medical_incidents(competition_id);
CREATE INDEX IF NOT EXISTS idx_medical_incidents_created_at ON public.medical_incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_medical_incidents_status ON public.medical_incidents(incident_status);
CREATE INDEX IF NOT EXISTS idx_medical_incidents_tatami ON public.medical_incidents(tatami_number);

-- ─── Updated At Trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_medical_incidents_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_medical_incidents_updated_at ON public.medical_incidents;
CREATE TRIGGER trg_medical_incidents_updated_at
  BEFORE UPDATE ON public.medical_incidents
  FOR EACH ROW
  EXECUTE FUNCTION public.update_medical_incidents_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.medical_incidents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_medical_incidents" ON public.medical_incidents;
CREATE POLICY "staff_manage_medical_incidents"
  ON public.medical_incidents
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
