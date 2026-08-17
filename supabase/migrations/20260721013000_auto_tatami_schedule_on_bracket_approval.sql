-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Auto-schedule tatami slots when bracket is approved
-- Timestamp: 20260721013000
-- When bracket_approval_requests.approval_status changes to 'approved',
-- automatically generate tatami_match_slots entries for each match in the bracket.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Create the auto-scheduling function
CREATE OR REPLACE FUNCTION public.auto_schedule_tatami_on_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_match_count     INTEGER;
  v_tatami_count    INTEGER;
  v_tatami_num      INTEGER;
  v_match_index     INTEGER;
  v_base_time       TIMESTAMPTZ;
  v_slot_time       TIMESTAMPTZ;
  v_match_duration  INTEGER := 12; -- minutes per match slot
  v_break_duration  INTEGER := 3;  -- minutes between matches on same tatami
  v_matches_per_tatami INTEGER;
  v_round_names     TEXT[] := ARRAY['Tour 1', 'Tour 2', 'Quarts de finale', 'Demi-finale', 'Finale'];
  v_round_name      TEXT;
  v_match_id_str    TEXT;
  v_slots_per_tatami INTEGER;
  v_existing_count  INTEGER;
BEGIN
  -- Only fire when status changes TO 'approved'
  IF NEW.approval_status <> 'approved' OR OLD.approval_status = 'approved' THEN
    RETURN NEW;
  END IF;

  -- Check if slots already exist for this bracket approval request
  SELECT COUNT(*) INTO v_existing_count
  FROM public.tatami_match_slots
  WHERE bracket_id = NEW.bracket_id
    AND competition_id = NEW.competition_id
    AND slot_status <> 'cancelled';

  IF v_existing_count > 0 THEN
    -- Slots already scheduled, skip
    RETURN NEW;
  END IF;

  -- Determine number of matches from total_matches field
  v_match_count := COALESCE(NEW.total_matches, 0);
  IF v_match_count = 0 THEN
    RETURN NEW;
  END IF;

  -- Determine available tatami count for this competition
  -- Try tatami_sessions first, fall back to default of 3 tatamis
  SELECT COUNT(DISTINCT tatami_number) INTO v_tatami_count
  FROM public.tatami_sessions
  WHERE competition_id = NEW.competition_id;

  IF v_tatami_count = 0 THEN
    v_tatami_count := 3; -- default: 3 tatamis
  END IF;

  -- Base start time: competition day at 09:00, or now + 1 day if no competition date
  SELECT COALESCE(
    (SELECT (date_start::date + interval '9 hours')::timestamptz
     FROM public.competitions
     WHERE id = NEW.competition_id
     LIMIT 1),
    (now() + interval '1 day')::date::timestamptz + interval '9 hours'
  ) INTO v_base_time;

  -- Distribute matches across tatamis in round-robin fashion
  -- Each tatami gets matches sequentially with time gaps
  v_match_index := 0;

  WHILE v_match_index < v_match_count LOOP
    -- Assign tatami in round-robin
    v_tatami_num := (v_match_index % v_tatami_count) + 1;

    -- Calculate how many matches have already been assigned to this tatami
    v_slots_per_tatami := v_match_index / v_tatami_count;

    -- Schedule time: base + (slot_index_on_tatami * (duration + break))
    v_slot_time := v_base_time + (v_slots_per_tatami * (v_match_duration + v_break_duration) * interval '1 minute');

    -- Determine round name based on match index and total matches
    IF v_match_count <= 2 THEN
      v_round_name := 'Finale';
    ELSIF v_match_index < (v_match_count / 2) THEN
      v_round_name := 'Tour préliminaire';
    ELSIF v_match_index < (v_match_count * 3 / 4) THEN
      v_round_name := 'Quarts de finale';
    ELSIF v_match_index < (v_match_count - 2) THEN
      v_round_name := 'Demi-finale';
    ELSE
      v_round_name := 'Finale';
    END IF;

    -- Build match ID string
    v_match_id_str := 'M' || LPAD((v_match_index + 1)::text, 3, '0');

    -- Insert the tatami match slot
    INSERT INTO public.tatami_match_slots (
      id,
      competition_id,
      bracket_id,
      category_name,
      match_id,
      red_athlete,
      blue_athlete,
      round_name,
      tatami_number,
      scheduled_time,
      duration_minutes,
      slot_status,
      notes,
      created_by,
      created_at,
      updated_at
    ) VALUES (
      gen_random_uuid(),
      NEW.competition_id,
      NEW.bracket_id,
      NEW.category,
      v_match_id_str,
      'À déterminer',
      'À déterminer',
      v_round_name,
      v_tatami_num,
      v_slot_time,
      v_match_duration,
      'scheduled'::public.slot_status,
      'Planifié automatiquement lors de l''approbation du tirage — ' || NEW.category,
      NEW.reviewed_by,
      now(),
      now()
    )
    ON CONFLICT DO NOTHING;

    v_match_index := v_match_index + 1;
  END LOOP;

  RETURN NEW;

EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't block the approval
    RAISE WARNING 'auto_schedule_tatami_on_approval failed for request %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$func$;

-- 2. Create trigger on bracket_approval_requests
DROP TRIGGER IF EXISTS trg_auto_schedule_tatami_on_approval ON public.bracket_approval_requests;
CREATE TRIGGER trg_auto_schedule_tatami_on_approval
  AFTER UPDATE OF approval_status ON public.bracket_approval_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_schedule_tatami_on_approval();

-- 3. Create a helper RPC function that the frontend can call to trigger scheduling
--    (useful for already-approved brackets or manual re-scheduling)
CREATE OR REPLACE FUNCTION public.schedule_tatami_for_approved_bracket(
  p_request_id UUID,
  p_tatami_count INTEGER DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_request         RECORD;
  v_match_count     INTEGER;
  v_tatami_num      INTEGER;
  v_match_index     INTEGER;
  v_base_time       TIMESTAMPTZ;
  v_slot_time       TIMESTAMPTZ;
  v_match_duration  INTEGER := 12;
  v_break_duration  INTEGER := 3;
  v_round_name      TEXT;
  v_match_id_str    TEXT;
  v_slots_per_tatami INTEGER;
  v_inserted_count  INTEGER := 0;
  v_existing_count  INTEGER;
BEGIN
  -- Fetch the approval request
  SELECT * INTO v_request
  FROM public.bracket_approval_requests
  WHERE id = p_request_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Demande d''approbation introuvable');
  END IF;

  IF v_request.approval_status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Le tirage n''est pas encore approuvé');
  END IF;

  v_match_count := COALESCE(v_request.total_matches, 0);
  IF v_match_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Aucun match à planifier');
  END IF;

  -- Check existing non-cancelled slots
  SELECT COUNT(*) INTO v_existing_count
  FROM public.tatami_match_slots
  WHERE bracket_id = v_request.bracket_id
    AND competition_id = v_request.competition_id
    AND slot_status <> 'cancelled';

  -- Cancel existing slots if re-scheduling
  IF v_existing_count > 0 THEN
    UPDATE public.tatami_match_slots
    SET slot_status = 'cancelled', updated_at = now()
    WHERE bracket_id = v_request.bracket_id
      AND competition_id = v_request.competition_id
      AND slot_status = 'scheduled';
  END IF;

  -- Determine tatami count
  IF p_tatami_count IS NULL OR p_tatami_count <= 0 THEN
    SELECT COUNT(DISTINCT tatami_number) INTO p_tatami_count
    FROM public.tatami_sessions
    WHERE competition_id = v_request.competition_id;
    IF p_tatami_count = 0 THEN
      p_tatami_count := 3;
    END IF;
  END IF;

  -- Base time
  SELECT COALESCE(
    (SELECT (date_start::date + interval '9 hours')::timestamptz
     FROM public.competitions
     WHERE id = v_request.competition_id
     LIMIT 1),
    (now() + interval '1 day')::date::timestamptz + interval '9 hours'
  ) INTO v_base_time;

  -- Generate slots
  v_match_index := 0;
  WHILE v_match_index < v_match_count LOOP
    v_tatami_num := (v_match_index % p_tatami_count) + 1;
    v_slots_per_tatami := v_match_index / p_tatami_count;
    v_slot_time := v_base_time + (v_slots_per_tatami * (v_match_duration + v_break_duration) * interval '1 minute');

    IF v_match_count <= 2 THEN
      v_round_name := 'Finale';
    ELSIF v_match_index < (v_match_count / 2) THEN
      v_round_name := 'Tour préliminaire';
    ELSIF v_match_index < (v_match_count * 3 / 4) THEN
      v_round_name := 'Quarts de finale';
    ELSIF v_match_index < (v_match_count - 2) THEN
      v_round_name := 'Demi-finale';
    ELSE
      v_round_name := 'Finale';
    END IF;

    v_match_id_str := 'M' || LPAD((v_match_index + 1)::text, 3, '0');

    INSERT INTO public.tatami_match_slots (
      id, competition_id, bracket_id, category_name, match_id,
      red_athlete, blue_athlete, round_name, tatami_number,
      scheduled_time, duration_minutes, slot_status, notes,
      created_by, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      v_request.competition_id,
      v_request.bracket_id,
      v_request.category,
      v_match_id_str,
      'À déterminer',
      'À déterminer',
      v_round_name,
      v_tatami_num,
      v_slot_time,
      v_match_duration,
      'scheduled'::public.slot_status,
      'Planifié automatiquement — ' || v_request.category,
      v_request.reviewed_by,
      now(),
      now()
    )
    ON CONFLICT DO NOTHING;

    v_inserted_count := v_inserted_count + 1;
    v_match_index := v_match_index + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'scheduled_count', v_inserted_count,
    'tatami_count', p_tatami_count,
    'category', v_request.category,
    'competition_id', v_request.competition_id
  );

EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$func$;

-- 4. Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.schedule_tatami_for_approved_bracket(UUID, INTEGER) TO authenticated;
