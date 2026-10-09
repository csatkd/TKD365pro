-- ─────────────────────────────────────────────────────────────────────────────
-- Referee & Judge Assignment Availability Tracking
-- Migration: 20261006150000
-- Adds availability tracking for referee_assignments and judge_assignments,
-- enables realtime, and seeds sample data.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Add availability columns to referee_assignments ───────────────────────
ALTER TABLE public.referee_assignments
  ADD COLUMN IF NOT EXISTS availability_status text NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available','unavailable','tentative')),
  ADD COLUMN IF NOT EXISTS tatami_number integer,
  ADD COLUMN IF NOT EXISTS discipline text DEFAULT 'kyorugi'
    CHECK (discipline IN ('kyorugi','poomsae','casse'));

-- ── 2. Add availability columns to judge_assignments ────────────────────────
ALTER TABLE public.judge_assignments
  ADD COLUMN IF NOT EXISTS availability_status text NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available','unavailable','tentative'));

-- ── 3. Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_referee_assignments_availability
  ON public.referee_assignments(availability_status);
CREATE INDEX IF NOT EXISTS idx_referee_assignments_discipline
  ON public.referee_assignments(discipline);
CREATE INDEX IF NOT EXISTS idx_judge_assignments_availability
  ON public.judge_assignments(availability_status);

-- ── 4. RLS for referee_assignments ──────────────────────────────────────────
ALTER TABLE public.referee_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referee_assignments_select" ON public.referee_assignments;
DROP POLICY IF EXISTS "referee_assignments_insert" ON public.referee_assignments;
DROP POLICY IF EXISTS "referee_assignments_update" ON public.referee_assignments;
DROP POLICY IF EXISTS "referee_assignments_delete" ON public.referee_assignments;

CREATE POLICY "referee_assignments_select"
  ON public.referee_assignments FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "referee_assignments_insert"
  ON public.referee_assignments FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "referee_assignments_update"
  ON public.referee_assignments FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "referee_assignments_delete"
  ON public.referee_assignments FOR DELETE
  TO authenticated
  USING (true);

-- ── 5. RLS for judge_assignments ─────────────────────────────────────────────
ALTER TABLE public.judge_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "judge_assignments_select" ON public.judge_assignments;
DROP POLICY IF EXISTS "judge_assignments_insert" ON public.judge_assignments;
DROP POLICY IF EXISTS "judge_assignments_update" ON public.judge_assignments;
DROP POLICY IF EXISTS "judge_assignments_delete" ON public.judge_assignments;

CREATE POLICY "judge_assignments_select"
  ON public.judge_assignments FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "judge_assignments_insert"
  ON public.judge_assignments FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "judge_assignments_update"
  ON public.judge_assignments FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "judge_assignments_delete"
  ON public.judge_assignments FOR DELETE
  TO authenticated
  USING (true);

-- ── 6. Realtime publication guards ──────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'referee_assignments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.referee_assignments;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'judge_assignments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.judge_assignments;
  END IF;
END $$;

-- ── 7. Sample data ───────────────────────────────────────────────────────────
DO $$
DECLARE
  v_comp_id uuid;
  v_user_id uuid;
BEGIN
  SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;

  IF v_comp_id IS NOT NULL AND v_user_id IS NOT NULL THEN
    INSERT INTO public.referee_assignments
      (id, referee_id, competition_id, referee_role, assignment_status,
       availability_status, tatami_number, discipline, location, notes, assigned_by)
    VALUES
      (gen_random_uuid(), v_user_id, v_comp_id, 'arbitre_central', 'confirmed',
       'available', 1, 'kyorugi', 'Tatami 1', 'Arbitre principal kyorugi', v_user_id),
      (gen_random_uuid(), v_user_id, v_comp_id, 'arbitre_lateral', 'pending',
       'tentative', 2, 'poomsae', 'Tatami 2', 'Arbitre latéral poomsae', v_user_id),
      (gen_random_uuid(), v_user_id, v_comp_id, 'juge_poomsae', 'confirmed',
       'available', 3, 'casse', 'Tatami 3', 'Juge cassé', v_user_id)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.judge_assignments
      (id, competition_id, judge_id, judge_name, judge_role, tatami_number,
       session_label, assignment_status, availability_status, notes, assigned_by)
    VALUES
      (gen_random_uuid(), v_comp_id, v_user_id, 'Juge Central 1', 'juge_central', 1,
       'Session A', 'confirmed', 'available', 'Juge central kyorugi', v_user_id),
      (gen_random_uuid(), v_comp_id, v_user_id, 'Juge Latéral 1', 'juge_lateral_1', 1,
       'Session A', 'assigned', 'available', 'Juge latéral 1', v_user_id),
      (gen_random_uuid(), v_comp_id, v_user_id, 'Juge Poomsae 1', 'juge_poomsae', 2,
       'Session B', 'assigned', 'tentative', 'Juge poomsae', v_user_id)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion skipped: %', SQLERRM;
END $$;
