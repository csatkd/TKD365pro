-- ─────────────────────────────────────────────────────────────────────────────
-- Competition Auto-Advance Status
-- Adds phase deadline tracking and auto-advance logic for competition workflow:
--   registration (open) → draws → tatami → scoring → results → published
-- Triggers: phase deadline expiry OR prerequisite data completion
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Add auto-advance columns to competition_workflow_states ────────────────

ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS auto_advance_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS phase_deadline timestamptz,
  ADD COLUMN IF NOT EXISTS last_auto_advance_at timestamptz,
  ADD COLUMN IF NOT EXISTS auto_advance_log jsonb NOT NULL DEFAULT '[]'::jsonb;

-- ── 2. Create competition_auto_advance_log table ──────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_auto_advance_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  from_phase text NOT NULL,
  to_phase text NOT NULL,
  trigger_reason text NOT NULL CHECK (trigger_reason IN ('deadline_expired', 'prerequisites_met', 'manual')),
  trigger_detail text,
  advanced_at timestamptz NOT NULL DEFAULT now(),
  success boolean NOT NULL DEFAULT true,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auto_advance_log_competition
  ON public.competition_auto_advance_log(competition_id);
CREATE INDEX IF NOT EXISTS idx_auto_advance_log_advanced_at
  ON public.competition_auto_advance_log(advanced_at DESC);

ALTER TABLE public.competition_auto_advance_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_auto_advance_log" ON public.competition_auto_advance_log;
CREATE POLICY "staff_manage_auto_advance_log"
  ON public.competition_auto_advance_log
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- ── 3. Function: check_phase_prerequisites_met ───────────────────────────────
-- Returns true if all blocking prerequisites for the target phase are satisfied

CREATE OR REPLACE FUNCTION public.check_phase_prerequisites_met(
  p_competition_id uuid,
  p_target_phase text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_count integer;
  v_pending integer;
  v_approved integer;
  v_draws integer;
  v_tatami integer;
  v_matches_total integer;
  v_matches_done integer;
BEGIN
  -- closed: requires at least 1 registration
  IF p_target_phase = 'closed' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.athlete_competition_entries
    WHERE competition_id = p_competition_id;

    -- Also check registration deadline passed
    SELECT COUNT(*) INTO v_count
    FROM public.competitions
    WHERE id = p_competition_id
      AND registration_deadline IS NOT NULL
      AND registration_deadline < now();

    RETURN v_count > 0;
  END IF;

  -- draws: no pending approvals AND at least 2 approved
  IF p_target_phase = 'draws' THEN
    SELECT COUNT(*) INTO v_pending
    FROM public.athlete_competition_entries
    WHERE competition_id = p_competition_id
      AND admin_approval_status IN ('pending', 'changes_requested');

    SELECT COUNT(*) INTO v_approved
    FROM public.athlete_competition_entries
    WHERE competition_id = p_competition_id
      AND admin_approval_status = 'approved';

    RETURN v_pending = 0 AND v_approved >= 2;
  END IF;

  -- tatami: at least 1 published draw
  IF p_target_phase = 'tatami' THEN
    SELECT COUNT(*) INTO v_draws
    FROM public.competition_draws
    WHERE competition_id = p_competition_id AND status = 'published';

    RETURN v_draws > 0;
  END IF;

  -- scoring: at least 1 tatami slot scheduled
  IF p_target_phase = 'scoring' THEN
    SELECT COUNT(*) INTO v_tatami
    FROM public.tatami_match_schedule
    WHERE competition_id = p_competition_id;

    IF v_tatami = 0 THEN
      SELECT COUNT(*) INTO v_tatami
      FROM public.tatami_match_slots tms
      JOIN public.competition_brackets cb ON tms.bracket_id = cb.id
      WHERE cb.competition_id = p_competition_id;
    END IF;

    RETURN v_tatami > 0;
  END IF;

  -- results: all matches completed (or at least 1 match scored)
  IF p_target_phase = 'results' THEN
    SELECT COUNT(*) INTO v_matches_total
    FROM public.match_results
    WHERE competition_id = p_competition_id;

    SELECT COUNT(*) INTO v_matches_done
    FROM public.match_results
    WHERE competition_id = p_competition_id AND status = 'completed';

    RETURN v_matches_total > 0 AND v_matches_total = v_matches_done;
  END IF;

  -- published: results exist
  IF p_target_phase = 'published' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.competition_final_results
    WHERE competition_id = p_competition_id;

    RETURN v_count > 0;
  END IF;

  RETURN false;
END;
$func$;

-- ── 4. Function: auto_advance_competition_phase ───────────────────────────────
-- Core logic: checks deadline expiry OR prerequisites met, then advances phase

CREATE OR REPLACE FUNCTION public.auto_advance_competition_phase(
  p_competition_id uuid
)
RETURNS TABLE(advanced boolean, from_phase text, to_phase text, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_current_phase text;
  v_auto_enabled boolean;
  v_phase_deadline timestamptz;
  v_next_phase text;
  v_phase_order text[] := ARRAY['draft','open','closed','draws','tatami','scoring','results','published'];
  v_current_idx integer;
  v_next_idx integer;
  v_trigger_reason text;
  v_trigger_detail text;
  v_prereqs_met boolean;
  v_deadline_expired boolean;
  v_log jsonb;
BEGIN
  -- Fetch current workflow state
  SELECT
    cws.phase,
    cws.auto_advance_enabled,
    cws.phase_deadline,
    cws.auto_advance_log
  INTO
    v_current_phase,
    v_auto_enabled,
    v_phase_deadline,
    v_log
  FROM public.competition_workflow_states cws
  WHERE cws.competition_id = p_competition_id;

  -- No state found or auto-advance disabled
  IF v_current_phase IS NULL THEN
    RETURN QUERY SELECT false, 'unknown'::text, 'unknown'::text, 'No workflow state found'::text;
    RETURN;
  END IF;

  IF NOT v_auto_enabled THEN
    RETURN QUERY SELECT false, v_current_phase, v_current_phase, 'Auto-advance disabled'::text;
    RETURN;
  END IF;

  -- Already at final phase
  IF v_current_phase = 'published' THEN
    RETURN QUERY SELECT false, v_current_phase, v_current_phase, 'Already published'::text;
    RETURN;
  END IF;

  -- Determine next phase
  v_current_idx := array_position(v_phase_order, v_current_phase);
  IF v_current_idx IS NULL OR v_current_idx >= array_length(v_phase_order, 1) THEN
    RETURN QUERY SELECT false, v_current_phase, v_current_phase, 'Invalid phase'::text;
    RETURN;
  END IF;

  v_next_idx := v_current_idx + 1;
  v_next_phase := v_phase_order[v_next_idx];

  -- Check deadline expiry
  v_deadline_expired := (v_phase_deadline IS NOT NULL AND v_phase_deadline < now());

  -- Check prerequisites
  v_prereqs_met := public.check_phase_prerequisites_met(p_competition_id, v_next_phase);

  -- Determine trigger reason
  IF v_prereqs_met THEN
    v_trigger_reason := 'prerequisites_met';
    v_trigger_detail := format('Prerequisites for phase "%s" are satisfied', v_next_phase);
  ELSIF v_deadline_expired THEN
    v_trigger_reason := 'deadline_expired';
    v_trigger_detail := format('Phase deadline %s has passed', v_phase_deadline::text);
  ELSE
    -- Neither condition met — no advance
    RETURN QUERY SELECT false, v_current_phase, v_next_phase,
      format('Waiting: prerequisites_met=%s, deadline_expired=%s', v_prereqs_met, v_deadline_expired)::text;
    RETURN;
  END IF;

  -- Perform the phase transition
  UPDATE public.competition_workflow_states
  SET
    phase = v_next_phase,
    phase_deadline = NULL,
    last_auto_advance_at = now(),
    last_transition_at = now(),
    phase_history = COALESCE(phase_history, '[]'::jsonb) || jsonb_build_object(
      'from', v_current_phase,
      'to', v_next_phase,
      'at', now(),
      'by', 'auto_advance',
      'notes', v_trigger_detail,
      'forced', false
    ),
    auto_advance_log = COALESCE(auto_advance_log, '[]'::jsonb) || jsonb_build_object(
      'from', v_current_phase,
      'to', v_next_phase,
      'at', now(),
      'reason', v_trigger_reason,
      'detail', v_trigger_detail
    ),
    updated_at = now()
  WHERE competition_id = p_competition_id;

  -- Insert audit log entry
  INSERT INTO public.competition_auto_advance_log (
    competition_id, from_phase, to_phase,
    trigger_reason, trigger_detail, advanced_at, success
  ) VALUES (
    p_competition_id, v_current_phase, v_next_phase,
    v_trigger_reason, v_trigger_detail, now(), true
  );

  -- Also insert into competition_workflow_audit_log if it exists
  BEGIN
    INSERT INTO public.competition_workflow_audit_log (
      competition_id, from_step, to_step,
      transitioned_by, transitioned_at, notes, metadata
    ) VALUES (
      p_competition_id, v_current_phase, v_next_phase,
      NULL, now(), v_trigger_detail,
      jsonb_build_object('auto_advance', true, 'trigger', v_trigger_reason)
    );
  EXCEPTION WHEN OTHERS THEN
    -- Audit log insert is non-blocking
    NULL;
  END;

  RETURN QUERY SELECT true, v_current_phase, v_next_phase, v_trigger_reason;
END;
$func$;

-- ── 5. Function: run_competition_auto_advance_batch ──────────────────────────
-- Processes all competitions with auto_advance_enabled = true

CREATE OR REPLACE FUNCTION public.run_competition_auto_advance_batch()
RETURNS TABLE(
  competition_id uuid,
  competition_name text,
  advanced boolean,
  from_phase text,
  to_phase text,
  reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_comp RECORD;
  v_result RECORD;
BEGIN
  FOR v_comp IN
    SELECT c.id, c.name
    FROM public.competitions c
    JOIN public.competition_workflow_states cws ON cws.competition_id = c.id
    WHERE cws.auto_advance_enabled = true
      AND cws.phase NOT IN ('published', 'draft')
  LOOP
    BEGIN
      SELECT * INTO v_result
      FROM public.auto_advance_competition_phase(v_comp.id);

      RETURN QUERY SELECT
        v_comp.id,
        v_comp.name,
        v_result.advanced,
        v_result.from_phase,
        v_result.to_phase,
        v_result.reason;
    EXCEPTION WHEN OTHERS THEN
      -- Log error but continue processing other competitions
      INSERT INTO public.competition_auto_advance_log (
        competition_id, from_phase, to_phase,
        trigger_reason, trigger_detail, success, error_message
      ) VALUES (
        v_comp.id, 'unknown', 'unknown',
        'manual', 'batch_run_error', false, SQLERRM
      );

      RETURN QUERY SELECT
        v_comp.id,
        v_comp.name,
        false,
        'error'::text,
        'error'::text,
        SQLERRM::text;
    END;
  END LOOP;
END;
$func$;

-- ── 6. Index for efficient batch queries ─────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_workflow_auto_advance_enabled
  ON public.competition_workflow_states(auto_advance_enabled)
  WHERE auto_advance_enabled = true;

CREATE INDEX IF NOT EXISTS idx_workflow_phase_deadline
  ON public.competition_workflow_states(phase_deadline)
  WHERE phase_deadline IS NOT NULL;

-- ── 7. Realtime: already enabled on competition_workflow_states ───────────────
-- (done in 20260629093000_competition_workflow_states.sql)

-- ── 8. Enable realtime on auto_advance_log ───────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'competition_auto_advance_log'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_auto_advance_log;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Realtime setup: %', SQLERRM;
END $$;
