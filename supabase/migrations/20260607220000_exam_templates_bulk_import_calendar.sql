-- ─── Exam Session Templates, Bulk Import & Calendar Conflict Detection ────────
-- Timestamp: 20260607220000

-- ─── Table: exam_session_templates ───────────────────────────────────────────
-- Stores reusable session configuration templates

CREATE TABLE IF NOT EXISTS public.exam_session_templates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  description       TEXT,
  target_belt_id    TEXT NOT NULL,
  belt_category     TEXT NOT NULL DEFAULT 'couleur',
  age_category      TEXT NOT NULL DEFAULT 'tous',
  min_age           INTEGER,
  max_age           INTEGER,
  max_candidates    INTEGER DEFAULT 30,
  default_duration  INTEGER DEFAULT 180, -- minutes
  default_location  TEXT,
  default_time      TIME,
  notes_template    TEXT,
  is_active         BOOLEAN DEFAULT true,
  usage_count       INTEGER DEFAULT 0,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Table: exam_bulk_import_logs ────────────────────────────────────────────
-- Tracks bulk candidate import operations

CREATE TABLE IF NOT EXISTS public.exam_bulk_import_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id        UUID NOT NULL REFERENCES public.belt_exam_sessions(id) ON DELETE CASCADE,
  imported_by       UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  total_rows        INTEGER DEFAULT 0,
  success_count     INTEGER DEFAULT 0,
  error_count       INTEGER DEFAULT 0,
  skipped_count     INTEGER DEFAULT 0,
  error_details     JSONB DEFAULT '[]'::jsonb,
  import_source     TEXT DEFAULT 'csv', -- csv, paste, api
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Table: exam_calendar_conflicts ──────────────────────────────────────────
-- Stores detected scheduling conflicts for exam sessions

CREATE TABLE IF NOT EXISTS public.exam_calendar_conflicts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id        UUID NOT NULL REFERENCES public.belt_exam_sessions(id) ON DELETE CASCADE,
  conflict_type     TEXT NOT NULL, -- 'date_overlap', 'venue_conflict', 'candidate_double_booking', 'belt_sequence'
  conflict_with_id  UUID REFERENCES public.belt_exam_sessions(id) ON DELETE CASCADE,
  conflict_date     DATE,
  conflict_location TEXT,
  severity          TEXT NOT NULL DEFAULT 'warning', -- 'warning', 'error', 'info'
  description       TEXT NOT NULL,
  is_resolved       BOOLEAN DEFAULT false,
  resolved_by       UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  resolved_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_exam_templates_active ON public.exam_session_templates(is_active);
CREATE INDEX IF NOT EXISTS idx_exam_templates_belt ON public.exam_session_templates(target_belt_id);
CREATE INDEX IF NOT EXISTS idx_exam_bulk_import_session ON public.exam_bulk_import_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_conflicts_session ON public.exam_calendar_conflicts(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_conflicts_resolved ON public.exam_calendar_conflicts(is_resolved);
CREATE INDEX IF NOT EXISTS idx_exam_conflicts_date ON public.exam_calendar_conflicts(conflict_date);

-- ─── Updated_at triggers ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_exam_template_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_templates_updated_at ON public.exam_session_templates;
CREATE TRIGGER trg_exam_templates_updated_at
  BEFORE UPDATE ON public.exam_session_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_exam_template_updated_at();

-- ─── Conflict Detection Function ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.detect_exam_conflicts(p_session_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_session RECORD;
  v_conflict RECORD;
  v_conflict_count INTEGER := 0;
BEGIN
  -- Get the session details
  SELECT * INTO v_session FROM public.belt_exam_sessions WHERE id = p_session_id;
  IF NOT FOUND THEN RETURN 0; END IF;

  -- Clear old unresolved conflicts for this session
  DELETE FROM public.exam_calendar_conflicts
  WHERE session_id = p_session_id AND is_resolved = false;

  -- Check: same date + same location conflicts
  FOR v_conflict IN
    SELECT s.id, s.title, s.exam_date, s.location
    FROM public.belt_exam_sessions s
    WHERE s.id <> p_session_id
      AND s.exam_date = v_session.exam_date
      AND s.status NOT IN ('annulé', 'terminé')
      AND v_session.location IS NOT NULL
      AND s.location IS NOT NULL
      AND lower(trim(s.location)) = lower(trim(v_session.location))
  LOOP
    INSERT INTO public.exam_calendar_conflicts
      (session_id, conflict_type, conflict_with_id, conflict_date, conflict_location, severity, description)
    VALUES
      (p_session_id, 'venue_conflict', v_conflict.id, v_session.exam_date, v_session.location,
       'error', 'Conflit de salle : ' || v_conflict.title || ' est planifié le même jour au même lieu.');
    v_conflict_count := v_conflict_count + 1;
  END LOOP;

  -- Check: same date same belt category (potential candidate overlap)
  FOR v_conflict IN
    SELECT s.id, s.title, s.exam_date, s.target_belt_id, s.age_category
    FROM public.belt_exam_sessions s
    WHERE s.id <> p_session_id
      AND s.exam_date = v_session.exam_date
      AND s.target_belt_id = v_session.target_belt_id
      AND s.age_category = v_session.age_category
      AND s.status NOT IN ('annulé', 'terminé')
  LOOP
    INSERT INTO public.exam_calendar_conflicts
      (session_id, conflict_type, conflict_with_id, conflict_date, severity, description)
    VALUES
      (p_session_id, 'date_overlap', v_conflict.id, v_session.exam_date,
       'warning', 'Doublon potentiel : ' || v_conflict.title || ' cible la même ceinture et catégorie d''âge le même jour.');
    v_conflict_count := v_conflict_count + 1;
  END LOOP;

  -- Check: sessions within 7 days at same location (tight scheduling warning)
  FOR v_conflict IN
    SELECT s.id, s.title, s.exam_date, s.location
    FROM public.belt_exam_sessions s
    WHERE s.id <> p_session_id
      AND s.status NOT IN ('annulé', 'terminé')
      AND v_session.location IS NOT NULL
      AND s.location IS NOT NULL
      AND lower(trim(s.location)) = lower(trim(v_session.location))
      AND ABS(s.exam_date - v_session.exam_date) BETWEEN 1 AND 6
  LOOP
    INSERT INTO public.exam_calendar_conflicts
      (session_id, conflict_type, conflict_with_id, conflict_date, conflict_location, severity, description)
    VALUES
      (p_session_id, 'date_overlap', v_conflict.id, v_conflict.exam_date, v_session.location,
       'info', 'Planning serré : ' || v_conflict.title || ' est prévu dans les 7 jours au même lieu (' || v_conflict.exam_date::TEXT || ').');
    v_conflict_count := v_conflict_count + 1;
  END LOOP;

  RETURN v_conflict_count;
END;
$$;

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.exam_session_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_bulk_import_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_calendar_conflicts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exam_templates_all_authenticated" ON public.exam_session_templates;
CREATE POLICY "exam_templates_all_authenticated"
  ON public.exam_session_templates FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "exam_bulk_import_all_authenticated" ON public.exam_bulk_import_logs;
CREATE POLICY "exam_bulk_import_all_authenticated"
  ON public.exam_bulk_import_logs FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "exam_conflicts_all_authenticated" ON public.exam_calendar_conflicts;
CREATE POLICY "exam_conflicts_all_authenticated"
  ON public.exam_calendar_conflicts FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ─── Sample Templates ─────────────────────────────────────────────────────────

DO $$
DECLARE
  planner_id UUID;
BEGIN
  SELECT id INTO planner_id FROM public.user_profiles LIMIT 1;

  INSERT INTO public.exam_session_templates
    (id, name, description, target_belt_id, belt_category, age_category, min_age, max_age, max_candidates, default_duration, default_time, notes_template, created_by)
  VALUES
    (gen_random_uuid(), 'Examen Ceintures Couleur — Benjamins', 'Modèle standard pour les passages de ceintures couleur catégorie benjamins', 'verte', 'couleur', 'benjamins', 10, 13, 25, 180, '09:00', 'Prérequis : 3 mois minimum à la ceinture actuelle. Tenue réglementaire obligatoire.', planner_id),
    (gen_random_uuid(), 'Examen 1er Dan — Cadets & Juniors', 'Modèle pour les passages ceinture noire 1er Dan', '1dan', 'noire', 'cadets_juniors', 14, 20, 20, 240, '10:00', 'Examen complet : Poomsae, Kyorugi, Casse. Présence du coach obligatoire.', planner_id),
    (gen_random_uuid(), 'Examen Ceintures Couleur — Seniors', 'Modèle pour les passages de ceintures couleur toutes catégories seniors', 'bleue', 'couleur', 'seniors', 21, null, 30, 180, '14:00', 'Présentation du carnet de passage obligatoire.', planner_id),
    (gen_random_uuid(), 'Examen Dan Supérieur (2e–3e Dan)', 'Modèle pour les passages de grades supérieurs', '2dan', 'noire', 'tous', null, null, 15, 300, '09:00', 'Dossier complet requis : rapport d''activité, attestations de formation, photos.', planner_id)
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample templates insertion failed: %', SQLERRM;
END $$;
