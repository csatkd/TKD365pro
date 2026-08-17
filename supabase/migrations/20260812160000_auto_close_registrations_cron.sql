-- ─────────────────────────────────────────────────────────────────────────────
-- Auto-Close Registrations Cron Job
-- Clôture automatique des inscriptions à la date limite
-- Runs every hour to check competitions whose registration_deadline has passed
-- and transitions them from 'open' → 'closed' phase.
-- ─────────────────────────────────────────────────────────────────────────────

-- Activer les extensions nécessaires
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ── 1. Add registration_deadline column to competitions if missing ─────────────

ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS registration_deadline timestamptz;

-- ── 2. Add registration_close_notified flag to competition_workflow_states ─────
-- Prevents sending duplicate close notifications

ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS registration_close_notified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS registration_closed_at timestamptz;

-- ── 3. Function: auto_close_expired_registrations ────────────────────────────
-- Finds all competitions in 'open' phase whose registration_deadline < now()
-- and transitions them to 'closed', logging the action.

CREATE OR REPLACE FUNCTION public.auto_close_expired_registrations()
RETURNS TABLE(
  competition_id uuid,
  competition_name text,
  closed boolean,
  reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_rec RECORD;
  v_closed_count integer := 0;
BEGIN
  -- Loop over all competitions in 'open' phase with expired deadline
  FOR v_rec IN
    SELECT
      c.id AS competition_id,
      c.name AS competition_name,
      c.registration_deadline,
      cws.id AS workflow_state_id,
      cws.phase AS current_phase,
      cws.registration_close_notified
    FROM public.competitions c
    JOIN public.competition_workflow_states cws ON cws.competition_id = c.id
    WHERE cws.phase = 'open'
      AND c.registration_deadline IS NOT NULL
      AND c.registration_deadline < now()
  LOOP
    -- Transition phase to 'closed'
    UPDATE public.competition_workflow_states
    SET
      phase = 'closed',
      registration_closed_at = now(),
      last_transition_at = now(),
      last_auto_advance_at = now(),
      phase_history = COALESCE(phase_history, '[]'::jsonb) || jsonb_build_object(
        'from', 'open',
        'to', 'closed',
        'at', now(),
        'by', 'auto_close_cron',
        'notes', format('Clôture automatique — deadline atteinte : %s', v_rec.registration_deadline),
        'forced', false
      ),
      auto_advance_log = COALESCE(auto_advance_log, '[]'::jsonb) || jsonb_build_object(
        'from', 'open',
        'to', 'closed',
        'at', now(),
        'trigger', 'registration_deadline_expired',
        'deadline', v_rec.registration_deadline
      )
    WHERE id = v_rec.workflow_state_id;

    -- Log to competition_auto_advance_log
    INSERT INTO public.competition_auto_advance_log (
      competition_id,
      from_phase,
      to_phase,
      trigger_reason,
      trigger_detail,
      advanced_at,
      success
    ) VALUES (
      v_rec.competition_id,
      'open',
      'closed',
      'deadline_expired',
      format('Date limite d''inscription atteinte : %s', v_rec.registration_deadline),
      now(),
      true
    );

    RETURN QUERY SELECT
      v_rec.competition_id,
      v_rec.competition_name,
      true,
      format('Clôturé automatiquement — deadline : %s', v_rec.registration_deadline)::text;

    v_closed_count := v_closed_count + 1;
  END LOOP;

  -- Return empty result if nothing was closed
  IF v_closed_count = 0 THEN
    RETURN QUERY SELECT
      NULL::uuid,
      NULL::text,
      false,
      'Aucune compétition à clôturer'::text;
  END IF;
END;
$func$;

-- ── 4. Cron job: toutes les heures à H:00 ────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'competition-auto-close-registrations') THEN
    PERFORM cron.unschedule('competition-auto-close-registrations');
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'cron.unschedule: %', SQLERRM;
END $$;

SELECT cron.schedule(
  'competition-auto-close-registrations',
  '0 * * * *',
  $cron$
  SELECT
    net.http_post(
      url     := 'https://tkdplatfor6426.builtwithrocket.new/api/competition/auto-close-registrations',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body    := '{"source": "cron"}'::jsonb
    ) AS request_id;
  $cron$
);
