-- ─── Notification Hub — Extended Real-Time Subscriptions ────────────────────
-- Adds DB triggers for:
--   • competition_public_entries  → federation staff alerts on new athlete portal submissions
--   • grade_passages              → federation staff alerts on new grade submission requests
--   • participation_fees          → federation staff alerts on new fee payments
-- Also enables Supabase Realtime publication for all hub-relevant tables

-- ─── 1. Enable Realtime for hub-relevant tables ───────────────────────────────
-- Ensure all tables the hub subscribes to are in the realtime publication
DO $$
BEGIN
  -- competition_public_entries
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_public_entries'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_public_entries;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add competition_public_entries to realtime: %', SQLERRM;
    END;
  END IF;

  -- grade_passages
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'grade_passages'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.grade_passages;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add grade_passages to realtime: %', SQLERRM;
    END;
  END IF;

  -- participation_fees
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'participation_fees'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.participation_fees;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add participation_fees to realtime: %', SQLERRM;
    END;
  END IF;

  -- event_checkins
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'event_checkins'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.event_checkins;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add event_checkins to realtime: %', SQLERRM;
    END;
  END IF;

  -- notifications (already likely published, safe to re-add)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add notifications to realtime: %', SQLERRM;
    END;
  END IF;

  -- federation_notification_actions
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'federation_notification_actions'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.federation_notification_actions;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add federation_notification_actions to realtime: %', SQLERRM;
    END;
  END IF;
END $$;

-- ─── 2. Trigger: competition_public_entries → federation notifications ────────
CREATE OR REPLACE FUNCTION public.trg_public_entry_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_comp_name  TEXT;
  v_athlete    TEXT;
BEGIN
  v_status     := COALESCE(NEW.status, 'pending');
  v_old_status := COALESCE(OLD.status, '');

  -- Try to get competition name
  BEGIN
    SELECT COALESCE(name, 'Compétition') INTO v_comp_name
    FROM public.competitions
    WHERE id = NEW.competition_id
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_comp_name := 'Compétition';
  END;

  -- Athlete display name
  v_athlete := COALESCE(
    NEW.athlete_name,
    COALESCE(NEW.first_name, '') || ' ' || COALESCE(NEW.last_name, ''),
    'Athlète inconnu'
  );
  v_athlete := TRIM(v_athlete);
  IF v_athlete = '' THEN v_athlete := 'Athlète inconnu'; END IF;

  IF TG_OP = 'INSERT' THEN
    -- Notify all federation staff of new public portal submission
    PERFORM public.notify_role(
      'federation',
      'registration_confirmation',
      'medium',
      'Nouvelle soumission portail athlète — ' || v_comp_name,
      v_athlete || ' a soumis une inscription via le portail public pour ' || v_comp_name || '. Dossier en attente de validation.',
      '/federation-competition-registrations',
      'Valider le dossier',
      'competition_public_entries',
      NEW.id,
      'federation'
    );

    -- Also notify ligue staff
    PERFORM public.notify_role(
      'ligue',
      'registration_confirmation',
      'low',
      'Inscription portail public — ' || v_comp_name,
      v_athlete || ' a soumis une inscription via le portail public pour ' || v_comp_name || '.',
      '/federation-competition-registrations',
      'Voir les inscriptions',
      'competition_public_entries',
      NEW.id,
      'ligue'
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status = 'approved' OR v_status = 'confirmed' THEN
      -- Notify federation of approval
      PERFORM public.notify_role(
        'federation',
        'registration_confirmation',
        'low',
        'Dossier approuvé — ' || v_comp_name,
        'Le dossier de ' || v_athlete || ' pour ' || v_comp_name || ' a été approuvé.',
        '/federation-competition-registrations',
        'Voir les dossiers',
        'competition_public_entries',
        NEW.id,
        'federation'
      );
    ELSIF v_status = 'rejected' THEN
      PERFORM public.notify_role(
        'federation',
        'registration_confirmation',
        'medium',
        'Dossier refusé — ' || v_comp_name,
        'Le dossier de ' || v_athlete || ' pour ' || v_comp_name || ' a été refusé. Motif à communiquer.',
        '/federation-competition-registrations',
        'Voir les dossiers',
        'competition_public_entries',
        NEW.id,
        'federation'
      );
    ELSIF v_status = 'payment_pending' THEN
      PERFORM public.notify_role(
        'federation',
        'payment',
        'high',
        'Paiement en attente — ' || v_athlete,
        'Le dossier de ' || v_athlete || ' pour ' || v_comp_name || ' est en attente de confirmation de paiement.',
        '/federation-payment-admin',
        'Vérifier le paiement',
        'competition_public_entries',
        NEW.id,
        'federation'
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_public_entry_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

-- Attach trigger only if competition_public_entries table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competition_public_entries'
  ) THEN
    DROP TRIGGER IF EXISTS trg_public_entry_notification ON public.competition_public_entries;
    CREATE TRIGGER trg_public_entry_notification
    AFTER INSERT OR UPDATE ON public.competition_public_entries
    FOR EACH ROW EXECUTE FUNCTION public.trg_public_entry_notification();
  ELSE
    RAISE NOTICE 'Table competition_public_entries not found — trigger skipped.';
  END IF;
END $$;

-- ─── 3. Trigger: grade_passages → federation notifications ────────────────────
CREATE OR REPLACE FUNCTION public.trg_grade_passage_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_athlete    TEXT;
  v_grade      TEXT;
BEGIN
  v_status     := COALESCE(NEW.status, 'pending');
  v_old_status := COALESCE(OLD.status, '');

  -- Athlete display name
  BEGIN
    SELECT COALESCE(full_name, first_name || ' ' || last_name, 'Athlète') INTO v_athlete
    FROM public.user_profiles
    WHERE id = NEW.athlete_id
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_athlete := 'Athlète';
  END;
  IF v_athlete IS NULL OR TRIM(v_athlete) = '' THEN v_athlete := 'Athlète'; END IF;

  -- Grade label
  v_grade := COALESCE(NEW.target_grade, NEW.grade_level, NEW.belt_color, 'grade');

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_role(
      'federation',
      'grade',
      'medium',
      'Demande de passage de grade — ' || v_athlete,
      v_athlete || ' a soumis une demande de passage au ' || v_grade || '. Examen du dossier requis.',
      '/passage-grades',
      'Examiner le dossier',
      'grade_passages',
      NEW.id,
      'federation'
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status = 'approved' OR v_status = 'passed' THEN
      -- Notify the athlete
      PERFORM public.notify_user(
        NEW.athlete_id,
        'grade',
        'high',
        'Passage de grade approuvé ✓ — ' || v_grade,
        'Félicitations ! Votre passage au ' || v_grade || ' a été approuvé et enregistré.',
        '/passage-grades',
        'Voir mon grade',
        'grade_passages',
        NEW.id
      );
    ELSIF v_status = 'rejected' OR v_status = 'failed' THEN
      PERFORM public.notify_user(
        NEW.athlete_id,
        'grade',
        'high',
        'Passage de grade refusé — ' || v_grade,
        'Votre demande de passage au ' || v_grade || ' n''a pas été approuvée. Contactez votre entraîneur.',
        '/passage-grades',
        'Voir les détails',
        'grade_passages',
        NEW.id
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_grade_passage_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

-- Attach trigger only if grade_passages table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'grade_passages'
  ) THEN
    DROP TRIGGER IF EXISTS trg_grade_passage_notification ON public.grade_passages;
    CREATE TRIGGER trg_grade_passage_notification
    AFTER INSERT OR UPDATE ON public.grade_passages
    FOR EACH ROW EXECUTE FUNCTION public.trg_grade_passage_notification();
  ELSE
    RAISE NOTICE 'Table grade_passages not found — trigger skipped.';
  END IF;
END $$;

-- ─── 4. Trigger: participation_fees → federation payment notifications ─────────
CREATE OR REPLACE FUNCTION public.trg_participation_fee_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_amount     TEXT;
BEGIN
  v_status     := COALESCE(NEW.payment_status, NEW.status, 'pending');
  v_old_status := COALESCE(OLD.payment_status, OLD.status, '');
  v_amount     := COALESCE(NEW.amount::TEXT || ' DZD', 'montant inconnu');

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_role(
      'federation',
      'payment',
      'medium',
      'Nouveau frais de participation soumis',
      'Un frais de participation de ' || v_amount || ' a été soumis et est en attente de vérification.',
      '/federation-payment-admin',
      'Vérifier',
      'participation_fees',
      NEW.id,
      'federation'
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status = 'paid' OR v_status = 'verified' OR v_status = 'confirmed' THEN
      PERFORM public.notify_role(
        'federation',
        'payment',
        'low',
        'Frais de participation confirmé — ' || v_amount,
        'Un frais de participation de ' || v_amount || ' a été confirmé et validé.',
        '/federation-payment-admin',
        'Voir le reçu',
        'participation_fees',
        NEW.id,
        'federation'
      );
    ELSIF v_status = 'rejected' OR v_status = 'failed' THEN
      PERFORM public.notify_role(
        'federation',
        'payment',
        'high',
        'Frais de participation refusé — ' || v_amount,
        'Un frais de participation de ' || v_amount || ' a été refusé. Vérification requise.',
        '/federation-payment-admin',
        'Vérifier',
        'participation_fees',
        NEW.id,
        'federation'
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_participation_fee_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

-- Attach trigger only if participation_fees table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'participation_fees'
  ) THEN
    DROP TRIGGER IF EXISTS trg_participation_fee_notification ON public.participation_fees;
    CREATE TRIGGER trg_participation_fee_notification
    AFTER INSERT OR UPDATE ON public.participation_fees
    FOR EACH ROW EXECUTE FUNCTION public.trg_participation_fee_notification();
  ELSE
    RAISE NOTICE 'Table participation_fees not found — trigger skipped.';
  END IF;
END $$;
