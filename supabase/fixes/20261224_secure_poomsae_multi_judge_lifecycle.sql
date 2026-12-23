-- Prepare only: apply to a dedicated Supabase development project after review.
-- Poomsae scores use assigned judges, server-derived aggregates, and the
-- director-signed workflow publication gate.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.poomsae_registrations') IS NULL
     OR to_regclass('public.poomsae_match_pairings') IS NULL
     OR to_regclass('public.poomsae_judge_scores') IS NULL
     OR to_regclass('public.poomsae_round_aggregates') IS NULL
     OR to_regclass('public.poomsae_final_results') IS NULL
     OR to_regclass('public.competition_workflow_states') IS NULL
     OR to_regclass('public.director_results_approvals') IS NULL THEN
    RAISE EXCEPTION 'Poomsae lifecycle preflight failed: one or more required tables are missing';
  END IF;
  IF to_regprocedure('public.can_enter_match_scores()') IS NULL THEN
    RAISE EXCEPTION 'Poomsae lifecycle preflight failed: can_enter_match_scores() is missing';
  END IF;
END;
$preflight$;

ALTER TABLE public.poomsae_match_pairings
  ADD COLUMN IF NOT EXISTS athlete1_registration_id uuid
    REFERENCES public.poomsae_registrations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS athlete2_registration_id uuid
    REFERENCES public.poomsae_registrations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_poomsae_pairings_registration_round
  ON public.poomsae_match_pairings
    (competition_id, round_number, athlete1_registration_id, athlete2_registration_id);

WITH athlete_matches AS (
  SELECT
    p.id AS pairing_id,
    array_agg(r.id ORDER BY r.id) AS registration_ids,
    count(*) AS matches
  FROM public.poomsae_match_pairings AS p
  JOIN public.poomsae_registrations AS r
    ON r.competition_id = p.competition_id
   AND lower(btrim(COALESCE(r.athlete_name, ''))) = lower(btrim(COALESCE(p.athlete1_name, '')))
   AND lower(btrim(COALESCE(r.athlete_license, ''))) = lower(btrim(COALESCE(p.athlete1_license, '')))
   AND lower(btrim(COALESCE(r.club_name, ''))) = lower(btrim(COALESCE(p.athlete1_club, '')))
  WHERE p.athlete1_registration_id IS NULL
    AND NULLIF(btrim(COALESCE(p.athlete1_name, '')), '') IS NOT NULL
    AND p.athlete1_name <> 'BYE'
  GROUP BY p.id
)
UPDATE public.poomsae_match_pairings AS p
SET athlete1_registration_id = m.registration_ids[1]
FROM athlete_matches AS m
WHERE p.id = m.pairing_id AND m.matches = 1;

WITH athlete_matches AS (
  SELECT
    p.id AS pairing_id,
    array_agg(r.id ORDER BY r.id) AS registration_ids,
    count(*) AS matches
  FROM public.poomsae_match_pairings AS p
  JOIN public.poomsae_registrations AS r
    ON r.competition_id = p.competition_id
   AND lower(btrim(COALESCE(r.athlete_name, ''))) = lower(btrim(COALESCE(p.athlete2_name, '')))
   AND lower(btrim(COALESCE(r.athlete_license, ''))) = lower(btrim(COALESCE(p.athlete2_license, '')))
   AND lower(btrim(COALESCE(r.club_name, ''))) = lower(btrim(COALESCE(p.athlete2_club, '')))
  WHERE p.athlete2_registration_id IS NULL
    AND NULLIF(btrim(COALESCE(p.athlete2_name, '')), '') IS NOT NULL
    AND p.athlete2_name <> 'BYE'
  GROUP BY p.id
)
UPDATE public.poomsae_match_pairings AS p
SET athlete2_registration_id = m.registration_ids[1]
FROM athlete_matches AS m
WHERE p.id = m.pairing_id AND m.matches = 1;

CREATE TABLE IF NOT EXISTS public.poomsae_judge_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  tatami_label text NOT NULL CHECK (btrim(tatami_label) <> ''),
  judge_number integer NOT NULL CHECK (judge_number BETWEEN 1 AND 5),
  judge_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT poomsae_judge_assignments_slot_unique
    UNIQUE (competition_id, tatami_label, judge_number),
  CONSTRAINT poomsae_judge_assignments_user_unique
    UNIQUE (competition_id, tatami_label, judge_id)
);

CREATE INDEX IF NOT EXISTS idx_poomsae_judge_assignments_judge
  ON public.poomsae_judge_assignments (judge_id, competition_id);

ALTER TABLE public.poomsae_judge_assignments ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_manage_poomsae_judge_assignments()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND (
        up.role IN ('federation'::public.federation_role, 'ligue'::public.federation_role)
        OR up.is_super_admin = true
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.can_manage_poomsae_judge_assignments() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_poomsae_judge_assignments() TO authenticated;

DROP POLICY IF EXISTS poomsae_judge_assignments_read
  ON public.poomsae_judge_assignments;
CREATE POLICY poomsae_judge_assignments_read
  ON public.poomsae_judge_assignments
  FOR SELECT TO authenticated
  USING (
    public.can_manage_poomsae_judge_assignments()
    OR (public.can_enter_match_scores() AND judge_id = auth.uid())
  );

DROP POLICY IF EXISTS poomsae_judge_assignments_write
  ON public.poomsae_judge_assignments;
CREATE POLICY poomsae_judge_assignments_write
  ON public.poomsae_judge_assignments
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_poomsae_judge_assignments());
DROP POLICY IF EXISTS poomsae_judge_assignments_update_guard
  ON public.poomsae_judge_assignments;
CREATE POLICY poomsae_judge_assignments_update_guard
  ON public.poomsae_judge_assignments
  AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.can_manage_poomsae_judge_assignments())
  WITH CHECK (public.can_manage_poomsae_judge_assignments());
DROP POLICY IF EXISTS poomsae_judge_assignments_delete_guard
  ON public.poomsae_judge_assignments;
CREATE POLICY poomsae_judge_assignments_delete_guard
  ON public.poomsae_judge_assignments
  AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.can_manage_poomsae_judge_assignments());

CREATE OR REPLACE FUNCTION public.save_poomsae_judge_panel(
  p_competition_id uuid,
  p_tatami_label text,
  p_assignments jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_expected integer;
  v_distinct_judges integer;
  v_invalid_judges integer;
  v_has_scores boolean;
BEGIN
  IF NOT public.can_manage_poomsae_judge_assignments() THEN
    RAISE EXCEPTION 'Seuls la Fédération, les ligues et les superadmins peuvent affecter les juges Poomsae'
      USING ERRCODE = '42501';
  END IF;
  IF p_competition_id IS NULL OR NULLIF(btrim(p_tatami_label), '') IS NULL THEN
    RAISE EXCEPTION 'Compétition et tatami obligatoires';
  END IF;
  IF jsonb_typeof(p_assignments) <> 'array' OR jsonb_array_length(p_assignments) <> 5 THEN
    RAISE EXCEPTION 'Le tableau Poomsae doit contenir exactement cinq juges';
  END IF;

  SELECT count(*), count(DISTINCT x.judge_number)
    INTO v_expected, v_distinct_judges
  FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid);
  IF v_expected <> 5 OR v_distinct_judges <> 5
     OR EXISTS (
       SELECT 1
       FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid)
       WHERE x.judge_number NOT BETWEEN 1 AND 5 OR x.judge_id IS NULL
     ) THEN
    RAISE EXCEPTION 'Les cinq places doivent être uniques et associées à un juge';
  END IF;

  SELECT count(*) INTO v_distinct_judges
  FROM (
    SELECT DISTINCT x.judge_id
    FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid)
  ) AS assigned;
  IF v_distinct_judges <> 5 THEN
    RAISE EXCEPTION 'Un juge ne peut occuper qu’une seule place sur le même tatami';
  END IF;

  SELECT count(*) INTO v_invalid_judges
  FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid)
  LEFT JOIN public.user_profiles AS up
    ON up.id = x.judge_id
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
    (competition_id, tatami_label, judge_number, judge_id, assigned_by)
  SELECT
    p_competition_id,
    btrim(p_tatami_label),
    x.judge_number,
    x.judge_id,
    auth.uid()
  FROM jsonb_to_recordset(p_assignments) AS x(judge_number integer, judge_id uuid);

  RETURN jsonb_build_object(
    'competition_id', p_competition_id,
    'tatami_label', btrim(p_tatami_label),
    'judge_count', 5
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.save_poomsae_judge_panel(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_poomsae_judge_panel(uuid, text, jsonb) TO authenticated;

-- Replace historical authenticated-wide score policies. The restrictive policy
-- remains effective even if another permissive policy is added later.
DROP POLICY IF EXISTS poomsae_judge_scores_insert
  ON public.poomsae_judge_scores;
DROP POLICY IF EXISTS poomsae_judge_scores_update
  ON public.poomsae_judge_scores;
DROP POLICY IF EXISTS poomsae_judge_scores_write_guard
  ON public.poomsae_judge_scores;
CREATE POLICY poomsae_judge_scores_write_guard
  ON public.poomsae_judge_scores
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.can_enter_match_scores());
DROP POLICY IF EXISTS poomsae_judge_scores_update_guard
  ON public.poomsae_judge_scores;
CREATE POLICY poomsae_judge_scores_update_guard
  ON public.poomsae_judge_scores
  AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.can_enter_match_scores())
  WITH CHECK (public.can_enter_match_scores());
DROP POLICY IF EXISTS poomsae_judge_scores_delete_guard
  ON public.poomsae_judge_scores;
CREATE POLICY poomsae_judge_scores_delete_guard
  ON public.poomsae_judge_scores
  AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (false);

CREATE UNIQUE INDEX IF NOT EXISTS idx_poomsae_scores_one_slot_per_referee
  ON public.poomsae_judge_scores (registration_id, round_number, entered_by)
  WHERE entered_by IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_poomsae_judge_score_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_competition_id uuid;
  v_registration_status text;
  v_tatami_label text;
  v_tatami_count integer;
  v_judge_number integer;
  v_phase text;
  v_judge_name text;
BEGIN
  IF NOT public.can_enter_match_scores() THEN
    RAISE EXCEPTION 'La saisie des notes Poomsae est réservée aux arbitres actifs et aux superadmins'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.round_number NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'Numéro de passage Poomsae invalide';
  END IF;

  SELECT r.competition_id, r.registration_status
    INTO v_competition_id, v_registration_status
  FROM public.poomsae_registrations AS r
  WHERE r.id = NEW.registration_id;
  IF v_competition_id IS NULL OR v_registration_status <> 'approved' THEN
    RAISE EXCEPTION 'Une note ne peut être saisie que pour une inscription Poomsae approuvée';
  END IF;

  SELECT w.phase
    INTO v_phase
  FROM public.competition_workflow_states AS w
  WHERE w.competition_id = v_competition_id;
  IF v_phase IS NULL OR v_phase NOT IN ('tatami', 'scoring') THEN
    RAISE EXCEPTION 'La compétition doit être en planification des tatamis ou en saisie des scores';
  END IF;

  SELECT count(DISTINCT btrim(p.tatami)), min(btrim(p.tatami))
    INTO v_tatami_count, v_tatami_label
  FROM public.poomsae_match_pairings AS p
  WHERE p.competition_id = v_competition_id
    AND p.round_number = NEW.round_number
    AND (p.athlete1_registration_id = NEW.registration_id
      OR p.athlete2_registration_id = NEW.registration_id)
    AND NULLIF(btrim(p.tatami), '') IS NOT NULL;
  IF v_tatami_count <> 1 OR v_tatami_label IS NULL THEN
    RAISE EXCEPTION 'Affectation de tatami absente ou ambiguë pour ce passage Poomsae';
  END IF;

  SELECT a.judge_number
    INTO v_judge_number
  FROM public.poomsae_judge_assignments AS a
  WHERE a.competition_id = v_competition_id
    AND a.tatami_label = v_tatami_label
    AND a.judge_id = auth.uid();
  IF v_judge_number IS NULL THEN
    RAISE EXCEPTION 'Aucun numéro de juge ne vous est affecté sur ce tatami';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.poomsae_round_aggregates AS a
    WHERE a.registration_id = NEW.registration_id
      AND a.round_number = NEW.round_number
      AND a.is_finalized = true
  ) THEN
    RAISE EXCEPTION 'Les cinq notes de ce passage sont finalisées et verrouillées';
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.entered_by IS NOT NULL
     AND OLD.entered_by <> auth.uid()
     AND NOT EXISTS (
       SELECT 1 FROM public.user_profiles AS up
       WHERE up.id = auth.uid() AND up.is_super_admin = true AND up.is_active = true
     ) THEN
    RAISE EXCEPTION 'Vous ne pouvez modifier que votre propre note';
  END IF;

  SELECT COALESCE(NULLIF(btrim(up.full_name), ''), up.email, auth.uid()::text)
    INTO v_judge_name
  FROM public.user_profiles AS up
  WHERE up.id = auth.uid();

  NEW.competition_id := v_competition_id;
  NEW.judge_number := v_judge_number;
  NEW.judge_name := v_judge_name;
  NEW.entered_by := auth.uid();
  NEW.is_locked := false;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_poomsae_round_aggregate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_registration_id uuid;
  v_competition_id uuid;
  v_round_number integer;
  v_round_label text;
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

  SELECT r.competition_id
    INTO v_competition_id
  FROM public.poomsae_registrations AS r
  WHERE r.id = v_registration_id;
  IF v_competition_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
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

  v_finalized := v_judges = 5
    AND cardinality(v_accuracy) = 5
    AND cardinality(v_presentation) = 5
    AND cardinality(v_difficulty) = 5
    AND cardinality(v_technique) = 5;

  IF v_finalized THEN
    v_trimmed_accuracy := v_accuracy[2] + v_accuracy[3] + v_accuracy[4];
    v_trimmed_presentation := v_presentation[2] + v_presentation[3] + v_presentation[4];
    v_trimmed_difficulty := v_difficulty[2] + v_difficulty[3] + v_difficulty[4];
    v_trimmed_technique := v_technique[2] + v_technique[3] + v_technique[4];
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
    v_trimmed_accuracy, v_trimmed_presentation, v_trimmed_difficulty,
    v_trimmed_technique,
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

  RETURN COALESCE(NEW, OLD);
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_poomsae_judge_score_write
  ON public.poomsae_judge_scores;
CREATE TRIGGER trg_guard_poomsae_judge_score_write
  BEFORE INSERT OR UPDATE ON public.poomsae_judge_scores
  FOR EACH ROW EXECUTE FUNCTION public.guard_poomsae_judge_score_write();

DROP TRIGGER IF EXISTS trg_refresh_poomsae_round_aggregate
  ON public.poomsae_judge_scores;
CREATE TRIGGER trg_refresh_poomsae_round_aggregate
  AFTER INSERT OR UPDATE OR DELETE ON public.poomsae_judge_scores
  FOR EACH ROW EXECUTE FUNCTION public.refresh_poomsae_round_aggregate();

-- Aggregates are read-only to clients; the SECURITY DEFINER trigger maintains them.
DROP POLICY IF EXISTS poomsae_agg_write
  ON public.poomsae_round_aggregates;
DROP POLICY IF EXISTS poomsae_round_aggregates_no_direct_write
  ON public.poomsae_round_aggregates;
CREATE POLICY poomsae_round_aggregates_no_direct_write
  ON public.poomsae_round_aggregates
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (false);
DROP POLICY IF EXISTS poomsae_round_aggregates_no_direct_update
  ON public.poomsae_round_aggregates;
CREATE POLICY poomsae_round_aggregates_no_direct_update
  ON public.poomsae_round_aggregates
  AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (false)
  WITH CHECK (false);
DROP POLICY IF EXISTS poomsae_round_aggregates_no_direct_delete
  ON public.poomsae_round_aggregates;
CREATE POLICY poomsae_round_aggregates_no_direct_delete
  ON public.poomsae_round_aggregates
  AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (false);

-- Drafts may be edited by competition managers. Published rows are immutable,
-- and the trigger below requires both a signed approval and the official phase.
DROP POLICY IF EXISTS poomsae_final_write
  ON public.poomsae_final_results;
DROP POLICY IF EXISTS poomsae_final_draft_insert
  ON public.poomsae_final_results;
DROP POLICY IF EXISTS poomsae_final_draft_update
  ON public.poomsae_final_results;
DROP POLICY IF EXISTS poomsae_final_draft_delete
  ON public.poomsae_final_results;

CREATE POLICY poomsae_final_draft_insert
  ON public.poomsae_final_results
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_manage_poomsae_judge_assignments()
    AND published_at IS NULL
  );
CREATE POLICY poomsae_final_draft_update
  ON public.poomsae_final_results
  FOR UPDATE TO authenticated
  USING (
    public.can_manage_poomsae_judge_assignments()
    AND published_at IS NULL
  )
  WITH CHECK (
    public.can_manage_poomsae_judge_assignments()
    AND (
      published_at IS NULL
      OR (
        published_at IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.competition_workflow_states AS w
          JOIN public.director_results_approvals AS a
            ON a.competition_id = w.competition_id
          WHERE w.competition_id = poomsae_final_results.competition_id
            AND w.phase = 'published'
            AND a.approval_status = 'signed'
            AND NULLIF(btrim(a.signature_hash), '') IS NOT NULL
        )
      )
    )
  );
CREATE POLICY poomsae_final_draft_delete
  ON public.poomsae_final_results
  FOR DELETE TO authenticated
  USING (
    public.can_manage_poomsae_judge_assignments()
    AND published_at IS NULL
  );

CREATE OR REPLACE FUNCTION public.guard_poomsae_final_result_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_phase text;
  v_signed boolean;
BEGIN
  IF NOT public.can_manage_poomsae_judge_assignments() THEN
    RAISE EXCEPTION 'La gestion des résultats Poomsae est réservée aux responsables de compétition'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.published_at IS NOT NULL
     AND (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
    RAISE EXCEPTION 'Un résultat Poomsae publié est immuable';
  END IF;

  IF NEW.published_at IS NOT NULL THEN
    SELECT w.phase INTO v_phase
    FROM public.competition_workflow_states AS w
    WHERE w.competition_id = NEW.competition_id;

    SELECT EXISTS (
      SELECT 1
      FROM public.director_results_approvals AS a
      WHERE a.competition_id = NEW.competition_id
        AND a.approval_status = 'signed'
        AND NULLIF(btrim(a.signature_hash), '') IS NOT NULL
    ) INTO v_signed;

    IF v_phase IS DISTINCT FROM 'published' OR NOT v_signed THEN
      RAISE EXCEPTION 'La publication Poomsae exige la phase officielle et la signature du directeur';
    END IF;
    NEW.published_by := COALESCE(NEW.published_by, auth.uid());
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_poomsae_final_result_write
  ON public.poomsae_final_results;
CREATE TRIGGER trg_guard_poomsae_final_result_write
  BEFORE INSERT OR UPDATE ON public.poomsae_final_results
  FOR EACH ROW EXECUTE FUNCTION public.guard_poomsae_final_result_write();

REVOKE ALL ON FUNCTION public.guard_poomsae_judge_score_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_poomsae_round_aggregate() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_poomsae_final_result_write() FROM PUBLIC;

COMMIT;
NOTIFY pgrst, 'reload schema';
