-- Applied to the connected Supabase database on 2026-12-15 with explicit approval.
-- Score records are writable only by active referees and super-admins.
-- Staff can continue managing unscored pairings and tatami schedules.
-- Read policies are unchanged.

BEGIN;

CREATE OR REPLACE FUNCTION public.can_enter_match_scores()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND (up.role = 'arbitre'::public.federation_role OR up.is_super_admin = true)
  );
$function$;
REVOKE ALL ON FUNCTION public.can_enter_match_scores() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_enter_match_scores() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_unscored_match_pairing(
  p_status text,
  p_winner_name text,
  p_score_athlete1 text,
  p_score_athlete2 text,
  p_is_bye boolean,
  p_athlete1_name text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $function$
  SELECT
    COALESCE(btrim(p_score_athlete1), '') = ''
    AND COALESCE(btrim(p_score_athlete2), '') = ''
    AND (
      (
        COALESCE(btrim(p_winner_name), '') = ''
        AND p_status NOT IN ('completed', 'finished', 'validated', 'published')
      )
      OR (
        p_is_bye IS TRUE
        AND p_status = 'completed'
        AND p_winner_name IS NOT DISTINCT FROM p_athlete1_name
      )
    );
$function$;
REVOKE ALL ON FUNCTION public.is_unscored_match_pairing(text, text, text, text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_unscored_match_pairing(text, text, text, text, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_match_result(
  p_pairing_id uuid,
  p_winner_side text,
  p_score_athlete1 integer,
  p_score_athlete2 integer,
  p_duration_seconds integer,
  p_notes text DEFAULT NULL::text
)
RETURNS public.kyorugi_match_pairings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.kyorugi_match_pairings;
  v_winner_name TEXT;
  v_winner_license TEXT;
  v_winner_club TEXT;
  v_next public.kyorugi_match_pairings;
  v_target_slot INTEGER;
  v_max_round INTEGER;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  IF NOT public.can_enter_match_scores() THEN
    RAISE EXCEPTION 'Seuls les arbitres et super-administrateurs peuvent saisir les scores';
  END IF;

  SELECT * INTO v_row FROM public.kyorugi_match_pairings WHERE id = p_pairing_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Combat introuvable';
  END IF;

  IF NOT (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = v_uid AND up.is_super_admin = true
    )
    OR public.is_assigned_referee(p_pairing_id)
  ) THEN
    RAISE EXCEPTION 'Vous n''etes pas autorise a saisir le resultat de ce combat (arbitre non assigne)';
  END IF;

  IF v_row.is_bye THEN
    RAISE EXCEPTION 'Un combat exempte (bye) n''a pas de resultat a saisir';
  END IF;

  IF v_row.athlete2_name IS NULL OR btrim(v_row.athlete2_name) = '' THEN
    RAISE EXCEPTION 'Le combat n''a pas encore ses deux athletes';
  END IF;

  IF p_winner_side NOT IN ('athlete1', 'athlete2') THEN
    RAISE EXCEPTION 'Vainqueur invalide';
  END IF;

  IF p_score_athlete1 IS NULL OR p_score_athlete2 IS NULL
     OR p_score_athlete1 < 0 OR p_score_athlete2 < 0 THEN
    RAISE EXCEPTION 'Points invalides';
  END IF;

  IF p_duration_seconds IS NULL OR p_duration_seconds < 0 OR p_duration_seconds > 7200 THEN
    RAISE EXCEPTION 'Duree invalide';
  END IF;

  -- Only a super-admin may correct a completed result.
  IF v_row.status = 'completed'
     AND NOT EXISTS (
       SELECT 1 FROM public.user_profiles up
       WHERE up.id = v_uid AND up.is_super_admin = true
     ) THEN
    RAISE EXCEPTION 'Resultat deja valide : seul un super-administrateur peut le corriger';
  END IF;

  IF p_winner_side = 'athlete1' THEN
    v_winner_name := v_row.athlete1_name;
    v_winner_license := v_row.athlete1_license;
    v_winner_club := v_row.athlete1_club;
  ELSE
    v_winner_name := v_row.athlete2_name;
    v_winner_license := v_row.athlete2_license;
    v_winner_club := v_row.athlete2_club;
  END IF;

  UPDATE public.kyorugi_match_pairings
  SET status = 'completed',
      winner_name = v_winner_name,
      winner_license = v_winner_license,
      score_athlete1 = p_score_athlete1::TEXT,
      score_athlete2 = p_score_athlete2::TEXT,
      match_duration_seconds = p_duration_seconds,
      notes = COALESCE(NULLIF(btrim(p_notes), ''), notes),
      recorded_by = v_uid,
      recorded_at = v_now,
      started_at = COALESCE(started_at, v_now - make_interval(secs => p_duration_seconds)),
      ended_at = v_now
  WHERE id = p_pairing_id
  RETURNING * INTO v_row;

  -- Advance the winner to the next round (single elimination layout).
  SELECT MAX(round_number) INTO v_max_round
  FROM public.kyorugi_match_pairings
  WHERE competition_id IS NOT DISTINCT FROM v_row.competition_id
    AND weight_category = v_row.weight_category
    AND age_category = v_row.age_category
    AND gender = v_row.gender
    AND COALESCE(bracket_side, 'winners') = COALESCE(v_row.bracket_side, 'winners');

  IF v_row.round_number < COALESCE(v_max_round, v_row.round_number) THEN
    SELECT * INTO v_next
    FROM public.kyorugi_match_pairings
    WHERE competition_id IS NOT DISTINCT FROM v_row.competition_id
      AND weight_category = v_row.weight_category
      AND age_category = v_row.age_category
      AND gender = v_row.gender
      AND COALESCE(bracket_side, 'winners') = COALESCE(v_row.bracket_side, 'winners')
      AND round_number = v_row.round_number + 1
      AND match_number = ((v_row.match_number + 1) / 2)
    LIMIT 1
    FOR UPDATE;

    IF FOUND AND v_next.status <> 'completed' THEN
      v_target_slot := CASE WHEN (v_row.match_number % 2) = 1 THEN 1 ELSE 2 END;
      IF v_target_slot = 1 THEN
        UPDATE public.kyorugi_match_pairings
        SET athlete1_name = v_winner_name,
            athlete1_license = v_winner_license,
            athlete1_club = v_winner_club
        WHERE id = v_next.id;
      ELSE
        UPDATE public.kyorugi_match_pairings
        SET athlete2_name = v_winner_name,
            athlete2_license = v_winner_license,
            athlete2_club = v_winner_club
        WHERE id = v_next.id;
      END IF;
    END IF;
  END IF;

  -- Mirror into the live tables read by the dashboard and live bracket view.
  UPDATE public.kyorugi_matches km
  SET red_score = p_score_athlete1,
      blue_score = p_score_athlete2,
      winner_side = CASE WHEN p_winner_side = 'athlete1' THEN 'red' ELSE 'blue' END,
      win_method = CASE WHEN km.win_method = '' THEN 'points' ELSE km.win_method END,
      match_status = 'completed',
      duration_secs = p_duration_seconds,
      recorded_by = v_uid,
      updated_at = v_now
  WHERE km.competition_id IS NOT DISTINCT FROM v_row.competition_id
    AND lower(btrim(COALESCE(km.red_name, ''))) = lower(btrim(v_row.athlete1_name))
    AND lower(btrim(COALESCE(km.blue_name, ''))) = lower(btrim(COALESCE(v_row.athlete2_name, '')))
    AND km.match_status <> 'completed';

  UPDATE public.bracket_matches bm
  SET winner_name = v_winner_name,
      loser_name = CASE WHEN p_winner_side = 'athlete1' THEN v_row.athlete2_name ELSE v_row.athlete1_name END,
      status = 'completed',
      completed_at = v_now,
      updated_at = v_now
  WHERE bm.competition_id IS NOT DISTINCT FROM v_row.competition_id
    AND lower(btrim(COALESCE(bm.athlete1_name, ''))) = lower(btrim(v_row.athlete1_name))
    AND lower(btrim(COALESCE(bm.athlete2_name, ''))) = lower(btrim(COALESCE(v_row.athlete2_name, '')))
    AND bm.status <> 'completed';

  RETURN v_row;
END;
$function$;

DO $policies$
DECLARE
  score_table text;
  pairing_table text;
BEGIN
  FOREACH score_table IN ARRAY ARRAY[
    'kyorugi_matches',
    'referee_bouts',
    'referee_poomsae_scores',
    'referee_casse_scores',
    'match_scores',
    'match_score_summary'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', score_table || '_score_entry_insert', score_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', score_table || '_score_entry_update', score_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', score_table || '_score_entry_delete', score_table);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.can_enter_match_scores())',
      score_table || '_score_entry_insert',
      score_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.can_enter_match_scores()) WITH CHECK (public.can_enter_match_scores())',
      score_table || '_score_entry_update',
      score_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.can_enter_match_scores())',
      score_table || '_score_entry_delete',
      score_table
    );
  END LOOP;

  FOREACH pairing_table IN ARRAY ARRAY[
    'kyorugi_match_pairings',
    'poomsae_match_pairings',
    'casse_match_pairings'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pairing_table || '_score_entry_insert', pairing_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pairing_table || '_score_entry_update', pairing_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pairing_table || '_score_entry_delete', pairing_table);

    -- Staff can create only unscored matches; score roles use the result RPCs and updates.
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.is_staff_user() AND public.is_unscored_match_pairing(status, winner_name, score_athlete1, score_athlete2, is_bye, athlete1_name))',
      pairing_table || '_score_entry_insert',
      pairing_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.can_enter_match_scores() OR (public.is_staff_user() AND public.is_unscored_match_pairing(status, winner_name, score_athlete1, score_athlete2, is_bye, athlete1_name))) WITH CHECK (public.can_enter_match_scores() OR (public.is_staff_user() AND public.is_unscored_match_pairing(status, winner_name, score_athlete1, score_athlete2, is_bye, athlete1_name)))',
      pairing_table || '_score_entry_update',
      pairing_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_staff_user() AND public.is_unscored_match_pairing(status, winner_name, score_athlete1, score_athlete2, is_bye, athlete1_name))',
      pairing_table || '_score_entry_delete',
      pairing_table
    );
  END LOOP;
END
$policies$;

DROP POLICY IF EXISTS tatami_match_slots_score_entry_insert
  ON public.tatami_match_slots;
DROP POLICY IF EXISTS tatami_match_slots_score_entry_update
  ON public.tatami_match_slots;
DROP POLICY IF EXISTS tatami_match_slots_score_entry_delete
  ON public.tatami_match_slots;

CREATE POLICY tatami_match_slots_score_entry_insert
  ON public.tatami_match_slots AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_user());
CREATE POLICY tatami_match_slots_score_entry_update
  ON public.tatami_match_slots AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_staff_user() OR public.can_enter_match_scores())
  WITH CHECK (public.is_staff_user() OR public.can_enter_match_scores());
CREATE POLICY tatami_match_slots_score_entry_delete
  ON public.tatami_match_slots AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (public.is_staff_user());

COMMIT;
NOTIFY pgrst, 'reload schema';
