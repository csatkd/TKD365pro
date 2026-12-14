-- Fix competition notification trigger functions so creating a competition or
-- updating its status produces notification rows instead of failing with:
--   invalid input value for enum comp_status: ""
--
-- Fixes applied to trg_competition_notification() and trg_competition_status_hub_notify():
--   1. Cast NEW.status / OLD.status to TEXT before COALESCE(..., '') so '' is
--      never cast to the comp_status enum.
--   2. Guard OLD.status behind TG_OP = 'UPDATE' in trg_competition_notification()
--      so INSERT does not fail with "record old is not assigned yet".
--   3. Match the live French comp_status enum values ('à venir', 'en cours',
--      'terminée') alongside the legacy English status strings.
--   4. Pass valid public.notification_type value 'competition' instead of the
--      nonexistent 'competition_update' in trg_competition_status_hub_notify().
--   5. Cast staff_competition_alerts.severity explicitly to public.alert_severity.
--   6. Cast user_profiles.role to TEXT in public.notify_role() so comparing
--      federation_role against p_role (text) does not fail with
--      "operator does not exist: federation_role = text".
--
-- Safe to re-run; replaces functions only and does not modify existing rows.

BEGIN;

CREATE OR REPLACE FUNCTION public.notify_role(
  p_role text,
  p_type text,
  p_priority text,
  p_title text,
  p_message text,
  p_action_url text DEFAULT NULL::text,
  p_action_label text DEFAULT NULL::text,
  p_source_type text DEFAULT NULL::text,
  p_source_id uuid DEFAULT NULL::uuid,
  p_role_target text DEFAULT NULL::text
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
BEGIN
  INSERT INTO public.notifications
    (user_id, type, priority, title, message, action_url, action_label, source_type, source_id, role_target, is_read, is_dismissed)
  SELECT
    up.id,
    p_type::public.notification_type,
    p_priority::public.notification_priority,
    p_title,
    p_message,
    p_action_url,
    p_action_label,
    p_source_type,
    p_source_id,
    p_role_target,
    false,
    false
  FROM public.user_profiles up
  WHERE up.role::TEXT = p_role
    AND up.id IS NOT NULL;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'notify_role failed: %', SQLERRM;
END;
$function$;

CREATE OR REPLACE FUNCTION public.trg_competition_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_status     TEXT;
  v_old_status TEXT;
BEGIN
  v_status     := COALESCE(NEW.status::TEXT, '');
  v_old_status := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.status::TEXT, '') ELSE '' END;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_role(
      'federation',
      'competition',
      'medium',
      'Nouvelle compétition créée',
      'Une nouvelle compétition a été ajoutée : ' || COALESCE(NEW.name, 'Sans titre') || '.',
      '/competitions',
      'Voir la compétition',
      'competitions',
      NEW.id,
      'federation'
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status IN ('à venir', 'active', 'open') THEN
      PERFORM public.notify_role(
        'athlete',
        'competition',
        'high',
        'Inscriptions ouvertes — ' || COALESCE(NEW.name, 'Compétition'),
        'Les inscriptions pour la compétition sont maintenant ouvertes. Inscrivez-vous dès maintenant !',
        '/competition-entry',
        'S''inscrire',
        'competitions',
        NEW.id,
        'athlete'
      );
    ELSIF v_status IN ('en cours', 'in_progress') THEN
      PERFORM public.notify_role(
        'athlete',
        'competition',
        'high',
        'Compétition en cours — ' || COALESCE(NEW.name, 'Compétition'),
        'La compétition ' || COALESCE(NEW.name, '') || ' est maintenant en cours. Suivez les résultats en temps réel.',
        '/competition-outcomes',
        'Voir la compétition',
        'competitions',
        NEW.id,
        'athlete'
      );
    ELSIF v_status IN ('annulée', 'cancelled') THEN
      PERFORM public.notify_role(
        'athlete',
        'competition',
        'high',
        'Compétition annulée',
        'La compétition ' || COALESCE(NEW.name, '') || ' a été annulée. Contactez votre fédération pour plus d''informations.',
        '/competitions',
        'Voir les compétitions',
        'competitions',
        NEW.id,
        'athlete'
      );
    ELSIF v_status IN ('terminée', 'completed', 'finished') THEN
      PERFORM public.notify_role(
        'athlete',
        'competition',
        'medium',
        'Résultats disponibles — ' || COALESCE(NEW.name, 'Compétition'),
        'La compétition est terminée. Les résultats officiels sont maintenant disponibles.',
        '/competition-outcomes',
        'Voir les résultats',
        'competitions',
        NEW.id,
        'athlete'
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_competition_notification error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.trg_competition_status_hub_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_old_status TEXT;
  v_new_status TEXT;
  v_comp_name  TEXT;
  v_priority   TEXT;
  v_title      TEXT;
  v_message    TEXT;
BEGIN
  v_old_status := COALESCE(OLD.status::TEXT, '');
  v_new_status := COALESCE(NEW.status::TEXT, '');
  v_comp_name  := COALESCE(NEW.name, 'Compétition');

  -- Only fire on status change
  IF v_old_status = v_new_status THEN
    RETURN NEW;
  END IF;

  -- Determine priority and message based on new status
  CASE v_new_status
    WHEN 'à venir', 'registration_open' THEN
      v_priority := 'high';
      v_title    := 'Inscriptions ouvertes — ' || v_comp_name;
      v_message  := 'Les inscriptions pour ' || v_comp_name || ' sont maintenant ouvertes. Inscrivez vos athlètes dès maintenant.';
    WHEN 'registration_closed' THEN
      v_priority := 'medium';
      v_title    := 'Inscriptions fermées — ' || v_comp_name;
      v_message  := 'Les inscriptions pour ' || v_comp_name || ' sont maintenant fermées.';
    WHEN 'en cours', 'in_progress' THEN
      v_priority := 'high';
      v_title    := 'Compétition en cours — ' || v_comp_name;
      v_message  := v_comp_name || ' est maintenant en cours. Suivez les résultats en temps réel.';
    WHEN 'terminée', 'completed' THEN
      v_priority := 'medium';
      v_title    := 'Compétition terminée — ' || v_comp_name;
      v_message  := v_comp_name || ' est terminée. Les résultats finaux sont disponibles.';
    WHEN 'annulée', 'cancelled' THEN
      v_priority := 'high';
      v_title    := 'Compétition annulée — ' || v_comp_name;
      v_message  := v_comp_name || ' a été annulée. Veuillez contacter la fédération pour plus d''informations.';
    WHEN 'results_published' THEN
      v_priority := 'medium';
      v_title    := 'Résultats publiés — ' || v_comp_name;
      v_message  := 'Les résultats officiels de ' || v_comp_name || ' ont été publiés.';
    ELSE
      v_priority := 'low';
      v_title    := 'Mise à jour — ' || v_comp_name;
      v_message  := 'Le statut de ' || v_comp_name || ' a changé : ' || v_old_status || ' → ' || v_new_status || '.';
  END CASE;

  -- Notify club managers
  BEGIN
    PERFORM public.notify_role(
      'club',
      'competition',
      v_priority,
      v_title,
      v_message,
      CASE WHEN v_new_status IN ('à venir', 'registration_open') THEN '/club-competition-registration' ELSE '/competition-results' END,
      CASE WHEN v_new_status IN ('à venir', 'registration_open') THEN 'Inscrire mon club' ELSE 'Voir la compétition' END,
      'competitions',
      NEW.id,
      'club'
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'trg_competition_status_hub_notify club error: %', SQLERRM;
  END;

  -- Notify coaches
  BEGIN
    PERFORM public.notify_role(
      'coach',
      'competition',
      v_priority,
      v_title,
      v_message,
      '/competition-results',
      'Voir la compétition',
      'competitions',
      NEW.id,
      'coach'
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'trg_competition_status_hub_notify coach error: %', SQLERRM;
  END;

  -- Insert system alert for critical status changes
  IF v_new_status IN ('annulée', 'cancelled', 'en cours', 'in_progress') THEN
    BEGIN
      INSERT INTO public.staff_competition_alerts (
        alert_type, severity, title, message, target_roles, competition_id
      ) VALUES (
        'competition_status',
        CASE WHEN v_new_status IN ('annulée', 'cancelled') THEN 'critical'::public.alert_severity ELSE 'info'::public.alert_severity END,
        v_title,
        v_message,
        ARRAY['club', 'coach', 'federation', 'ligue'],
        NEW.id
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'trg_competition_status_hub_notify alert insert error: %', SQLERRM;
    END;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_competition_status_hub_notify error: %', SQLERRM;
    RETURN NEW;
END;
$function$;

COMMIT;
