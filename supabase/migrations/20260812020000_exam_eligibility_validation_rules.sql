-- ─── TKD Exam Eligibility Validation Rules ───────────────────────────────────
-- Adds server-side eligibility validation function and enhanced tracking columns
-- Timestamp: 20260812020000

-- ─── Add enhanced eligibility tracking columns ────────────────────────────────

ALTER TABLE public.exam_session_candidates
  ADD COLUMN IF NOT EXISTS validated_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS validated_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS validation_version   INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS override_eligibility BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS override_reason      TEXT;

-- ─── Belt progression order lookup ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.belt_progression_rules (
  belt_id           TEXT PRIMARY KEY,
  progression_order INTEGER NOT NULL,
  category          TEXT NOT NULL DEFAULT 'couleur',
  min_months_to_next INTEGER NOT NULL DEFAULT 3,
  min_age_for_belt  INTEGER,
  label             TEXT NOT NULL
);

-- Upsert standard TKD belt progression rules
INSERT INTO public.belt_progression_rules (belt_id, progression_order, category, min_months_to_next, min_age_for_belt, label)
VALUES
  ('blanche', 1,  'couleur', 2,  5,  'Ceinture Blanche'),
  ('jaune',   2,  'couleur', 2,  5,  'Ceinture Jaune'),
  ('orange',  3,  'couleur', 3,  5,  'Ceinture Orange'),
  ('verte',   4,  'couleur', 3,  5,  'Ceinture Verte'),
  ('bleue',   5,  'couleur', 4,  5,  'Ceinture Bleue'),
  ('rouge',   6,  'couleur', 6,  5,  'Ceinture Rouge'),
  ('1dan',    7,  'noire',   12, 14, '1er Dan'),
  ('2dan',    8,  'noire',   24, 16, '2ème Dan'),
  ('3dan',    9,  'noire',   36, 18, '3ème Dan'),
  ('4dan',    10, 'noire',   48, 22, '4ème Dan'),
  ('5dan',    11, 'noire',   60, 27, '5ème Dan'),
  ('6dan',    12, 'noire',   72, 33, '6ème Dan')
ON CONFLICT (belt_id) DO UPDATE SET
  progression_order   = EXCLUDED.progression_order,
  category            = EXCLUDED.category,
  min_months_to_next  = EXCLUDED.min_months_to_next,
  min_age_for_belt    = EXCLUDED.min_age_for_belt,
  label               = EXCLUDED.label;

-- RLS for belt_progression_rules
ALTER TABLE public.belt_progression_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "belt_progression_rules_public_read" ON public.belt_progression_rules;
CREATE POLICY "belt_progression_rules_public_read"
  ON public.belt_progression_rules FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "belt_progression_rules_staff_write" ON public.belt_progression_rules;
CREATE POLICY "belt_progression_rules_staff_write"
  ON public.belt_progression_rules FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ─── Server-side eligibility validation function ──────────────────────────────

CREATE OR REPLACE FUNCTION public.validate_candidate_eligibility(
  p_current_belt        TEXT,
  p_target_belt         TEXT,
  p_date_of_birth       DATE,
  p_last_exam_date      DATE,
  p_exam_date           DATE,
  p_min_months_override INTEGER DEFAULT NULL,
  p_min_age_override    INTEGER DEFAULT NULL,
  p_max_age_override    INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_current_order       INTEGER;
  v_target_order        INTEGER;
  v_belt_ok             BOOLEAN := false;
  v_belt_detail         TEXT;
  v_time_ok             BOOLEAN := false;
  v_time_detail         TEXT;
  v_months_since        INTEGER;
  v_required_months     INTEGER;
  v_age_ok              BOOLEAN := true;
  v_age_detail          TEXT;
  v_age_at_exam         INTEGER;
  v_min_age             INTEGER;
  v_max_age             INTEGER;
  v_is_eligible         BOOLEAN;
  v_status              TEXT;
  v_notes               TEXT;
  v_failures            TEXT[] := '{}';
  v_warnings            TEXT[] := '{}';
  v_target_rule         RECORD;
BEGIN
  -- Fetch target belt rule
  SELECT * INTO v_target_rule
  FROM public.belt_progression_rules
  WHERE belt_id = p_target_belt;

  -- Fetch progression orders
  SELECT progression_order INTO v_current_order
  FROM public.belt_progression_rules WHERE belt_id = p_current_belt;

  SELECT progression_order INTO v_target_order
  FROM public.belt_progression_rules WHERE belt_id = p_target_belt;

  -- ── 1. Belt Progression ──────────────────────────────────────────────────
  IF v_current_order IS NULL THEN
    v_belt_detail := 'Ceinture actuelle inconnue : ' || p_current_belt;
    v_failures := array_append(v_failures, v_belt_detail);
  ELSIF v_target_order IS NULL THEN
    v_belt_detail := 'Ceinture cible inconnue : ' || p_target_belt;
    v_failures := array_append(v_failures, v_belt_detail);
  ELSIF v_target_order <> v_current_order + 1 THEN
    IF v_target_order <= v_current_order THEN
      v_belt_detail := 'Régression non autorisée (' || p_current_belt || ' → ' || p_target_belt || ')';
    ELSE
      v_belt_detail := 'Saut de grade non autorisé (écart de ' || (v_target_order - v_current_order - 1)::TEXT || ' grade(s))';
    END IF;
    v_failures := array_append(v_failures, v_belt_detail);
  ELSE
    v_belt_ok := true;
    v_belt_detail := 'Progression valide (' || p_current_belt || ' → ' || p_target_belt || ')';
  END IF;

  -- ── 2. Time Since Last Exam ──────────────────────────────────────────────
  v_required_months := COALESCE(
    p_min_months_override,
    v_target_rule.min_months_to_next,
    3
  );

  IF p_last_exam_date IS NULL THEN
    IF p_current_belt = 'blanche' THEN
      v_time_ok := true;
      v_time_detail := 'Premier examen — aucun délai requis';
    ELSE
      v_time_ok := false;
      v_time_detail := 'Date du dernier examen manquante';
      v_warnings := array_append(v_warnings, 'Vérification manuelle du délai requise');
    END IF;
  ELSE
    v_months_since := EXTRACT(YEAR FROM age(p_exam_date, p_last_exam_date)) * 12
                    + EXTRACT(MONTH FROM age(p_exam_date, p_last_exam_date));

    IF v_months_since < 0 THEN
      v_time_ok := false;
      v_time_detail := 'Date du dernier examen postérieure à la date d''examen';
      v_failures := array_append(v_failures, v_time_detail);
    ELSIF v_months_since < v_required_months THEN
      v_time_ok := false;
      v_time_detail := 'Délai insuffisant : ' || v_months_since::TEXT || ' mois (minimum : ' || v_required_months::TEXT || ' mois)';
      v_failures := array_append(v_failures, v_time_detail);
    ELSE
      v_time_ok := true;
      v_time_detail := 'Délai respecté : ' || v_months_since::TEXT || ' mois (minimum : ' || v_required_months::TEXT || ' mois)';
    END IF;
  END IF;

  -- ── 3. Age Check ─────────────────────────────────────────────────────────
  IF p_date_of_birth IS NULL THEN
    v_age_ok := true;
    v_age_detail := 'Date de naissance non renseignée';
    v_warnings := array_append(v_warnings, 'Vérification de l''âge impossible — date de naissance manquante');
  ELSE
    v_age_at_exam := EXTRACT(YEAR FROM age(p_exam_date, p_date_of_birth));

    -- Determine effective min age
    v_min_age := COALESCE(p_min_age_override, v_target_rule.min_age_for_belt, 5);
    v_max_age := p_max_age_override;

    IF v_age_at_exam < v_min_age THEN
      v_age_ok := false;
      v_age_detail := 'Âge insuffisant : ' || v_age_at_exam::TEXT || ' ans (minimum : ' || v_min_age::TEXT || ' ans)';
      v_failures := array_append(v_failures, v_age_detail);
    ELSIF v_max_age IS NOT NULL AND v_age_at_exam > v_max_age THEN
      v_age_ok := false;
      v_age_detail := 'Âge dépassé : ' || v_age_at_exam::TEXT || ' ans (maximum : ' || v_max_age::TEXT || ' ans)';
      v_failures := array_append(v_failures, v_age_detail);
    ELSE
      v_age_detail := 'Âge valide : ' || v_age_at_exam::TEXT || ' ans';
    END IF;
  END IF;

  -- ── 4. Overall Result ────────────────────────────────────────────────────
  v_is_eligible := v_belt_ok AND v_time_ok AND v_age_ok;

  IF array_length(v_warnings, 1) > 0 AND v_is_eligible THEN
    v_status := 'en_attente_vérification';
  ELSIF v_is_eligible THEN
    v_status := 'éligible';
  ELSE
    v_status := 'inéligible';
  END IF;

  IF array_length(v_failures, 1) > 0 THEN
    v_notes := array_to_string(v_failures, '. ');
  ELSIF array_length(v_warnings, 1) > 0 THEN
    v_notes := 'À vérifier : ' || array_to_string(v_warnings, '. ');
  ELSE
    v_notes := 'Toutes les conditions sont remplies';
  END IF;

  RETURN jsonb_build_object(
    'belt_progression_ok',   v_belt_ok,
    'belt_progression_detail', v_belt_detail,
    'time_ok',               v_time_ok,
    'time_detail',           v_time_detail,
    'months_since_last_exam', v_months_since,
    'required_months',       v_required_months,
    'age_ok',                v_age_ok,
    'age_detail',            v_age_detail,
    'age_at_exam',           v_age_at_exam,
    'is_eligible',           v_is_eligible,
    'eligibility_status',    v_status,
    'eligibility_notes',     v_notes,
    'failure_reasons',       to_jsonb(v_failures),
    'warnings',              to_jsonb(v_warnings)
  );
END;
$$;

-- ─── Batch re-validation function for a session ───────────────────────────────

CREATE OR REPLACE FUNCTION public.revalidate_session_candidates(p_session_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_session     RECORD;
  v_candidate   RECORD;
  v_result      JSONB;
  v_count       INTEGER := 0;
BEGIN
  -- Fetch session config
  SELECT target_belt_id, min_months_since_last_exam, min_age, max_age, exam_date
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session introuvable : %', p_session_id;
  END IF;

  -- Loop over candidates
  FOR v_candidate IN
    SELECT id, current_belt, date_of_birth, last_exam_date
    FROM public.exam_session_candidates
    WHERE session_id = p_session_id
      AND override_eligibility = false
  LOOP
    v_result := public.validate_candidate_eligibility(
      v_candidate.current_belt,
      v_session.target_belt_id,
      v_candidate.date_of_birth,
      v_candidate.last_exam_date,
      v_session.exam_date,
      v_session.min_months_since_last_exam,
      v_session.min_age,
      v_session.max_age
    );

    UPDATE public.exam_session_candidates SET
      belt_progression_ok    = (v_result->>'belt_progression_ok')::BOOLEAN,
      time_since_exam_ok     = (v_result->>'time_ok')::BOOLEAN,
      age_ok                 = (v_result->>'age_ok')::BOOLEAN,
      eligibility_status     = (v_result->>'eligibility_status')::public.exam_candidate_eligibility,
      eligibility_notes      = v_result->>'eligibility_notes',
      months_since_last_exam = (v_result->>'months_since_last_exam')::INTEGER,
      age_at_exam            = (v_result->>'age_at_exam')::INTEGER,
      validated_at           = CURRENT_TIMESTAMP,
      validation_version     = COALESCE(validation_version, 0) + 1
    WHERE id = v_candidate.id;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_exam_session_candidates_validated_at
  ON public.exam_session_candidates(validated_at);

CREATE INDEX IF NOT EXISTS idx_exam_session_candidates_override
  ON public.exam_session_candidates(override_eligibility);

-- ─── Eligibility audit log ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.exam_eligibility_audit (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  candidate_id    UUID REFERENCES public.exam_session_candidates(id) ON DELETE SET NULL,
  action          TEXT NOT NULL, -- 'validated', 'override_granted', 'override_revoked', 'batch_revalidation'
  performed_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  old_status      TEXT,
  new_status      TEXT,
  details         JSONB,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_exam_eligibility_audit_session
  ON public.exam_eligibility_audit(session_id);

CREATE INDEX IF NOT EXISTS idx_exam_eligibility_audit_candidate
  ON public.exam_eligibility_audit(candidate_id);

ALTER TABLE public.exam_eligibility_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exam_eligibility_audit_all_authenticated" ON public.exam_eligibility_audit;
CREATE POLICY "exam_eligibility_audit_all_authenticated"
  ON public.exam_eligibility_audit FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
