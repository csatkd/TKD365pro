-- Production copy: replace automatic bout starts with calls requiring referee confirmation.
-- NOT APPLIED. Confirm the production target and obtain separate approval before execution.
-- Replit Publish does not copy these external Supabase functions or triggers.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.tatami_match_slots') IS NULL
     OR to_regclass('public.competition_workflow_states') IS NULL
     OR to_regclass('public.tatami_sessions') IS NULL THEN
    RAISE EXCEPTION 'Tatami scheduling, workflow, and session tables must exist first.';
  END IF;
  IF to_regprocedure('public.can_enter_match_scores()') IS NULL
     OR to_regprocedure('public.start_next_tatami_match_internal(uuid,integer)') IS NULL THEN
    RAISE EXCEPTION 'The referee score-access policy and current tatami queue migration must exist first.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tatami_match_slots'
      AND column_name = 'recovery_interval_minutes'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tatami_match_slots'
      AND column_name = 'round_number'
  ) THEN
    RAISE EXCEPTION 'Tatami distribution columns are missing; apply the scheduling schema first.';
  END IF;
END
$preflight$;

ALTER TABLE public.tatami_match_slots
  ADD COLUMN IF NOT EXISTS called_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.start_next_tatami_match_internal(
  p_competition_id UUID,
  p_tatami_number INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_slot_id UUID;
BEGIN
  IF p_competition_id IS NULL OR p_tatami_number IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_competition_id::TEXT, 0));

  IF NOT EXISTS (
    SELECT 1 FROM public.competition_workflow_states
    WHERE competition_id = p_competition_id AND current_step = 'scoring'
  ) THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tatami_sessions
    WHERE competition_id = p_competition_id
      AND tatami_number = p_tatami_number
      AND tatami_status IN ('break', 'closed')
  ) THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tatami_match_slots
    WHERE competition_id = p_competition_id
      AND tatami_number = p_tatami_number
      AND slot_status = 'in_progress'
  ) THEN
    RETURN NULL;
  END IF;

  SELECT slot.id INTO v_slot_id
  FROM public.tatami_match_slots AS slot
  WHERE slot.competition_id = p_competition_id
    AND slot.tatami_number = p_tatami_number
    AND slot.slot_status = 'scheduled'
    AND slot.called_at IS NOT NULL
  ORDER BY slot.called_at, slot.scheduled_time, slot.id
  LIMIT 1;
  IF v_slot_id IS NOT NULL THEN
    RETURN v_slot_id;
  END IF;

  SELECT candidate.id INTO v_slot_id
  FROM public.tatami_match_slots AS candidate
  WHERE candidate.competition_id = p_competition_id
    AND candidate.tatami_number = p_tatami_number
    AND candidate.slot_status = 'scheduled'
    AND candidate.called_at IS NULL
    AND candidate.scheduled_time <= now()
    AND btrim(candidate.red_athlete) <> ''
    AND btrim(candidate.blue_athlete) <> ''
    AND candidate.red_athlete !~* '^(vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)([[:space:]]|$)'
    AND candidate.blue_athlete !~* '^(vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)([[:space:]]|$)'
    AND NOT EXISTS (
      SELECT 1 FROM public.tatami_match_slots AS occupied
      WHERE occupied.competition_id = candidate.competition_id
        AND occupied.slot_status = 'in_progress'
        AND (
          occupied.red_athlete IN (candidate.red_athlete, candidate.blue_athlete)
          OR occupied.blue_athlete IN (candidate.red_athlete, candidate.blue_athlete)
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.tatami_match_slots AS other_call
      WHERE other_call.competition_id = candidate.competition_id
        AND other_call.slot_status = 'scheduled'
        AND other_call.called_at IS NOT NULL
        AND (
          other_call.red_athlete IN (candidate.red_athlete, candidate.blue_athlete)
          OR other_call.blue_athlete IN (candidate.red_athlete, candidate.blue_athlete)
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.tatami_match_slots AS previous
      WHERE previous.competition_id = candidate.competition_id
        AND previous.slot_status = 'completed'
        AND (
          previous.red_athlete IN (candidate.red_athlete, candidate.blue_athlete)
          OR previous.blue_athlete IN (candidate.red_athlete, candidate.blue_athlete)
        )
        AND GREATEST(
          previous.updated_at,
          previous.scheduled_time + make_interval(mins => previous.duration_minutes)
        ) + make_interval(mins => GREATEST(previous.recovery_interval_minutes, 0)) > now()
    )
  ORDER BY candidate.scheduled_time, candidate.round_number, candidate.created_at, candidate.id
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_slot_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.tatami_match_slots
  SET called_at = now()
  WHERE id = v_slot_id
    AND competition_id = p_competition_id
    AND slot_status = 'scheduled'
    AND called_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN v_slot_id;
END
$function$;

CREATE OR REPLACE FUNCTION public.start_next_tatami_match(
  p_competition_id UUID,
  p_tatami_number INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_enter_match_scores() THEN
    RAISE EXCEPTION 'Seuls les arbitres autorisés peuvent appeler le combat suivant.'
      USING ERRCODE = '42501';
  END IF;

  RETURN public.start_next_tatami_match_internal(p_competition_id, p_tatami_number);
END
$function$;

CREATE OR REPLACE FUNCTION public.call_next_tatami_match(
  p_competition_id UUID,
  p_tatami_number INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_enter_match_scores() THEN
    RAISE EXCEPTION 'Seuls les arbitres autorisés peuvent appeler le combat suivant.'
      USING ERRCODE = '42501';
  END IF;

  RETURN public.start_next_tatami_match_internal(p_competition_id, p_tatami_number);
END
$function$;

CREATE OR REPLACE FUNCTION public.confirm_tatami_match_start(p_slot_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_slot public.tatami_match_slots%ROWTYPE;
  v_updated_id UUID;
  v_competition_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_enter_match_scores() THEN
    RAISE EXCEPTION 'Seuls les arbitres autorisés peuvent confirmer le départ.'
      USING ERRCODE = '42501';
  END IF;

  SELECT competition_id INTO v_competition_id
  FROM public.tatami_match_slots
  WHERE id = p_slot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Créneau introuvable.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_competition_id::TEXT, 0));

  SELECT * INTO v_slot
  FROM public.tatami_match_slots
  WHERE id = p_slot_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Créneau introuvable.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_slot.slot_status = 'in_progress' AND v_slot.called_at IS NOT NULL THEN
    RETURN v_slot.id;
  END IF;
  IF v_slot.slot_status <> 'scheduled' OR v_slot.called_at IS NULL THEN
    RAISE EXCEPTION 'Cet appel n’est plus en attente de confirmation.'
      USING ERRCODE = '40001';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.competition_workflow_states
    WHERE competition_id = v_slot.competition_id AND current_step = 'scoring'
  ) THEN
    RAISE EXCEPTION 'La compétition n’est pas en phase de saisie des scores.'
      USING ERRCODE = '40001';
  END IF;
  IF v_slot.scheduled_time > now()
    OR btrim(v_slot.red_athlete) = ''
    OR btrim(v_slot.blue_athlete) = ''
    OR v_slot.red_athlete ~* '^(vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)([[:space:]]|$)'
    OR v_slot.blue_athlete ~* '^(vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)([[:space:]]|$)' THEN
    RAISE EXCEPTION 'Le combat n’est pas encore prêt à démarrer.'
      USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tatami_sessions
    WHERE competition_id = v_slot.competition_id
      AND tatami_number = v_slot.tatami_number
      AND tatami_status IN ('break', 'closed')
  ) THEN
    RAISE EXCEPTION 'Le tatami est en pause ou fermé.'
      USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tatami_match_slots AS occupied
    WHERE occupied.competition_id = v_slot.competition_id
      AND occupied.slot_status = 'in_progress'
      AND occupied.id <> v_slot.id
      AND (
        occupied.tatami_number = v_slot.tatami_number
        OR occupied.red_athlete IN (v_slot.red_athlete, v_slot.blue_athlete)
        OR occupied.blue_athlete IN (v_slot.red_athlete, v_slot.blue_athlete)
      )
  ) OR EXISTS (
    SELECT 1 FROM public.tatami_match_slots AS other_call
    WHERE other_call.competition_id = v_slot.competition_id
      AND other_call.slot_status = 'scheduled'
      AND other_call.called_at IS NOT NULL
      AND other_call.id <> v_slot.id
      AND (
        other_call.red_athlete IN (v_slot.red_athlete, v_slot.blue_athlete)
        OR other_call.blue_athlete IN (v_slot.red_athlete, v_slot.blue_athlete)
      )
  ) THEN
    RAISE EXCEPTION 'Un combat ou l’un des athlètes est déjà actif ou appelé.'
      USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tatami_match_slots AS previous
    WHERE previous.competition_id = v_slot.competition_id
      AND previous.slot_status = 'completed'
      AND (
        previous.red_athlete IN (v_slot.red_athlete, v_slot.blue_athlete)
        OR previous.blue_athlete IN (v_slot.red_athlete, v_slot.blue_athlete)
      )
      AND GREATEST(
        previous.updated_at,
        previous.scheduled_time + make_interval(mins => previous.duration_minutes)
      ) + make_interval(mins => GREATEST(previous.recovery_interval_minutes, 0)) > now()
  ) THEN
    RAISE EXCEPTION 'Le temps de récupération des athlètes n’est pas encore écoulé.'
      USING ERRCODE = '40001';
  END IF;

  UPDATE public.tatami_match_slots
  SET slot_status = 'in_progress'
  WHERE id = v_slot.id
    AND slot_status = 'scheduled'
    AND called_at IS NOT NULL
  RETURNING id INTO v_updated_id;
  IF v_updated_id IS NULL THEN
    RAISE EXCEPTION 'Le créneau a été modifié simultanément; vérifiez la file.'
      USING ERRCODE = '40001';
  END IF;

  RETURN v_updated_id;
END
$function$;

CREATE OR REPLACE FUNCTION public.reset_tatami_call_on_reschedule()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF NEW.slot_status = 'scheduled' AND (
    NEW.red_athlete IS DISTINCT FROM OLD.red_athlete
    OR NEW.blue_athlete IS DISTINCT FROM OLD.blue_athlete
    OR NEW.scheduled_time IS DISTINCT FROM OLD.scheduled_time
    OR NEW.tatami_number IS DISTINCT FROM OLD.tatami_number
  ) THEN
    NEW.called_at := NULL;
  END IF;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.trigger_start_tatami_queue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_tatami_number INTEGER;
  v_entered_scoring BOOLEAN := false;
BEGIN
  IF TG_TABLE_NAME = 'competition_workflow_states' THEN
    IF TG_OP = 'INSERT' THEN
      v_entered_scoring := NEW.current_step = 'scoring';
    ELSIF TG_OP = 'UPDATE' THEN
      v_entered_scoring := NEW.current_step = 'scoring'
        AND OLD.current_step IS DISTINCT FROM NEW.current_step;
    END IF;

    IF v_entered_scoring THEN
      FOR v_tatami_number IN
        SELECT DISTINCT slot.tatami_number
        FROM public.tatami_match_slots AS slot
        WHERE slot.competition_id = NEW.competition_id
          AND slot.slot_status = 'scheduled'
        ORDER BY slot.tatami_number
      LOOP
        PERFORM public.start_next_tatami_match_internal(NEW.competition_id, v_tatami_number);
      END LOOP;
    END IF;
  ELSIF TG_TABLE_NAME = 'tatami_match_slots' THEN
    IF (
        NEW.slot_status IS DISTINCT FROM OLD.slot_status
        AND NEW.slot_status IN ('completed', 'scheduled')
      )
      OR (
        NEW.slot_status = 'scheduled'
        AND (
          NEW.red_athlete IS DISTINCT FROM OLD.red_athlete
          OR NEW.blue_athlete IS DISTINCT FROM OLD.blue_athlete
          OR NEW.scheduled_time IS DISTINCT FROM OLD.scheduled_time
          OR NEW.tatami_number IS DISTINCT FROM OLD.tatami_number
        )
      ) THEN
      PERFORM public.start_next_tatami_match_internal(NEW.competition_id, NEW.tatami_number);
    END IF;
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_reset_tatami_call_on_reschedule ON public.tatami_match_slots;
CREATE TRIGGER trg_reset_tatami_call_on_reschedule
BEFORE UPDATE OF red_athlete, blue_athlete, scheduled_time, tatami_number
ON public.tatami_match_slots
FOR EACH ROW
EXECUTE FUNCTION public.reset_tatami_call_on_reschedule();

DROP TRIGGER IF EXISTS trg_start_tatami_queue_after_match_change
  ON public.tatami_match_slots;
CREATE TRIGGER trg_start_tatami_queue_after_match_change
AFTER UPDATE OF slot_status, red_athlete, blue_athlete, scheduled_time, tatami_number
ON public.tatami_match_slots
FOR EACH ROW
EXECUTE FUNCTION public.trigger_start_tatami_queue();

REVOKE ALL ON FUNCTION public.start_next_tatami_match_internal(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_next_tatami_match(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_next_tatami_match(UUID, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.call_next_tatami_match(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_next_tatami_match(UUID, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.confirm_tatami_match_start(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_tatami_match_start(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.reset_tatami_call_on_reschedule() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trigger_start_tatami_queue() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
