-- Prepare only: apply to a dedicated Supabase development project after review.
-- Casse results are saved as validated drafts and become public only through the
-- director-signed competition workflow.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.casse_registrations') IS NULL
     OR to_regclass('public.casse_match_pairings') IS NULL
     OR to_regclass('public.casse_judge_scores') IS NULL
     OR to_regclass('public.casse_round_aggregates') IS NULL
     OR to_regclass('public.casse_final_results') IS NULL
     OR to_regclass('public.competition_workflow_states') IS NULL
     OR to_regclass('public.director_results_approvals') IS NULL
     OR to_regclass('public.user_profiles') IS NULL THEN
    RAISE EXCEPTION 'Casse lifecycle preflight failed: one or more required tables are missing';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.can_manage_casse_results()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.is_active = true
      AND (
        profile.role::text IN ('federation', 'ligue', 'staff', 'admin', 'super_admin')
        OR profile.is_super_admin = true
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.can_manage_casse_results() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_casse_results() TO authenticated;

CREATE OR REPLACE FUNCTION public.can_score_casse_matches()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.is_active = true
      AND (profile.role::text = 'arbitre' OR profile.is_super_admin = true)
  );
$function$;

REVOKE ALL ON FUNCTION public.can_score_casse_matches() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_score_casse_matches() TO authenticated;

CREATE OR REPLACE FUNCTION public.replace_casse_match_pairings(
  p_competition_id uuid,
  p_pairings jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_phase text;
  v_inserted integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_casse_results() THEN
    RAISE EXCEPTION 'Not authorized to generate Casse pairings';
  END IF;
  IF jsonb_typeof(p_pairings) IS DISTINCT FROM 'array' OR jsonb_array_length(p_pairings) = 0 THEN
    RAISE EXCEPTION 'At least one Casse pairing is required';
  END IF;

  SELECT phase INTO v_phase
  FROM public.competition_workflow_states
  WHERE competition_id = p_competition_id
  FOR UPDATE;
  IF v_phase IS DISTINCT FROM 'draws' THEN
    RAISE EXCEPTION 'Casse pairings can only be generated during the draws phase';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.casse_match_pairings
    WHERE competition_id = p_competition_id
      AND status <> 'pending'
  ) OR EXISTS (
    SELECT 1
    FROM public.casse_judge_scores AS score
    JOIN public.casse_registrations AS registration
      ON registration.id = score.registration_id
    WHERE registration.competition_id = p_competition_id
  ) THEN
    RAISE EXCEPTION 'Casse pairings cannot be replaced after scoring or match execution has started';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_pairings) AS pairing(competition_id uuid, format text, round_number integer, match_number integer)
    WHERE pairing.competition_id IS DISTINCT FROM p_competition_id
       OR pairing.format NOT IN ('round_robin', 'knockout', 'double_elimination')
       OR pairing.round_number < 1
       OR pairing.match_number < 1
  ) THEN
    RAISE EXCEPTION 'Casse pairing payload contains invalid competition or format data';
  END IF;

  DELETE FROM public.casse_match_pairings
  WHERE competition_id = p_competition_id;

  INSERT INTO public.casse_match_pairings (
    competition_id, belt_grade, weight_category, board_difficulty, age_category, gender,
    format, round_number, match_number, athlete1_name, athlete1_license, athlete1_club,
    athlete2_name, athlete2_license, athlete2_club, is_bye, tatami, time_slot,
    duration_minutes, status, winner_name, score_athlete1, score_athlete2, notes, bracket_side
  )
  SELECT
    pairing.competition_id, coalesce(pairing.belt_grade, ''), coalesce(pairing.weight_category, ''),
    coalesce(pairing.board_difficulty, 'niveau_1'), coalesce(pairing.age_category, ''),
    coalesce(pairing.gender, 'H'), pairing.format, pairing.round_number, pairing.match_number,
    coalesce(pairing.athlete1_name, ''), coalesce(pairing.athlete1_license, ''),
    coalesce(pairing.athlete1_club, ''), coalesce(pairing.athlete2_name, ''),
    coalesce(pairing.athlete2_license, ''), coalesce(pairing.athlete2_club, ''),
    coalesce(pairing.is_bye, false), coalesce(pairing.tatami, 'Tatami 1'),
    pairing.time_slot, greatest(1, coalesce(pairing.duration_minutes, 5)),
    coalesce(pairing.status, 'pending'), coalesce(pairing.winner_name, ''),
    coalesce(pairing.score_athlete1, ''), coalesce(pairing.score_athlete2, ''),
    coalesce(pairing.notes, ''), pairing.bracket_side
  FROM jsonb_to_recordset(p_pairings) AS pairing(
    competition_id uuid, belt_grade text, weight_category text, board_difficulty text,
    age_category text, gender text, format text, round_number integer, match_number integer,
    athlete1_name text, athlete1_license text, athlete1_club text,
    athlete2_name text, athlete2_license text, athlete2_club text,
    is_bye boolean, tatami text, time_slot timestamptz, duration_minutes integer,
    status text, winner_name text, score_athlete1 text, score_athlete2 text, notes text, bracket_side text
  );

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_casse_match_pairings(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.replace_casse_match_pairings(uuid, jsonb) TO authenticated;

DROP POLICY IF EXISTS casse_pairings_generation_guard ON public.casse_match_pairings;
CREATE POLICY casse_pairings_generation_guard
  ON public.casse_match_pairings AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_manage_casse_results()
    AND EXISTS (
      SELECT 1 FROM public.competition_workflow_states AS state
      WHERE state.competition_id = casse_match_pairings.competition_id AND state.phase = 'draws'
    )
  );

DROP POLICY IF EXISTS casse_pairings_delete_guard ON public.casse_match_pairings;
CREATE POLICY casse_pairings_delete_guard
  ON public.casse_match_pairings AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (
    public.can_manage_casse_results()
    AND status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.competition_workflow_states AS state
      WHERE state.competition_id = casse_match_pairings.competition_id AND state.phase = 'draws'
    )
  );

DROP POLICY IF EXISTS casse_pairings_update_guard ON public.casse_match_pairings;
CREATE POLICY casse_pairings_update_guard
  ON public.casse_match_pairings AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (
    (public.can_manage_casse_results() OR public.can_score_casse_matches())
    AND EXISTS (
      SELECT 1 FROM public.competition_workflow_states AS state
      WHERE state.competition_id = casse_match_pairings.competition_id AND state.phase IN ('tatami', 'scoring')
    )
  )
  WITH CHECK (
    (public.can_manage_casse_results() OR public.can_score_casse_matches())
    AND EXISTS (
      SELECT 1 FROM public.competition_workflow_states AS state
      WHERE state.competition_id = casse_match_pairings.competition_id AND state.phase IN ('tatami', 'scoring')
    )
  );

DROP POLICY IF EXISTS casse_final_results_insert_staff ON public.casse_final_results;
DROP POLICY IF EXISTS casse_final_results_update_staff ON public.casse_final_results;
DROP POLICY IF EXISTS casse_final_results_delete_staff ON public.casse_final_results;
DROP POLICY IF EXISTS casse_final_results_draft_insert ON public.casse_final_results;
DROP POLICY IF EXISTS casse_final_results_draft_update ON public.casse_final_results;
DROP POLICY IF EXISTS casse_final_results_draft_delete ON public.casse_final_results;

CREATE POLICY casse_final_results_draft_insert
  ON public.casse_final_results
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_casse_results() AND published_at IS NULL AND published_by IS NULL);

CREATE POLICY casse_final_results_draft_update
  ON public.casse_final_results
  FOR UPDATE TO authenticated
  USING (
    public.can_manage_casse_results()
    AND (
      published_at IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.competition_workflow_states AS state
        WHERE state.competition_id = casse_final_results.competition_id
          AND state.phase <> 'published'
      )
    )
  )
  WITH CHECK (
    public.can_manage_casse_results()
    AND (
      (published_at IS NULL AND published_by IS NULL)
      OR (
        published_at IS NOT NULL
        AND published_by = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.competition_workflow_states AS state
          JOIN public.director_results_approvals AS approval
            ON approval.competition_id = state.competition_id
          WHERE state.competition_id = casse_final_results.competition_id
            AND state.phase = 'published'
            AND approval.approval_status = 'signed'
            AND NULLIF(btrim(approval.signature_hash), '') IS NOT NULL
        )
      )
    )
  );

CREATE POLICY casse_final_results_draft_delete
  ON public.casse_final_results
  FOR DELETE TO authenticated
  USING (public.can_manage_casse_results() AND published_at IS NULL);

CREATE OR REPLACE FUNCTION public.guard_casse_final_result_publication()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_phase text;
  v_signed boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.published_at IS NOT NULL THEN
      RAISE EXCEPTION 'Published Casse results cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL THEN
    SELECT phase INTO v_phase
    FROM public.competition_workflow_states
    WHERE competition_id = OLD.competition_id;
    IF NEW.published_at IS NULL
       AND NEW.published_by IS NULL
       AND v_phase IS DISTINCT FROM 'published'
       AND public.can_manage_casse_results()
       AND (to_jsonb(NEW) - 'updated_at' - 'published_at' - 'published_by')
         IS NOT DISTINCT FROM
           (to_jsonb(OLD) - 'updated_at' - 'published_at' - 'published_by') THEN
      RETURN NEW;
    END IF;
    IF (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
      RAISE EXCEPTION 'Published Casse results are immutable';
    END IF;
  END IF;

  IF NEW.published_at IS NOT NULL THEN
    SELECT state.phase,
           EXISTS (
             SELECT 1
             FROM public.director_results_approvals AS approval
             WHERE approval.competition_id = NEW.competition_id
               AND approval.approval_status = 'signed'
               AND NULLIF(btrim(approval.signature_hash), '') IS NOT NULL
           )
      INTO v_phase, v_signed
      FROM public.competition_workflow_states AS state
      WHERE state.competition_id = NEW.competition_id;

    IF v_phase IS DISTINCT FROM 'published' OR NOT COALESCE(v_signed, false) THEN
      RAISE EXCEPTION 'Casse results require the signed director approval and published workflow phase';
    END IF;
    IF NEW.published_by IS DISTINCT FROM auth.uid() OR NOT public.can_manage_casse_results() THEN
      RAISE EXCEPTION 'Only an authenticated competition manager can publish Casse results';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_casse_final_result_publication ON public.casse_final_results;
CREATE TRIGGER trg_guard_casse_final_result_publication
  BEFORE INSERT OR UPDATE OR DELETE ON public.casse_final_results
  FOR EACH ROW EXECUTE FUNCTION public.guard_casse_final_result_publication();

CREATE OR REPLACE FUNCTION public.save_casse_final_results_draft(
  p_competition_id uuid,
  p_results jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_phase text;
  v_expected_count integer;
  v_payload_count integer;
  v_invalid_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_casse_results() THEN
    RAISE EXCEPTION 'Not authorized to prepare Casse results';
  END IF;
  IF jsonb_typeof(p_results) IS DISTINCT FROM 'array' OR jsonb_array_length(p_results) = 0 THEN
    RAISE EXCEPTION 'At least one Casse result is required';
  END IF;

  SELECT phase INTO v_phase
  FROM public.competition_workflow_states
  WHERE competition_id = p_competition_id
  FOR UPDATE;
  IF v_phase IS DISTINCT FROM 'results' THEN
    RAISE EXCEPTION 'Casse drafts can only be prepared during the results phase';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.casse_final_results
    WHERE competition_id = p_competition_id AND published_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Published Casse results cannot be replaced';
  END IF;

  SELECT count(*) INTO v_expected_count
  FROM public.casse_registrations
  WHERE competition_id = p_competition_id AND registration_status = 'approved';

  SELECT count(DISTINCT result.registration_id) INTO v_payload_count
  FROM jsonb_to_recordset(p_results) AS result(registration_id uuid);
  IF v_expected_count = 0 OR v_payload_count <> v_expected_count THEN
    RAISE EXCEPTION 'Draft must contain exactly one row for each approved Casse registration';
  END IF;

  WITH payload AS (
    SELECT *
    FROM jsonb_to_recordset(p_results) AS result(
      registration_id uuid,
      category_name text,
      attempt1_score numeric,
      attempt2_score numeric,
      attempt3_score numeric,
      total_score numeric,
      final_rank integer,
      medal text,
      ranking_points_awarded integer,
      ranking_delta integer,
      previous_rank integer,
      new_rank integer,
      notes text
    )
  ),
  aggregates AS (
    SELECT
      registration.id AS registration_id,
      registration.competition_id,
      registration.athlete_name,
      registration.club_name,
      registration.athlete_gender,
      registration.weight_category,
      registration.board_difficulty,
      registration.board_count,
      registration.technique_type,
      registration.age_category,
      max(aggregate.round_total) FILTER (WHERE aggregate.round_number = 1) AS attempt1,
      max(aggregate.round_total) FILTER (WHERE aggregate.round_number = 2) AS attempt2,
      max(aggregate.round_total) FILTER (WHERE aggregate.round_number = 3) AS attempt3,
      count(*) FILTER (
        WHERE aggregate.is_finalized = true
          AND aggregate.judges_count BETWEEN 3 AND 5
      ) AS finalized_attempts
    FROM public.casse_registrations AS registration
    LEFT JOIN public.casse_round_aggregates AS aggregate
      ON aggregate.registration_id = registration.id
     AND aggregate.competition_id = registration.competition_id
     AND aggregate.round_number BETWEEN 1 AND 3
    WHERE registration.competition_id = p_competition_id
      AND registration.registration_status = 'approved'
    GROUP BY registration.id
  ),
  expected AS (
    SELECT
      aggregates.*,
      greatest(attempt1, attempt2, attempt3) AS best_attempt,
      concat(
        coalesce(nullif(age_category, ''), 'Senior'),
        ' ',
        CASE WHEN athlete_gender = 'F' THEN 'Féminin' ELSE 'Masculin' END,
        ' — ',
        CASE board_difficulty
          WHEN 'niveau_1' THEN 'Niveau 1'
          WHEN 'niveau_2' THEN 'Niveau 2'
          WHEN 'niveau_3' THEN 'Niveau 3'
          WHEN 'niveau_4' THEN 'Niveau 4'
          WHEN 'niveau_5' THEN 'Niveau 5'
          WHEN 'debutant' THEN 'Débutant'
          WHEN 'intermediaire' THEN 'Intermédiaire'
          WHEN 'avance' THEN 'Avancé'
          WHEN 'expert' THEN 'Expert'
          WHEN 'elite' THEN 'Élite'
          ELSE coalesce(board_difficulty, '')
        END,
        ' (',
        coalesce(weight_category, ''),
        ')'
      ) AS expected_category
    FROM aggregates
  ),
  ranked AS (
    SELECT
      expected.*,
      row_number() OVER (PARTITION BY expected_category ORDER BY best_attempt DESC, registration_id) AS expected_rank,
      count(*) OVER (PARTITION BY expected_category, best_attempt) AS tied_score_count
    FROM expected
  )
  SELECT count(*) INTO v_invalid_count
  FROM ranked
  LEFT JOIN payload USING (registration_id)
  WHERE ranked.finalized_attempts <> 3
     OR ranked.attempt1 IS NULL
     OR ranked.attempt2 IS NULL
     OR ranked.attempt3 IS NULL
     OR payload.registration_id IS NULL
     OR payload.category_name IS DISTINCT FROM ranked.expected_category
     OR round(payload.attempt1_score, 2) IS DISTINCT FROM round(ranked.attempt1, 2)
     OR round(payload.attempt2_score, 2) IS DISTINCT FROM round(ranked.attempt2, 2)
     OR round(payload.attempt3_score, 2) IS DISTINCT FROM round(ranked.attempt3, 2)
     OR round(payload.total_score, 2) IS DISTINCT FROM round(ranked.best_attempt, 2)
     OR payload.final_rank IS DISTINCT FROM ranked.expected_rank
     OR payload.medal IS DISTINCT FROM CASE ranked.expected_rank
        WHEN 1 THEN 'gold'
        WHEN 2 THEN 'silver'
        WHEN 3 THEN 'bronze'
        ELSE NULL
      END
     OR ranked.tied_score_count > 1;

  IF v_invalid_count > 0 OR EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_results) AS result(registration_id uuid)
    LEFT JOIN public.casse_registrations AS registration
      ON registration.id = result.registration_id
     AND registration.competition_id = p_competition_id
     AND registration.registration_status = 'approved'
    WHERE registration.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Casse draft does not match finalized scores, ranks, medals, or approved registrations';
  END IF;

  WITH payload AS (
    SELECT *
    FROM jsonb_to_recordset(p_results) AS result(
      registration_id uuid,
      category_name text,
      final_rank integer,
      medal text,
      ranking_points_awarded integer,
      ranking_delta integer,
      previous_rank integer,
      new_rank integer,
      notes text
    )
  ),
  aggregates AS (
    SELECT
      registration.*,
      max(aggregate.round_total) FILTER (WHERE aggregate.round_number = 1) AS attempt1_score,
      max(aggregate.round_total) FILTER (WHERE aggregate.round_number = 2) AS attempt2_score,
      max(aggregate.round_total) FILTER (WHERE aggregate.round_number = 3) AS attempt3_score
    FROM public.casse_registrations AS registration
    JOIN public.casse_round_aggregates AS aggregate
      ON aggregate.registration_id = registration.id
     AND aggregate.competition_id = registration.competition_id
     AND aggregate.is_finalized = true
     AND aggregate.judges_count BETWEEN 3 AND 5
    WHERE registration.competition_id = p_competition_id
      AND registration.registration_status = 'approved'
    GROUP BY registration.id
  )
  INSERT INTO public.casse_final_results (
    competition_id, registration_id, category_name, athlete_name, athlete_club,
    gender, weight_category, board_difficulty, board_count, technique_type,
    age_category, attempt1_score, attempt2_score, attempt3_score, total_score,
    final_rank, medal, ranking_points_awarded, ranking_delta, previous_rank,
    new_rank, notes, published_at, published_by
  )
  SELECT
    p_competition_id, registration.id, payload.category_name, registration.athlete_name,
    registration.club_name, registration.athlete_gender, registration.weight_category,
    registration.board_difficulty, registration.board_count, registration.technique_type,
    registration.age_category, aggregates.attempt1_score, aggregates.attempt2_score,
    aggregates.attempt3_score, greatest(aggregates.attempt1_score, aggregates.attempt2_score, aggregates.attempt3_score),
    payload.final_rank, payload.medal, coalesce(payload.ranking_points_awarded, 0),
    coalesce(payload.ranking_delta, 0), payload.previous_rank, payload.new_rank,
    coalesce(payload.notes, ''), NULL, NULL
  FROM aggregates
  JOIN public.casse_registrations AS registration ON registration.id = aggregates.id
  JOIN payload ON payload.registration_id = registration.id
  ON CONFLICT (registration_id) DO UPDATE SET
    category_name = EXCLUDED.category_name,
    athlete_name = EXCLUDED.athlete_name,
    athlete_club = EXCLUDED.athlete_club,
    gender = EXCLUDED.gender,
    weight_category = EXCLUDED.weight_category,
    board_difficulty = EXCLUDED.board_difficulty,
    board_count = EXCLUDED.board_count,
    technique_type = EXCLUDED.technique_type,
    age_category = EXCLUDED.age_category,
    attempt1_score = EXCLUDED.attempt1_score,
    attempt2_score = EXCLUDED.attempt2_score,
    attempt3_score = EXCLUDED.attempt3_score,
    total_score = EXCLUDED.total_score,
    final_rank = EXCLUDED.final_rank,
    medal = EXCLUDED.medal,
    ranking_points_awarded = EXCLUDED.ranking_points_awarded,
    ranking_delta = EXCLUDED.ranking_delta,
    previous_rank = EXCLUDED.previous_rank,
    new_rank = EXCLUDED.new_rank,
    notes = EXCLUDED.notes,
    published_at = NULL,
    published_by = NULL
  WHERE public.casse_final_results.published_at IS NULL;

  RETURN jsonb_build_object('saved', v_payload_count, 'competition_id', p_competition_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.save_casse_final_results_draft(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_casse_final_results_draft(uuid, jsonb) TO authenticated;

COMMIT;
