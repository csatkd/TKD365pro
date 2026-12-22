-- Production copy of the automatic tatami queue migration.
-- NOT APPLIED. Use only against the confirmed production Supabase project,
-- after checking the current production schema and scheduling an appropriate window.
-- Replit Publish does not copy these external Supabase functions or triggers.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.tatami_match_slots') IS NULL THEN
    RAISE EXCEPTION 'Missing public.tatami_match_slots; apply the tatami scheduling schema first.';
  END IF;
  IF to_regclass('public.competition_workflow_states') IS NULL THEN
    RAISE EXCEPTION 'Missing public.competition_workflow_states; apply the competition workflow schema first.';
  END IF;
  IF to_regclass('public.tatami_sessions') IS NULL THEN
    RAISE EXCEPTION 'Missing public.tatami_sessions; apply the tatami session schema first.';
  END IF;
  IF to_regprocedure('public.can_enter_match_scores()') IS NULL THEN
    RAISE EXCEPTION 'Missing public.can_enter_match_scores(); apply the referee score-access policy first.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tatami_match_slots'
      AND column_name = 'recovery_interval_minutes'
  ) THEN
    RAISE EXCEPTION 'Missing tatami_match_slots.recovery_interval_minutes; apply the tatami distribution schema first.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tatami_match_slots'
      AND column_name = 'round_number'
  ) THEN
    RAISE EXCEPTION 'Missing tatami_match_slots.round_number; apply the tatami distribution schema first.';
  END IF;
END
$preflight$;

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

  -- Serialize queue decisions for the whole competition so one fighter cannot start
  -- on two different tatamis at the same time.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_competition_id::TEXT, 0)
  );

  IF NOT EXISTS (
    SELECT 1
    FROM public.competition_workflow_states AS workflow
    WHERE workflow.competition_id = p_competition_id
      AND workflow.current_step = 'scoring'
  ) THEN
    RETURN NULL;
  END IF;

  -- Do not start matches while the tatami is explicitly on break or closed.
  IF EXISTS (
    SELECT 1
    FROM public.tatami_sessions AS session
    WHERE session.competition_id = p_competition_id
      AND session.tatami_number = p_tatami_number
      AND session.tatami_status IN ('break', 'closed')
  ) THEN
    RETURN NULL;
  END IF;

  -- An already active slot wins; never create a second active match on this tatami.
  SELECT slot.id INTO v_slot_id
  FROM public.tatami_match_slots AS slot
  WHERE slot.competition_id = p_competition_id
    AND slot.tatami_number = p_tatami_number
    AND slot.slot_status = 'in_progress'
  ORDER BY slot.updated_at, slot.id
  LIMIT 1;
  IF v_slot_id IS NOT NULL THEN
    RETURN v_slot_id;
  END IF;

  SELECT candidate.id INTO v_slot_id
  FROM public.tatami_match_slots AS candidate
  WHERE candidate.competition_id = p_competition_id
    AND candidate.tatami_number = p_tatami_number
    AND candidate.slot_status = 'scheduled'
    AND candidate.scheduled_time <= now()
    AND btrim(candidate.red_athlete) <> ''
    AND btrim(candidate.blue_athlete) <> ''
    AND candidate.red_athlete !~* '^(vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)([[:space:]]|$)'
    AND candidate.blue_athlete !~* '^(vainqueur|perdant|winner|loser|tbd|à déterminer|a determiner)([[:space:]]|$)'
    -- A fighter cannot be started on two tatamis at the same time.
    AND NOT EXISTS (
      SELECT 1
      FROM public.tatami_match_slots AS active
      WHERE active.competition_id = candidate.competition_id
        AND active.slot_status = 'in_progress'
        AND active.id <> candidate.id
        AND (
          active.red_athlete IN (candidate.red_athlete, candidate.blue_athlete)
          OR active.blue_athlete IN (candidate.red_athlete, candidate.blue_athlete)
        )
    )
    -- Respect actual recovery time after completed bouts, including schedule delays.
    AND NOT EXISTS (
      SELECT 1
      FROM public.tatami_match_slots AS previous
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
  SET slot_status = 'in_progress'
  WHERE id = v_slot_id
    AND competition_id = p_competition_id
    AND slot_status = 'scheduled';

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN v_slot_id;
END
$function$;

REVOKE ALL ON FUNCTION public.start_next_tatami_match_internal(UUID, INTEGER) FROM PUBLIC, anon, authenticated;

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
    RAISE EXCEPTION 'Seuls les arbitres autorisés peuvent démarrer automatiquement un combat.'
      USING ERRCODE = '42501';
  END IF;

  RETURN public.start_next_tatami_match_internal(p_competition_id, p_tatami_number);
END
$function$;

REVOKE ALL ON FUNCTION public.start_next_tatami_match(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_next_tatami_match(UUID, INTEGER) TO authenticated;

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
        )
      ) THEN
      PERFORM public.start_next_tatami_match_internal(NEW.competition_id, NEW.tatami_number);
    END IF;
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_start_tatami_queue_after_match_change
  ON public.tatami_match_slots;
CREATE TRIGGER trg_start_tatami_queue_after_match_change
AFTER UPDATE OF slot_status, red_athlete, blue_athlete ON public.tatami_match_slots
FOR EACH ROW
EXECUTE FUNCTION public.trigger_start_tatami_queue();

DROP TRIGGER IF EXISTS trg_start_tatami_queue_after_workflow_change
  ON public.competition_workflow_states;
CREATE TRIGGER trg_start_tatami_queue_after_workflow_change
AFTER INSERT OR UPDATE OF current_step ON public.competition_workflow_states
FOR EACH ROW
EXECUTE FUNCTION public.trigger_start_tatami_queue();

REVOKE ALL ON FUNCTION public.trigger_start_tatami_queue() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
