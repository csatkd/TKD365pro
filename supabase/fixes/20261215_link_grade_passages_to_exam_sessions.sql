-- Link approved grade-passage requests to the eligibility/scoring workflow.
-- Apply this file in the Supabase SQL editor. It is additive and preserves legacy rows.

ALTER TYPE public.exam_result ADD VALUE IF NOT EXISTS 'absent';
ALTER TYPE public.exam_pass_fail_decision ADD VALUE IF NOT EXISTS 'absent';

ALTER TABLE public.exam_session_candidates
  ADD COLUMN IF NOT EXISTS grade_passage_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.exam_session_candidates'::regclass
      AND conname = 'exam_session_candidates_grade_passage_id_fkey'
  ) THEN
    ALTER TABLE public.exam_session_candidates
      ADD CONSTRAINT exam_session_candidates_grade_passage_id_fkey
      FOREIGN KEY (grade_passage_id)
      REFERENCES public.grade_passages(id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_session_candidates_grade_passage_unique
  ON public.exam_session_candidates(grade_passage_id)
  WHERE grade_passage_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_session_candidates_session_license_unique
  ON public.exam_session_candidates(session_id, lower(btrim(licence_no)))
  WHERE nullif(btrim(licence_no), '') IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ap_try_iso_exam_date(p_value TEXT)
RETURNS DATE
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_value IS NULL OR p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RETURN NULL;
  END IF;
  RETURN p_value::DATE;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_try_iso_exam_date(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.assign_grade_passage_to_exam_session(
  p_session_id UUID,
  p_grade_passage_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_passage public.grade_passages%ROWTYPE;
  v_athlete public.athletes%ROWTYPE;
  v_athlete_count INTEGER;
  v_existing_candidate_id UUID;
  v_existing_session_id UUID;
  v_candidate_count INTEGER;
  v_last_exam_date DATE;
  v_current_order INTEGER;
  v_target_order INTEGER;
  v_required_months INTEGER;
  v_months_since_last_exam INTEGER;
  v_min_age INTEGER;
  v_age_at_exam INTEGER;
  v_belt_ok BOOLEAN;
  v_time_ok BOOLEAN;
  v_age_ok BOOLEAN;
  v_status public.exam_candidate_eligibility;
  v_notes TEXT;
  v_candidate_id UUID;
BEGIN
  IF auth.uid() IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.user_profiles up
       WHERE up.id = auth.uid() AND up.is_active IS TRUE
     )
     OR NOT (
       public.is_super_admin()
       OR EXISTS (
         SELECT 1 FROM public.user_profiles up
         WHERE up.id = auth.uid()
           AND up.is_active IS TRUE
           AND up.role::TEXT IN ('federation', 'ligue', 'maitre')
       )
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Accès réservé au personnel autorisé.';
  END IF;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Session d’examen introuvable.';
  END IF;

  IF v_session.workflow_status::TEXT NOT IN ('brouillon', 'en_attente_approbation', 'approuvée') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cette session n’accepte plus de candidats.';
  END IF;

  SELECT *
  INTO v_passage
  FROM public.grade_passages
  WHERE id = p_grade_passage_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Demande de passage de grade introuvable.';
  END IF;

  IF v_passage.approved_at IS NULL OR v_passage.rejected_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Seules les demandes approuvées peuvent rejoindre une session.';
  END IF;

  IF v_passage.exam_result::TEXT <> 'en attente' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cette demande possède déjà un résultat d’examen.';
  END IF;

  IF v_passage.target_belt::TEXT <> v_session.target_belt_id THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La ceinture cible de la demande ne correspond pas à la session.';
  END IF;

  SELECT id, session_id
  INTO v_existing_candidate_id, v_existing_session_id
  FROM public.exam_session_candidates
  WHERE grade_passage_id = p_grade_passage_id;

  IF FOUND THEN
    IF v_existing_session_id = p_session_id THEN
      RETURN v_existing_candidate_id;
    END IF;
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Cette demande est déjà affectée à une autre session.';
  END IF;

  IF nullif(btrim(v_passage.license_no), '') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La demande doit contenir un numéro de licence.';
  END IF;

  SELECT count(*)
  INTO v_athlete_count
  FROM public.athletes a
  WHERE lower(btrim(a.license_no)) = lower(btrim(v_passage.license_no));

  IF v_athlete_count <> 1 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La licence doit correspondre à un seul profil d’athlète.';
  END IF;

  SELECT *
  INTO v_athlete
  FROM public.athletes a
  WHERE lower(btrim(a.license_no)) = lower(btrim(v_passage.license_no))
  LIMIT 1;

  IF v_athlete.belt IS NOT NULL
     AND v_athlete.belt::TEXT <> v_passage.current_belt::TEXT THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La ceinture de la demande ne correspond pas au profil de l’athlète.';
  END IF;

  SELECT count(*)
  INTO v_candidate_count
  FROM public.exam_session_candidates esc
  WHERE esc.session_id = p_session_id;

  IF coalesce(v_session.max_candidates, 0) > 0
     AND v_candidate_count >= v_session.max_candidates THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La capacité maximale de cette session est atteinte.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exam_session_candidates esc
    WHERE esc.session_id = p_session_id
      AND nullif(btrim(esc.licence_no), '') IS NOT NULL
      AND lower(btrim(esc.licence_no)) = lower(btrim(v_passage.license_no))
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Cet athlète est déjà inscrit à cette session.';
  END IF;

  SELECT bpr.progression_order
  INTO v_current_order
  FROM public.belt_progression_rules bpr
  WHERE bpr.belt_id = v_passage.current_belt::TEXT;

  SELECT bpr.progression_order, bpr.min_months_to_next, bpr.min_age_for_belt
  INTO v_target_order, v_required_months, v_min_age
  FROM public.belt_progression_rules bpr
  WHERE bpr.belt_id = v_session.target_belt_id;

  IF v_current_order IS NULL OR v_target_order IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Les règles de progression ne couvrent pas cette ceinture.';
  END IF;

  v_belt_ok := v_target_order = v_current_order + 1;
  v_required_months := coalesce(v_session.min_months_since_last_exam, v_required_months, 3);
  v_min_age := coalesce(v_session.min_age, v_min_age, 5);
  v_age_at_exam := CASE
    WHEN v_athlete.date_of_birth IS NOT NULL
      THEN extract(YEAR FROM age(v_session.exam_date, v_athlete.date_of_birth))::INTEGER
    ELSE NULL
  END;

  SELECT max(public.ap_try_iso_exam_date(gp.exam_date))
  INTO v_last_exam_date
  FROM public.grade_passages gp
  WHERE lower(btrim(gp.license_no)) = lower(btrim(v_passage.license_no))
    AND gp.id <> p_grade_passage_id
    AND gp.approved_at IS NOT NULL
    AND gp.exam_result::TEXT = 'reçu'
    AND public.ap_try_iso_exam_date(gp.exam_date) < v_session.exam_date;

  IF v_last_exam_date IS NULL THEN
    v_months_since_last_exam := NULL;
    v_time_ok := v_passage.current_belt::TEXT = 'blanche';
  ELSE
    v_months_since_last_exam :=
      extract(YEAR FROM age(v_session.exam_date, v_last_exam_date))::INTEGER * 12
      + extract(MONTH FROM age(v_session.exam_date, v_last_exam_date))::INTEGER;
    v_time_ok := v_months_since_last_exam >= v_required_months;
  END IF;

  v_age_ok := v_age_at_exam IS NULL
    OR (
      v_age_at_exam >= v_min_age
      AND (v_session.max_age IS NULL OR v_age_at_exam <= v_session.max_age)
    );

  IF NOT v_belt_ok OR NOT v_time_ok OR NOT v_age_ok THEN
    v_status := 'inéligible';
  ELSIF v_age_at_exam IS NULL THEN
    v_status := 'en_attente_vérification';
  ELSE
    v_status := 'éligible';
  END IF;

  v_notes := concat_ws(
    '. ',
    CASE WHEN NOT v_belt_ok THEN 'Progression de ceinture non conforme' END,
    CASE WHEN NOT v_time_ok THEN 'Délai depuis le dernier examen insuffisant ou non vérifié' END,
    CASE WHEN NOT v_age_ok THEN 'Condition d’âge non remplie' END,
    CASE WHEN v_age_at_exam IS NULL THEN 'Date de naissance manquante : vérification manuelle requise' END,
    CASE
      WHEN v_belt_ok AND v_time_ok AND v_age_ok AND v_age_at_exam IS NOT NULL
        THEN 'Toutes les conditions sont remplies'
    END
  );

  INSERT INTO public.exam_session_candidates (
    session_id,
    athlete_id,
    grade_passage_id,
    full_name,
    email,
    licence_no,
    club_name,
    current_belt,
    date_of_birth,
    age_at_exam,
    last_exam_date,
    months_since_last_exam,
    eligibility_status,
    eligibility_notes,
    belt_progression_ok,
    time_since_exam_ok,
    age_ok,
    added_by,
    validated_at,
    validated_by,
    validation_version
  )
  VALUES (
    p_session_id,
    v_athlete.id,
    p_grade_passage_id,
    v_passage.candidate_name,
    v_athlete.email,
    v_passage.license_no,
    v_passage.club,
    v_passage.current_belt::TEXT,
    v_athlete.date_of_birth,
    coalesce(v_age_at_exam, nullif(v_passage.age, 0)),
    v_last_exam_date,
    v_months_since_last_exam,
    v_status,
    v_notes,
    v_belt_ok,
    v_time_ok,
    v_age_ok,
    auth.uid(),
    now(),
    auth.uid(),
    1
  )
  RETURNING id INTO v_candidate_id;

  RETURN v_candidate_id;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_grade_passage_to_exam_session(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_grade_passage_to_exam_session(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_exam_session_results(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public.exam_sessions%ROWTYPE;
  v_candidate_count INTEGER;
  v_published_count INTEGER;
  v_promoted_count INTEGER;
BEGIN
  IF auth.uid() IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.user_profiles up
       WHERE up.id = auth.uid() AND up.is_active IS TRUE
     )
     OR NOT (
       public.is_super_admin()
       OR EXISTS (
         SELECT 1 FROM public.user_profiles up
         WHERE up.id = auth.uid()
           AND up.is_active IS TRUE
           AND up.role::TEXT IN ('federation', 'ligue', 'maitre')
       )
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Accès réservé au personnel autorisé.';
  END IF;

  SELECT *
  INTO v_session
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Session d’examen introuvable.';
  END IF;

  IF v_session.workflow_status::TEXT = 'terminée' THEN
    SELECT count(*) INTO v_published_count
    FROM public.exam_final_rankings efr
    WHERE efr.session_id = p_session_id AND efr.published IS TRUE;
    RETURN jsonb_build_object(
      'already_published', true,
      'published_count', 0,
      'total_published', v_published_count,
      'promoted_count', 0
    );
  END IF;

  IF v_session.workflow_status::TEXT NOT IN ('approuvée', 'en_cours') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Seules les sessions approuvées peuvent publier leurs résultats.';
  END IF;

  SELECT count(*) INTO v_candidate_count
  FROM public.exam_session_candidates esc
  WHERE esc.session_id = p_session_id;

  IF v_candidate_count = 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cette session ne contient aucun candidat.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exam_session_candidates esc
    LEFT JOIN public.exam_final_rankings efr
      ON efr.session_id = esc.session_id AND efr.candidate_id = esc.id
    WHERE esc.session_id = p_session_id
      AND (efr.id IS NULL OR efr.decision::TEXT = 'en_attente')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Enregistrez une décision pour chaque candidat avant publication.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exam_final_rankings efr
    JOIN public.exam_session_candidates esc ON esc.id = efr.candidate_id
    JOIN public.grade_passages gp ON gp.id = esc.grade_passage_id
    WHERE efr.session_id = p_session_id
      AND coalesce(efr.published, false) IS FALSE
      AND (
        gp.approved_at IS NULL
        OR gp.rejected_at IS NOT NULL
        OR gp.exam_result::TEXT <> 'en attente'
      )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Une demande liée n’est plus approuvée ou possède déjà un résultat.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exam_final_rankings efr
    JOIN public.exam_session_candidates esc ON esc.id = efr.candidate_id
    WHERE efr.session_id = p_session_id
      AND coalesce(efr.published, false) IS FALSE
      AND efr.decision::TEXT = 'réussi'
      AND esc.eligibility_status::TEXT <> 'éligible'
      AND coalesce(esc.override_eligibility, false) IS FALSE
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Un candidat reçu doit être éligible ou posséder une dérogation motivée.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exam_final_rankings efr
    JOIN public.exam_session_candidates esc ON esc.id = efr.candidate_id
    WHERE efr.session_id = p_session_id
      AND coalesce(efr.published, false) IS FALSE
      AND efr.decision::TEXT = 'réussi'
      AND esc.athlete_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM pg_enum pe
        WHERE pe.enumtypid = 'public.belt_id'::regtype
          AND pe.enumlabel = v_session.target_belt_id
      )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La ceinture cible de la session n’est pas reconnue.';
  END IF;

  INSERT INTO public.exam_score_audit_trail (
    session_id,
    candidate_id,
    action_type,
    action_detail,
    performed_by
  )
  SELECT
    efr.session_id,
    efr.candidate_id,
    'results_published',
    jsonb_build_object(
      'decision', efr.decision::TEXT,
      'grade_passage_id', esc.grade_passage_id,
      'promoted', efr.decision::TEXT = 'réussi'
    ),
    auth.uid()
  FROM public.exam_final_rankings efr
  JOIN public.exam_session_candidates esc ON esc.id = efr.candidate_id
  WHERE efr.session_id = p_session_id
    AND coalesce(efr.published, false) IS FALSE;

  UPDATE public.grade_passages gp
  SET exam_result = CASE efr.decision::TEXT
    WHEN 'réussi' THEN 'reçu'::public.exam_result
    WHEN 'échoué' THEN 'ajourné'::public.exam_result
    WHEN 'absent' THEN 'absent'::public.exam_result
  END
  FROM public.exam_session_candidates esc
  JOIN public.exam_final_rankings efr ON efr.candidate_id = esc.id
  WHERE esc.grade_passage_id = gp.id
    AND efr.session_id = p_session_id
    AND coalesce(efr.published, false) IS FALSE;

  UPDATE public.athletes a
  SET belt = v_session.target_belt_id::public.belt_id,
      updated_at = now()
  FROM public.exam_session_candidates esc
  JOIN public.exam_final_rankings efr ON efr.candidate_id = esc.id
  WHERE esc.athlete_id = a.id
    AND efr.session_id = p_session_id
    AND efr.decision::TEXT = 'réussi'
    AND coalesce(efr.published, false) IS FALSE
    AND (
      esc.eligibility_status::TEXT = 'éligible'
      OR coalesce(esc.override_eligibility, false) IS TRUE
    );
  GET DIAGNOSTICS v_promoted_count = ROW_COUNT;

  UPDATE public.exam_final_rankings
  SET published = true,
      published_at = now(),
      updated_at = now()
  WHERE session_id = p_session_id
    AND coalesce(published, false) IS FALSE;
  GET DIAGNOSTICS v_published_count = ROW_COUNT;

  UPDATE public.exam_sessions
  SET workflow_status = 'terminée',
      scoring_open = false,
      updated_at = now()
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'already_published', false,
    'published_count', v_published_count,
    'promoted_count', v_promoted_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.publish_exam_session_results(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_exam_session_results(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.ap_prevent_published_exam_ranking_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.published IS TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Un résultat publié ne peut pas être modifié.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_prevent_published_exam_ranking_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_published_exam_ranking_changes ON public.exam_final_rankings;
CREATE TRIGGER trg_prevent_published_exam_ranking_changes
  BEFORE UPDATE OR DELETE ON public.exam_final_rankings
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_prevent_published_exam_ranking_changes();

NOTIFY pgrst, 'reload schema';
