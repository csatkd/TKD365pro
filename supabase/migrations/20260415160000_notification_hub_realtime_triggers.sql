-- ─── Notification Hub — Real-Time Triggers ───────────────────────────────────
-- Extends the notifications system with:
--   • New notification types: payment, score
--   • DB triggers: bracket approvals, payment status, live scores, competition changes
--   • Sample notifications for immediate visibility

-- 1. Extend notification_type ENUM with new values (safe ALTER)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'payment'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'notification_type' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'payment';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'score'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'notification_type' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'score';
  END IF;
END $$;

-- 2. Helper: insert a notification for all users with a given role
CREATE OR REPLACE FUNCTION public.notify_role(
  p_role        TEXT,
  p_type        TEXT,
  p_priority    TEXT,
  p_title       TEXT,
  p_message     TEXT,
  p_action_url  TEXT DEFAULT NULL,
  p_action_label TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT NULL,
  p_source_id   UUID DEFAULT NULL,
  p_role_target TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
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
  WHERE up.role = p_role
    AND up.id IS NOT NULL;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'notify_role failed: %', SQLERRM;
END;
$func$;

-- 3. Helper: insert a notification for a specific user
CREATE OR REPLACE FUNCTION public.notify_user(
  p_user_id     UUID,
  p_type        TEXT,
  p_priority    TEXT,
  p_title       TEXT,
  p_message     TEXT,
  p_action_url  TEXT DEFAULT NULL,
  p_action_label TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT NULL,
  p_source_id   UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;
  INSERT INTO public.notifications
    (user_id, type, priority, title, message, action_url, action_label, source_type, source_id, is_read, is_dismissed)
  VALUES
    (p_user_id, p_type::public.notification_type, p_priority::public.notification_priority,
     p_title, p_message, p_action_url, p_action_label, p_source_type, p_source_id, false, false);
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'notify_user failed: %', SQLERRM;
END;
$func$;

-- ─── 4. Trigger: Bracket Approval Requests ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_bracket_approval_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status TEXT;
BEGIN
  v_status := COALESCE(NEW.status, 'pending');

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

  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF v_status = 'approved' THEN
      -- Notify the requester
      PERFORM public.notify_user(
        NEW.requested_by,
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
        NEW.requested_by,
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
$func$;

DROP TRIGGER IF EXISTS trg_bracket_approval_notification ON public.bracket_approval_requests;
CREATE TRIGGER trg_bracket_approval_notification
AFTER INSERT OR UPDATE ON public.bracket_approval_requests
FOR EACH ROW EXECUTE FUNCTION public.trg_bracket_approval_notification();

-- ─── 5. Trigger: Competition Entry Payments ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_payment_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status TEXT;
  v_old_status TEXT;
BEGIN
  v_status     := COALESCE(NEW.payment_status, 'pending');
  v_old_status := COALESCE(OLD.payment_status, '');

  IF TG_OP = 'INSERT' THEN
    -- Notify staff of new payment entry
    PERFORM public.notify_role(
      'federation',
      'payment',
      'medium',
      'Nouvelle inscription — paiement en attente',
      'Une nouvelle inscription compétition a été soumise et attend confirmation du paiement.',
      '/staff-payment-reconciliation',
      'Réconcilier',
      'competition_entry_payments',
      NEW.id,
      'federation'
    );

  ELSIF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status = 'paid' OR v_status = 'verified' THEN
      -- Notify the athlete/entry owner
      PERFORM public.notify_user(
        NEW.user_id,
        'payment',
        'high',
        'Paiement confirmé ✓',
        'Votre paiement d''inscription a été confirmé. Vous êtes officiellement inscrit(e).',
        '/competition-entry',
        'Voir mon inscription',
        'competition_entry_payments',
        NEW.id
      );
    ELSIF v_status = 'rejected' OR v_status = 'failed' THEN
      PERFORM public.notify_user(
        NEW.user_id,
        'payment',
        'high',
        'Paiement refusé',
        'Votre paiement d''inscription n''a pas pu être traité. Veuillez vérifier vos informations.',
        '/competition-entry',
        'Mettre à jour',
        'competition_entry_payments',
        NEW.id
      );
    ELSIF v_status = 'pending_verification' THEN
      PERFORM public.notify_role(
        'federation',
        'payment',
        'medium',
        'Paiement en attente de vérification',
        'Un paiement d''inscription nécessite une vérification manuelle.',
        '/staff-payment-reconciliation',
        'Vérifier',
        'competition_entry_payments',
        NEW.id,
        'federation'
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_payment_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_payment_notification ON public.competition_entry_payments;
CREATE TRIGGER trg_payment_notification
AFTER INSERT OR UPDATE ON public.competition_entry_payments
FOR EACH ROW EXECUTE FUNCTION public.trg_payment_notification();

-- ─── 6. Trigger: Live Match Scores ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_score_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_winner TEXT;
BEGIN
  -- Only fire when a winner is declared
  IF TG_OP = 'UPDATE' AND NEW.winner_side IS NOT NULL AND OLD.winner_side IS DISTINCT FROM NEW.winner_side THEN
    v_winner := COALESCE(NEW.winner_side, 'inconnu');

    -- Notify all coaches and athletes about the match result
    PERFORM public.notify_role(
      'coach',
      'score',
      'medium',
      'Résultat de match disponible',
      'Un match vient de se terminer. Consultez les scores en direct.',
      '/live-match-dashboard',
      'Voir les scores',
      'live_match_scores',
      NEW.id,
      'coach'
    );

    PERFORM public.notify_role(
      'athlete',
      'score',
      'medium',
      'Résultat de match disponible',
      'Un match vient de se terminer. Consultez les scores en direct.',
      '/live-match-dashboard',
      'Voir les scores',
      'live_match_scores',
      NEW.id,
      'athlete'
    );
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_score_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_score_notification ON public.live_match_scores;
CREATE TRIGGER trg_score_notification
AFTER UPDATE ON public.live_match_scores
FOR EACH ROW EXECUTE FUNCTION public.trg_score_notification();

-- ─── 7. Trigger: Competition Status Changes ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_competition_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status TEXT;
  v_old_status TEXT;
BEGIN
  v_status     := COALESCE(NEW.status, '');
  v_old_status := COALESCE(OLD.status, '');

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
    IF v_status = 'active' OR v_status = 'open' THEN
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
      PERFORM public.notify_role(
        'club',
        'competition',
        'high',
        'Inscriptions ouvertes — ' || COALESCE(NEW.name, 'Compétition'),
        'Les inscriptions pour la compétition sont maintenant ouvertes pour votre club.',
        '/club-competition-registration',
        'Inscrire mon club',
        'competitions',
        NEW.id,
        'club'
      );
    ELSIF v_status = 'cancelled' THEN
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
    ELSIF v_status = 'completed' OR v_status = 'finished' THEN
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
$func$;

DROP TRIGGER IF EXISTS trg_competition_notification ON public.competitions;
CREATE TRIGGER trg_competition_notification
AFTER INSERT OR UPDATE ON public.competitions
FOR EACH ROW EXECUTE FUNCTION public.trg_competition_notification();

-- ─── 8. Trigger: Grade Passage Approvals ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_grade_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_status TEXT;
  v_old_status TEXT;
BEGIN
  v_status     := COALESCE(NEW.status, '');
  v_old_status := COALESCE(OLD.status, '');

  IF TG_OP = 'UPDATE' AND v_old_status IS DISTINCT FROM v_status THEN
    IF v_status = 'approved' OR v_status = 'passed' THEN
      PERFORM public.notify_user(
        NEW.athlete_id,
        'grade',
        'high',
        'Passage de grade approuvé ✓',
        'Félicitations ! Votre passage de grade a été approuvé. Votre nouveau grade est enregistré.',
        '/passage-grades',
        'Voir mon grade',
        'grade_passages',
        NEW.id
      );
    ELSIF v_status = 'rejected' OR v_status = 'failed' THEN
      PERFORM public.notify_user(
        NEW.athlete_id,
        'grade',
        'medium',
        'Passage de grade non validé',
        'Votre passage de grade n''a pas été validé cette fois. Continuez votre entraînement !',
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
    RAISE NOTICE 'trg_grade_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_grade_notification ON public.grade_passages;
CREATE TRIGGER trg_grade_notification
AFTER UPDATE ON public.grade_passages
FOR EACH ROW EXECUTE FUNCTION public.trg_grade_notification();

-- ─── 9. Sample Notifications for Immediate Visibility ────────────────────────
DO $$
DECLARE
  v_user_id UUID;
  v_user2_id UUID;
BEGIN
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  SELECT id INTO v_user2_id FROM public.user_profiles WHERE id != v_user_id LIMIT 1;

  IF v_user_id IS NOT NULL THEN
    INSERT INTO public.notifications
      (user_id, type, priority, title, message, action_url, action_label, source_type, role_target, is_read, is_dismissed)
    VALUES
      (v_user_id, 'competition', 'high',
       'Inscriptions ouvertes — Championnat National 2026',
       'Les inscriptions pour le Championnat National 2026 sont maintenant ouvertes. Inscrivez-vous avant le 30 avril.',
       '/competition-entry', 'S''inscrire maintenant', 'competitions', 'athlete', false, false),

      (v_user_id, 'payment', 'high',
       'Paiement confirmé ✓',
       'Votre paiement d''inscription au Championnat Régional a été confirmé. Vous êtes officiellement inscrit(e).',
       '/competition-entry', 'Voir mon inscription', 'competition_entry_payments', NULL, false, false),

      (v_user_id, 'score', 'medium',
       'Résultat de match disponible',
       'Le match de la catégorie -68kg vient de se terminer. Consultez les scores en direct.',
       '/live-match-dashboard', 'Voir les scores', 'live_match_scores', 'athlete', false, false),

      (v_user_id, 'competition', 'high',
       'Tableau approuvé ✓',
       'Le tableau de la catégorie Kyorugi -80kg a été approuvé par la fédération et est maintenant actif.',
       '/bracket-approval-gate', 'Voir le tableau', 'bracket_approval_requests', NULL, false, false),

      (v_user_id, 'grade', 'high',
       'Passage de grade approuvé ✓',
       'Félicitations ! Votre passage au grade Ceinture Noire 1er Dan a été approuvé.',
       '/passage-grades', 'Voir mon grade', 'grade_passages', NULL, true, false),

      (v_user_id, 'event_update', 'medium',
       'Rappel — Pesée demain à 08h00',
       'N''oubliez pas votre pesée officielle demain matin à 08h00 au Gymnase Central.',
       '/weigh-in', 'Voir les détails', 'tkd_events', NULL, false, false),

      (v_user_id, 'competition', 'medium',
       'Résultats officiels disponibles — Coupe de France',
       'La Coupe de France est terminée. Les résultats officiels et le palmarès sont maintenant disponibles.',
       '/competition-outcomes', 'Voir les résultats', 'competitions', NULL, true, false),

      (v_user_id, 'payment', 'medium',
       'Paiement en attente de vérification',
       'Votre paiement par virement bancaire est en cours de vérification. Délai estimé : 2 jours ouvrés.',
       '/competition-entry', 'Voir le statut', 'competition_entry_payments', NULL, false, false)
    ON CONFLICT DO NOTHING;

    IF v_user2_id IS NOT NULL THEN
      INSERT INTO public.notifications
        (user_id, type, priority, title, message, action_url, action_label, source_type, role_target, is_read, is_dismissed)
      VALUES
        (v_user2_id, 'competition', 'high',
         'Nouveau tableau en attente d''approbation',
         'Un tableau de compétition pour la catégorie Poomsae Individuel a été soumis et nécessite votre validation.',
         '/bracket-approval-gate', 'Valider le tableau', 'bracket_approval_requests', 'federation', false, false),

        (v_user2_id, 'payment', 'medium',
         'Nouvelle inscription — paiement en attente',
         '3 nouvelles inscriptions compétition ont été soumises et attendent confirmation du paiement.',
         '/staff-payment-reconciliation', 'Réconcilier', 'competition_entry_payments', 'federation', false, false),

        (v_user2_id, 'score', 'medium',
         'Scores mis à jour — Tatami 3',
         'Les scores du Tatami 3 ont été mis à jour. Vérifiez les résultats en direct.',
         '/operations-dashboard', 'Voir le tableau de bord', 'live_match_scores', 'federation', false, false)
      ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    RAISE NOTICE 'No user_profiles found — sample notifications skipped.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample notifications failed: %', SQLERRM;
END $$;
