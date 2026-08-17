-- ─────────────────────────────────────────────────────────────────────────────
-- Federation Staff Scheduler — Tatami/Competition/Discipline Assignments
-- Migration: 20260728130000
-- ─────────────────────────────────────────────────────────────────────────────

-- ── scheduler_assignments ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.scheduler_assignments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  arbiter_id        uuid NOT NULL REFERENCES public.arbiters(id) ON DELETE CASCADE,
  tatami_number     integer NOT NULL CHECK (tatami_number >= 1),
  discipline        text NOT NULL DEFAULT 'kyorugi'
                    CHECK (discipline IN ('kyorugi','poomsae','casse','mixte')),
  role              text NOT NULL DEFAULT 'Arbitre Central',
  time_start        timestamptz,
  time_end          timestamptz,
  status            text NOT NULL DEFAULT 'en_attente'
                    CHECK (status IN ('en_attente','confirmé','refusé','terminé')),
  notes             text,
  conflict_detected boolean NOT NULL DEFAULT false,
  conflict_reason   text,
  assigned_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scheduler_assignments_time_check CHECK (time_end IS NULL OR time_start IS NULL OR time_end > time_start)
);

ALTER TABLE public.scheduler_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scheduler_assignments_select" ON public.scheduler_assignments;
DROP POLICY IF EXISTS "scheduler_assignments_insert" ON public.scheduler_assignments;
DROP POLICY IF EXISTS "scheduler_assignments_update" ON public.scheduler_assignments;
DROP POLICY IF EXISTS "scheduler_assignments_delete" ON public.scheduler_assignments;

CREATE POLICY "scheduler_assignments_select"
  ON public.scheduler_assignments FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "scheduler_assignments_insert"
  ON public.scheduler_assignments FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

CREATE POLICY "scheduler_assignments_update"
  ON public.scheduler_assignments FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

CREATE POLICY "scheduler_assignments_delete"
  ON public.scheduler_assignments FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_sched_competition ON public.scheduler_assignments(competition_id);
CREATE INDEX IF NOT EXISTS idx_sched_arbiter     ON public.scheduler_assignments(arbiter_id);
CREATE INDEX IF NOT EXISTS idx_sched_tatami      ON public.scheduler_assignments(competition_id, tatami_number);
CREATE INDEX IF NOT EXISTS idx_sched_discipline  ON public.scheduler_assignments(discipline);
CREATE INDEX IF NOT EXISTS idx_sched_status      ON public.scheduler_assignments(status);
CREATE INDEX IF NOT EXISTS idx_sched_conflict    ON public.scheduler_assignments(conflict_detected) WHERE conflict_detected = true;

-- ── updated_at trigger ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_scheduler_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_scheduler_updated_at ON public.scheduler_assignments;
CREATE TRIGGER trg_scheduler_updated_at
  BEFORE UPDATE ON public.scheduler_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_scheduler_updated_at();
