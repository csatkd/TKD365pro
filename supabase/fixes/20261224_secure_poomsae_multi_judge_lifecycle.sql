-- Prepare only: apply the WT rule-profile migration first, then this lifecycle migration.
-- Use only the intended Supabase project after review.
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
     OR to_regclass('public.director_results_approvals') IS NULL
     OR to_regclass('public.referee_poomsae_scores') IS NULL
     OR to_regclass('public.competition_final_results') IS NULL
     OR to_regclass('public.club_medal_leaderboard') IS NULL
     OR to_regclass('public.clubs') IS NULL THEN
    RAISE EXCEPTION 'Poomsae lifecycle preflight failed: one or more required tables are missing';
  END IF;
  IF to_regprocedure('public.can_enter_match_scores()') IS NULL THEN
    RAISE EXCEPTION 'Poomsae lifecycle preflight failed: can_enter_match_scores() is missing';
  END IF;
  IF to_regprocedure('public.refresh_club_medal_leaderboard_unchecked(uuid)') IS NULL
     OR to_regprocedure('public.is_staff_user()') IS NULL THEN
    RAISE EXCEPTION 'Poomsae lifecycle preflight failed: secure club-ranking helpers are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competitions'
      AND column_name = 'rule_profile_snapshot'
  ) THEN
    RAISE EXCEPTION 'Poomsae lifecycle preflight failed: apply the WT competition rule profile migration first';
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
  judge_number integer NOT NULL,
  panel_size integer NOT NULL DEFAULT 5,
  judge_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT poomsae_judge_assignments_panel_and_number_check
    CHECK (panel_size IN (5, 7) AND judge_number BETWEEN 1 AND panel_size),
  CONSTRAINT poomsae_judge_assignments_slot_unique
    UNIQUE (competition_id, tatami_label, judge_number),
  CONSTRAINT poomsae_judge_assignments_user_unique
    UNIQUE (competition_id, tatami_label, judge_id)
);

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
  p_panel_size integer,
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
  v_phase text;
  v_min_judge_number integer;
  v_max_judge_number integer;
  v_discipline text;
  v_rule_snapshot jsonb;
BEGIN
  IF NOT public.can_manage_poomsae_judge_assignments() THEN
    RAISE EXCEPTION 'Seuls la Fédération, les ligues et les superadmins peuvent affecter les juges Poomsae'
      USING ERRCODE = '42501';
  END IF;
  IF p_competition_id IS NULL OR NULLIF(btrim(p_tatami_label), '') IS NULL THEN
    RAISE EXCEPTION 'Compétition et tatami obligatoires';
  END IF;
  SELECT w.phase INTO v_phase
  FROM public.competition_workflow_states AS w
  WHERE w.competition_id = p_competition_id
  FOR UPDATE;
  IF v_phase IS NULL OR v_phase NOT IN ('draws', 'tatami', 'scoring') THEN
    RAISE EXCEPTION 'Les affectations de juges sont permises pendant la préparation ou la saisie des scores';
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
    (competition_id, tatami_label, judge_number, panel_size, judge_id, assigned_by)
  SELECT
    p_competition_id,
    btrim(p_tatami_label),
    x.judge_number,
    p_panel_size,
    x.judge_id,
    auth.uid()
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

CREATE OR REPLACE FUNCTION public.save_poomsae_judge_panel(
  p_competition_id uuid,
  p_tatami_label text,
  p_assignments jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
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

CREATE OR REPLACE FUNCTION public.replace_poomsae_match_pairings(
  p_competition_id uuid,
  p_pairings jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_inserted integer;
  v_phase text;
  v_bye record;
  v_position integer;
  v_target_id uuid;
  v_target_slot integer;
  v_winner public.poomsae_registrations;
BEGIN
  IF NOT public.can_manage_poomsae_judge_assignments() THEN
    RAISE EXCEPTION 'Seuls la Fédération, les ligues et les superadmins peuvent générer les appariements Poomsae'
      USING ERRCODE = '42501';
  END IF;
  IF p_competition_id IS NULL OR jsonb_typeof(p_pairings) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Compétition et liste d’appariements obligatoires';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_pairings) AS x(competition_id uuid)
    WHERE x.competition_id IS DISTINCT FROM p_competition_id
  ) THEN
    RAISE EXCEPTION 'Tous les appariements doivent appartenir à la compétition sélectionnée';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_pairings) AS x(
      competition_id uuid,
      athlete1_registration_id uuid,
      athlete2_registration_id uuid
    )
    LEFT JOIN public.poomsae_registrations AS r1
      ON r1.id = x.athlete1_registration_id
    LEFT JOIN public.poomsae_registrations AS r2
      ON r2.id = x.athlete2_registration_id
    WHERE (x.athlete1_registration_id IS NOT NULL
        AND (r1.id IS NULL OR r1.competition_id IS DISTINCT FROM p_competition_id OR r1.registration_status <> 'approved'))
       OR (x.athlete2_registration_id IS NOT NULL
        AND (r2.id IS NULL OR r2.competition_id IS DISTINCT FROM p_competition_id OR r2.registration_status <> 'approved'))
       OR (x.athlete1_registration_id IS NOT NULL
        AND x.athlete1_registration_id = x.athlete2_registration_id)
  ) THEN
    RAISE EXCEPTION 'Chaque participant doit être une inscription approuvée de cette compétition';
  END IF;

  SELECT w.phase INTO v_phase
  FROM public.competition_workflow_states AS w
  WHERE w.competition_id = p_competition_id
  FOR UPDATE;
  IF v_phase IS DISTINCT FROM 'draws' THEN
    RAISE EXCEPTION 'Le cycle doit être à l’étape des tirages pour remplacer les appariements';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.poomsae_judge_scores AS s
    WHERE s.competition_id = p_competition_id
  ) THEN
    RAISE EXCEPTION 'Les appariements ne peuvent plus être remplacés après la première note';
  END IF;

  DELETE FROM public.poomsae_match_pairings
  WHERE competition_id = p_competition_id;

  INSERT INTO public.poomsae_match_pairings (
    competition_id, belt_grade, age_category, registrant_type, gender, performance_type, format,
    round_number, match_number,
    athlete1_registration_id, athlete1_name, athlete1_license, athlete1_club,
    athlete2_registration_id, athlete2_name, athlete2_license, athlete2_club,
    is_bye, tatami, time_slot, duration_minutes, status, winner_name,
    score_athlete1, score_athlete2, notes, bracket_side
  )
  SELECT
    x.competition_id, x.belt_grade, x.age_category,
    CASE x.performance_type
      WHEN 'paire' THEN 'pair'
      WHEN 'equipe' THEN 'team'
      ELSE 'individual'
    END,
    x.gender,
    x.performance_type, x.format, x.round_number, x.match_number,
    x.athlete1_registration_id, x.athlete1_name, x.athlete1_license, x.athlete1_club,
    x.athlete2_registration_id, x.athlete2_name, x.athlete2_license, x.athlete2_club,
    x.is_bye, x.tatami, x.time_slot, x.duration_minutes, x.status,
    x.winner_name, x.score_athlete1, x.score_athlete2, x.notes, x.bracket_side
  FROM jsonb_to_recordset(p_pairings) AS x(
    competition_id uuid,
    belt_grade text,
    age_category text,
    gender text,
    performance_type text,
    format text,
    round_number integer,
    match_number integer,
    athlete1_registration_id uuid,
    athlete1_name text,
    athlete1_license text,
    athlete1_club text,
    athlete2_registration_id uuid,
    athlete2_name text,
    athlete2_license text,
    athlete2_club text,
    is_bye boolean,
    tatami text,
    time_slot timestamptz,
    duration_minutes integer,
    status text,
    winner_name text,
    score_athlete1 text,
    score_athlete2 text,
    notes text,
    bracket_side text
  );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  FOR v_bye IN
    SELECT p.*
    FROM public.poomsae_match_pairings AS p
    WHERE p.competition_id = p_competition_id
      AND p.format = 'knockout'
      AND p.is_bye = true
      AND p.athlete1_registration_id IS NOT NULL
      AND p.status = 'completed'
    ORDER BY p.round_number, p.match_number
  LOOP
    SELECT ranked.position INTO v_position
    FROM (
      SELECT p.id, row_number() OVER (ORDER BY p.match_number, p.id)::integer AS position
      FROM public.poomsae_match_pairings AS p
      WHERE p.competition_id = v_bye.competition_id
        AND p.belt_grade = v_bye.belt_grade
        AND p.age_category = v_bye.age_category
        AND p.gender = v_bye.gender
        AND p.performance_type = v_bye.performance_type
        AND p.round_number = v_bye.round_number
        AND p.format = 'knockout'
    ) AS ranked
    WHERE ranked.id = v_bye.id;

    SELECT ranked.id INTO v_target_id
    FROM (
      SELECT p.id, row_number() OVER (ORDER BY p.match_number, p.id)::integer AS position
      FROM public.poomsae_match_pairings AS p
      WHERE p.competition_id = v_bye.competition_id
        AND p.belt_grade = v_bye.belt_grade
        AND p.age_category = v_bye.age_category
        AND p.gender = v_bye.gender
        AND p.performance_type = v_bye.performance_type
        AND p.round_number = v_bye.round_number + 1
        AND p.format = 'knockout'
    ) AS ranked
    WHERE ranked.position = ((v_position + 1) / 2);

    IF v_target_id IS NULL THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_winner
    FROM public.poomsae_registrations AS r
    WHERE r.id = v_bye.athlete1_registration_id;
    v_target_slot := CASE WHEN v_position % 2 = 1 THEN 1 ELSE 2 END;

    IF v_target_slot = 1 THEN
      UPDATE public.poomsae_match_pairings
      SET athlete1_registration_id = v_winner.id,
          athlete1_name = COALESCE(NULLIF(v_bye.athlete1_name, ''), v_winner.athlete_name),
          athlete1_license = CASE
            WHEN v_winner.registrant_type = 'pair'
              THEN concat_ws(' / ', NULLIF(v_winner.athlete_license, ''), NULLIF(v_winner.pair_partner_license, ''))
            ELSE COALESCE(v_winner.athlete_license, '')
          END,
          athlete1_club = COALESCE(v_winner.club_name, '')
      WHERE id = v_target_id
        AND (athlete1_registration_id IS NULL OR athlete1_registration_id = v_winner.id);
    ELSE
      UPDATE public.poomsae_match_pairings
      SET athlete2_registration_id = v_winner.id,
          athlete2_name = COALESCE(NULLIF(v_bye.athlete1_name, ''), v_winner.athlete_name),
          athlete2_license = CASE
            WHEN v_winner.registrant_type = 'pair'
              THEN concat_ws(' / ', NULLIF(v_winner.athlete_license, ''), NULLIF(v_winner.pair_partner_license, ''))
            ELSE COALESCE(v_winner.athlete_license, '')
          END,
          athlete2_club = COALESCE(v_winner.club_name, '')
      WHERE id = v_target_id
        AND (athlete2_registration_id IS NULL OR athlete2_registration_id = v_winner.id);
    END IF;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Conflit d’exemption dans le tableau Poomsae; génération annulée';
    END IF;
  END LOOP;

  RETURN v_inserted;
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_poomsae_match_pairings(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.replace_poomsae_match_pairings(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_poomsae_pairing_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_score1 numeric;
  v_score2 numeric;
  v_finalized1 boolean;
  v_finalized2 boolean;
  v_expected_winner text;
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF (NEW.competition_id, NEW.round_number, NEW.belt_grade, NEW.age_category,
      NEW.gender, NEW.performance_type, NEW.format, NEW.is_bye,
      NEW.athlete1_registration_id, NEW.athlete2_registration_id)
     IS DISTINCT FROM
     (OLD.competition_id, OLD.round_number, OLD.belt_grade, OLD.age_category,
      OLD.gender, OLD.performance_type, OLD.format, OLD.is_bye,
      OLD.athlete1_registration_id, OLD.athlete2_registration_id)
     AND (
       EXISTS (
         SELECT 1
         FROM public.poomsae_judge_scores AS s
         WHERE s.competition_id = OLD.competition_id
           AND s.round_number = OLD.round_number
           AND s.registration_id IN (OLD.athlete1_registration_id, OLD.athlete2_registration_id)
       )
       OR EXISTS (
         SELECT 1
         FROM public.poomsae_round_aggregates AS a
         WHERE a.round_number = OLD.round_number
           AND a.registration_id IN (OLD.athlete1_registration_id, OLD.athlete2_registration_id)
       )
     ) THEN
    RAISE EXCEPTION 'La structure d’un passage Poomsae noté ne peut plus être modifiée';
  END IF;

  IF NEW.status <> 'completed' THEN
    RETURN NEW;
  END IF;

  IF NEW.is_bye IS TRUE THEN
    IF NEW.athlete1_registration_id IS NULL
       OR NEW.winner_name IS DISTINCT FROM NEW.athlete1_name THEN
      RAISE EXCEPTION 'Une exemption Poomsae doit garder son athlète inscrit comme vainqueur';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.athlete1_registration_id IS NULL OR NEW.athlete2_registration_id IS NULL THEN
    RAISE EXCEPTION 'Un appariement Poomsae ne peut se terminer sans les deux inscriptions identifiées';
  END IF;

  SELECT a.round_total, a.is_finalized
    INTO v_score1, v_finalized1
  FROM public.poomsae_round_aggregates AS a
  WHERE a.registration_id = NEW.athlete1_registration_id
    AND a.round_number = NEW.round_number;
  SELECT a.round_total, a.is_finalized
    INTO v_score2, v_finalized2
  FROM public.poomsae_round_aggregates AS a
  WHERE a.registration_id = NEW.athlete2_registration_id
    AND a.round_number = NEW.round_number;

  IF v_finalized1 IS DISTINCT FROM true OR v_finalized2 IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Les agrégats du jury officiel doivent être finalisés avant de terminer l’appariement';
  END IF;

  v_expected_winner := CASE
    WHEN v_score1 > v_score2 THEN NEW.athlete1_name
    WHEN v_score2 > v_score1 THEN NEW.athlete2_name
    ELSE ''
  END;
  IF NULLIF(btrim(NEW.score_athlete1), '')::numeric IS DISTINCT FROM v_score1
     OR NULLIF(btrim(NEW.score_athlete2), '')::numeric IS DISTINCT FROM v_score2
     OR COALESCE(NEW.winner_name, '') IS DISTINCT FROM v_expected_winner THEN
    RAISE EXCEPTION 'Scores et vainqueur doivent correspondre aux agrégats Poomsae finalisés';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_poomsae_pairing_completion
  ON public.poomsae_match_pairings;
CREATE TRIGGER trg_guard_poomsae_pairing_completion
  BEFORE UPDATE ON public.poomsae_match_pairings
  FOR EACH ROW EXECUTE FUNCTION public.guard_poomsae_pairing_completion();

DROP POLICY IF EXISTS poomsae_pairings_direct_delete_guard
  ON public.poomsae_match_pairings;
CREATE POLICY poomsae_pairings_direct_delete_guard
  ON public.poomsae_match_pairings
  AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (false);

CREATE OR REPLACE FUNCTION public.progress_poomsae_pairings(
  p_competition_id uuid,
  p_round_number integer,
  p_registration_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_pairing record;
  v_score1 numeric;
  v_score2 numeric;
  v_finalized1 boolean;
  v_finalized2 boolean;
  v_winner_id uuid;
  v_winner_name text;
  v_position integer;
  v_target_id uuid;
  v_target_slot integer;
  v_winner public.poomsae_registrations;
BEGIN
  FOR v_pairing IN
    SELECT p.*
    FROM public.poomsae_match_pairings AS p
    WHERE p.competition_id = p_competition_id
      AND p.round_number = p_round_number
      AND p.status <> 'cancelled'
      AND (
        p.athlete1_registration_id = p_registration_id
        OR p.athlete2_registration_id = p_registration_id
      )
  LOOP
    SELECT a.round_total, a.is_finalized
      INTO v_score1, v_finalized1
    FROM public.poomsae_round_aggregates AS a
    WHERE a.registration_id = v_pairing.athlete1_registration_id
      AND a.round_number = v_pairing.round_number;

    IF v_pairing.athlete2_registration_id IS NOT NULL THEN
      SELECT a.round_total, a.is_finalized
        INTO v_score2, v_finalized2
      FROM public.poomsae_round_aggregates AS a
      WHERE a.registration_id = v_pairing.athlete2_registration_id
        AND a.round_number = v_pairing.round_number;
    ELSE
      v_score2 := 0;
      v_finalized2 := v_pairing.is_bye;
    END IF;

    IF v_finalized1 IS DISTINCT FROM true OR v_finalized2 IS DISTINCT FROM true THEN
      CONTINUE;
    END IF;

    v_winner_id := CASE
      WHEN v_pairing.athlete2_registration_id IS NULL THEN v_pairing.athlete1_registration_id
      WHEN COALESCE(v_score1, 0) > COALESCE(v_score2, 0) THEN v_pairing.athlete1_registration_id
      WHEN COALESCE(v_score2, 0) > COALESCE(v_score1, 0) THEN v_pairing.athlete2_registration_id
      ELSE NULL
    END;
    v_winner_name := NULL;

    IF v_winner_id IS NOT NULL THEN
      SELECT * INTO v_winner
      FROM public.poomsae_registrations AS r
      WHERE r.id = v_winner_id;
      v_winner_name := v_winner.athlete_name;
      IF v_winner.registrant_type = 'team' AND NULLIF(v_winner.team_name, '') IS NOT NULL THEN
        v_winner_name := v_winner.team_name;
      ELSIF v_winner.registrant_type = 'pair'
            AND NULLIF(v_winner.pair_partner_name, '') IS NOT NULL THEN
        v_winner_name := concat_ws(' / ', v_winner.athlete_name, v_winner.pair_partner_name);
      END IF;
    END IF;

    UPDATE public.poomsae_match_pairings
    SET status = 'completed',
        score_athlete1 = COALESCE(v_score1, 0)::text,
        score_athlete2 = COALESCE(v_score2, 0)::text,
        winner_name = COALESCE(v_winner_name, '')
    WHERE id = v_pairing.id
      AND status <> 'completed';

    IF v_pairing.format <> 'knockout' OR v_winner_id IS NULL THEN
      CONTINUE;
    END IF;

    SELECT ranked.position INTO v_position
    FROM (
      SELECT p.id, row_number() OVER (ORDER BY p.match_number, p.id)::integer AS position
      FROM public.poomsae_match_pairings AS p
      WHERE p.competition_id = v_pairing.competition_id
        AND p.belt_grade = v_pairing.belt_grade
        AND p.age_category = v_pairing.age_category
        AND p.gender = v_pairing.gender
        AND p.performance_type = v_pairing.performance_type
        AND p.round_number = v_pairing.round_number
        AND p.format = 'knockout'
    ) AS ranked
    WHERE ranked.id = v_pairing.id;

    SELECT ranked.id INTO v_target_id
    FROM (
      SELECT p.id, row_number() OVER (ORDER BY p.match_number, p.id)::integer AS position
      FROM public.poomsae_match_pairings AS p
      WHERE p.competition_id = v_pairing.competition_id
        AND p.belt_grade = v_pairing.belt_grade
        AND p.age_category = v_pairing.age_category
        AND p.gender = v_pairing.gender
        AND p.performance_type = v_pairing.performance_type
        AND p.round_number = v_pairing.round_number + 1
        AND p.format = 'knockout'
    ) AS ranked
    WHERE ranked.position = ((v_position + 1) / 2);

    IF v_target_id IS NULL THEN
      CONTINUE;
    END IF;
    v_target_slot := CASE WHEN v_position % 2 = 1 THEN 1 ELSE 2 END;

    IF v_target_slot = 1 THEN
      UPDATE public.poomsae_match_pairings
      SET athlete1_registration_id = v_winner.id,
          athlete1_name = COALESCE(NULLIF(v_winner_name, ''), v_winner.athlete_name),
          athlete1_license = CASE
            WHEN v_winner.registrant_type = 'pair'
              THEN concat_ws(' / ', NULLIF(v_winner.athlete_license, ''), NULLIF(v_winner.pair_partner_license, ''))
            ELSE COALESCE(v_winner.athlete_license, '')
          END,
          athlete1_club = COALESCE(v_winner.club_name, '')
      WHERE id = v_target_id
        AND (athlete1_registration_id IS NULL OR athlete1_registration_id = v_winner.id);
    ELSE
      UPDATE public.poomsae_match_pairings
      SET athlete2_registration_id = v_winner.id,
          athlete2_name = COALESCE(NULLIF(v_winner_name, ''), v_winner.athlete_name),
          athlete2_license = CASE
            WHEN v_winner.registrant_type = 'pair'
              THEN concat_ws(' / ', NULLIF(v_winner.athlete_license, ''), NULLIF(v_winner.pair_partner_license, ''))
            ELSE COALESCE(v_winner.athlete_license, '')
          END,
          athlete2_club = COALESCE(v_winner.club_name, '')
      WHERE id = v_target_id
        AND (athlete2_registration_id IS NULL OR athlete2_registration_id = v_winner.id);
    END IF;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Conflit de progression du tableau Poomsae; la note n’a pas été validée';
    END IF;
  END LOOP;
END;
$function$;
-- The aggregate trigger calls this helper as its owner; it is not a client RPC.
REVOKE ALL ON FUNCTION public.progress_poomsae_pairings(uuid, integer, uuid) FROM PUBLIC, anon, authenticated;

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

DROP POLICY IF EXISTS poomsae_legacy_scores_block_insert
  ON public.referee_poomsae_scores;
CREATE POLICY poomsae_legacy_scores_block_insert
  ON public.referee_poomsae_scores
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (false);
DROP POLICY IF EXISTS poomsae_legacy_scores_block_update
  ON public.referee_poomsae_scores;
CREATE POLICY poomsae_legacy_scores_block_update
  ON public.referee_poomsae_scores
  AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (false)
  WITH CHECK (false);
DROP POLICY IF EXISTS poomsae_legacy_scores_block_delete
  ON public.referee_poomsae_scores;
CREATE POLICY poomsae_legacy_scores_block_delete
  ON public.referee_poomsae_scores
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
  WHERE w.competition_id = v_competition_id
  FOR UPDATE;
  IF v_phase IS DISTINCT FROM 'scoring' THEN
    RAISE EXCEPTION 'La compétition doit être en phase de saisie des scores';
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
    RAISE EXCEPTION 'Les notes du jury officiel de ce passage sont finalisées et verrouillées';
  END IF;

  IF TG_OP = 'UPDATE'
     AND (
       OLD.entered_by IS DISTINCT FROM auth.uid()
       OR OLD.registration_id IS DISTINCT FROM NEW.registration_id
       OR OLD.round_number IS DISTINCT FROM NEW.round_number
       OR OLD.competition_id IS DISTINCT FROM NEW.competition_id
     ) THEN
    RAISE EXCEPTION 'Vous ne pouvez modifier que votre propre note et son identité ne peut pas changer';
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
  NEW.entered_at := CASE WHEN TG_OP = 'INSERT' THEN now() ELSE OLD.entered_at END;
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

  SELECT r.competition_id
    INTO v_competition_id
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

  IF v_finalized THEN
    PERFORM public.progress_poomsae_pairings(
      v_competition_id,
      v_round_number,
      v_registration_id
    );
  END IF;

  RETURN NULL;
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
          WHERE w.competition_id = poomsae_final_results.competition_id
            AND w.phase = 'published'
            AND (
              SELECT a.approval_status = 'signed'
                AND NULLIF(btrim(a.signature_hash), '') IS NOT NULL
              FROM public.director_results_approvals AS a
              WHERE a.competition_id = w.competition_id
              ORDER BY a.created_at DESC
              LIMIT 1
            )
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

DROP POLICY IF EXISTS poomsae_final_write_guard_insert
  ON public.poomsae_final_results;
CREATE POLICY poomsae_final_write_guard_insert
  ON public.poomsae_final_results
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_manage_poomsae_judge_assignments()
    AND published_at IS NULL
  );
DROP POLICY IF EXISTS poomsae_final_write_guard_update
  ON public.poomsae_final_results;
CREATE POLICY poomsae_final_write_guard_update
  ON public.poomsae_final_results
  AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (
    public.can_manage_poomsae_judge_assignments()
    AND published_at IS NULL
  )
  WITH CHECK (
    public.can_manage_poomsae_judge_assignments()
    AND (
      published_at IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.competition_workflow_states AS w
        WHERE w.competition_id = poomsae_final_results.competition_id
          AND w.phase = 'published'
          AND COALESCE((
            SELECT a.approval_status = 'signed'
              AND NULLIF(btrim(a.signature_hash), '') IS NOT NULL
            FROM public.director_results_approvals AS a
            WHERE a.competition_id = w.competition_id
            ORDER BY a.created_at DESC
            LIMIT 1
          ), false)
      )
    )
  );
DROP POLICY IF EXISTS poomsae_final_write_guard_delete
  ON public.poomsae_final_results;
CREATE POLICY poomsae_final_write_guard_delete
  ON public.poomsae_final_results
  AS RESTRICTIVE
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

    SELECT COALESCE((
      SELECT a.approval_status = 'signed'
        AND NULLIF(btrim(a.signature_hash), '') IS NOT NULL
      FROM public.director_results_approvals AS a
      WHERE a.competition_id = NEW.competition_id
      ORDER BY a.created_at DESC
      LIMIT 1
    ), false) INTO v_signed;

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

-- Add discipline-specific Poomsae medals to the shared club leaderboard.
CREATE OR REPLACE FUNCTION public.refresh_club_medal_leaderboard(p_competition_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

  WITH eligible_poomsae AS (
    SELECT
      lower(btrim(p.athlete_club)) AS club_key,
      btrim(p.athlete_club) AS club_name,
      lower(btrim(p.athlete_name)) AS athlete_key,
      p.medal,
      COALESCE(p.ranking_points_awarded, 0) AS ranking_points_awarded
    FROM public.poomsae_final_results AS p
    WHERE p.competition_id = p_competition_id
      AND p.medal IS NOT NULL
      AND NULLIF(btrim(p.athlete_club), '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.competition_final_results AS cfr
        WHERE cfr.competition_id = p.competition_id
          AND lower(btrim(cfr.event_type)) = 'poomsae'
          AND lower(btrim(cfr.category_name)) = lower(btrim(p.category_name))
          AND lower(btrim(cfr.athlete_name)) = lower(btrim(p.athlete_name))
      )
  ),
  poomsae_by_club AS (
    SELECT
      club_key,
      min(club_name) AS club_name,
      count(*) FILTER (WHERE medal = 'gold')::integer AS gold_medals,
      count(*) FILTER (WHERE medal = 'silver')::integer AS silver_medals,
      count(*) FILTER (WHERE medal = 'bronze')::integer AS bronze_medals,
      count(*)::integer AS total_medals,
      sum(ranking_points_awarded)::integer AS total_points,
      count(DISTINCT athlete_key) FILTER (
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.competition_final_results AS cfr
          WHERE cfr.competition_id = p_competition_id
            AND lower(btrim(COALESCE(cfr.athlete_club, ''))) = eligible_poomsae.club_key
            AND lower(btrim(cfr.athlete_name)) = eligible_poomsae.athlete_key
        )
      )::integer AS athletes_count
    FROM eligible_poomsae
    GROUP BY club_key
  ),
  merged AS (
    SELECT
      COALESCE(current.club_name, p.club_name) AS club_name,
      p.gold_medals,
      p.silver_medals,
      p.bronze_medals,
      p.total_medals,
      p.total_points,
      p.athletes_count
    FROM poomsae_by_club AS p
    LEFT JOIN public.club_medal_leaderboard AS current
      ON current.competition_id = p_competition_id
     AND lower(btrim(current.club_name)) = p.club_key
  )
  INSERT INTO public.club_medal_leaderboard (
    competition_id, club_name, club_id, gold_medals, silver_medals,
    bronze_medals, total_medals, total_points, athletes_count,
    rank_position, last_updated_at
  )
  SELECT
    p_competition_id,
    m.club_name,
    (
      SELECT c.id
      FROM public.clubs AS c
      WHERE lower(btrim(c.name)) = lower(btrim(m.club_name))
      ORDER BY c.id
      LIMIT 1
    ),
    m.gold_medals,
    m.silver_medals,
    m.bronze_medals,
    m.total_medals,
    m.total_points,
    m.athletes_count,
    1,
    now()
  FROM merged AS m
  ON CONFLICT (competition_id, club_name)
  DO UPDATE SET
    gold_medals = public.club_medal_leaderboard.gold_medals + EXCLUDED.gold_medals,
    silver_medals = public.club_medal_leaderboard.silver_medals + EXCLUDED.silver_medals,
    bronze_medals = public.club_medal_leaderboard.bronze_medals + EXCLUDED.bronze_medals,
    total_medals = public.club_medal_leaderboard.total_medals + EXCLUDED.total_medals,
    total_points = public.club_medal_leaderboard.total_points + EXCLUDED.total_points,
    athletes_count = public.club_medal_leaderboard.athletes_count + EXCLUDED.athletes_count,
    last_updated_at = now();

  WITH ranked AS (
    SELECT
      id,
      row_number() OVER (
        ORDER BY gold_medals DESC, silver_medals DESC, bronze_medals DESC, club_name
      )::integer AS new_rank
    FROM public.club_medal_leaderboard
    WHERE competition_id = p_competition_id
  )
  UPDATE public.club_medal_leaderboard AS leaderboard
  SET rank_position = ranked.new_rank,
      last_updated_at = now()
  FROM ranked
  WHERE leaderboard.id = ranked.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.refresh_club_medal_leaderboard(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_club_medal_leaderboard(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.guard_poomsae_judge_score_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_poomsae_round_aggregate() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_poomsae_final_result_write() FROM PUBLIC;

COMMIT;
NOTIFY pgrst, 'reload schema';
