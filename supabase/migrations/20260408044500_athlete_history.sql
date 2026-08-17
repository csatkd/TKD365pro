-- ─── Athlete History Tables ────────────────────────────────────────────────────
-- Belt advancement history, exam dates, club transfers, performance milestones

-- 1. Belt Advancement History
CREATE TABLE IF NOT EXISTS public.athlete_belt_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id    UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  belt          TEXT NOT NULL,
  exam_date     DATE,
  certified_by  TEXT,
  notes         TEXT,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_belt_history_athlete ON public.athlete_belt_history(athlete_id);

ALTER TABLE public.athlete_belt_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "belt_history_read" ON public.athlete_belt_history;
CREATE POLICY "belt_history_read"
  ON public.athlete_belt_history FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "belt_history_write" ON public.athlete_belt_history;
CREATE POLICY "belt_history_write"
  ON public.athlete_belt_history FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- 2. Club Transfers
CREATE TABLE IF NOT EXISTS public.athlete_club_transfers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id    UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  from_club     TEXT,
  to_club       TEXT NOT NULL,
  transfer_date DATE NOT NULL,
  reason        TEXT,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_club_transfers_athlete ON public.athlete_club_transfers(athlete_id);

ALTER TABLE public.athlete_club_transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "club_transfers_read" ON public.athlete_club_transfers;
CREATE POLICY "club_transfers_read"
  ON public.athlete_club_transfers FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_transfers_write" ON public.athlete_club_transfers;
CREATE POLICY "club_transfers_write"
  ON public.athlete_club_transfers FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- 3. Performance Milestones
CREATE TABLE IF NOT EXISTS public.athlete_milestones (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id    UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  description   TEXT,
  milestone_date DATE NOT NULL,
  category      TEXT DEFAULT 'general',
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_milestones_athlete ON public.athlete_milestones(athlete_id);

ALTER TABLE public.athlete_milestones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "milestones_read" ON public.athlete_milestones;
CREATE POLICY "milestones_read"
  ON public.athlete_milestones FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "milestones_write" ON public.athlete_milestones;
CREATE POLICY "milestones_write"
  ON public.athlete_milestones FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- 4. Mock Data removed
-- Athlete history records are created through the application UI.
