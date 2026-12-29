-- Prepare only: apply after 20261225_wt_competition_rule_profiles.sql and
-- 20261224_secure_poomsae_multi_judge_lifecycle.sql.
-- Existing assignments are retained as five-judge panels; new panels may use five or seven.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.poomsae_judge_assignments') IS NULL
     OR to_regclass('public.poomsae_judge_scores') IS NULL
     OR to_regclass('public.poomsae_registrations') IS NULL
     OR to_regclass('public.poomsae_match_pairings') IS NULL
     OR to_regclass('public.poomsae_round_aggregates') IS NULL
     OR to_regclass('public.competition_workflow_states') IS NULL THEN
    RAISE EXCEPTION 'Poomsae seven-judge preflight failed: apply the secure Poomsae lifecycle migration first';
  END IF;

  IF to_regprocedure('public.can_manage_poomsae_judge_assignments()') IS NULL
     OR to_regprocedure('public.progress_poomsae_pairings(uuid,integer,uuid)') IS NULL
     OR to_regprocedure('public.guard_poomsae_pairing_completion()') IS NULL
     OR to_regprocedure('public.guard_poomsae_judge_score_write()') IS NULL THEN
    RAISE EXCEPTION 'Poomsae seven-judge preflight failed: required lifecycle functions are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competitions'
      AND column_name = 'rule_profile_snapshot'
  ) THEN
    RAISE EXCEPTION 'Poomsae seven-judge preflight failed: apply the WT competition rule profile migration first';
  END IF;
END;
$preflight$;

ALTER TABLE public.poomsae_judge_assignments
  ADD COLUMN IF NOT EXISTS panel_size integer;

UPDATE public.poomsae_judge_assignments
SET panel_size = 5
WHERE panel_size IS NULL;

ALTER TABLE public.poomsae_judge_assignments
  ALTER COLUMN panel_size SET DEFAULT 5,
  ALTER COLUMN panel_size SET NOT NULL;

ALTER TABLE public.poomsae_judge_assignments
  DROP CONSTRAINT IF EXISTS poomsae_judge_assignments_judge_number_check,
  DROP CONSTRAINT IF EXISTS poomsae_judge_assignments_panel_and_number_check;

ALTER TABLE public.poomsae_judge_assignments
  ADD CONSTRAINT poomsae_judge_assignments_panel_and_number_check
  CHECK (panel_size IN (5, 7) AND judge_number BETWEEN 1 AND panel_size);

CREATE OR REPLACE FUNCTION public.save_poomsae_judge_panel(
  p_competition_id uuid,
  p_tatami_label text,
  p_panel_size integer,
  p_assignments jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_expected integer;
  v_distinct_judges integer;
  v_invalid_judges integer;
  v_has_scores boolean;
  v_phase text;
  v_min_judge_number integer;
  v_max_judge_number integer;
  v_discipline text;
  v_rule_snapshot jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_poomsae_judge_assignments() OR NOT EXISTS (
    SELECT 1 FROM public.user_profiles AS profile
    JOIN public.competitions AS competition ON competition.id = p_competition_id
    WHERE profile.id = auth.uid() AND profile.is_active IS TRUE
      AND (profile.is_super_admin IS TRUE OR (profile.is_independent_organizer IS NOT TRUE
        AND (profile.role::text = 'federation'
          OR (profile.role::text = 'ligue' AND competition.created_by = profile.id))))
  ) THEN
    RAISE EXCEPTION 'Seuls la Fédération, les ligues et les superadmins peuvent affecter les juges Poomsae'
      USING ERRCODE = '42501';
  END IF;
  IF p_competition_id IS NULL OR NULLIF(btrim(p_tatami_label), '') IS NULL THEN
    RAISE EXCEPTION 'Compétition et tatami obligatoires';
  END IF;
  IF p_panel_size IS NULL OR p_panel_size NOT IN (5, 7) THEN
    RAISE EXCEPTION 'Un jury Poomsae doit compter 5 ou 7 juges';
  END IF;
  SELECT comp_type::text, rule_profile_snapshot
    INTO v_discipline, v_rule_snapshot
  FROM public.competitions
  WHERE id = p_competition_id
  FOR SHARE;
  IF NOT FOUND OR v_discipline IS DISTINCT FROM 'Poomsae' THEN
    RAISE EXCEPTION 'Cette affectation est réservée à une compétition Poomsae';
  END IF;
  IF p_panel_size = 7 AND (
    v_rule_snapshot->>'provider' IS DISTINCT FROM 'World Taekwondo'
    OR v_rule_snapshot->>'discipline' IS DISTINCT FROM 'Poomsae'
    OR NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(
        COALESCE(v_rule_snapshot #> '{rules,judges,allowedPanelSizes}', '[]'::jsonb)
      ) AS sizes(panel_size)
      WHERE sizes.panel_size = '7'
    )
  ) THEN
    RAISE EXCEPTION 'Sept juges sont permis uniquement si le profil WT associé à cette compétition les autorise';
  END IF;

  SELECT w.phase INTO v_phase
  FROM public.competition_workflow_states AS w
  WHERE w.competition_id = p_competition_id
  FOR UPDATE;
  IF v_phase IS NULL OR v_phase NOT IN ('draws', 'tatami', 'scoring') THEN
    RAISE EXCEPTION 'Les affectations de juges sont permises pendant la préparation ou la saisie des scores';
  END IF;
  IF p_assignments IS NULL OR jsonb_typeof(p_assignments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Le tableau Poomsae doit contenir exactement % juges', p_panel_size;
  END IF;
  IF jsonb_array_length(p_assignments) <> p_panel_size THEN
    RAISE EXCEPTION 'Le tableau Poomsae doit contenir exactement % juges', p_panel_size;
  END IF;

  SELECT count(*), count(DISTINCT x.judge_number), min(x.judge_number), max(x.judge_number)
    INTO v_expected, v_distinct_judges, v_min_judge_number, v_max_judge_number
  FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid);
  IF v_expected <> p_panel_size OR v_distinct_judges <> p_panel_size
     OR v_min_judge_number <> 1 OR v_max_judge_number <> p_panel_size
     OR EXISTS (
       SELECT 1
       FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid)
       WHERE x.judge_number NOT BETWEEN 1 AND p_panel_size OR x.judge_id IS NULL
     ) THEN
    RAISE EXCEPTION 'Les % places doivent être numérotées sans trou et associées à un juge', p_panel_size;
  END IF;

  SELECT count(*) INTO v_distinct_judges
  FROM (
    SELECT DISTINCT x.judge_id
    FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid)
  ) AS assigned;
  IF v_distinct_judges <> p_panel_size THEN
    RAISE EXCEPTION 'Un juge ne peut occuper qu’une seule place sur le même tatami';
  END IF;

  SELECT count(*) INTO v_invalid_judges
  FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid)
  LEFT JOIN public.user_profiles AS up ON up.id = x.judge_id
  WHERE up.id IS NULL
     OR up.is_active IS DISTINCT FROM true
     OR up.role IS DISTINCT FROM 'arbitre'::public.federation_role;
  IF v_invalid_judges > 0 THEN
    RAISE EXCEPTION 'Chaque juge affecté doit être un arbitre actif';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.poomsae_match_pairings AS p
    WHERE p.competition_id = p_competition_id
      AND btrim(COALESCE(p.tatami, '')) = btrim(p_tatami_label)
  ) THEN
    RAISE EXCEPTION 'Aucun appariement Poomsae ne correspond à ce tatami';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.poomsae_match_pairings AS p
    JOIN public.poomsae_judge_scores AS s
      ON s.registration_id = p.athlete1_registration_id
      OR s.registration_id = p.athlete2_registration_id
    WHERE p.competition_id = p_competition_id
      AND btrim(COALESCE(p.tatami, '')) = btrim(p_tatami_label)
  ) INTO v_has_scores;
  IF v_has_scores THEN
    RAISE EXCEPTION 'Les affectations ne peuvent plus changer après la première note';
  END IF;

  DELETE FROM public.poomsae_judge_assignments
  WHERE competition_id = p_competition_id
    AND tatami_label = btrim(p_tatami_label);

  INSERT INTO public.poomsae_judge_assignments
    (competition_id, tatami_label, judge_number, panel_size, judge_id, assigned_by)
  SELECT p_competition_id, btrim(p_tatami_label), x.judge_number, p_panel_size, x.judge_id, auth.uid()
  FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid);

  RETURN jsonb_build_object(
    'competition_id', p_competition_id,
    'tatami_label', btrim(p_tatami_label),
    'judge_count', p_panel_size
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.save_poomsae_judge_panel(uuid, text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_poomsae_judge_panel(uuid, text, integer, jsonb) TO authenticated;

-- Preserve the previous RPC contract for older clients; its payload determines 5 or 7.
CREATE OR REPLACE FUNCTION public.save_poomsae_judge_panel(
  p_competition_id uuid,
  p_tatami_label text,
  p_assignments jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF p_assignments IS NULL OR jsonb_typeof(p_assignments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Le tableau Poomsae doit être une liste de cinq ou sept juges';
  END IF;
  RETURN public.save_poomsae_judge_panel(
    p_competition_id,
    p_tatami_label,
    jsonb_array_length(p_assignments),
    p_assignments
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.save_poomsae_judge_panel(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_poomsae_judge_panel(uuid, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.refresh_poomsae_round_aggregate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_registration_id uuid;
  v_competition_id uuid;
  v_round_number integer;
  v_round_label text;
  v_expected_panel integer;
  v_assigned_judges integer;
  v_min_panel_size integer;
  v_max_panel_size integer;
  v_judges integer;
  v_accuracy numeric[];
  v_presentation numeric[];
  v_difficulty numeric[];
  v_technique numeric[];
  v_accuracy_sum numeric;
  v_presentation_sum numeric;
  v_difficulty_sum numeric;
  v_technique_sum numeric;
  v_deductions numeric;
  v_finalized boolean;
  v_trimmed_accuracy numeric;
  v_trimmed_presentation numeric;
  v_trimmed_difficulty numeric;
  v_trimmed_technique numeric;
BEGIN
  v_registration_id := COALESCE(NEW.registration_id, OLD.registration_id);
  v_round_number := COALESCE(NEW.round_number, OLD.round_number);

  SELECT r.competition_id INTO v_competition_id
  FROM public.poomsae_registrations AS r
  WHERE r.id = v_registration_id;
  IF v_competition_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    count(DISTINCT assignment.judge_number)::integer,
    min(assignment.panel_size),
    max(assignment.panel_size)
  INTO v_assigned_judges, v_min_panel_size, v_max_panel_size
  FROM public.poomsae_match_pairings AS pairing
  JOIN public.poomsae_judge_assignments AS assignment
    ON assignment.competition_id = pairing.competition_id
   AND assignment.tatami_label = btrim(pairing.tatami)
  WHERE pairing.competition_id = v_competition_id
    AND pairing.round_number = v_round_number
    AND (pairing.athlete1_registration_id = v_registration_id
      OR pairing.athlete2_registration_id = v_registration_id);

  IF v_min_panel_size = v_max_panel_size
     AND v_min_panel_size IN (5, 7)
     AND v_assigned_judges = v_min_panel_size THEN
    v_expected_panel := v_min_panel_size;
  END IF;

  SELECT
    count(*)::integer,
    array_agg(s.score_accuracy ORDER BY s.score_accuracy),
    array_agg(s.score_presentation ORDER BY s.score_presentation),
    array_agg(COALESCE(s.difficulty_level, 0) ORDER BY COALESCE(s.difficulty_level, 0)),
    array_agg(COALESCE(s.technique_quality, 0) ORDER BY COALESCE(s.technique_quality, 0)),
    COALESCE(sum(s.score_accuracy), 0),
    COALESCE(sum(s.score_presentation), 0),
    COALESCE(sum(COALESCE(s.difficulty_level, 0)), 0),
    COALESCE(sum(COALESCE(s.technique_quality, 0)), 0),
    COALESCE(sum(s.deductions), 0),
    max(s.round_label)
  INTO
    v_judges, v_accuracy, v_presentation, v_difficulty, v_technique,
    v_accuracy_sum, v_presentation_sum, v_difficulty_sum, v_technique_sum,
    v_deductions, v_round_label
  FROM public.poomsae_judge_scores AS s
  WHERE s.registration_id = v_registration_id
    AND s.round_number = v_round_number
    AND s.entered_by IS NOT NULL;

  v_finalized := COALESCE(v_expected_panel IN (5, 7), false)
    AND v_judges = v_expected_panel
    AND cardinality(v_accuracy) = v_expected_panel
    AND cardinality(v_presentation) = v_expected_panel
    AND cardinality(v_difficulty) = v_expected_panel
    AND cardinality(v_technique) = v_expected_panel;

  IF v_finalized AND v_expected_panel = 5 THEN
    v_trimmed_accuracy := v_accuracy[2] + v_accuracy[3] + v_accuracy[4];
    v_trimmed_presentation := v_presentation[2] + v_presentation[3] + v_presentation[4];
    v_trimmed_difficulty := v_difficulty[2] + v_difficulty[3] + v_difficulty[4];
    v_trimmed_technique := v_technique[2] + v_technique[3] + v_technique[4];
  ELSIF v_finalized AND v_expected_panel = 7 THEN
    v_trimmed_accuracy := v_accuracy[2] + v_accuracy[3] + v_accuracy[4] + v_accuracy[5] + v_accuracy[6];
    v_trimmed_presentation := v_presentation[2] + v_presentation[3] + v_presentation[4] + v_presentation[5] + v_presentation[6];
    v_trimmed_difficulty := v_difficulty[2] + v_difficulty[3] + v_difficulty[4] + v_difficulty[5] + v_difficulty[6];
    v_trimmed_technique := v_technique[2] + v_technique[3] + v_technique[4] + v_technique[5] + v_technique[6];
  ELSE
    v_trimmed_accuracy := v_accuracy_sum;
    v_trimmed_presentation := v_presentation_sum;
    v_trimmed_difficulty := v_difficulty_sum;
    v_trimmed_technique := v_technique_sum;
  END IF;

  INSERT INTO public.poomsae_round_aggregates (
    competition_id, registration_id, round_number, round_label,
    judges_count, raw_accuracy_sum, raw_presentation_sum,
    raw_difficulty_sum, raw_technique_sum, deductions_sum,
    trimmed_accuracy, trimmed_presentation, trimmed_difficulty,
    trimmed_technique, round_total, is_finalized, computed_at
  ) VALUES (
    v_competition_id, v_registration_id, v_round_number,
    COALESCE(v_round_label, CASE v_round_number
      WHEN 1 THEN 'Préliminaires'
      WHEN 2 THEN 'Demi-finales'
      ELSE 'Finale'
    END),
    v_judges, v_accuracy_sum, v_presentation_sum,
    v_difficulty_sum, v_technique_sum, v_deductions,
    v_trimmed_accuracy, v_trimmed_presentation,
    v_trimmed_difficulty, v_trimmed_technique,
    GREATEST(0, v_trimmed_accuracy + v_trimmed_presentation
      + v_trimmed_difficulty + v_trimmed_technique - v_deductions),
    v_finalized, now()
  )
  ON CONFLICT (registration_id, round_number) DO UPDATE
  SET competition_id = EXCLUDED.competition_id,
      round_label = EXCLUDED.round_label,
      judges_count = EXCLUDED.judges_count,
      raw_accuracy_sum = EXCLUDED.raw_accuracy_sum,
      raw_presentation_sum = EXCLUDED.raw_presentation_sum,
      raw_difficulty_sum = EXCLUDED.raw_difficulty_sum,
      raw_technique_sum = EXCLUDED.raw_technique_sum,
      deductions_sum = EXCLUDED.deductions_sum,
      trimmed_accuracy = EXCLUDED.trimmed_accuracy,
      trimmed_presentation = EXCLUDED.trimmed_presentation,
      trimmed_difficulty = EXCLUDED.trimmed_difficulty,
      trimmed_technique = EXCLUDED.trimmed_technique,
      round_total = EXCLUDED.round_total,
      is_finalized = EXCLUDED.is_finalized,
      computed_at = now();

  IF v_finalized THEN
    PERFORM public.progress_poomsae_pairings(v_competition_id, v_round_number, v_registration_id);
  END IF;
  RETURN NULL;
END;
$function$;

DO $messages$
DECLARE
  v_definition text;
  v_updated_definition text;
BEGIN
  v_definition := pg_get_functiondef('public.guard_poomsae_pairing_completion()'::regprocedure);
  v_updated_definition := replace(
    v_definition,
    'Les deux agrégats officiels à cinq juges doivent être finalisés avant de terminer l’appariement',
    'Les agrégats du jury officiel doivent être finalisés avant de terminer l’appariement'
  );
  IF v_updated_definition IS DISTINCT FROM v_definition THEN
    EXECUTE v_updated_definition;
  END IF;

  v_definition := pg_get_functiondef('public.guard_poomsae_judge_score_write()'::regprocedure);
  v_updated_definition := replace(
    v_definition,
    'Les cinq notes de ce passage sont finalisées et verrouillées',
    'Les notes du jury officiel de ce passage sont finalisées et verrouillées'
  );
  IF v_updated_definition IS DISTINCT FROM v_definition THEN
    EXECUTE v_updated_definition;
  END IF;
END;
$messages$;

-- Pairing progression runs from the score-aggregate trigger, not as a client RPC.
REVOKE ALL ON FUNCTION public.progress_poomsae_pairings(uuid, integer, uuid) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
