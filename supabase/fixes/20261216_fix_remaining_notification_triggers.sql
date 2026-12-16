-- Fix remaining notification trigger functions that silently failed on INSERT/UPDATE
-- and swallowed errors via RAISE NOTICE.
--
-- Fixes applied across all 8 triggers:
--   1. Cast enum columns to TEXT before COALESCE(..., '') so '' or fallback strings
--      are never cast to enum types.
--   2. Guard every OLD.<col> access behind TG_OP = 'UPDATE' so INSERT never fails
--      with "record old is not assigned yet".
--   3. Replace invalid public.notification_type literal 'bracket_update' with
--      valid 'competition' in trg_bracket_approval_hub_notify().
--   4. Align column names and enum literals with the live Supabase schema:
--        - bracket_approval_requests: approval_status (enum), submitted_by
--        - event_checkins: no status/user_id; resolve athlete user via athletes.user_id,
--          use tkd_events.title, guard checkout_at transitions on UPDATE
--        - grade_passages: exam_result (enum: 'reçu'/'ajourné'/'en attente'/'absent'),
--          candidate_name, target_belt (enum), license_no / created_by
--        - participation_fees: payment_status (enum: 'en_attente'/'payé'/'exonéré'/'annulé'),
--          amount_due / amount_paid
--        - competition_entry_payments: no payment_status/user_id; resolve entry owner
--          and payment_status via competition_public_entries(entry_id)
--        - competition_public_entries: entry_status (enum), payment_status (enum),
--          athlete_full_name, submitted_by_user_id
--        - event_registrations: registration_status (enum), tkd_events.title
--   5. Guard SELECT ... INTO lookups against empty result sets so NULL never
--      propagates into notifications.title/message (NOT NULL).
--   6. Set explicit search_path = public on every SECURITY DEFINER trigger function.
--   7. Neutralize the legacy duplicate trg_grade_notification() on grade_passages
--      (which also referenced nonexistent status/athlete_id columns) so grade_passages
--      writes emit zero NOTICE errors and do not duplicate trg_grade_passage_notification().
--
-- Safe to re-run; replaces functions only and does not modify existing rows.

BEGIN;

-- 1. trg_bracket_approval_hub_notify (on public.bracket_approval_requests)
CREATE OR REPLACE FUNCTION public.trg_bracket_approval_hub_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_comp_name  TEXT;
  v_status     TEXT;
  v_old_status TEXT;
BEGIN
  v_status     := COALESCE(NEW.approval_status::TEXT, '');
  v_old_status := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.approval_status::TEXT, '') ELSE '' END;

  -- Only fire on status change for updates
  IF TG_OP = 'UPDATE' AND v_old_status = v_status THEN
    RETURN NEW;
  END IF;

  IF NEW.competition_id IS NOT NULL THEN
    BEGIN
      SELECT NULLIF(TRIM(c.name), '') INTO v_comp_name
      FROM public.competitions c
      WHERE c.id = NEW.competition_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_comp_name := NULL;
    END;
  END IF;
  v_comp_name := COALESCE(v_comp_name, NULLIF(TRIM(COALESCE(NEW.competition_name, '')), ''), 'Compétition');

  IF v_status IN ('approved', 'rejected') THEN
    BEGIN
      PERFORM public.notify_role(
        'club',
        'competition',
        CASE WHEN v_status = 'rejected' THEN 'high' ELSE 'medium' END,
        CASE WHEN v_status = 'approved' THEN 'Tableau approuvé — ' ELSE 'Tableau refusé — ' END || v_comp_name,
        CASE WHEN v_status = 'approved'
          THEN 'Le tableau de ' || v_comp_name || ' a été approuvé. Les matchs peuvent commencer.'
          ELSE 'Le tableau de ' || v_comp_name || ' a été refusé. Une révision est nécessaire.'
        END,
        '/bracket-approval-gate',
        'Voir le tableau',
        'bracket_approval_requests',
        NEW.id,
        'club'
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'trg_bracket_approval_hub_notify error: %', SQLERRM;
    END;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_bracket_approval_hub_notify outer error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

-- 2. trg_bracket_approval_notification (on public.bracket_approval_requests)
CREATE OR REPLACE FUNCTION public.trg_bracket_approval_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
BEGIN
  v_status     := COALESCE(NEW.approval_status::TEXT, 'pending');
  v_old_status := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.approval_status::TEXT, '') ELSE '' END;

  IF TG_OP = 'INSERT' THEN
    -- Notify federation staff that a new bracket needs approval
    PERFORM public.notify_role(
      'federation',
      'competition',
      'high',
      'Nouveau tableau en attente d''approbation',
      'Un tableau de compétition a été soumis et nécessite votre validation.',
      '/bracket-approval-gate',
      'Valider le tableau',
      'bracket_approval_requests',
      NEW.id,
      'federation'
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status = 'approved' THEN
      PERFORM public.notify_user(
        NEW.submitted_by,
        'competition',
        'high',
        'Tableau approuvé ✓',
        'Votre tableau de compétition a été approuvé et est maintenant actif.',
        '/bracket-approval-gate',
        'Voir le tableau',
        'bracket_approval_requests',
        NEW.id
      );
    ELSIF v_status = 'rejected' THEN
      PERFORM public.notify_user(
        NEW.submitted_by,
        'competition',
        'high',
        'Tableau refusé',
        'Votre tableau de compétition a été refusé. Veuillez contacter l''administration.',
        '/bracket-approval-gate',
        'Voir les détails',
        'bracket_approval_requests',
        NEW.id
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_bracket_approval_notification error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

-- 3. trg_checkin_reminder_notification (on public.event_checkins)
CREATE OR REPLACE FUNCTION public.trg_checkin_reminder_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_event_name TEXT;
  v_athlete    TEXT;
  v_user_id    UUID;
BEGIN
  IF NEW.event_id IS NOT NULL THEN
    BEGIN
      SELECT NULLIF(TRIM(title), '') INTO v_event_name
      FROM public.tkd_events
      WHERE id = NEW.event_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_event_name := NULL;
    END;
  END IF;
  v_event_name := COALESCE(v_event_name, 'Événement');
  v_athlete    := COALESCE(NULLIF(TRIM(COALESCE(NEW.athlete_name, '')), ''), 'Un participant');

  IF NEW.athlete_id IS NOT NULL THEN
    BEGIN
      SELECT up.id INTO v_user_id
      FROM public.athletes a
      JOIN public.user_profiles up ON up.id = a.user_id
      WHERE a.id = NEW.athlete_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_user_id := NULL;
    END;
  END IF;

  IF TG_OP = 'INSERT' AND NOT COALESCE(NEW.is_duplicate, false) THEN
    IF v_user_id IS NOT NULL THEN
      PERFORM public.notify_user(
        v_user_id,
        'check_in_reminder',
        'medium',
        'Présence confirmée — ' || v_event_name,
        'Votre pointage pour ' || v_event_name || ' a bien été enregistré.',
        '/event-checkin',
        'Voir le pointage',
        'event_checkins',
        NEW.id
      );
    END IF;

    PERFORM public.notify_role(
      'federation',
      'check_in_reminder',
      'low',
      'Présence confirmée — ' || v_event_name,
      v_athlete || ' a confirmé sa présence pour ' || v_event_name || '.',
      '/event-checkin',
      'Voir le pointage',
      'event_checkins',
      NEW.id,
      'federation'
    );

  ELSIF TG_OP = 'UPDATE' AND OLD.checkout_at IS NULL AND NEW.checkout_at IS NOT NULL THEN
    PERFORM public.notify_role(
      'federation',
      'check_in_reminder',
      'low',
      'Sortie enregistrée — ' || v_event_name,
      v_athlete || ' a enregistré sa sortie pour ' || v_event_name || '.',
      '/event-checkin',
      'Voir le pointage',
      'event_checkins',
      NEW.id,
      'federation'
    );
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_checkin_reminder_notification error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

-- 4. trg_grade_passage_notification (on public.grade_passages)
CREATE OR REPLACE FUNCTION public.trg_grade_passage_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_athlete    TEXT;
  v_grade      TEXT;
  v_user_id    UUID;
BEGIN
  v_status     := COALESCE(NEW.exam_result::TEXT, 'en attente');
  v_old_status := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.exam_result::TEXT, '') ELSE '' END;
  v_athlete    := COALESCE(NULLIF(TRIM(COALESCE(NEW.candidate_name, '')), ''), 'Athlète');
  v_grade      := COALESCE(NULLIF(TRIM(COALESCE(NEW.target_belt::TEXT, '')), ''), 'grade');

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
    IF NULLIF(TRIM(COALESCE(NEW.license_no, '')), '') IS NOT NULL THEN
      BEGIN
        SELECT up.id INTO v_user_id
        FROM public.athletes a
        JOIN public.user_profiles up ON up.id = a.user_id
        WHERE a.license_no = NEW.license_no
        LIMIT 1;
      EXCEPTION WHEN OTHERS THEN
        v_user_id := NULL;
      END;
    END IF;
    v_user_id := COALESCE(v_user_id, NEW.created_by);

    IF v_status IN ('reçu', 'approved', 'passed') THEN
      PERFORM public.notify_user(
        v_user_id,
        'grade',
        'high',
        'Passage de grade approuvé ✓ — ' || v_grade,
        'Félicitations ! Votre passage au ' || v_grade || ' a été approuvé et enregistré.',
        '/passage-grades',
        'Voir mon grade',
        'grade_passages',
        NEW.id
      );
    ELSIF v_status IN ('ajourné', 'absent', 'rejected', 'failed') THEN
      PERFORM public.notify_user(
        v_user_id,
        'grade',
        'high',
        'Passage de grade non validé — ' || v_grade,
        'Votre demande de passage au ' || v_grade || ' n''a pas été validée. Contactez votre entraîneur.',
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
$function$;

-- Neutralize legacy duplicate trigger on grade_passages that referenced
-- nonexistent NEW.status / OLD.status / NEW.athlete_id columns.
-- Notifications for grade_passages are handled by trg_grade_passage_notification().
CREATE OR REPLACE FUNCTION public.trg_grade_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
BEGIN
  RETURN NEW;
END;
$function$;

-- 5. trg_participation_fee_notification (on public.participation_fees)
CREATE OR REPLACE FUNCTION public.trg_participation_fee_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_amount_num NUMERIC;
  v_amount     TEXT;
BEGIN
  v_status     := COALESCE(NEW.payment_status::TEXT, 'en_attente');
  v_old_status := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.payment_status::TEXT, '') ELSE '' END;
  v_amount_num := CASE WHEN COALESCE(NEW.amount_paid, 0) > 0 THEN NEW.amount_paid ELSE NEW.amount_due END;
  v_amount     := COALESCE(v_amount_num::TEXT || ' FCFA', 'montant inconnu');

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
    IF v_status IN ('payé', 'exonéré', 'paid', 'verified', 'confirmed') THEN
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

      IF NEW.user_id IS NOT NULL THEN
        PERFORM public.notify_user(
          NEW.user_id,
          'payment',
          'high',
          'Frais de participation confirmé ✓ — ' || v_amount,
          'Votre paiement de ' || v_amount || ' a été confirmé et validé.',
          '/federation-payment-admin',
          'Voir le reçu',
          'participation_fees',
          NEW.id
        );
      END IF;

    ELSIF v_status IN ('annulé', 'rejected', 'failed') THEN
      PERFORM public.notify_role(
        'federation',
        'payment',
        'high',
        'Frais de participation annulé — ' || v_amount,
        'Un frais de participation de ' || v_amount || ' a été annulé ou refusé. Vérification requise.',
        '/federation-payment-admin',
        'Vérifier',
        'participation_fees',
        NEW.id,
        'federation'
      );

      IF NEW.user_id IS NOT NULL THEN
        PERFORM public.notify_user(
          NEW.user_id,
          'payment',
          'high',
          'Frais de participation annulé — ' || v_amount,
          'Votre frais de participation de ' || v_amount || ' a été annulé ou refusé. Contactez votre fédération.',
          '/federation-payment-admin',
          'Voir les détails',
          'participation_fees',
          NEW.id
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_participation_fee_notification error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

-- 6. trg_payment_notification (on public.competition_entry_payments)
CREATE OR REPLACE FUNCTION public.trg_payment_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_entry_user_id    UUID;
  v_entry_pay_status TEXT;
  v_athlete          TEXT;
  v_amount           TEXT;
BEGIN
  v_amount := COALESCE(NEW.amount::TEXT || ' FCFA', 'montant inconnu');

  IF NEW.entry_id IS NOT NULL THEN
    BEGIN
      SELECT
        e.submitted_by_user_id,
        COALESCE(e.payment_status::TEXT, ''),
        NULLIF(TRIM(e.athlete_full_name), '')
      INTO v_entry_user_id, v_entry_pay_status, v_athlete
      FROM public.competition_public_entries e
      WHERE e.id = NEW.entry_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_entry_user_id    := NULL;
      v_entry_pay_status := '';
      v_athlete          := NULL;
    END;
  END IF;
  v_athlete := COALESCE(v_athlete, 'un participant');

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_role(
      'federation',
      'payment',
      'medium',
      'Nouveau paiement d''inscription — ' || v_amount,
      'Un paiement de ' || v_amount || ' (' || COALESCE(NEW.payment_method, 'méthode inconnue') || ') a été enregistré pour ' || v_athlete || '.',
      '/staff-payment-reconciliation',
      'Réconcilier',
      'competition_entry_payments',
      NEW.id,
      'federation'
    );

    IF v_entry_user_id IS NOT NULL AND v_entry_pay_status IN ('paid', 'waived') THEN
      PERFORM public.notify_user(
        v_entry_user_id,
        'payment',
        'high',
        'Paiement confirmé ✓',
        'Votre paiement d''inscription de ' || v_amount || ' a été enregistré et confirmé.',
        '/competition-entry',
        'Voir mon inscription',
        'competition_entry_payments',
        NEW.id
      );
    END IF;

  ELSIF TG_OP = 'UPDATE' AND (
    OLD.amount IS DISTINCT FROM NEW.amount
    OR OLD.payment_method IS DISTINCT FROM NEW.payment_method
    OR OLD.payment_ref IS DISTINCT FROM NEW.payment_ref
    OR OLD.receipt_url IS DISTINCT FROM NEW.receipt_url
  ) THEN
    PERFORM public.notify_role(
      'federation',
      'payment',
      'low',
      'Paiement d''inscription mis à jour — ' || v_amount,
      'Le dossier de paiement de ' || v_athlete || ' (' || v_amount || ') a été mis à jour.',
      '/staff-payment-reconciliation',
      'Vérifier',
      'competition_entry_payments',
      NEW.id,
      'federation'
    );
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_payment_notification error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

-- 7. trg_public_entry_notification (on public.competition_public_entries)
CREATE OR REPLACE FUNCTION public.trg_public_entry_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_status         TEXT;
  v_old_status     TEXT;
  v_pay_status     TEXT;
  v_old_pay_status TEXT;
  v_comp_name      TEXT;
  v_athlete        TEXT;
BEGIN
  v_status         := COALESCE(NEW.entry_status::TEXT, 'pending');
  v_old_status     := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.entry_status::TEXT, '') ELSE '' END;
  v_pay_status     := COALESCE(NEW.payment_status::TEXT, 'unpaid');
  v_old_pay_status := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.payment_status::TEXT, '') ELSE '' END;

  IF NEW.competition_id IS NOT NULL THEN
    BEGIN
      SELECT NULLIF(TRIM(name), '') INTO v_comp_name
      FROM public.competitions
      WHERE id = NEW.competition_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_comp_name := NULL;
    END;
  END IF;
  v_comp_name := COALESCE(v_comp_name, 'Compétition');
  v_athlete   := COALESCE(NULLIF(TRIM(COALESCE(NEW.athlete_full_name, '')), ''), 'Athlète inconnu');

  IF TG_OP = 'INSERT' THEN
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

  ELSIF TG_OP = 'UPDATE' THEN
    IF v_old_status IS DISTINCT FROM v_status THEN
      IF v_status IN ('approved', 'confirmed') THEN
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

        IF NEW.submitted_by_user_id IS NOT NULL THEN
          PERFORM public.notify_user(
            NEW.submitted_by_user_id,
            'registration_confirmation',
            'high',
            'Inscription confirmée ✓ — ' || v_comp_name,
            'Le dossier de ' || v_athlete || ' pour ' || v_comp_name || ' a été approuvé.',
            '/athlete-competition-portal',
            'Voir mon inscription',
            'competition_public_entries',
            NEW.id
          );
        END IF;

      ELSIF v_status IN ('rejected', 'cancelled') THEN
        PERFORM public.notify_role(
          'federation',
          'registration_confirmation',
          'medium',
          'Dossier refusé — ' || v_comp_name,
          'Le dossier de ' || v_athlete || ' pour ' || v_comp_name || ' a été refusé ou annulé.',
          '/federation-competition-registrations',
          'Voir les dossiers',
          'competition_public_entries',
          NEW.id,
          'federation'
        );

        IF NEW.submitted_by_user_id IS NOT NULL THEN
          PERFORM public.notify_user(
            NEW.submitted_by_user_id,
            'registration_confirmation',
            'high',
            'Dossier non retenu — ' || v_comp_name,
            'Le dossier de ' || v_athlete || ' pour ' || v_comp_name || ' a été refusé ou annulé. Contactez votre fédération.',
            '/athlete-competition-portal',
            'Voir les détails',
            'competition_public_entries',
            NEW.id
          );
        END IF;
      END IF;
    END IF;

    IF v_old_pay_status IS DISTINCT FROM v_pay_status THEN
      IF v_pay_status = 'pending_verification' THEN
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
      ELSIF v_pay_status IN ('paid', 'waived') AND NEW.submitted_by_user_id IS NOT NULL THEN
        PERFORM public.notify_user(
          NEW.submitted_by_user_id,
          'payment',
          'high',
          'Paiement confirmé ✓ — ' || v_comp_name,
          'Le paiement pour le dossier de ' || v_athlete || ' (' || v_comp_name || ') a été confirmé.',
          '/athlete-competition-portal',
          'Voir mon inscription',
          'competition_public_entries',
          NEW.id
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_public_entry_notification error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

-- 8. trg_registration_confirmation_notification (on public.event_registrations)
CREATE OR REPLACE FUNCTION public.trg_registration_confirmation_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_event_name TEXT;
BEGIN
  v_status     := COALESCE(NEW.registration_status::TEXT, 'pending');
  v_old_status := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.registration_status::TEXT, '') ELSE '' END;

  IF NEW.event_id IS NOT NULL THEN
    BEGIN
      SELECT NULLIF(TRIM(title), '') INTO v_event_name
      FROM public.tkd_events
      WHERE id = NEW.event_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_event_name := NULL;
    END;
  END IF;
  v_event_name := COALESCE(v_event_name, 'Événement');

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_user(
      NEW.user_id,
      'registration_confirmation',
      'medium',
      'Inscription reçue — ' || v_event_name,
      'Votre demande d''inscription à ' || v_event_name || ' a bien été reçue et est en cours de traitement.',
      '/athlete-competition-portal',
      'Voir mon inscription',
      'event_registrations',
      NEW.id
    );

    PERFORM public.notify_role(
      'federation',
      'registration_confirmation',
      'low',
      'Nouvelle inscription reçue — ' || v_event_name,
      'Une nouvelle inscription a été soumise pour ' || v_event_name || '. Vérifiez le dossier.',
      '/federation-competition-registrations',
      'Voir les inscriptions',
      'event_registrations',
      NEW.id,
      'federation'
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status IN ('confirmed', 'approved') THEN
      PERFORM public.notify_user(
        NEW.user_id,
        'registration_confirmation',
        'high',
        'Inscription confirmée ✓ — ' || v_event_name,
        'Votre inscription à ' || v_event_name || ' a été confirmée. Vous êtes officiellement inscrit(e) !',
        '/athlete-competition-portal',
        'Voir mon inscription',
        'event_registrations',
        NEW.id
      );
    ELSIF v_status IN ('rejected', 'cancelled') THEN
      PERFORM public.notify_user(
        NEW.user_id,
        'registration_confirmation',
        'high',
        'Inscription annulée — ' || v_event_name,
        'Votre inscription à ' || v_event_name || ' a été annulée. Contactez votre fédération pour plus d''informations.',
        '/athlete-competition-portal',
        'Voir les détails',
        'event_registrations',
        NEW.id
      );
    ELSIF v_status = 'waitlisted' THEN
      PERFORM public.notify_user(
        NEW.user_id,
        'registration_confirmation',
        'medium',
        'Inscription en liste d''attente — ' || v_event_name,
        'Vous êtes sur la liste d''attente pour ' || v_event_name || '. Vous serez notifié(e) si une place se libère.',
        '/athlete-competition-portal',
        'Voir mon statut',
        'event_registrations',
        NEW.id
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_registration_confirmation_notification error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

COMMIT;
