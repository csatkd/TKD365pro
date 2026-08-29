-- Coach Live Judging Dashboard: Role assignments for live match judging & scoring
-- Timestamp: 20260829200000

-- ─── Table: coach_judge_role_assignments ─────────────────────────────────────
-- Stores role assignments made by coaches for their athletes in competitions
-- (juge_central, juge_lateral, arbitre, scoreur, chronometreur, superviseur)

CREATE TABLE IF NOT EXISTS public.coach_judge_role_assignments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id        UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  athlete_id      UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  competition_id  UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,
  tatami          TEXT,
  status          TEXT NOT NULL DEFAULT 'active',
  notes           TEXT,
  assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_coach_judge_roles_coach_id
  ON public.coach_judge_role_assignments(coach_id);

CREATE INDEX IF NOT EXISTS idx_coach_judge_roles_athlete_id
  ON public.coach_judge_role_assignments(athlete_id);

CREATE INDEX IF NOT EXISTS idx_coach_judge_roles_competition_id
  ON public.coach_judge_role_assignments(competition_id);

CREATE INDEX IF NOT EXISTS idx_coach_judge_roles_status
  ON public.coach_judge_role_assignments(status);

-- ─── Enable RLS ───────────────────────────────────────────────────────────────

ALTER TABLE public.coach_judge_role_assignments ENABLE ROW LEVEL SECURITY;

-- ─── RLS Policies ─────────────────────────────────────────────────────────────

-- Coaches can manage their own role assignments
DROP POLICY IF EXISTS "coaches_manage_own_role_assignments" ON public.coach_judge_role_assignments;
CREATE POLICY "coaches_manage_own_role_assignments"
  ON public.coach_judge_role_assignments
  FOR ALL
  TO authenticated
  USING (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());

-- Federation staff and admins can read all role assignments
DROP POLICY IF EXISTS "staff_read_all_role_assignments" ON public.coach_judge_role_assignments;
CREATE POLICY "staff_read_all_role_assignments"
  ON public.coach_judge_role_assignments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'maitre', 'admin')
    )
  );

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_coach_judge_role_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_coach_judge_role_updated_at ON public.coach_judge_role_assignments;
CREATE TRIGGER trg_coach_judge_role_updated_at
  BEFORE UPDATE ON public.coach_judge_role_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_coach_judge_role_updated_at();
