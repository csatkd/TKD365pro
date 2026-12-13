-- Staff Tatami Assignment Dashboard
-- Adds athlete_tatami_assignments table for assigning athletes to tatamis/rings
-- with time slots, discipline, conflict detection, and printable schedule support

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.tatami_assignment_status CASCADE;
CREATE TYPE public.tatami_assignment_status AS ENUM (
  'planifié',
  'confirmé',
  'en_cours',
  'terminé',
  'annulé',
  'conflit'
);

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.athlete_tatami_assignments (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline            TEXT NOT NULL DEFAULT 'kyorugi'
                          CHECK (discipline = ANY (ARRAY['kyorugi','poomsae','casse'])),
  tatami_number         INTEGER NOT NULL CHECK (tatami_number >= 1),
  athlete_name          TEXT NOT NULL DEFAULT '',
  athlete_club          TEXT NOT NULL DEFAULT '',
  category_name         TEXT NOT NULL DEFAULT '',
  time_slot_start       TIMESTAMPTZ,
  time_slot_end         TIMESTAMPTZ,
  slot_order            INTEGER NOT NULL DEFAULT 1,
  assignment_status     public.tatami_assignment_status DEFAULT 'planifié'::public.tatami_assignment_status,
  conflict_detected     BOOLEAN NOT NULL DEFAULT false,
  conflict_reason       TEXT,
  notes                 TEXT,
  assigned_by           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_competition
  ON public.athlete_tatami_assignments(competition_id);

CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_discipline
  ON public.athlete_tatami_assignments(discipline);

CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_tatami
  ON public.athlete_tatami_assignments(tatami_number);

CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_time
  ON public.athlete_tatami_assignments(time_slot_start);

CREATE INDEX IF NOT EXISTS idx_athlete_tatami_assignments_conflict
  ON public.athlete_tatami_assignments(conflict_detected) WHERE conflict_detected = true;

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_athlete_tatami_assignments_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_athlete_tatami_assignments_updated_at ON public.athlete_tatami_assignments;
CREATE TRIGGER trg_athlete_tatami_assignments_updated_at
  BEFORE UPDATE ON public.athlete_tatami_assignments
  FOR EACH ROW EXECUTE FUNCTION public.update_athlete_tatami_assignments_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.athlete_tatami_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_athlete_tatami_assignments" ON public.athlete_tatami_assignments;
CREATE POLICY "staff_manage_athlete_tatami_assignments"
  ON public.athlete_tatami_assignments
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_competition_id UUID;
  v_user_id        UUID;
  v_base_time      TIMESTAMPTZ;
BEGIN
  -- Get an existing competition
  SELECT id INTO v_competition_id FROM public.competitions LIMIT 1;
  -- Get an existing user
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;

  IF v_competition_id IS NOT NULL THEN
    v_base_time := date_trunc('day', now()) + interval '8 hours';

    -- Kyorugi assignments
    INSERT INTO public.athlete_tatami_assignments
      (competition_id, discipline, tatami_number, athlete_name, athlete_club, category_name,
       time_slot_start, time_slot_end, slot_order, assignment_status, conflict_detected, assigned_by)
    VALUES
      (v_competition_id, 'kyorugi', 1, 'Ali Benali', 'Club Tunis TKD', '-58kg Cadet Homme',
       v_base_time, v_base_time + interval '15 minutes', 1, 'confirmé', false, v_user_id),
      (v_competition_id, 'kyorugi', 1, 'Sami Trabelsi', 'Club Sfax TKD', '-58kg Cadet Homme',
       v_base_time + interval '20 minutes', v_base_time + interval '35 minutes', 2, 'planifié', false, v_user_id),
      (v_competition_id, 'kyorugi', 2, 'Youssef Mrad', 'Club Sousse TKD', '-68kg Junior Homme',
       v_base_time, v_base_time + interval '15 minutes', 1, 'planifié', false, v_user_id),
      (v_competition_id, 'kyorugi', 2, 'Amine Gharbi', 'Club Tunis TKD', '-68kg Junior Homme',
       v_base_time + interval '15 minutes', v_base_time + interval '30 minutes', 2, 'conflit', true, v_user_id),
      -- Poomsae assignments
      (v_competition_id, 'poomsae', 3, 'Fatma Ben Salah', 'Club Bizerte TKD', 'Poomsae Senior Femme',
       v_base_time + interval '1 hour', v_base_time + interval '1 hour 20 minutes', 1, 'planifié', false, v_user_id),
      (v_competition_id, 'poomsae', 3, 'Nour Hamdi', 'Club Nabeul TKD', 'Poomsae Senior Femme',
       v_base_time + interval '1 hour 25 minutes', v_base_time + interval '1 hour 45 minutes', 2, 'planifié', false, v_user_id),
      -- Cassé assignments
      (v_competition_id, 'casse', 4, 'Karim Jebali', 'Club Ariana TKD', 'Cassé Adulte Homme',
       v_base_time + interval '2 hours', v_base_time + interval '2 hours 20 minutes', 1, 'planifié', false, v_user_id),
      (v_competition_id, 'casse', 4, 'Rami Oueslati', 'Club Manouba TKD', 'Cassé Adulte Homme',
       v_base_time + interval '2 hours 25 minutes', v_base_time + interval '2 hours 45 minutes', 2, 'planifié', false, v_user_id)
    ON CONFLICT (id) DO NOTHING;
  ELSE
    RAISE NOTICE 'No competition found. Skipping mock data for athlete_tatami_assignments.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
