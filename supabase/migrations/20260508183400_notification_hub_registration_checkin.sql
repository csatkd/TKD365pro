-- ─── Notification Hub — Registration Confirmations & Check-in Reminders ─────
-- Extends notification_type ENUM with:
--   • registration_confirmation
--   • check_in_reminder
-- Adds triggers on:
--   • event_registrations  → registration_confirmation notifications
--   • event_checkins       → check_in_reminder notifications
-- Adds sample notifications for immediate visibility

-- 1. Extend notification_type ENUM (safe, idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'registration_confirmation'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'notification_type' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'registration_confirmation';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'check_in_reminder'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'notification_type' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'check_in_reminder';
  END IF;
END $$;

-- 2. Trigger: Event Registration Confirmations ─────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_registration_confirmation_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_event_name TEXT;
BEGIN
  v_status     := COALESCE(NEW.status, 'pending');
  v_old_status := COALESCE(OLD.status, '');

  -- Try to get event name
  BEGIN
    SELECT COALESCE(name, 'Événement') INTO v_event_name
    FROM public.tkd_events
    WHERE id = NEW.event_id
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_event_name := 'Événement';
  END;

  IF TG_OP = 'INSERT' THEN
    -- Notify the registrant that their registration was received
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

    -- Notify federation of new registration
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
    IF v_status = 'confirmed' OR v_status = 'approved' THEN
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
    ELSIF v_status = 'rejected' OR v_status = 'cancelled' THEN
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
$func$;

DROP TRIGGER IF EXISTS trg_registration_confirmation_notification ON public.event_registrations;
CREATE TRIGGER trg_registration_confirmation_notification
AFTER INSERT OR UPDATE ON public.event_registrations
FOR EACH ROW EXECUTE FUNCTION public.trg_registration_confirmation_notification();

-- 3. Trigger: Check-in Reminders ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_checkin_reminder_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
  v_event_name TEXT;
BEGIN
  v_status     := COALESCE(NEW.status, 'pending');
  v_old_status := COALESCE(OLD.status, '');

  -- Try to get event name
  BEGIN
    SELECT COALESCE(name, 'Événement') INTO v_event_name
    FROM public.tkd_events
    WHERE id = NEW.event_id
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_event_name := 'Événement';
  END;

  IF TG_OP = 'INSERT' THEN
    -- Notify the user that check-in is open
    PERFORM public.notify_user(
      NEW.user_id,
      'check_in_reminder',
      'high',
      'Pointage ouvert — ' || v_event_name,
      'Le pointage pour ' || v_event_name || ' est maintenant ouvert. Présentez-vous à l''accueil pour confirmer votre présence.',
      '/event-checkin',
      'Pointer ma présence',
      'event_checkins',
      NEW.id
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status = 'checked_in' OR v_status = 'present' THEN
      -- Notify federation/club of check-in
      PERFORM public.notify_role(
        'federation',
        'check_in_reminder',
        'low',
        'Présence confirmée — ' || v_event_name,
        'Un participant a confirmé sa présence pour ' || v_event_name || '.',
        '/event-checkin',
        'Voir le pointage',
        'event_checkins',
        NEW.id,
        'federation'
      );
    ELSIF v_status = 'absent' OR v_status = 'no_show' THEN
      -- Notify federation of absence
      PERFORM public.notify_role(
        'federation',
        'check_in_reminder',
        'medium',
        'Absence signalée — ' || v_event_name,
        'Un participant est marqué absent pour ' || v_event_name || '. Vérifiez le dossier.',
        '/event-checkin',
        'Voir le pointage',
        'event_checkins',
        NEW.id,
        'federation'
      );
    ELSIF v_status = 'reminder_sent' THEN
      -- Notify the user of a check-in reminder
      PERFORM public.notify_user(
        NEW.user_id,
        'check_in_reminder',
        'high',
        'Rappel de pointage — ' || v_event_name,
        'N''oubliez pas de vous pointer pour ' || v_event_name || '. Le pointage ferme bientôt !',
        '/event-checkin',
        'Pointer maintenant',
        'event_checkins',
        NEW.id
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_checkin_reminder_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_checkin_reminder_notification ON public.event_checkins;
CREATE TRIGGER trg_checkin_reminder_notification
AFTER INSERT OR UPDATE ON public.event_checkins
FOR EACH ROW EXECUTE FUNCTION public.trg_checkin_reminder_notification();

-- 4. Sample notifications for immediate visibility ─────────────────────────
DO $$
DECLARE
  v_user_id  UUID;
  v_user2_id UUID;
BEGIN
  SELECT id INTO v_user_id  FROM public.user_profiles LIMIT 1;
  SELECT id INTO v_user2_id FROM public.user_profiles WHERE id != v_user_id LIMIT 1;

  IF v_user_id IS NOT NULL THEN
    INSERT INTO public.notifications
      (user_id, type, priority, title, message, action_url, action_label, source_type, role_target, is_read, is_dismissed)
    VALUES
      -- Registration confirmations
      (v_user_id, 'registration_confirmation', 'high',
       'Inscription confirmée ✓ — Championnat National 2026',
       'Votre inscription au Championnat National 2026 a été confirmée. Vous êtes officiellement inscrit(e) dans la catégorie Kyorugi -68kg.',
       '/athlete-competition-portal', 'Voir mon inscription', 'event_registrations', NULL, false, false),

      (v_user_id, 'registration_confirmation', 'medium',
       'Inscription reçue — Coupe Régionale Poomsae',
       'Votre demande d''inscription à la Coupe Régionale Poomsae a bien été reçue et est en cours de traitement.',
       '/athlete-competition-portal', 'Voir mon statut', 'event_registrations', NULL, false, false),

      -- Payment status updates
      (v_user_id, 'payment', 'high',
       'Paiement confirmé ✓ — Championnat National',
       'Votre paiement de 45€ pour le Championnat National 2026 a été confirmé. Référence : TKD-2026-0847.',
       '/competition-entry', 'Voir le reçu', 'competition_entry_payments', NULL, false, false),

      (v_user_id, 'payment', 'medium',
       'Paiement en attente de vérification',
       'Votre virement bancaire de 45€ est en cours de vérification. Délai estimé : 2 jours ouvrés.',
       '/competition-entry', 'Voir le statut', 'competition_entry_payments', NULL, true, false),

      -- Competition announcements
      (v_user_id, 'competition', 'high',
       'Inscriptions ouvertes — Championnat de France 2026',
       'Les inscriptions pour le Championnat de France 2026 sont maintenant ouvertes. Date limite : 15 juin 2026.',
       '/competition-entry', 'S''inscrire maintenant', 'competitions', 'athlete', false, false),

      (v_user_id, 'competition', 'medium',
       'Résultats officiels disponibles — Coupe de France',
       'La Coupe de France est terminée. Les résultats officiels et le palmarès sont maintenant disponibles.',
       '/public-competition-results', 'Voir les résultats', 'competitions', NULL, true, false),

      -- Check-in reminders
      (v_user_id, 'check_in_reminder', 'high',
       'Rappel de pointage — Championnat National 2026',
       'N''oubliez pas votre pointage demain à 08h00 au Gymnase Central. Présentez votre licence et votre certificat médical.',
       '/event-checkin', 'Voir les détails', 'event_checkins', NULL, false, false),

      (v_user_id, 'check_in_reminder', 'high',
       'Pesée officielle — Demain 08h00',
       'Rappel : votre pesée officielle est programmée demain matin à 08h00. Présentez-vous 15 minutes avant.',
       '/weigh-in', 'Voir les détails', 'event_checkins', NULL, false, false)
    ON CONFLICT DO NOTHING;

    IF v_user2_id IS NOT NULL THEN
      INSERT INTO public.notifications
        (user_id, type, priority, title, message, action_url, action_label, source_type, role_target, is_read, is_dismissed)
      VALUES
        (v_user2_id, 'registration_confirmation', 'medium',
         '3 nouvelles inscriptions reçues — Championnat National',
         '3 nouvelles inscriptions ont été soumises pour le Championnat National 2026 et attendent validation.',
         '/federation-competition-registrations', 'Valider les inscriptions', 'event_registrations', 'federation', false, false),

        (v_user2_id, 'check_in_reminder', 'medium',
         'Taux de présence — 78% — Championnat National',
         '78% des participants ont confirmé leur présence pour le Championnat National. 12 absences non justifiées.',
         '/event-checkin', 'Voir le pointage', 'event_checkins', 'federation', false, false),

        (v_user2_id, 'payment', 'medium',
         '5 paiements en attente de vérification',
         '5 paiements par virement bancaire sont en attente de vérification manuelle pour le Championnat National.',
         '/staff-payment-reconciliation', 'Réconcilier', 'competition_entry_payments', 'federation', false, false)
      ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    RAISE NOTICE 'No user_profiles found — sample notifications skipped.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample notifications insert failed: %', SQLERRM;
END $$;
