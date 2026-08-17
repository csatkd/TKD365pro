-- ─── Exam Sessions Workflow ──────────────────────────────────────────────────
-- Tables: exam_sessions, exam_session_candidates, exam_session_approvals
-- Timestamp: 20260812010000

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.exam_session_workflow_status CASCADE;
CREATE TYPE public.exam_session_workflow_status AS ENUM (
  'brouillon',
  'en_attente_approbation',
  'approuvée',
  'rejetée',
  'en_cours',
  'terminée',
  'annulée'
);

DROP TYPE IF EXISTS public.exam_candidate_eligibility CASCADE;
CREATE TYPE public.exam_candidate_eligibility AS ENUM (
  'éligible',
  'inéligible',
  'en_attente_vérification'
);

DROP TYPE IF EXISTS public.exam_approval_decision CASCADE;
CREATE TYPE public.exam_approval_decision AS ENUM (
  'approuvé',
  'rejeté',
  'en_attente'
);

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.exam_sessions (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                     TEXT NOT NULL,
  description               TEXT,
  exam_date                 DATE NOT NULL,
  exam_time                 TIME,
  location                  TEXT,
  target_belt_id            TEXT NOT NULL,
  belt_category             TEXT NOT NULL DEFAULT 'couleur',
  min_age                   INTEGER,
  max_age                   INTEGER,
  max_candidates            INTEGER DEFAULT 30,
  min_months_since_last_exam INTEGER NOT NULL DEFAULT 3,
  workflow_status           public.exam_session_workflow_status DEFAULT 'brouillon',
  scoring_open              BOOLEAN DEFAULT false,
  notes                     TEXT,
  created_by                UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  approved_by               UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  approved_at               TIMESTAMPTZ,
  rejection_reason          TEXT,
  created_at                TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at                TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.exam_session_candidates (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id                UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  athlete_id                UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  full_name                 TEXT NOT NULL,
  email                     TEXT,
  licence_no                TEXT,
  club_name                 TEXT,
  current_belt              TEXT NOT NULL,
  date_of_birth             DATE,
  age_at_exam               INTEGER,
  last_exam_date            DATE,
  months_since_last_exam    INTEGER,
  eligibility_status        public.exam_candidate_eligibility DEFAULT 'en_attente_vérification',
  eligibility_notes         TEXT,
  belt_progression_ok       BOOLEAN DEFAULT false,
  time_since_exam_ok        BOOLEAN DEFAULT false,
  age_ok                    BOOLEAN DEFAULT false,
  added_by                  UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at                TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at                TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.exam_session_approvals (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id                UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  reviewer_id               UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  decision                  public.exam_approval_decision DEFAULT 'en_attente',
  comment                   TEXT,
  reviewed_at               TIMESTAMPTZ,
  created_at                TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_exam_sessions_status ON public.exam_sessions(workflow_status);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_date ON public.exam_sessions(exam_date);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_belt ON public.exam_sessions(target_belt_id);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_created_by ON public.exam_sessions(created_by);
CREATE INDEX IF NOT EXISTS idx_exam_session_candidates_session ON public.exam_session_candidates(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_session_candidates_athlete ON public.exam_session_candidates(athlete_id);
CREATE INDEX IF NOT EXISTS idx_exam_session_candidates_eligibility ON public.exam_session_candidates(eligibility_status);
CREATE INDEX IF NOT EXISTS idx_exam_session_approvals_session ON public.exam_session_approvals(session_id);

-- ─── Updated_at triggers ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_exam_sessions_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_sessions_updated_at ON public.exam_sessions;
CREATE TRIGGER trg_exam_sessions_updated_at
  BEFORE UPDATE ON public.exam_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_exam_sessions_updated_at();

CREATE OR REPLACE FUNCTION public.update_exam_session_candidates_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_session_candidates_updated_at ON public.exam_session_candidates;
CREATE TRIGGER trg_exam_session_candidates_updated_at
  BEFORE UPDATE ON public.exam_session_candidates
  FOR EACH ROW EXECUTE FUNCTION public.update_exam_session_candidates_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_session_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_session_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exam_sessions_all_authenticated" ON public.exam_sessions;
CREATE POLICY "exam_sessions_all_authenticated"
  ON public.exam_sessions FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "exam_session_candidates_all_authenticated" ON public.exam_session_candidates;
CREATE POLICY "exam_session_candidates_all_authenticated"
  ON public.exam_session_candidates FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "exam_session_approvals_all_authenticated" ON public.exam_session_approvals;
CREATE POLICY "exam_session_approvals_all_authenticated"
  ON public.exam_session_approvals FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ─── Sample Data ──────────────────────────────────────────────────────────────

DO $$
DECLARE
  session1_id UUID := gen_random_uuid();
  session2_id UUID := gen_random_uuid();
  session3_id UUID := gen_random_uuid();
  staff_id    UUID;
BEGIN
  SELECT id INTO staff_id FROM public.user_profiles LIMIT 1;

  INSERT INTO public.exam_sessions (
    id, title, description, exam_date, exam_time, location,
    target_belt_id, belt_category, min_age, max_age, max_candidates,
    min_months_since_last_exam, workflow_status, notes, created_by
  ) VALUES
    (
      session1_id,
      'Examen Ceinture Verte — Benjamins & Minimes',
      'Session d''examen pour passage ceinture verte, catégorie benjamins et minimes',
      CURRENT_DATE + 14, '09:00', 'Salle Omnisports Tunis',
      'verte', 'couleur', 10, 14, 25, 4, 'en_attente_approbation',
      'Examen régional ceintures couleur', staff_id
    ),
    (
      session2_id,
      'Examen 1er Dan — Cadets & Juniors',
      'Passage ceinture noire 1er Dan pour cadets et juniors — validation fédérale requise',
      CURRENT_DATE + 21, '10:00', 'Dojo Fédéral Ariana',
      '1dan', 'noire', 14, 20, 20, 6, 'approuvée',
      'Passage Dan — approbation fédérale obligatoire', staff_id
    ),
    (
      session3_id,
      'Examen Ceinture Bleue — Toutes catégories',
      'Session ouverte toutes catégories pour passage ceinture bleue',
      CURRENT_DATE + 7, '14:00', 'Club Sfax Taekwondo',
      'bleue', 'couleur', NULL, NULL, 30, 4, 'brouillon',
      NULL, staff_id
    )
  ON CONFLICT (id) DO NOTHING;

  -- Sample candidates for session 1
  INSERT INTO public.exam_session_candidates (
    session_id, full_name, email, licence_no, club_name, current_belt,
    date_of_birth, age_at_exam, last_exam_date, months_since_last_exam,
    eligibility_status, belt_progression_ok, time_since_exam_ok, age_ok,
    eligibility_notes, added_by
  ) VALUES
    (
      session1_id, 'Ahmed Ben Salah', 'ahmed.bensalah@email.com', 'TKD-2024-001',
      'Club Tunis TKD', 'orange', '2013-03-15', 11,
      CURRENT_DATE - 150, 5, 'éligible', true, true, true,
      'Toutes conditions remplies', staff_id
    ),
    (
      session1_id, 'Sarra Trabelsi', 'sarra.trabelsi@email.com', 'TKD-2024-002',
      'Club Ariana TKD', 'orange', '2012-07-22', 12,
      CURRENT_DATE - 90, 3, 'éligible', true, true, true,
      'Délai minimum atteint', staff_id
    ),
    (
      session1_id, 'Mohamed Khelil', NULL, 'TKD-2024-003',
      'Club Sfax TKD', 'jaune', '2014-01-10', 10,
      CURRENT_DATE - 60, 2, 'inéligible', false, false, true,
      'Délai insuffisant (2 mois sur 4 requis) et progression de ceinture incorrecte', staff_id
    ),
    (
      session2_id, 'Youssef Mansouri', 'youssef.m@email.com', 'TKD-2023-045',
      'Dojo Fédéral', 'rouge', '2008-05-18', 16,
      CURRENT_DATE - 200, 6, 'éligible', true, true, true,
      'Éligible — 2 compétitions validées', staff_id
    ),
    (
      session2_id, 'Nour Belhaj', 'nour.belhaj@email.com', 'TKD-2023-067',
      'Club Sousse TKD', 'rouge', '2006-11-30', 18,
      CURRENT_DATE - 180, 6, 'éligible', true, true, true,
      'Éligible — conditions Dan remplies', staff_id
    )
  ON CONFLICT (id) DO NOTHING;

  -- Approval record for session 2
  INSERT INTO public.exam_session_approvals (
    session_id, reviewer_id, decision, comment, reviewed_at
  ) VALUES
    (
      session2_id, staff_id, 'approuvé',
      'Session validée — tous les candidats éligibles vérifiés. Notation autorisée.',
      CURRENT_TIMESTAMP - INTERVAL '2 days'
    )
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample data insertion failed: %', SQLERRM;
END $$;
