-- Migration: Coach Management Module
-- Timestamp: 20260408110000

-- ─── 1. Types ─────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.session_status CASCADE;
CREATE TYPE public.session_status AS ENUM ('planifiée', 'en cours', 'terminée', 'annulée');

DROP TYPE IF EXISTS public.session_type CASCADE;
CREATE TYPE public.session_type AS ENUM ('Kyorugi', 'Poomsae', 'Casse', 'Physique', 'Tactique', 'Mixte');

DROP TYPE IF EXISTS public.performance_level CASCADE;
CREATE TYPE public.performance_level AS ENUM ('excellent', 'bien', 'moyen', 'insuffisant');

-- ─── 2. Tables ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.training_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  session_type public.session_type DEFAULT 'Mixte'::public.session_type,
  session_status public.session_status DEFAULT 'planifiée'::public.session_status,
  session_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  location TEXT DEFAULT '',
  club TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  max_participants INTEGER DEFAULT 20,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.session_attendances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.training_sessions(id) ON DELETE CASCADE,
  athlete_id UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  attended BOOLEAN DEFAULT false,
  performance public.performance_level DEFAULT 'moyen'::public.performance_level,
  coach_notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.coach_athlete_roster (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  athlete_id UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  is_active BOOLEAN DEFAULT true,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_training_sessions_coach_id ON public.training_sessions(coach_id);
CREATE INDEX IF NOT EXISTS idx_training_sessions_date ON public.training_sessions(session_date);
CREATE INDEX IF NOT EXISTS idx_session_attendances_session_id ON public.session_attendances(session_id);
CREATE INDEX IF NOT EXISTS idx_session_attendances_athlete_id ON public.session_attendances(athlete_id);
CREATE INDEX IF NOT EXISTS idx_coach_athlete_roster_coach_id ON public.coach_athlete_roster(coach_id);
CREATE INDEX IF NOT EXISTS idx_coach_athlete_roster_athlete_id ON public.coach_athlete_roster(athlete_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_coach_athlete_roster_unique
  ON public.coach_athlete_roster(coach_id, athlete_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_session_attendances_unique
  ON public.session_attendances(session_id, athlete_id);

-- ─── 4. Functions ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_coach_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
  SELECT 1 FROM auth.users au
  WHERE au.id = auth.uid()
  AND (
    au.raw_user_meta_data->>'role' IN ('coach', 'federation', 'maitre', 'club')
    OR au.raw_app_meta_data->>'role' IN ('coach', 'federation', 'maitre', 'club')
  )
)
$$;

-- ─── 5. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coach_athlete_roster ENABLE ROW LEVEL SECURITY;

-- ─── 6. RLS Policies ──────────────────────────────────────────────────────────

-- training_sessions
DROP POLICY IF EXISTS "coaches_manage_own_sessions" ON public.training_sessions;
CREATE POLICY "coaches_manage_own_sessions"
ON public.training_sessions
FOR ALL
TO authenticated
USING (coach_id = auth.uid() OR public.is_coach_or_admin())
WITH CHECK (coach_id = auth.uid());

DROP POLICY IF EXISTS "authenticated_view_sessions" ON public.training_sessions;
CREATE POLICY "authenticated_view_sessions"
ON public.training_sessions
FOR SELECT
TO authenticated
USING (true);

-- session_attendances
DROP POLICY IF EXISTS "coaches_manage_attendances" ON public.session_attendances;
CREATE POLICY "coaches_manage_attendances"
ON public.session_attendances
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.training_sessions ts
    WHERE ts.id = session_id AND ts.coach_id = auth.uid()
  )
  OR public.is_coach_or_admin()
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.training_sessions ts
    WHERE ts.id = session_id AND ts.coach_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "authenticated_view_attendances" ON public.session_attendances;
CREATE POLICY "authenticated_view_attendances"
ON public.session_attendances
FOR SELECT
TO authenticated
USING (true);

-- coach_athlete_roster
DROP POLICY IF EXISTS "coaches_manage_own_roster" ON public.coach_athlete_roster;
CREATE POLICY "coaches_manage_own_roster"
ON public.coach_athlete_roster
FOR ALL
TO authenticated
USING (coach_id = auth.uid() OR public.is_coach_or_admin())
WITH CHECK (coach_id = auth.uid());

DROP POLICY IF EXISTS "authenticated_view_roster" ON public.coach_athlete_roster;
CREATE POLICY "authenticated_view_roster"
ON public.coach_athlete_roster
FOR SELECT
TO authenticated
USING (true);

-- ─── 7. Triggers ──────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS on_training_sessions_updated ON public.training_sessions;
CREATE TRIGGER on_training_sessions_updated
  BEFORE UPDATE ON public.training_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS on_session_attendances_updated ON public.session_attendances;
CREATE TRIGGER on_session_attendances_updated
  BEFORE UPDATE ON public.session_attendances
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ─── 8. Mock Data removed ─────────────────────────────────────────────────────
-- Training sessions and attendance records are created through the application UI.
