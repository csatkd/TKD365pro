-- ─── Belt Exam Scheduling Module ─────────────────────────────────────────────
-- Tables: belt_exam_sessions, belt_exam_candidates
-- Timestamp: 20260607180000

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.exam_session_status CASCADE;
CREATE TYPE public.exam_session_status AS ENUM ('planifié', 'en_cours', 'terminé', 'annulé');

DROP TYPE IF EXISTS public.exam_candidate_status CASCADE;
CREATE TYPE public.exam_candidate_status AS ENUM ('invité', 'confirmé', 'absent', 'reçu', 'ajourné');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.belt_exam_sessions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title             TEXT NOT NULL,
  exam_date         DATE NOT NULL,
  exam_time         TIME,
  location          TEXT,
  target_belt_id    TEXT NOT NULL,
  belt_category     TEXT NOT NULL DEFAULT 'couleur',
  age_category      TEXT NOT NULL DEFAULT 'tous',
  min_age           INTEGER,
  max_age           INTEGER,
  max_candidates    INTEGER DEFAULT 30,
  status            public.exam_session_status DEFAULT 'planifié',
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.belt_exam_candidates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id        UUID NOT NULL REFERENCES public.belt_exam_sessions(id) ON DELETE CASCADE,
  athlete_id        UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  full_name         TEXT NOT NULL,
  email             TEXT,
  license_no        TEXT,
  club_name         TEXT,
  current_belt      TEXT,
  age               INTEGER,
  invitation_sent   BOOLEAN DEFAULT false,
  invitation_sent_at TIMESTAMPTZ,
  candidate_status  public.exam_candidate_status DEFAULT 'invité',
  result_notes      TEXT,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_belt_exam_sessions_date ON public.belt_exam_sessions(exam_date);
CREATE INDEX IF NOT EXISTS idx_belt_exam_sessions_status ON public.belt_exam_sessions(status);
CREATE INDEX IF NOT EXISTS idx_belt_exam_sessions_belt ON public.belt_exam_sessions(target_belt_id);
CREATE INDEX IF NOT EXISTS idx_belt_exam_candidates_session ON public.belt_exam_candidates(session_id);
CREATE INDEX IF NOT EXISTS idx_belt_exam_candidates_athlete ON public.belt_exam_candidates(athlete_id);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_belt_exam_session_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_belt_exam_sessions_updated_at ON public.belt_exam_sessions;
CREATE TRIGGER trg_belt_exam_sessions_updated_at
  BEFORE UPDATE ON public.belt_exam_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_belt_exam_session_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.belt_exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.belt_exam_candidates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "belt_exam_sessions_all_authenticated" ON public.belt_exam_sessions;
CREATE POLICY "belt_exam_sessions_all_authenticated"
  ON public.belt_exam_sessions FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "belt_exam_candidates_all_authenticated" ON public.belt_exam_candidates;
CREATE POLICY "belt_exam_candidates_all_authenticated"
  ON public.belt_exam_candidates FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ─── Sample Data ──────────────────────────────────────────────────────────────

DO $$
DECLARE
  session1_id UUID := gen_random_uuid();
  session2_id UUID := gen_random_uuid();
  session3_id UUID := gen_random_uuid();
  planner_id  UUID;
BEGIN
  SELECT id INTO planner_id FROM public.user_profiles LIMIT 1;

  INSERT INTO public.belt_exam_sessions (id, title, exam_date, exam_time, location, target_belt_id, belt_category, age_category, min_age, max_age, max_candidates, status, notes, created_by)
  VALUES
    (session1_id, 'Examen Ceinture Verte — Benjamins', CURRENT_DATE + 14, '09:00', 'Salle Omnisports Tunis', 'verte', 'couleur', 'benjamins', 10, 13, 25, 'planifié', 'Examen régional ceintures couleur catégorie benjamins', planner_id),
    (session2_id, 'Examen 1er Dan — Cadets & Juniors', CURRENT_DATE + 21, '10:00', 'Dojo Fédéral Ariana', '1dan', 'noire', 'cadets_juniors', 14, 20, 20, 'planifié', 'Passage ceinture noire 1er Dan pour cadets et juniors', planner_id),
    (session3_id, 'Examen Ceinture Bleue — Toutes catégories', CURRENT_DATE + 7, '14:00', 'Club Sfax Taekwondo', 'bleue', 'couleur', 'tous', NULL, NULL, 30, 'planifié', NULL, planner_id)
  ON CONFLICT (id) DO NOTHING;

  -- Sample candidates for session 1
  INSERT INTO public.belt_exam_candidates (session_id, full_name, email, license_no, club_name, current_belt, age, invitation_sent, candidate_status)
  VALUES
    (session1_id, 'Ahmed Ben Salah', 'ahmed.bensalah@email.com', 'TKD-2024-001', 'Club Tunis TKD', 'jaune', 11, true, 'confirmé'),
    (session1_id, 'Sarra Trabelsi', 'sarra.trabelsi@email.com', 'TKD-2024-002', 'Club Ariana TKD', 'orange', 12, true, 'invité'),
    (session1_id, 'Mohamed Khelil', NULL, 'TKD-2024-003', 'Club Sfax TKD', 'orange', 10, false, 'invité'),
    (session2_id, 'Youssef Mansouri', 'youssef.m@email.com', 'TKD-2023-045', 'Dojo Fédéral', 'rouge', 16, true, 'confirmé'),
    (session2_id, 'Nour Belhaj', 'nour.belhaj@email.com', 'TKD-2023-067', 'Club Sousse TKD', 'rouge', 18, true, 'invité')
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
