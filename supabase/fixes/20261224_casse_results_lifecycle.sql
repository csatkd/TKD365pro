-- Prepare only: apply to a dedicated Supabase development project after review.
-- Casse results are saved as validated drafts and become public only through the
-- director-signed competition workflow.
-- Apply after 20261224_secure_poomsae_multi_judge_lifecycle.sql; both update the
-- shared club leaderboard functions.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.casse_registrations') IS NULL
     OR to_regclass('public.casse_match_pairings') IS NULL
     OR to_regclass('public.casse_judge_scores') IS NULL
     OR to_regclass('public.casse_round_aggregates') IS NULL
     OR to_regclass('public.casse_final_results') IS NULL
     OR to_regclass('public.poomsae_final_results') IS NULL
     OR to_regclass('public.competition_final_results') IS NULL
     OR to_regclass('public.club_medal_leaderboard') IS NULL
     OR to_regclass('public.clubs') IS NULL
     OR to_regclass('public.competition_workflow_states') IS NULL
     OR to_regclass('public.director_results_approvals') IS NULL
     OR to_regclass('public.user_profiles') IS NULL
     OR to_regclass('public.referee_assignments') IS NULL THEN
    RAISE EXCEPTION 'Casse lifecycle preflight failed: one or more required tables are missing';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('casse_registrations', 'athlete_gender'),
      ('casse_registrations', 'age_category'),
      ('casse_registrations', 'board_difficulty'),
      ('casse_registrations', 'registration_status'),
      ('casse_judge_scores', 'technique_power'),
      ('casse_judge_scores', 'technique_speed'),
      ('casse_judge_scores', 'board_difficulty_score'),
      ('casse_judge_scores', 'entered_by'),
      ('casse_round_aggregates', 'judges_count'),
      ('casse_round_aggregates', 'raw_board_difficulty_sum'),
      ('casse_round_aggregates', 'trimmed_board_difficulty'),
      ('casse_match_pairings', 'bracket_side'),
      ('casse_final_results', 'registration_id'),
      ('casse_final_results', 'attempt3_score'),
      ('casse_final_results', 'published_at'),
      ('casse_final_results', 'published_by'),
      ('competition_workflow_states', 'phase'),
      ('director_results_approvals', 'approval_status'),
      ('director_results_approvals', 'signature_hash'),
      ('user_profiles', 'is_active'),
      ('user_profiles', 'is_super_admin'),
      ('user_profiles', 'is_independent_organizer'),
      ('referee_assignments', 'discipline'),
      ('referee_assignments', 'availability_status'),
      ('club_medal_leaderboard', 'club_id'),
      ('club_medal_leaderboard', 'rank_position'),
      ('clubs', 'name')
    ) AS required(table_name, column_name)
    WHERE NOT EXISTS (
      SELECT 1
      FROM information_schema.columns AS column_info
      WHERE column_info.table_schema = 'public'
        AND column_info.table_name = required.table_name
        AND column_info.column_name = required.column_name
    )
  ) THEN
    RAISE EXCEPTION 'Casse lifecycle preflight failed: required database columns are missing';
  END IF;
  IF to_regprocedure('public.refresh_club_medal_leaderboard_unchecked(uuid)') IS NULL
     OR to_regprocedure('public.is_staff_user()') IS NULL
     OR to_regprocedure('public.tkd365_can_read_unpublished_results()') IS NULL THEN
    RAISE EXCEPTION 'Casse lifecycle preflight failed: secure club-ranking helpers are missing';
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
GRANT EXECUTE ON FUNCTION public.can_manage_casse_results() TO anon, authenticated;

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
      AND (profile.role::text IN ('arbitre', 'super_admin') OR profile.is_super_admin = true)
  );
$function$;

REVOKE ALL ON FUNCTION public.can_score_casse_matches() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_score_casse_matches() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_casse_round_scores(
  p_competition_id uuid,
  p_registration_id uuid,
  p_round_number integer,
  p_entries jsonb,
  p_finalize boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_phase text;
  v_count integer;
  v_power numeric[];
  v_presentation numeric[];
  v_difficulty numeric[];
  v_deductions numeric[];
  v_power_avg numeric;
  v_presentation_avg numeric;
  v_difficulty_avg numeric;
  v_deductions_avg numeric;
  v_round_total numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_score_casse_matches() OR NOT EXISTS (
    SELECT 1 FROM public.user_profiles AS profile
    WHERE profile.id = auth.uid() AND profile.is_active IS TRUE
      AND (profile.is_super_admin IS TRUE OR profile.role::text = 'super_admin'
        OR (profile.role::text = 'arbitre' AND profile.is_independent_organizer IS NOT TRUE
          AND EXISTS (SELECT 1 FROM public.referee_assignments AS assignment
            WHERE assignment.referee_id = profile.id
              AND assignment.competition_id = p_competition_id
              AND assignment.assignment_status::text = 'confirmed'
              AND assignment.discipline = 'casse'
              AND assignment.availability_status = 'available')))
  ) THEN
    RAISE EXCEPTION 'Confirmed competition referee access is required to enter Casse scores' USING ERRCODE = '42501';
  END IF;
  IF p_competition_id IS NULL OR p_registration_id IS NULL
     OR p_round_number IS NULL OR p_round_number NOT BETWEEN 1 AND 3
     OR p_finalize IS NULL OR jsonb_typeof(p_entries) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid Casse score request';
  END IF;
  IF jsonb_array_length(p_entries) NOT BETWEEN 3 AND 5 THEN
    RAISE EXCEPTION 'A Casse attempt requires 3 to 5 judges and an attempt number from 1 to 3';
  END IF;

  SELECT phase INTO v_phase
  FROM public.competition_workflow_states
  WHERE competition_id = p_competition_id
  FOR UPDATE;
  IF v_phase IS DISTINCT FROM 'scoring' THEN
    RAISE EXCEPTION 'Casse scores can only be changed during the scoring phase';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.casse_registrations
    WHERE id = p_registration_id
      AND competition_id = p_competition_id
      AND registration_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Only approved Casse registrations can be scored';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.casse_round_aggregates
    WHERE registration_id = p_registration_id
      AND round_number = p_round_number
      AND is_finalized = true
  ) THEN
    RAISE EXCEPTION 'This Casse attempt has already been finalized';
  END IF;

  IF (
    SELECT count(DISTINCT entry.judge_number)
    FROM jsonb_to_recordset(p_entries) AS entry(
      judge_number integer,
      score_technique numeric,
      technique_power numeric,
      score_presentation numeric,
      technique_execution numeric,
      technique_speed numeric,
      board_difficulty_score numeric,
      deductions numeric
    )
  ) <> jsonb_array_length(p_entries)
  OR EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_entries) AS entry(
      judge_number integer,
      score_technique numeric,
      technique_power numeric,
      score_presentation numeric,
      technique_execution numeric,
      technique_speed numeric,
      board_difficulty_score numeric,
      deductions numeric
    )
    WHERE entry.judge_number IS NULL OR entry.judge_number NOT BETWEEN 1 AND 5
       OR entry.technique_power IS NULL OR entry.technique_power NOT BETWEEN 0 AND 10
       OR entry.score_technique IS NULL OR entry.score_technique NOT BETWEEN 0 AND 10
       OR entry.score_presentation IS NULL OR entry.score_presentation NOT BETWEEN 0 AND 10
       OR entry.technique_execution IS NULL OR entry.technique_execution NOT BETWEEN 0 AND 10
       OR entry.technique_speed IS NULL OR entry.technique_speed NOT BETWEEN 0 AND 10
       OR entry.board_difficulty_score IS NULL OR entry.board_difficulty_score NOT BETWEEN 0 AND 10
       OR entry.deductions IS NULL OR entry.deductions NOT BETWEEN 0 AND 5
  ) THEN
    RAISE EXCEPTION 'Invalid or duplicate Casse judge scores';
  END IF;

  DELETE FROM public.casse_judge_scores AS score
  WHERE score.registration_id = p_registration_id
    AND score.round_number = p_round_number
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_entries) AS entry(judge_number integer)
      WHERE entry.judge_number = score.judge_number
    );

  INSERT INTO public.casse_judge_scores (
    competition_id, registration_id, round_number, round_label, judge_number,
    judge_name, score_technique, score_presentation, technique_execution,
    technique_power, technique_speed, board_difficulty_score, board_feedback,
    deductions, judge_notes, is_locked, entered_by
  )
  SELECT
    p_competition_id, p_registration_id, p_round_number,
    COALESCE(NULLIF(entry.round_label, ''), 'Tentative ' || p_round_number),
    entry.judge_number, COALESCE(NULLIF(entry.judge_name, ''), 'Juge ' || entry.judge_number),
    COALESCE(entry.score_technique, 0), COALESCE(entry.score_presentation, 0),
    COALESCE(entry.technique_execution, 0), COALESCE(entry.technique_power, 0),
    COALESCE(entry.technique_speed, 0), COALESCE(entry.board_difficulty_score, 0),
    COALESCE(entry.board_feedback, ''), COALESCE(entry.deductions, 0),
    COALESCE(entry.judge_notes, ''), p_finalize, auth.uid()
  FROM jsonb_to_recordset(p_entries) AS entry(
    round_label text,
    judge_number integer,
    judge_name text,
    score_technique numeric,
    score_presentation numeric,
    technique_execution numeric,
    technique_power numeric,
    technique_speed numeric,
    board_difficulty_score numeric,
    board_feedback text,
    deductions numeric,
    judge_notes text
  )
  ON CONFLICT (registration_id, round_number, judge_number) DO UPDATE SET
    round_label = EXCLUDED.round_label,
    judge_name = EXCLUDED.judge_name,
    score_technique = EXCLUDED.score_technique,
    score_presentation = EXCLUDED.score_presentation,
    technique_execution = EXCLUDED.technique_execution,
    technique_power = EXCLUDED.technique_power,
    technique_speed = EXCLUDED.technique_speed,
    board_difficulty_score = EXCLUDED.board_difficulty_score,
    board_feedback = EXCLUDED.board_feedback,
    deductions = EXCLUDED.deductions,
    judge_notes = EXCLUDED.judge_notes,
    is_locked = EXCLUDED.is_locked,
    entered_by = auth.uid(),
    updated_at = now();

  SELECT
    count(*)::integer,
    array_agg(technique_power ORDER BY technique_power),
    array_agg(score_presentation ORDER BY score_presentation),
    array_agg(board_difficulty_score ORDER BY board_difficulty_score),
    array_agg(deductions ORDER BY deductions)
  INTO v_count, v_power, v_presentation, v_difficulty, v_deductions
  FROM public.casse_judge_scores
  WHERE registration_id = p_registration_id
    AND round_number = p_round_number;

  IF v_count NOT BETWEEN 3 AND 5 THEN
    RAISE EXCEPTION 'Casse score panel must contain 3 to 5 judges';
  END IF;

  IF v_count = 5 THEN
    v_power_avg := (v_power[2] + v_power[3] + v_power[4]) / 3;
    v_presentation_avg := (v_presentation[2] + v_presentation[3] + v_presentation[4]) / 3;
    v_difficulty_avg := (v_difficulty[2] + v_difficulty[3] + v_difficulty[4]) / 3;
  ELSE
    v_power_avg := (SELECT avg(valueset.value) FROM unnest(v_power) AS valueset(value));
    v_presentation_avg := (SELECT avg(valueset.value) FROM unnest(v_presentation) AS valueset(value));
    v_difficulty_avg := (SELECT avg(valueset.value) FROM unnest(v_difficulty) AS valueset(value));
  END IF;
  v_deductions_avg := (SELECT avg(valueset.value) FROM unnest(v_deductions) AS valueset(value));
  v_round_total := greatest(0, v_power_avg + v_presentation_avg + v_difficulty_avg - v_deductions_avg);

  INSERT INTO public.casse_round_aggregates (
    competition_id, registration_id, round_number, round_label, judges_count,
    raw_technique_sum, raw_presentation_sum, deductions_sum,
    trimmed_technique, trimmed_presentation, raw_board_difficulty_sum,
    trimmed_board_difficulty, round_total, is_finalized
  )
  SELECT
    p_competition_id, p_registration_id, p_round_number,
    COALESCE(NULLIF(min(round_label), ''), 'Tentative ' || p_round_number),
    v_count,
    sum(technique_power), sum(score_presentation), sum(deductions),
    round(v_power_avg, 2), round(v_presentation_avg, 2), sum(board_difficulty_score),
    round(v_difficulty_avg, 2), round(v_round_total, 2), p_finalize
  FROM public.casse_judge_scores
  WHERE registration_id = p_registration_id
    AND round_number = p_round_number
  ON CONFLICT (registration_id, round_number) DO UPDATE SET
    round_label = EXCLUDED.round_label,
    judges_count = EXCLUDED.judges_count,
    raw_technique_sum = EXCLUDED.raw_technique_sum,
    raw_presentation_sum = EXCLUDED.raw_presentation_sum,
    deductions_sum = EXCLUDED.deductions_sum,
    trimmed_technique = EXCLUDED.trimmed_technique,
    trimmed_presentation = EXCLUDED.trimmed_presentation,
    raw_board_difficulty_sum = EXCLUDED.raw_board_difficulty_sum,
    trimmed_board_difficulty = EXCLUDED.trimmed_board_difficulty,
    round_total = EXCLUDED.round_total,
    is_finalized = EXCLUDED.is_finalized,
    updated_at = now();

  RETURN jsonb_build_object(
    'registration_id', p_registration_id,
    'round_number', p_round_number,
    'judges_count', v_count,
    'round_total', round(v_round_total, 2),
    'is_finalized', p_finalize
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.save_casse_round_scores(uuid, uuid, integer, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_casse_round_scores(uuid, uuid, integer, jsonb, boolean) TO authenticated;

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

DROP POLICY IF EXISTS "casse_judge_scores_insert" ON public.casse_judge_scores;
DROP POLICY IF EXISTS "casse_judge_scores_update" ON public.casse_judge_scores;
DROP POLICY IF EXISTS casse_judge_scores_rpc_only_insert ON public.casse_judge_scores;
CREATE POLICY casse_judge_scores_rpc_only_insert
  ON public.casse_judge_scores AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS casse_judge_scores_rpc_only_update ON public.casse_judge_scores;
CREATE POLICY casse_judge_scores_rpc_only_update
  ON public.casse_judge_scores AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS casse_judge_scores_rpc_only_delete ON public.casse_judge_scores;
CREATE POLICY casse_judge_scores_rpc_only_delete
  ON public.casse_judge_scores AS RESTRICTIVE
  FOR DELETE TO authenticated USING (false);

DROP POLICY IF EXISTS "casse_round_aggregates_insert" ON public.casse_round_aggregates;
DROP POLICY IF EXISTS "casse_round_aggregates_update" ON public.casse_round_aggregates;
DROP POLICY IF EXISTS casse_round_aggregates_rpc_only_insert ON public.casse_round_aggregates;
CREATE POLICY casse_round_aggregates_rpc_only_insert
  ON public.casse_round_aggregates AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS casse_round_aggregates_rpc_only_update ON public.casse_round_aggregates;
CREATE POLICY casse_round_aggregates_rpc_only_update
  ON public.casse_round_aggregates AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS casse_round_aggregates_rpc_only_delete ON public.casse_round_aggregates;
CREATE POLICY casse_round_aggregates_rpc_only_delete
  ON public.casse_round_aggregates AS RESTRICTIVE
  FOR DELETE TO authenticated USING (false);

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

DROP POLICY IF EXISTS casse_final_results_require_official_phase_for_read
  ON public.casse_final_results;
CREATE POLICY casse_final_results_require_official_phase_for_read
  ON public.casse_final_results
  AS RESTRICTIVE
  FOR SELECT TO public
  USING (
    public.can_manage_casse_results()
    OR public.can_score_casse_matches()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS state
      WHERE state.competition_id = casse_final_results.competition_id
        AND state.phase IN ('published', 'archived')
    )
  );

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
  IF v_expected_count = 0
     OR v_payload_count <> v_expected_count
     OR jsonb_array_length(p_results) <> v_expected_count THEN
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

CREATE OR REPLACE FUNCTION public.refresh_club_medal_leaderboard_unchecked(p_competition_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  DELETE FROM public.club_medal_leaderboard
  WHERE competition_id = p_competition_id;

  WITH awards AS (
    SELECT
      COALESCE(NULLIF(btrim(result.athlete_club), ''), 'Club Inconnu') AS club_name,
      result.athlete_name,
      result.medal,
      COALESCE(result.ranking_points_awarded, 0) AS points
    FROM public.competition_final_results AS result
    WHERE result.competition_id = p_competition_id
      AND result.medal IS NOT NULL
      AND lower(COALESCE(result.event_type, '')) NOT IN ('poomsae', 'casse', 'cassé')

    UNION ALL

    SELECT
      COALESCE(NULLIF(btrim(result.athlete_club), ''), 'Club Inconnu'),
      result.athlete_name,
      result.medal,
      COALESCE(result.ranking_points_awarded, 0)
    FROM public.poomsae_final_results AS result
    WHERE result.competition_id = p_competition_id
      AND result.medal IS NOT NULL

    UNION ALL

    SELECT
      COALESCE(NULLIF(btrim(result.athlete_club), ''), 'Club Inconnu'),
      result.athlete_name,
      result.medal,
      COALESCE(result.ranking_points_awarded, 0)
    FROM public.casse_final_results AS result
    WHERE result.competition_id = p_competition_id
      AND result.medal IS NOT NULL
  ),
  totals AS (
    SELECT
      club_name,
      count(*) FILTER (WHERE medal = 'gold')::integer AS gold_medals,
      count(*) FILTER (WHERE medal = 'silver')::integer AS silver_medals,
      count(*) FILTER (WHERE medal = 'bronze')::integer AS bronze_medals,
      count(*)::integer AS total_medals,
      sum(points)::integer AS total_points,
      count(DISTINCT lower(btrim(COALESCE(athlete_name, ''))))::integer AS athletes_count
    FROM awards
    GROUP BY club_name
  ),
  ranked AS (
    SELECT
      totals.*,
      row_number() OVER (
        ORDER BY gold_medals DESC, silver_medals DESC, bronze_medals DESC,
                 total_points DESC, club_name ASC
      )::integer AS rank_position
    FROM totals
  )
  INSERT INTO public.club_medal_leaderboard (
    competition_id, club_name, club_id, gold_medals, silver_medals, bronze_medals,
    total_medals, total_points, athletes_count, rank_position, last_updated_at
  )
  SELECT
    p_competition_id, ranked.club_name,
    (
      SELECT club.id
      FROM public.clubs AS club
      WHERE lower(btrim(club.name)) = lower(btrim(ranked.club_name))
      ORDER BY club.id
      LIMIT 1
    ),
    gold_medals, silver_medals, bronze_medals,
    total_medals, total_points, athletes_count, rank_position, now()
  FROM ranked;
END;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_club_medal_leaderboard(p_competition_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Active staff access is required'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.competition_workflow_states
    WHERE competition_id = p_competition_id
      AND phase IN ('results', 'published')
  ) THEN
    RAISE EXCEPTION 'Club rankings can only be refreshed during results or published phases'
      USING ERRCODE = '22023';
  END IF;

  PERFORM public.refresh_club_medal_leaderboard_unchecked(p_competition_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.refresh_club_medal_leaderboard_unchecked(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_club_medal_leaderboard(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_club_medal_leaderboard(uuid)
  TO authenticated;

DROP POLICY IF EXISTS club_medal_lb_public_read ON public.club_medal_leaderboard;
DROP POLICY IF EXISTS "club_medal_lb_public_read" ON public.club_medal_leaderboard;
DROP POLICY IF EXISTS "club_medal_lb_auth_write" ON public.club_medal_leaderboard;
DROP POLICY IF EXISTS public_read_club_medal_leaderboard ON public.club_medal_leaderboard;
DROP POLICY IF EXISTS club_medal_lb_authenticated_or_published ON public.club_medal_leaderboard;
CREATE POLICY club_medal_lb_authenticated_or_published
  ON public.club_medal_leaderboard
  FOR SELECT TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR public.can_manage_casse_results()
    OR public.can_score_casse_matches()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS state
      WHERE state.competition_id = club_medal_leaderboard.competition_id
        AND state.phase IN ('published', 'archived')
    )
  );

DROP POLICY IF EXISTS club_medal_require_official_phase_for_read
  ON public.club_medal_leaderboard;
CREATE POLICY club_medal_require_official_phase_for_read
  ON public.club_medal_leaderboard
  AS RESTRICTIVE
  FOR SELECT TO public
  USING (
    public.tkd365_can_read_unpublished_results()
    OR public.can_manage_casse_results()
    OR public.can_score_casse_matches()
    OR EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS state
      WHERE state.competition_id = club_medal_leaderboard.competition_id
        AND state.phase IN ('published', 'archived')
    )
  );

DROP POLICY IF EXISTS club_medal_lb_block_direct_insert ON public.club_medal_leaderboard;
CREATE POLICY club_medal_lb_block_direct_insert
  ON public.club_medal_leaderboard AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS club_medal_lb_block_direct_update ON public.club_medal_leaderboard;
CREATE POLICY club_medal_lb_block_direct_update
  ON public.club_medal_leaderboard AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS club_medal_lb_block_direct_delete ON public.club_medal_leaderboard;
CREATE POLICY club_medal_lb_block_direct_delete
  ON public.club_medal_leaderboard AS RESTRICTIVE
  FOR DELETE TO authenticated USING (false);

COMMIT;
