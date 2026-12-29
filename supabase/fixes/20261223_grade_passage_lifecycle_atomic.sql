-- Harden the unified grade-passage lifecycle.
-- Apply after 20261215_link_grade_passages_to_exam_sessions.sql.
-- Legacy belt_exam_sessions and belt_exam_candidates remain untouched.

CREATE OR REPLACE FUNCTION public.ap_can_manage_exam_sessions()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.is_active IS TRUE
    )
    AND (
      public.is_super_admin()
      OR EXISTS (
        SELECT 1
        FROM public.user_profiles up
        WHERE up.id = auth.uid()
          AND up.is_active IS TRUE
          AND up.role::TEXT IN ('federation', 'ligue', 'maitre')
      )
    );
$$;

REVOKE ALL ON FUNCTION public.ap_can_manage_exam_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_can_manage_exam_sessions() TO authenticated;

CREATE OR REPLACE FUNCTION public.transition_exam_session(
  p_session_id UUID,
  p_action TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_candidate_count INTEGER;
  v_comment TEXT := nullif(btrim(p_comment), '');
BEGIN
  IF NOT public.ap_can_manage_exam_sessions() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Accès réservé au personnel autorisé.';
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('submit', 'approve', 'reject', 'start_scoring') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Transition de session inconnue.';
  END IF;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Session d’examen introuvable.';
  END IF;

  IF p_action IN ('submit', 'start_scoring') THEN
    SELECT count(*)
    INTO v_candidate_count
    FROM public.exam_session_candidates esc
    WHERE esc.session_id = p_session_id;

    IF v_candidate_count = 0 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Ajoutez au moins un candidat avant cette étape.';
    END IF;
  END IF;

  IF p_action = 'submit' THEN
    IF v_session.workflow_status::TEXT <> 'brouillon' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Seule une session en brouillon peut être soumise.';
    END IF;
    UPDATE public.exam_sessions
    SET workflow_status = 'en_attente_approbation',
        scoring_open = false,
        updated_at = now()
    WHERE id = p_session_id;
    RETURN 'en_attente_approbation';
  END IF;

  IF p_action IN ('approve', 'reject') THEN
    IF v_session.workflow_status::TEXT <> 'en_attente_approbation' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Seule une session en attente peut être examinée.';
    END IF;
    IF p_action = 'reject' AND v_comment IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Le motif du rejet est obligatoire.';
    END IF;

    INSERT INTO public.exam_session_approvals (
      session_id, reviewer_id, decision, comment, reviewed_at
    )
    VALUES (
      p_session_id,
      auth.uid(),
      CASE WHEN p_action = 'approve' THEN 'approuvé' ELSE 'rejeté' END::public.exam_approval_decision,
      v_comment,
      now()
    );

    IF p_action = 'approve' THEN
      UPDATE public.exam_sessions
      SET workflow_status = 'approuvée',
          approved_by = auth.uid(),
          approved_at = now(),
          rejection_reason = NULL,
          updated_at = now()
      WHERE id = p_session_id;
      RETURN 'approuvée';
    END IF;

    UPDATE public.exam_sessions
    SET workflow_status = 'rejetée',
        scoring_open = false,
        rejection_reason = v_comment,
        updated_at = now()
    WHERE id = p_session_id;
    RETURN 'rejetée';
  END IF;

  IF v_session.workflow_status::TEXT <> 'approuvée' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Seule une session approuvée peut ouvrir la notation.';
  END IF;

  UPDATE public.exam_sessions
  SET workflow_status = 'en_cours',
      scoring_open = true,
      updated_at = now()
  WHERE id = p_session_id;

  RETURN 'en_cours';
END;
$$;

REVOKE ALL ON FUNCTION public.transition_exam_session(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_exam_session(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.revalidate_exam_candidate(
  p_candidate_id UUID,
  p_eligibility_status TEXT,
  p_eligibility_notes TEXT,
  p_belt_progression_ok BOOLEAN,
  p_time_since_exam_ok BOOLEAN,
  p_age_ok BOOLEAN,
  p_months_since_last_exam INTEGER,
  p_age_at_exam INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_candidate public.exam_session_candidates%ROWTYPE;
  v_session public.exam_sessions%ROWTYPE;
BEGIN
  IF NOT public.ap_can_manage_exam_sessions() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Accès réservé au personnel autorisé.';
  END IF;
  IF p_eligibility_status IS NULL
     OR p_eligibility_status NOT IN ('éligible', 'inéligible', 'en_attente_vérification')
     OR p_belt_progression_ok IS NULL
     OR p_time_since_exam_ok IS NULL
     OR p_age_ok IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Les données de vérification d’éligibilité sont invalides.';
  END IF;

  SELECT * INTO v_candidate
  FROM public.exam_session_candidates
  WHERE id = p_candidate_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Candidat introuvable.';
  END IF;
  SELECT * INTO v_session
  FROM public.exam_sessions
  WHERE id = v_candidate.session_id
  FOR UPDATE;
  IF v_session.workflow_status::TEXT NOT IN ('brouillon', 'en_attente_approbation', 'approuvée') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'L’éligibilité ne peut plus être modifiée après l’ouverture de la notation.';
  END IF;
  IF coalesce(v_candidate.override_eligibility, false) IS TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Une dérogation active empêche la revalidation automatique.';
  END IF;

  UPDATE public.exam_session_candidates
  SET eligibility_status = p_eligibility_status::public.exam_candidate_eligibility,
      eligibility_notes = p_eligibility_notes,
      belt_progression_ok = p_belt_progression_ok,
      time_since_exam_ok = p_time_since_exam_ok,
      age_ok = p_age_ok,
      months_since_last_exam = p_months_since_last_exam,
      age_at_exam = p_age_at_exam,
      validated_at = now()
  WHERE id = p_candidate_id;

  INSERT INTO public.exam_eligibility_audit (
    session_id, candidate_id, action, performed_by, old_status, new_status, details
  )
  VALUES (
    v_candidate.session_id, p_candidate_id, 'validated', auth.uid(),
    v_candidate.eligibility_status::TEXT, p_eligibility_status,
    jsonb_build_object('notes', p_eligibility_notes)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.revalidate_exam_candidate(UUID, TEXT, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revalidate_exam_candidate(UUID, TEXT, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.override_exam_candidate_eligibility(
  p_candidate_id UUID,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_candidate public.exam_session_candidates%ROWTYPE;
  v_session public.exam_sessions%ROWTYPE;
  v_reason TEXT := nullif(btrim(p_reason), '');
BEGIN
  IF NOT public.ap_can_manage_exam_sessions() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Accès réservé au personnel autorisé.';
  END IF;
  IF v_reason IS NULL OR length(v_reason) > 1000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Le motif de dérogation est obligatoire.';
  END IF;

  SELECT * INTO v_candidate
  FROM public.exam_session_candidates
  WHERE id = p_candidate_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Candidat introuvable.';
  END IF;
  SELECT * INTO v_session
  FROM public.exam_sessions
  WHERE id = v_candidate.session_id
  FOR UPDATE;
  IF v_session.workflow_status::TEXT NOT IN ('brouillon', 'en_attente_approbation', 'approuvée') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Une dérogation ne peut pas être accordée après l’ouverture de la notation.';
  END IF;
  IF v_candidate.eligibility_status::TEXT = 'éligible' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Ce candidat est déjà éligible.';
  END IF;

  UPDATE public.exam_session_candidates
  SET override_eligibility = true,
      override_reason = v_reason,
      eligibility_status = 'éligible',
      eligibility_notes = 'Dérogation accordée : ' || v_reason,
      validated_at = now()
  WHERE id = p_candidate_id;

  INSERT INTO public.exam_eligibility_audit (
    session_id, candidate_id, action, performed_by, old_status, new_status, details
  )
  VALUES (
    v_candidate.session_id, p_candidate_id, 'override_granted', auth.uid(),
    v_candidate.eligibility_status::TEXT, 'éligible',
    jsonb_build_object('reason', v_reason)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.override_exam_candidate_eligibility(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.override_exam_candidate_eligibility(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_exam_candidate_round_scores(
  p_session_id UUID,
  p_candidate_id UUID,
  p_round_number INTEGER,
  p_entries JSONB,
  p_deductions JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_entry JSONB;
  v_deduction JSONB;
  v_judge_name TEXT;
  v_technique NUMERIC;
  v_presentation NUMERIC;
  v_difficulty NUMERIC;
  v_deduction_type TEXT;
  v_deduction_value NUMERIC;
  v_entry_count INTEGER;
  v_deduction_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles p JOIN public.exam_sessions e ON e.id=p_session_id
    WHERE p.id=auth.uid() AND p.is_active IS TRUE
      AND (p.is_super_admin IS TRUE OR (p.is_independent_organizer IS NOT TRUE
        AND (p.role::text='federation' OR (p.role::text IN ('ligue','maitre') AND e.created_by=p.id))))
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Accès réservé au personnel autorisé.';
  END IF;
  IF p_round_number IS NULL OR p_round_number < 1 OR p_round_number > 20 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Le numéro de manche doit être compris entre 1 et 20.';
  END IF;
  IF jsonb_typeof(p_entries) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_deductions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Les notes et pénalités doivent être transmises sous forme de listes.';
  END IF;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Session d’examen introuvable.';
  END IF;
  IF v_session.workflow_status::TEXT IS DISTINCT FROM 'en_cours' OR v_session.scoring_open IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La notation est fermée pour cette session.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.exam_final_rankings efr
    WHERE efr.session_id = p_session_id
      AND efr.published IS TRUE
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Les résultats publiés sont verrouillés.';
  END IF;
  PERFORM 1
  FROM public.exam_session_candidates esc
  WHERE esc.id = p_candidate_id AND esc.session_id = p_session_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Candidat absent de cette session.';
  END IF;

  SELECT count(*) INTO v_entry_count FROM jsonb_array_elements(p_entries);
  SELECT count(*) INTO v_deduction_count FROM jsonb_array_elements(p_deductions);
  IF v_entry_count > 30 OR v_deduction_count > 100 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Le nombre de notes ou pénalités dépasse la limite autorisée.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_entries) item
    WHERE nullif(btrim(item->>'judge_name'), '') IS NULL
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_entries) item
    GROUP BY lower(btrim(item->>'judge_name'))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Chaque juge doit avoir un nom unique et renseigné.';
  END IF;

  DELETE FROM public.exam_score_entries ese
  WHERE ese.session_id = p_session_id
    AND ese.candidate_id = p_candidate_id
    AND ese.round_number = p_round_number
    AND NOT (ese.judge_name = ANY(ARRAY(SELECT btrim(item->>'judge_name') FROM jsonb_array_elements(p_entries) item)));

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    v_judge_name := btrim(v_entry->>'judge_name');
    v_technique := (v_entry->>'technique_score')::NUMERIC;
    v_presentation := (v_entry->>'presentation_score')::NUMERIC;
    v_difficulty := (v_entry->>'difficulty_score')::NUMERIC;
    IF v_technique IS NULL OR v_presentation IS NULL OR v_difficulty IS NULL
       OR v_technique NOT BETWEEN 0 AND 10
       OR v_presentation NOT BETWEEN 0 AND 10
       OR v_difficulty NOT BETWEEN 0 AND 10
       OR v_technique * 2 <> trunc(v_technique * 2)
       OR v_presentation * 2 <> trunc(v_presentation * 2)
       OR v_difficulty * 2 <> trunc(v_difficulty * 2) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Chaque note doit être comprise entre 0 et 10 par pas de 0,5.';
    END IF;

    INSERT INTO public.exam_score_entries (
      session_id, candidate_id, judge_name, round_number,
      technique_score, presentation_score, difficulty_score, notes, submitted_by
    )
    VALUES (
      p_session_id, p_candidate_id, v_judge_name, p_round_number,
      v_technique, v_presentation, v_difficulty,
      nullif(btrim(v_entry->>'notes'), ''), auth.uid()
    )
    ON CONFLICT (session_id, candidate_id, judge_name, round_number)
    DO UPDATE SET
      technique_score = EXCLUDED.technique_score,
      presentation_score = EXCLUDED.presentation_score,
      difficulty_score = EXCLUDED.difficulty_score,
      notes = EXCLUDED.notes,
      submitted_by = auth.uid(),
      submitted_at = now(),
      updated_at = now();
  END LOOP;

  DELETE FROM public.exam_score_deductions
  WHERE session_id = p_session_id
    AND candidate_id = p_candidate_id
    AND round_number = p_round_number;

  FOR v_deduction IN SELECT value FROM jsonb_array_elements(p_deductions)
  LOOP
    v_deduction_type := nullif(btrim(v_deduction->>'deduction_type'), '');
    v_deduction_value := (v_deduction->>'deduction_value')::NUMERIC;
    IF v_deduction_type IS NULL OR v_deduction_value IS NULL
       OR v_deduction_value NOT BETWEEN 0 AND 10
       OR v_deduction_value * 2 <> trunc(v_deduction_value * 2) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Chaque pénalité doit avoir un type et une valeur de 0 à 10 par pas de 0,5.';
    END IF;

    INSERT INTO public.exam_score_deductions (
      session_id, candidate_id, round_number, deduction_type,
      deduction_value, reason, applied_by
    )
    VALUES (
      p_session_id, p_candidate_id, p_round_number, v_deduction_type,
      v_deduction_value, nullif(btrim(v_deduction->>'reason'), ''), auth.uid()
    );
  END LOOP;

  PERFORM public.recompute_exam_round_aggregate(p_session_id, p_candidate_id, p_round_number);
  INSERT INTO public.exam_score_audit_trail (
    session_id, candidate_id, action_type, action_detail, performed_by
  )
  VALUES (
    p_session_id, p_candidate_id, 'scores_saved',
    jsonb_build_object(
      'round', p_round_number,
      'judge_count', v_entry_count,
      'deduction_count', v_deduction_count
    ),
    auth.uid()
  );

  RETURN jsonb_build_object(
    'round_number', p_round_number,
    'judge_count', v_entry_count,
    'deduction_count', v_deduction_count
  );
END;
$$;

-- Internal aggregate recalculation is not a public mutation endpoint.
REVOKE ALL ON FUNCTION public.recompute_exam_round_aggregate(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.recompute_exam_round_aggregate(UUID, UUID, INTEGER) SET search_path = pg_catalog, public, pg_temp;
REVOKE ALL ON FUNCTION public.save_exam_candidate_round_scores(UUID, UUID, INTEGER, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_exam_candidate_round_scores(UUID, UUID, INTEGER, JSONB, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_exam_candidate_decision(
  p_session_id UUID,
  p_candidate_id UUID,
  p_decision TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
BEGIN
  IF NOT public.ap_can_manage_exam_sessions() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Accès réservé au personnel autorisé.';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('réussi', 'échoué', 'absent') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Décision de résultat inconnue.';
  END IF;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Session d’examen introuvable.';
  END IF;
  IF v_session.workflow_status::TEXT <> 'en_cours' OR v_session.scoring_open IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La notation est fermée pour cette session.';
  END IF;
  PERFORM 1
  FROM public.exam_session_candidates esc
  WHERE esc.id = p_candidate_id AND esc.session_id = p_session_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Candidat absent de cette session.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.exam_final_rankings efr
    WHERE efr.session_id = p_session_id
      AND efr.candidate_id = p_candidate_id
      AND efr.published IS TRUE
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Les résultats publiés sont verrouillés.';
  END IF;

  INSERT INTO public.exam_final_rankings (
    session_id, candidate_id, decision, decision_by, decision_at
  )
  VALUES (
    p_session_id, p_candidate_id,
    p_decision::public.exam_pass_fail_decision, auth.uid(), now()
  )
  ON CONFLICT (session_id, candidate_id)
  DO UPDATE SET
    decision = EXCLUDED.decision,
    decision_by = auth.uid(),
    decision_at = now(),
    updated_at = now();

  INSERT INTO public.exam_score_audit_trail (
    session_id, candidate_id, action_type, action_detail, performed_by
  )
  VALUES (
    p_session_id, p_candidate_id, 'decision_recorded',
    jsonb_build_object('decision', p_decision), auth.uid()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_exam_candidate_decision(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_exam_candidate_decision(UUID, UUID, TEXT) TO authenticated;

-- Replace the original unrestricted authenticated policies with role-scoped access.
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_session_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_session_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_score_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_score_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_candidate_round_aggregates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_final_rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_score_audit_trail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_eligibility_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exam_sessions_all_authenticated" ON public.exam_sessions;
DROP POLICY IF EXISTS "exam_sessions_staff_select" ON public.exam_sessions;
DROP POLICY IF EXISTS "exam_sessions_staff_insert_draft" ON public.exam_sessions;
CREATE POLICY "exam_sessions_staff_select"
  ON public.exam_sessions FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());
CREATE POLICY "exam_sessions_staff_insert_draft"
  ON public.exam_sessions FOR INSERT TO authenticated
  WITH CHECK (
    public.ap_can_manage_exam_sessions()
    AND workflow_status::TEXT = 'brouillon'
  );

DROP POLICY IF EXISTS "exam_session_candidates_all_authenticated" ON public.exam_session_candidates;
DROP POLICY IF EXISTS "exam_session_candidates_staff_select" ON public.exam_session_candidates;
DROP POLICY IF EXISTS "exam_session_candidates_staff_insert_manual" ON public.exam_session_candidates;
DROP POLICY IF EXISTS "exam_session_candidates_staff_delete_unlinked" ON public.exam_session_candidates;
CREATE POLICY "exam_session_candidates_staff_select"
  ON public.exam_session_candidates FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());
CREATE POLICY "exam_session_candidates_staff_insert_manual"
  ON public.exam_session_candidates FOR INSERT TO authenticated
  WITH CHECK (
    public.ap_can_manage_exam_sessions()
    AND grade_passage_id IS NULL
    AND athlete_id IS NULL
    AND EXISTS (
      SELECT 1 FROM public.exam_sessions es
      WHERE es.id = session_id
        AND es.workflow_status::TEXT IN ('brouillon', 'en_attente_approbation', 'approuvée')
    )
  );
CREATE OR REPLACE FUNCTION public.ap_prevent_exam_candidate_identity_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.athlete_id IS DISTINCT FROM OLD.athlete_id
     OR NEW.grade_passage_id IS DISTINCT FROM OLD.grade_passage_id
     OR NEW.full_name IS DISTINCT FROM OLD.full_name
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.licence_no IS DISTINCT FROM OLD.licence_no
     OR NEW.club_name IS DISTINCT FROM OLD.club_name
     OR NEW.current_belt IS DISTINCT FROM OLD.current_belt
     OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
     OR NEW.added_by IS DISTINCT FROM OLD.added_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'L’identité et le rattachement d’un candidat ne peuvent pas être modifiés après son inscription.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_prevent_exam_candidate_identity_changes() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_prevent_exam_candidate_identity_changes ON public.exam_session_candidates;
CREATE TRIGGER trg_prevent_exam_candidate_identity_changes
  BEFORE UPDATE ON public.exam_session_candidates
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_prevent_exam_candidate_identity_changes();

CREATE OR REPLACE FUNCTION public.ap_validate_exam_session_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_previous_status TEXT := OLD.workflow_status::TEXT;
  v_next_status TEXT := NEW.workflow_status::TEXT;
  v_expected_status TEXT;
BEGIN
  IF v_next_status IS NOT DISTINCT FROM v_previous_status THEN
    RETURN NEW;
  END IF;

  v_expected_status := CASE v_previous_status
    WHEN 'brouillon' THEN 'en_attente_approbation'
    WHEN 'en_attente_approbation' THEN NULL
    WHEN 'approuvée' THEN 'en_cours'
    WHEN 'en_cours' THEN 'terminée'
    ELSE NULL
  END;

  IF v_previous_status = 'en_attente_approbation'
     AND v_next_status IN ('approuvée', 'rejetée') THEN
    RETURN NEW;
  END IF;

  IF v_next_status IS DISTINCT FROM v_expected_status THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Transition de session non autorisée.';
  END IF;

  IF v_next_status = 'terminée' AND OLD.scoring_open IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'La session doit avoir ouvert la notation avant la publication.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_validate_exam_session_transition() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_validate_exam_session_transition ON public.exam_sessions;
CREATE TRIGGER trg_validate_exam_session_transition
  BEFORE UPDATE OF workflow_status ON public.exam_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_validate_exam_session_transition();

CREATE OR REPLACE FUNCTION public.ap_enforce_exam_candidate_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_max_candidates INTEGER;
  v_candidate_count INTEGER;
BEGIN
  SELECT max_candidates
  INTO v_max_candidates
  FROM public.exam_sessions
  WHERE id = NEW.session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Session d’examen introuvable.';
  END IF;

  IF coalesce(v_max_candidates, 0) > 0 THEN
    SELECT count(*)
    INTO v_candidate_count
    FROM public.exam_session_candidates
    WHERE session_id = NEW.session_id;

    IF v_candidate_count >= v_max_candidates THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La capacité maximale de cette session est atteinte.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_enforce_exam_candidate_capacity() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_enforce_exam_candidate_capacity ON public.exam_session_candidates;
CREATE TRIGGER trg_enforce_exam_candidate_capacity
  BEFORE INSERT ON public.exam_session_candidates
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_enforce_exam_candidate_capacity();

CREATE POLICY "exam_session_candidates_staff_delete_unlinked"
  ON public.exam_session_candidates FOR DELETE TO authenticated
  USING (
    public.ap_can_manage_exam_sessions()
    AND grade_passage_id IS NULL
    AND EXISTS (
      SELECT 1 FROM public.exam_sessions es
      WHERE es.id = session_id
        AND es.workflow_status::TEXT IN ('brouillon', 'en_attente_approbation')
    )
  );

DROP POLICY IF EXISTS "exam_session_approvals_all_authenticated" ON public.exam_session_approvals;
DROP POLICY IF EXISTS "exam_session_approvals_staff_select" ON public.exam_session_approvals;
CREATE POLICY "exam_session_approvals_staff_select"
  ON public.exam_session_approvals FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());

DROP POLICY IF EXISTS "staff_manage_exam_score_entries" ON public.exam_score_entries;
DROP POLICY IF EXISTS "exam_score_entries_staff_select" ON public.exam_score_entries;
CREATE POLICY "exam_score_entries_staff_select"
  ON public.exam_score_entries FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());

DROP POLICY IF EXISTS "staff_manage_exam_score_deductions" ON public.exam_score_deductions;
DROP POLICY IF EXISTS "exam_score_deductions_staff_select" ON public.exam_score_deductions;
CREATE POLICY "exam_score_deductions_staff_select"
  ON public.exam_score_deductions FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());

DROP POLICY IF EXISTS "staff_read_exam_round_aggregates" ON public.exam_candidate_round_aggregates;
DROP POLICY IF EXISTS "exam_round_aggregates_staff_select" ON public.exam_candidate_round_aggregates;
CREATE POLICY "exam_round_aggregates_staff_select"
  ON public.exam_candidate_round_aggregates FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());

DROP POLICY IF EXISTS "staff_manage_exam_final_rankings" ON public.exam_final_rankings;
DROP POLICY IF EXISTS "exam_final_rankings_staff_select" ON public.exam_final_rankings;
CREATE POLICY "exam_final_rankings_staff_select"
  ON public.exam_final_rankings FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());

DROP POLICY IF EXISTS "staff_read_exam_score_audit" ON public.exam_score_audit_trail;
DROP POLICY IF EXISTS "exam_score_audit_staff_select" ON public.exam_score_audit_trail;
CREATE POLICY "exam_score_audit_staff_select"
  ON public.exam_score_audit_trail FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());

DROP POLICY IF EXISTS "exam_eligibility_audit_all_authenticated" ON public.exam_eligibility_audit;
DROP POLICY IF EXISTS "exam_eligibility_audit_staff_select" ON public.exam_eligibility_audit;
CREATE POLICY "exam_eligibility_audit_staff_select"
  ON public.exam_eligibility_audit FOR SELECT TO authenticated
  USING (public.ap_can_manage_exam_sessions());

NOTIFY pgrst, 'reload schema';
