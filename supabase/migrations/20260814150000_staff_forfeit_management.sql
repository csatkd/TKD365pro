-- ─── Staff Forfeit Management ─────────────────────────────────────────────────
-- Tracks athlete no-shows at weigh-in or check-in, auto-advances opponent in bracket,
-- and recalculates bracket with forfeit status tracking.

-- ─── ENUM Types ───────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.forfeit_reason CASCADE;
CREATE TYPE public.forfeit_reason AS ENUM (
  'absent_weigh_in',
  'absent_check_in',
  'medical_withdrawal',
  'disqualified_weight',
  'late_arrival',
  'voluntary_withdrawal',
  'coach_withdrawal',
  'other'
);

DROP TYPE IF EXISTS public.forfeit_status CASCADE;
CREATE TYPE public.forfeit_status AS ENUM (
  'pending',
  'confirmed',
  'bracket_updated',
  'opponent_notified',
  'resolved'
);

DROP TYPE IF EXISTS public.forfeit_discipline CASCADE;
CREATE TYPE public.forfeit_discipline AS ENUM (
  'kyorugi',
  'poomsae',
  'casse'
);

-- ─── Forfeit Records Table ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.athlete_forfeits (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id          UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline              public.forfeit_discipline NOT NULL DEFAULT 'kyorugi',
  forfeit_reason          public.forfeit_reason NOT NULL DEFAULT 'absent_weigh_in',
  forfeit_status          public.forfeit_status NOT NULL DEFAULT 'pending',

  -- Athlete who forfeited
  athlete_name            TEXT NOT NULL,
  athlete_license_no      TEXT,
  athlete_club            TEXT,
  athlete_category        TEXT,
  athlete_weight_category TEXT,

  -- Opponent who advances
  opponent_name           TEXT,
  opponent_license_no     TEXT,
  opponent_club           TEXT,

  -- Match context
  match_id                UUID REFERENCES public.bracket_matches(id) ON DELETE SET NULL,
  round_name              TEXT,
  tatami_number           INTEGER,

  -- Bracket advancement
  bracket_advanced        BOOLEAN NOT NULL DEFAULT FALSE,
  bracket_advanced_at     TIMESTAMPTZ,
  bracket_match_updated   BOOLEAN NOT NULL DEFAULT FALSE,

  -- Notifications
  coach_notified          BOOLEAN NOT NULL DEFAULT FALSE,
  coach_notified_at       TIMESTAMPTZ,
  opponent_notified       BOOLEAN NOT NULL DEFAULT FALSE,
  opponent_notified_at    TIMESTAMPTZ,

  -- Staff recording
  recorded_by_name        TEXT,
  recorded_by_id          UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  notes                   TEXT,
  deadline_time           TIMESTAMPTZ,

  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_athlete_forfeits_competition_id ON public.athlete_forfeits(competition_id);
CREATE INDEX IF NOT EXISTS idx_athlete_forfeits_status ON public.athlete_forfeits(forfeit_status);
CREATE INDEX IF NOT EXISTS idx_athlete_forfeits_discipline ON public.athlete_forfeits(discipline);
CREATE INDEX IF NOT EXISTS idx_athlete_forfeits_created_at ON public.athlete_forfeits(created_at DESC);

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.athlete_forfeits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_athlete_forfeits" ON public.athlete_forfeits;
CREATE POLICY "staff_manage_athlete_forfeits"
ON public.athlete_forfeits
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);
