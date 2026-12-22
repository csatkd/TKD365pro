-- PRODUCTION ONLY — apply manually in the Supabase production SQL editor.
-- This file is separate from the development migration. Do not run it through
-- Replit Publish, app startup, or an automatic deployment hook.
-- Applying this file changes trigger/function behavior but does not change
-- existing competition or score data. Obtain a separate production approval
-- before executing it.

-- Preflight: fail before creating any object if the production schema differs
-- from the score and workflow schema this guard relies on.
DO $preflight$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(format('%I.%I', required.table_name, required.column_name), ', ')
    INTO v_missing
    FROM (VALUES
      ('competition_workflow_states', 'competition_id'),
      ('competition_workflow_states', 'phase'),
      ('kyorugi_match_pairings', 'competition_id'),
      ('kyorugi_match_pairings', 'status'),
      ('kyorugi_match_pairings', 'is_bye'),
      ('kyorugi_match_pairings', 'winner_name'),
      ('kyorugi_match_pairings', 'athlete1_name'),
      ('kyorugi_match_pairings', 'score_athlete1'),
      ('kyorugi_match_pairings', 'score_athlete2'),
      ('poomsae_match_pairings', 'competition_id'),
      ('poomsae_match_pairings', 'status'),
      ('poomsae_match_pairings', 'is_bye'),
      ('poomsae_match_pairings', 'winner_name'),
      ('poomsae_match_pairings', 'athlete1_name'),
      ('poomsae_match_pairings', 'score_athlete1'),
      ('poomsae_match_pairings', 'score_athlete2'),
      ('casse_match_pairings', 'competition_id'),
      ('casse_match_pairings', 'status'),
      ('casse_match_pairings', 'is_bye'),
      ('casse_match_pairings', 'winner_name'),
      ('casse_match_pairings', 'athlete1_name'),
      ('casse_match_pairings', 'score_athlete1'),
      ('casse_match_pairings', 'score_athlete2'),
      ('kyorugi_matches', 'competition_id'),
      ('kyorugi_matches', 'match_status'),
      ('kyorugi_matches', 'red_score'),
      ('kyorugi_matches', 'blue_score'),
      ('kyorugi_matches', 'winner_side'),
      ('tatami_match_slots', 'competition_id'),
      ('tatami_match_slots', 'slot_status'),
      ('referee_bouts', 'id'),
      ('referee_bouts', 'competition_id'),
      ('referee_bouts', 'bout_status'),
      ('referee_bouts', 'bout_type'),
      ('referee_bouts', 'red_athlete_name'),
      ('referee_bouts', 'blue_athlete_name'),
      ('match_scores', 'competition_id'),
      ('referee_poomsae_scores', 'bout_id'),
      ('referee_poomsae_scores', 'athlete_name'),
      ('referee_casse_scores', 'bout_id'),
      ('referee_casse_scores', 'athlete_name')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS existing
      ON existing.table_schema = 'public'
     AND existing.table_name = required.table_name
     AND existing.column_name = required.column_name
   WHERE existing.column_name IS NULL;

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Production migration stopped; required columns are missing: %', v_missing;
  END IF;
END
$preflight$;

-- Preflight report. Confirm all ten source tables exist before continuing.
SELECT
  to_regclass('public.competition_workflow_states') AS workflow_states,
  to_regclass('public.kyorugi_match_pairings') AS kyorugi_pairings,
  to_regclass('public.poomsae_match_pairings') AS poomsae_pairings,
  to_regclass('public.casse_match_pairings') AS casse_pairings,
  to_regclass('public.kyorugi_matches') AS kyorugi_matches,
  to_regclass('public.tatami_match_slots') AS tatami_match_slots,
  to_regclass('public.referee_bouts') AS referee_bouts,
  to_regclass('public.match_scores') AS match_scores,
  to_regclass('public.referee_poomsae_scores') AS referee_poomsae_scores,
  to_regclass('public.referee_casse_scores') AS referee_casse_scores;

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_competition_live_score_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_row jsonb;
  v_competition_id uuid;
  v_phase text;
  v_bout_id uuid;
  v_is_score_mutation boolean := false;
  v_old_is_scored boolean := false;
  v_new_is_scored boolean := false;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;
  v_row := CASE WHEN TG_OP = 'DELETE' THEN v_old ELSE v_new END;

  IF TG_TABLE_NAME IN ('referee_poomsae_scores', 'referee_casse_scores') THEN
    v_bout_id := NULLIF(COALESCE(v_new->>'bout_id', v_old->>'bout_id'), '')::uuid;
    SELECT rb.competition_id
      INTO v_competition_id
      FROM public.referee_bouts AS rb
     WHERE rb.id = v_bout_id;
    v_is_score_mutation := true;
  ELSE
    v_competition_id := NULLIF(v_row->>'competition_id', '')::uuid;
  END IF;

  -- Event-level practice bouts have no competition lifecycle to lock.
  IF v_competition_id IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME IN ('kyorugi_match_pairings', 'poomsae_match_pairings', 'casse_match_pairings') THEN
    v_old_is_scored :=
      COALESCE(v_old->>'score_athlete1', '') <> ''
      OR COALESCE(v_old->>'score_athlete2', '') <> ''
      OR (
        COALESCE(v_old->>'is_bye', 'false') <> 'true'
        AND (
          COALESCE(v_old->>'winner_name', '') <> ''
          OR COALESCE(v_old->>'status', '') IN ('in_progress', 'completed', 'finished', 'validated', 'published', 'walkover', 'disqualified', 'forfeit')
        )
      );
    v_new_is_scored :=
      COALESCE(v_new->>'score_athlete1', '') <> ''
      OR COALESCE(v_new->>'score_athlete2', '') <> ''
      OR (
        COALESCE(v_new->>'is_bye', 'false') <> 'true'
        AND (
          COALESCE(v_new->>'winner_name', '') <> ''
          OR COALESCE(v_new->>'status', '') IN ('in_progress', 'completed', 'finished', 'validated', 'published', 'walkover', 'disqualified', 'forfeit')
        )
      );
    IF TG_OP = 'UPDATE' THEN
      v_is_score_mutation :=
        v_old_is_scored
        OR v_new_is_scored;
    ELSE
      v_is_score_mutation := v_old_is_scored OR v_new_is_scored;
    END IF;
  ELSIF TG_TABLE_NAME = 'tatami_match_slots' THEN
    v_is_score_mutation :=
      COALESCE(v_old->>'slot_status', '') IN ('in_progress', 'completed')
      OR COALESCE(v_new->>'slot_status', '') IN ('in_progress', 'completed');
  ELSIF TG_TABLE_NAME = 'kyorugi_matches' THEN
    v_old_is_scored :=
      COALESCE(v_old->>'match_status', '') IN ('in_progress', 'completed', 'walkover', 'disqualified')
      OR v_old->>'winner_side' IS NOT NULL;
    v_new_is_scored :=
      COALESCE(v_new->>'match_status', '') IN ('in_progress', 'completed', 'walkover', 'disqualified')
      OR v_new->>'winner_side' IS NOT NULL;
    IF TG_OP = 'UPDATE' THEN
      v_is_score_mutation :=
        v_old_is_scored
        OR v_new_is_scored
        OR v_old->>'red_score' IS DISTINCT FROM v_new->>'red_score'
        OR v_old->>'blue_score' IS DISTINCT FROM v_new->>'blue_score'
        OR v_old->>'winner_side' IS DISTINCT FROM v_new->>'winner_side';
    ELSE
      v_is_score_mutation := v_new_is_scored;
    END IF;
  ELSIF TG_TABLE_NAME IN ('referee_bouts', 'match_scores') THEN
    v_is_score_mutation := true;
  END IF;

  -- Score writes hold a shared workflow-row lock; phase closure takes the
  -- conflicting row lock, so one operation must observe the other.
  SELECT workflow.phase
    INTO v_phase
    FROM public.competition_workflow_states AS workflow
   WHERE workflow.competition_id = v_competition_id
   FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Le cycle de cette compétition n’est pas initialisé; le score n’a pas été enregistré.'
      USING ERRCODE = '55000';
  END IF;

  IF v_phase IN ('results', 'published', 'archived') THEN
    RAISE EXCEPTION 'La clôture des résultats a commencé. Rechargez le combat; aucun score serveur n’a été remplacé.'
      USING ERRCODE = '55000';
  END IF;

  IF v_phase <> 'scoring' AND v_is_score_mutation THEN
    RAISE EXCEPTION 'La saisie des scores est verrouillée hors de la phase de compétition en cours.'
      USING ERRCODE = '55000';
  END IF;

  IF v_phase = 'scoring' AND TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Un combat ne peut pas être supprimé pendant la saisie des scores; annulez-le avec son statut.'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_competition_live_score_write() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_competition_results_closure()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_total bigint;
  v_open bigint;
BEGIN
  IF NEW.phase IS DISTINCT FROM 'results'
    OR OLD.phase IN ('results', 'published', 'archived') THEN
    RETURN NEW;
  END IF;

  -- The workflow row is already locked by the UPDATE; score writers hold a
  -- conflicting share lock until their own transaction ends.
  SELECT
    (SELECT count(*) FROM public.kyorugi_match_pairings p
      WHERE p.competition_id = NEW.competition_id)
    + (SELECT count(*) FROM public.poomsae_match_pairings p
      WHERE p.competition_id = NEW.competition_id)
    + (SELECT count(*) FROM public.casse_match_pairings p
      WHERE p.competition_id = NEW.competition_id)
    + (SELECT count(*) FROM public.kyorugi_matches m
      WHERE m.competition_id = NEW.competition_id)
    + (SELECT count(*) FROM public.tatami_match_slots s
      WHERE s.competition_id = NEW.competition_id)
    + (SELECT count(*) FROM public.referee_bouts b
      WHERE b.competition_id = NEW.competition_id)
    INTO v_total;

  SELECT
    (SELECT count(*) FROM public.kyorugi_match_pairings p
      WHERE p.competition_id = NEW.competition_id
        AND NOT (
          p.is_bye IS TRUE
          AND p.status::text = 'completed'
          AND p.winner_name IS NOT DISTINCT FROM p.athlete1_name
          AND COALESCE(btrim(p.score_athlete1), '') = ''
          AND COALESCE(btrim(p.score_athlete2), '') = ''
        )
        AND COALESCE(p.status::text, '') NOT IN ('completed', 'cancelled'))
    + (SELECT count(*) FROM public.poomsae_match_pairings p
      WHERE p.competition_id = NEW.competition_id
        AND NOT (
          p.is_bye IS TRUE
          AND p.status::text = 'completed'
          AND p.winner_name IS NOT DISTINCT FROM p.athlete1_name
          AND COALESCE(btrim(p.score_athlete1), '') = ''
          AND COALESCE(btrim(p.score_athlete2), '') = ''
        )
        AND COALESCE(p.status::text, '') NOT IN ('completed', 'cancelled'))
    + (SELECT count(*) FROM public.casse_match_pairings p
      WHERE p.competition_id = NEW.competition_id
        AND NOT (
          p.is_bye IS TRUE
          AND p.status::text = 'completed'
          AND p.winner_name IS NOT DISTINCT FROM p.athlete1_name
          AND COALESCE(btrim(p.score_athlete1), '') = ''
          AND COALESCE(btrim(p.score_athlete2), '') = ''
        )
        AND COALESCE(p.status::text, '') NOT IN ('completed', 'cancelled'))
    + (SELECT count(*) FROM public.kyorugi_matches m
      WHERE m.competition_id = NEW.competition_id
        AND COALESCE(m.match_status::text, '') NOT IN ('completed', 'cancelled', 'walkover', 'disqualified'))
    + (SELECT count(*) FROM public.tatami_match_slots s
      WHERE s.competition_id = NEW.competition_id
        AND COALESCE(s.slot_status::text, '') NOT IN ('completed', 'cancelled'))
    + (SELECT count(*) FROM public.referee_bouts b
      WHERE b.competition_id = NEW.competition_id
        AND COALESCE(b.bout_status::text, '') NOT IN ('completed', 'cancelled'))
    + (SELECT count(*) FROM public.referee_bouts b
      WHERE b.competition_id = NEW.competition_id
        AND b.bout_status::text = 'completed'
        AND (
          (b.bout_type = 'poomsae' AND (
            (b.red_athlete_name IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.referee_poomsae_scores s
              WHERE s.bout_id = b.id AND s.athlete_name = b.red_athlete_name
            ))
            OR (b.blue_athlete_name IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.referee_poomsae_scores s
              WHERE s.bout_id = b.id AND s.athlete_name = b.blue_athlete_name
            ))
          ))
          OR (b.bout_type = 'casse' AND (
            (b.red_athlete_name IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.referee_casse_scores s
              WHERE s.bout_id = b.id AND s.athlete_name = b.red_athlete_name
            ))
            OR (b.blue_athlete_name IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM public.referee_casse_scores s
              WHERE s.bout_id = b.id AND s.athlete_name = b.blue_athlete_name
            ))
          ))
        ))
    INTO v_open;

  IF COALESCE(v_total, 0) = 0 THEN
    RAISE EXCEPTION 'Clôture refusée: aucun combat enregistré pour cette compétition.'
      USING ERRCODE = '23514';
  END IF;

  IF COALESCE(v_open, 0) > 0 THEN
    RAISE EXCEPTION 'Clôture refusée: % enregistrement(s) de combat restent ouverts. Actualisez les scores et réessayez.', v_open
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_competition_results_closure() FROM PUBLIC, anon, authenticated;

DO $triggers$
DECLARE
  score_table text;
BEGIN
  FOREACH score_table IN ARRAY ARRAY[
    'kyorugi_match_pairings',
    'poomsae_match_pairings',
    'casse_match_pairings',
    'kyorugi_matches',
    'tatami_match_slots',
    'referee_bouts',
    'match_scores',
    'referee_poomsae_scores',
    'referee_casse_scores'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS tkd365_guard_live_score_write ON public.%I', score_table);
    EXECUTE format(
      'CREATE TRIGGER tkd365_guard_live_score_write
       BEFORE INSERT OR UPDATE OR DELETE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.guard_competition_live_score_write()',
      score_table
    );
  END LOOP;
END
$triggers$;

DROP TRIGGER IF EXISTS tkd365_guard_results_closure
  ON public.competition_workflow_states;
CREATE TRIGGER tkd365_guard_results_closure
  BEFORE UPDATE OF phase ON public.competition_workflow_states
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_competition_results_closure();

COMMIT;
NOTIFY pgrst, 'reload schema';

-- Postflight: confirm all ten trigger attachments are enabled in production.
SELECT tgrelid::regclass AS table_name, tgname, tgenabled
FROM pg_trigger
WHERE NOT tgisinternal
  AND tgname IN ('tkd365_guard_live_score_write', 'tkd365_guard_results_closure')
ORDER BY tgrelid::regclass::text;
