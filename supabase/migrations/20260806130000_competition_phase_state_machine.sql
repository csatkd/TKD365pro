-- ─────────────────────────────────────────────────────────────────────────────
-- Competition Phase State Machine
-- Extends competition_workflow_states with full 8-phase lifecycle:
--   draft → open → closed → draws → tatami → scoring → results → published
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Add phase column to competition_workflow_states ────────────────────────

ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS phase text NOT NULL DEFAULT 'draft'
    CHECK (phase IN ('draft','open','closed','draws','tatami','scoring','results','published'));

-- ── 2. Backfill: map existing current_step → phase ───────────────────────────

DO $$
BEGIN
  UPDATE public.competition_workflow_states
  SET phase = CASE current_step
    WHEN 'enrollment' THEN 'open'
    WHEN 'validation' THEN 'closed'
    WHEN 'draws'      THEN 'draws'
    WHEN 'tatami'     THEN 'tatami'
    WHEN 'scoring'    THEN 'scoring'
    WHEN 'results'    THEN 'results'
    ELSE 'draft'
  END
  WHERE phase = 'draft' AND current_step IS NOT NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Backfill phase column: %', SQLERRM;
END $$;

-- ── 3. Add phase_history JSONB column for full audit trail ────────────────────

ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS phase_history jsonb NOT NULL DEFAULT '[]'::jsonb;

-- ── 4. Add guard_overrides column (admin can bypass non-blocking guards) ──────

ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS guard_overrides jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ── 5. Add phase_locked_at / phase_locked_by for audit ───────────────────────

ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS phase_locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS phase_locked_by uuid REFERENCES auth.users(id);

-- ── 6. Function: validate_phase_transition ────────────────────────────────────
-- Returns (allowed boolean, reason text)

CREATE OR REPLACE FUNCTION public.validate_phase_transition(
  p_competition_id uuid,
  p_from_phase text,
  p_to_phase text
)
RETURNS TABLE(allowed boolean, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_phase_order text[] := ARRAY['draft','open','closed','draws','tatami','scoring','results','published'];
  v_from_idx integer;
  v_to_idx integer;
  v_reg_count integer;
  v_approved_count integer;
  v_pending_count integer;
  v_draws_count integer;
  v_tatami_count integer;
  v_matches_total integer;
  v_matches_done integer;
BEGIN
  -- Index lookup
  v_from_idx := array_position(v_phase_order, p_from_phase);
  v_to_idx   := array_position(v_phase_order, p_to_phase);

  IF v_from_idx IS NULL THEN
    RETURN QUERY SELECT false, format('Phase source inconnue: %s', p_from_phase);
    RETURN;
  END IF;
  IF v_to_idx IS NULL THEN
    RETURN QUERY SELECT false, format('Phase cible inconnue: %s', p_to_phase);
    RETURN;
  END IF;

  -- Allow only ±1 step transitions
  IF abs(v_to_idx - v_from_idx) > 1 THEN
    RETURN QUERY SELECT false, format(
      'Impossible de sauter des étapes. Transition %s → %s non autorisée.',
      p_from_phase, p_to_phase
    );
    RETURN;
  END IF;

  -- Guard: open requires at least 1 category
  IF p_to_phase = 'open' THEN
    SELECT COUNT(*) INTO v_reg_count
    FROM public.competition_categories
    WHERE competition_id = p_competition_id AND is_active = true;

    IF v_reg_count = 0 THEN
      RETURN QUERY SELECT false, 'Impossible d''ouvrir les inscriptions : aucune catégorie active définie.';
      RETURN;
    END IF;
  END IF;

  -- Guard: closed requires at least 1 registration
  IF p_to_phase = 'closed' THEN
    SELECT COUNT(*) INTO v_reg_count
    FROM public.athlete_competition_entries
    WHERE competition_id = p_competition_id;

    IF v_reg_count = 0 THEN
      RETURN QUERY SELECT false, 'Impossible de clôturer : aucune inscription reçue.';
      RETURN;
    END IF;
  END IF;

  -- Guard: draws requires no pending approvals
  IF p_to_phase = 'draws' THEN
    SELECT COUNT(*) INTO v_pending_count
    FROM public.athlete_competition_entries
    WHERE competition_id = p_competition_id
      AND admin_approval_status IN ('pending', 'changes_requested');

    IF v_pending_count > 0 THEN
      RETURN QUERY SELECT false, format(
        'Impossible de lancer les tirages : %s inscription(s) en attente d''approbation.',
        v_pending_count
      );
      RETURN;
    END IF;

    SELECT COUNT(*) INTO v_approved_count
    FROM public.athlete_competition_entries
    WHERE competition_id = p_competition_id
      AND admin_approval_status = 'approved';

    IF v_approved_count < 2 THEN
      RETURN QUERY SELECT false, 'Impossible de lancer les tirages : moins de 2 inscriptions approuvées.';
      RETURN;
    END IF;
  END IF;

  -- Guard: tatami requires published draws
  IF p_to_phase = 'tatami' THEN
    SELECT COUNT(*) INTO v_draws_count
    FROM public.competition_draws
    WHERE competition_id = p_competition_id AND status = 'published';

    IF v_draws_count = 0 THEN
      RETURN QUERY SELECT false, 'Impossible de planifier les tatamis : aucun tirage publié.';
      RETURN;
    END IF;
  END IF;

  -- Guard: scoring requires tatami slots
  IF p_to_phase = 'scoring' THEN
    SELECT COUNT(*) INTO v_tatami_count
    FROM public.tatami_match_schedule
    WHERE competition_id = p_competition_id;

    IF v_tatami_count = 0 THEN
      RETURN QUERY SELECT false, 'Impossible de démarrer le scoring : aucun créneau tatami planifié.';
      RETURN;
    END IF;
  END IF;

  -- All guards passed
  RETURN QUERY SELECT true, 'Transition autorisée'::text;
END;
$$;

-- ── 7. Function: transition_competition_phase ─────────────────────────────────
-- Performs the transition and records history

CREATE OR REPLACE FUNCTION public.transition_competition_phase(
  p_competition_id uuid,
  p_to_phase text,
  p_transitioned_by uuid,
  p_notes text DEFAULT NULL,
  p_force boolean DEFAULT false
)
RETURNS TABLE(success boolean, message text, new_phase text)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current_phase text;
  v_allowed boolean;
  v_reason text;
  v_history jsonb;
BEGIN
  -- Get current phase
  SELECT phase, phase_history
  INTO v_current_phase, v_history
  FROM public.competition_workflow_states
  WHERE competition_id = p_competition_id;

  IF v_current_phase IS NULL THEN
    -- Auto-init
    INSERT INTO public.competition_workflow_states (competition_id, phase, current_step)
    VALUES (p_competition_id, 'draft', 'enrollment')
    ON CONFLICT (competition_id) DO NOTHING;
    v_current_phase := 'draft';
    v_history := '[]'::jsonb;
  END IF;

  IF v_current_phase = p_to_phase THEN
    RETURN QUERY SELECT false, format('La compétition est déjà en phase "%s".', p_to_phase), v_current_phase;
    RETURN;
  END IF;

  -- Validate transition (skip if force=true for admin override)
  IF NOT p_force THEN
    SELECT allowed, reason INTO v_allowed, v_reason
    FROM public.validate_phase_transition(p_competition_id, v_current_phase, p_to_phase);

    IF NOT v_allowed THEN
      RETURN QUERY SELECT false, v_reason, v_current_phase;
      RETURN;
    END IF;
  END IF;

  -- Append to history
  v_history := v_history || jsonb_build_object(
    'from', v_current_phase,
    'to', p_to_phase,
    'at', now(),
    'by', p_transitioned_by,
    'notes', p_notes,
    'forced', p_force
  );

  -- Update state
  UPDATE public.competition_workflow_states
  SET
    phase = p_to_phase,
    phase_history = v_history,
    phase_locked_at = now(),
    phase_locked_by = p_transitioned_by,
    last_transition_at = now(),
    last_transition_by = p_transitioned_by,
    notes = p_notes,
    updated_at = now()
  WHERE competition_id = p_competition_id;

  -- Also insert audit log
  INSERT INTO public.competition_workflow_audit_log (
    competition_id, from_step, to_step,
    transitioned_by, transitioned_at, notes,
    metadata
  ) VALUES (
    p_competition_id, v_current_phase, p_to_phase,
    p_transitioned_by, now(), p_notes,
    jsonb_build_object('forced', p_force, 'phase_transition', true)
  );

  RETURN QUERY SELECT true, format('Transition effectuée : %s → %s', v_current_phase, p_to_phase), p_to_phase;
END;
$$;

-- ── 8. Index on phase column ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_competition_workflow_phase
  ON public.competition_workflow_states(phase);

-- ── 9. Realtime already enabled on competition_workflow_states ────────────────
-- (done in 20260629093000_competition_workflow_states.sql)
