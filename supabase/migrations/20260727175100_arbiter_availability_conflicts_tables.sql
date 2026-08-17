-- ─────────────────────────────────────────────────────────────────────────────
-- Arbiter availability slots (linked to tatamis) and conflict of interest tables
-- Migration: 20260727175100
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. arbiter_availability_slots ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.arbiter_availability_slots (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  arbiter_id     uuid NOT NULL REFERENCES public.arbiters(id) ON DELETE CASCADE,
  competition_id uuid REFERENCES public.competitions(id) ON DELETE SET NULL,
  tatami_number  integer,
  date_start     timestamptz NOT NULL,
  date_end       timestamptz NOT NULL,
  status         text NOT NULL DEFAULT 'disponible' CHECK (status IN ('disponible','indisponible','sous_reserve')),
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT arbiter_availability_slots_dates_check CHECK (date_end > date_start)
);

ALTER TABLE public.arbiter_availability_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbiter_avail_select" ON public.arbiter_availability_slots;
DROP POLICY IF EXISTS "arbiter_avail_insert" ON public.arbiter_availability_slots;
DROP POLICY IF EXISTS "arbiter_avail_update" ON public.arbiter_availability_slots;
DROP POLICY IF EXISTS "arbiter_avail_delete" ON public.arbiter_availability_slots;

CREATE POLICY "arbiter_avail_select"
  ON public.arbiter_availability_slots FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "arbiter_avail_insert"
  ON public.arbiter_availability_slots FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue'))
  );

CREATE POLICY "arbiter_avail_update"
  ON public.arbiter_availability_slots FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue')));

CREATE POLICY "arbiter_avail_delete"
  ON public.arbiter_availability_slots FOR DELETE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue')));

CREATE INDEX IF NOT EXISTS idx_arbiter_avail_arbiter ON public.arbiter_availability_slots(arbiter_id);
CREATE INDEX IF NOT EXISTS idx_arbiter_avail_competition ON public.arbiter_availability_slots(competition_id);
CREATE INDEX IF NOT EXISTS idx_arbiter_avail_tatami ON public.arbiter_availability_slots(tatami_number);
CREATE INDEX IF NOT EXISTS idx_arbiter_avail_dates ON public.arbiter_availability_slots(date_start, date_end);

-- ── 2. arbiter_conflicts ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.arbiter_conflicts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  arbiter_id        uuid NOT NULL REFERENCES public.arbiters(id) ON DELETE CASCADE,
  athlete_name      text NOT NULL,
  athlete_club      text,
  athlete_ligue     text,
  conflict_type     text NOT NULL DEFAULT 'club' CHECK (conflict_type IN ('club','ligue','family','personal','other')),
  competition_id    uuid REFERENCES public.competitions(id) ON DELETE SET NULL,
  is_active         boolean NOT NULL DEFAULT true,
  resolution_notes  text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.arbiter_conflicts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbiter_conflicts_select" ON public.arbiter_conflicts;
DROP POLICY IF EXISTS "arbiter_conflicts_insert" ON public.arbiter_conflicts;
DROP POLICY IF EXISTS "arbiter_conflicts_update" ON public.arbiter_conflicts;
DROP POLICY IF EXISTS "arbiter_conflicts_delete" ON public.arbiter_conflicts;

CREATE POLICY "arbiter_conflicts_select"
  ON public.arbiter_conflicts FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "arbiter_conflicts_insert"
  ON public.arbiter_conflicts FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue'))
  );

CREATE POLICY "arbiter_conflicts_update"
  ON public.arbiter_conflicts FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue')));

CREATE POLICY "arbiter_conflicts_delete"
  ON public.arbiter_conflicts FOR DELETE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.role IN ('federation','ligue')));

CREATE INDEX IF NOT EXISTS idx_arbiter_conflicts_arbiter ON public.arbiter_conflicts(arbiter_id);
CREATE INDEX IF NOT EXISTS idx_arbiter_conflicts_active ON public.arbiter_conflicts(is_active);
CREATE INDEX IF NOT EXISTS idx_arbiter_conflicts_competition ON public.arbiter_conflicts(competition_id);
