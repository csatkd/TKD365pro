-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Arbiter Score Submission — Real-time Notification Triggers
-- Timestamp: 20260728090000
-- Purpose: Auto-insert notifications into public.notifications when:
--   1. An arbiter submits a match score (match_score_summary INSERT)
--   2. A score dispute/protest is filed (competition_protests INSERT)
-- Targets: coaches (role_target='coach') and federation staff (role_target='federation')
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Trigger function: notify on arbiter score submission ──────────────────
CREATE OR REPLACE FUNCTION public.notify_arbiter_score_submission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_competition_name TEXT;
  v_tatami           TEXT;
  v_match_ref        TEXT;
  v_red              TEXT;
  v_blue             TEXT;
  v_winner           TEXT;
  v_submitter        TEXT;
  v_meta             JSONB;
BEGIN
  -- Resolve competition name
  SELECT COALESCE(name, 'Compétition') INTO v_competition_name
  FROM public.competitions
  WHERE id = NEW.competition_id
  LIMIT 1;

  v_tatami    := COALESCE('T' || NEW.tatami_number::TEXT, 'Tatami ?');
  v_match_ref := COALESCE(NEW.match_id::TEXT, NEW.id::TEXT);
  v_red       := COALESCE(NEW.red_athlete, 'Rouge');
  v_blue      := COALESCE(NEW.blue_athlete, 'Bleu');
  v_submitter := COALESCE(NEW.submitted_by, 'Arbitre');

  -- Determine winner label
  v_winner := CASE
    WHEN LOWER(COALESCE(NEW.winner, '')) = 'red'  THEN v_red  || ' (Rouge)'
    WHEN LOWER(COALESCE(NEW.winner, '')) = 'blue' THEN v_blue || ' (Bleu)'
    ELSE 'En attente'
  END;

  v_meta := jsonb_build_object(
    'userName',        v_submitter,
    'competitionName', v_competition_name,
    'tatamiId',        v_tatami,
    'matchId',         v_match_ref,
    'redAthlete',      v_red,
    'blueAthlete',     v_blue,
    'redScore',        COALESCE(NEW.red_score, 0),
    'blueScore',       COALESCE(NEW.blue_score, 0),
    'winner',          v_winner,
    'decisionType',    COALESCE(NEW.decision_type, 'points'),
    'category',        COALESCE(NEW.category_name, ''),
    'source',          'arbiter_score_submission'
  );

  -- Notification for coaches
  INSERT INTO public.notifications (
    id, type, priority, title, message,
    role_target, source_type, source_id,
    metadata, meta,
    is_read, is_dismissed, is_archived,
    created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    'score'::public.notification_type,
    'high'::public.notification_priority,
    'Score soumis — ' || v_tatami || ', Match ' || v_match_ref,
    'L''arbitre ' || v_submitter || ' a soumis les scores du match ' || v_match_ref ||
      ' (' || v_competition_name || ') : ' || v_red || ' ' || COALESCE(NEW.red_score, 0)::TEXT ||
      'pts vs ' || v_blue || ' ' || COALESCE(NEW.blue_score, 0)::TEXT ||
      'pts. Vainqueur : ' || v_winner || '.',
    'coach',
    'match_score_summary',
    NEW.id,
    v_meta,
    v_meta::TEXT,
    false, false, false,
    now(), now()
  );

  -- Notification for federation staff
  INSERT INTO public.notifications (
    id, type, priority, title, message,
    role_target, source_type, source_id,
    metadata, meta,
    is_read, is_dismissed, is_archived,
    created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    'score'::public.notification_type,
    'high'::public.notification_priority,
    'Score soumis — ' || v_tatami || ', Match ' || v_match_ref,
    'L''arbitre ' || v_submitter || ' a soumis les scores du match ' || v_match_ref ||
      ' (' || v_competition_name || ') : ' || v_red || ' ' || COALESCE(NEW.red_score, 0)::TEXT ||
      'pts vs ' || v_blue || ' ' || COALESCE(NEW.blue_score, 0)::TEXT ||
      'pts. Vainqueur : ' || v_winner || '. En attente de validation officielle.',
    'federation',
    'match_score_summary',
    NEW.id,
    v_meta,
    v_meta::TEXT,
    false, false, false,
    now(), now()
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'notify_arbiter_score_submission error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

-- ── 2. Attach trigger to match_score_summary ─────────────────────────────────
DROP TRIGGER IF EXISTS trg_arbiter_score_submission_notify ON public.match_score_summary;
CREATE TRIGGER trg_arbiter_score_submission_notify
  AFTER INSERT ON public.match_score_summary
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_arbiter_score_submission();

-- ── 3. Trigger function: notify on score dispute / protest ───────────────────
CREATE OR REPLACE FUNCTION public.notify_score_dispute()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_competition_name TEXT;
  v_match_ref        TEXT;
  v_filer            TEXT;
  v_reason           TEXT;
  v_meta             JSONB;
BEGIN
  -- Resolve competition name
  SELECT COALESCE(name, 'Compétition') INTO v_competition_name
  FROM public.competitions
  WHERE id = NEW.competition_id
  LIMIT 1;

  v_match_ref := COALESCE(NEW.match_id::TEXT, NEW.id::TEXT);
  v_filer     := COALESCE(NEW.filed_by_name, NEW.filed_by::TEXT, 'Inconnu');
  v_reason    := COALESCE(NEW.reason, NEW.description, 'Litige de score');

  v_meta := jsonb_build_object(
    'userName',        v_filer,
    'competitionName', v_competition_name,
    'matchId',         v_match_ref,
    'reason',          v_reason,
    'protestId',       NEW.id::TEXT,
    'source',          'score_dispute'
  );

  -- Notification for coaches
  INSERT INTO public.notifications (
    id, type, priority, title, message,
    role_target, source_type, source_id,
    metadata, meta,
    is_read, is_dismissed, is_archived,
    created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    'match_result'::public.notification_type,
    'high'::public.notification_priority,
    'Score contesté — Réclamation déposée, Match ' || v_match_ref,
    'Une réclamation a été déposée par ' || v_filer ||
      ' sur le score du match ' || v_match_ref ||
      ' (' || v_competition_name || '). Motif : ' || v_reason || '. Révision en cours.',
    'coach',
    'competition_protests',
    NEW.id,
    v_meta,
    v_meta::TEXT,
    false, false, false,
    now(), now()
  );

  -- Notification for federation staff
  INSERT INTO public.notifications (
    id, type, priority, title, message,
    role_target, source_type, source_id,
    metadata, meta,
    is_read, is_dismissed, is_archived,
    created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    'match_result'::public.notification_type,
    'high'::public.notification_priority,
    'LITIGE SCORE — Réclamation #' || v_match_ref,
    'Litige de score signalé par ' || v_filer ||
      ' pour le match ' || v_match_ref ||
      ' (' || v_competition_name || '). Motif : ' || v_reason ||
      '. Action requise : révision officielle.',
    'federation',
    'competition_protests',
    NEW.id,
    v_meta,
    v_meta::TEXT,
    false, false, false,
    now(), now()
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'notify_score_dispute error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

-- ── 4. Attach trigger to competition_protests ────────────────────────────────
DROP TRIGGER IF EXISTS trg_score_dispute_notify ON public.competition_protests;
CREATE TRIGGER trg_score_dispute_notify
  AFTER INSERT ON public.competition_protests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_score_dispute();

-- ── 5. Ensure notifications table is in supabase_realtime publication ────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END;
$$;

-- ── 6. Add 'score_dispute' to notification_type ENUM if not present ──────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'score_dispute'
      AND enumtypid = (
        SELECT oid FROM pg_type
        WHERE typname = 'notification_type'
          AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      )
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'score_dispute';
  END IF;
END $$;
