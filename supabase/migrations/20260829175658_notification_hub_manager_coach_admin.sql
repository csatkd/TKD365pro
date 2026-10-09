-- ─── Notification Hub — Manager / Coach / Admin Real-Time Enhancements ──────
-- Adds:
--   1. staff_competition_alerts table (if not exists) for system events
--   2. Triggers for competition status changes → notifications for club/coach/admin
--   3. Triggers for score changes → notifications
--   4. Realtime publication for new tables

-- ─── 1. Ensure staff_competition_alerts table exists ─────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts'
  ) THEN
    CREATE TABLE public.staff_competition_alerts (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      alert_type    TEXT NOT NULL DEFAULT 'system',
      severity      TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('critical', 'warning', 'info')),
      title         TEXT NOT NULL,
      message       TEXT NOT NULL DEFAULT '',
      target_roles  TEXT[] NOT NULL DEFAULT '{}',
      competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
      is_resolved   BOOLEAN NOT NULL DEFAULT FALSE,
      resolved_at   TIMESTAMPTZ,
      resolved_by   UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
      created_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- RLS
    ALTER TABLE public.staff_competition_alerts ENABLE ROW LEVEL SECURITY;

    -- Staff (federation, ligue, club, coach) can read alerts
    CREATE POLICY "staff_competition_alerts_read" ON public.staff_competition_alerts
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid()
            AND role IN ('federation', 'ligue', 'club', 'coach')
            AND is_active = TRUE
        )
      );

    -- Federation can insert/update
    CREATE POLICY "staff_competition_alerts_write" ON public.staff_competition_alerts
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid()
            AND role IN ('federation', 'ligue')
            AND is_active = TRUE
        )
      );

    -- Club managers and coaches can resolve alerts
    CREATE POLICY "staff_competition_alerts_resolve" ON public.staff_competition_alerts
      FOR UPDATE USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles
          WHERE id = auth.uid()
            AND role IN ('federation', 'ligue', 'club', 'coach')
            AND is_active = TRUE
        )
      );

    RAISE NOTICE 'Created staff_competition_alerts table';
  ELSE
    RAISE NOTICE 'staff_competition_alerts already exists — skipping';
  END IF;
END $$;

-- ─── 2. Add is_resolved column if missing ────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts' AND column_name = 'alert_type'
    ) THEN
      ALTER TABLE public.staff_competition_alerts ADD COLUMN alert_type TEXT NOT NULL DEFAULT 'system';
      RAISE NOTICE 'Added alert_type column to staff_competition_alerts';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts' AND column_name = 'is_resolved'
    ) THEN
      ALTER TABLE public.staff_competition_alerts ADD COLUMN is_resolved BOOLEAN NOT NULL DEFAULT FALSE;
      RAISE NOTICE 'Added is_resolved column to staff_competition_alerts';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts' AND column_name = 'resolved_at'
    ) THEN
      ALTER TABLE public.staff_competition_alerts ADD COLUMN resolved_at TIMESTAMPTZ;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts' AND column_name = 'resolved_by'
    ) THEN
      ALTER TABLE public.staff_competition_alerts ADD COLUMN resolved_by UUID;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts' AND column_name = 'severity'
    ) THEN
      ALTER TABLE public.staff_competition_alerts ADD COLUMN severity TEXT NOT NULL DEFAULT 'info';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts' AND column_name = 'target_roles'
    ) THEN
      ALTER TABLE public.staff_competition_alerts ADD COLUMN target_roles TEXT[] NOT NULL DEFAULT '{}';
    END IF;
  END IF;
END $$;

-- ─── 3. Trigger: competition status change → notify club managers & coaches ───
CREATE OR REPLACE FUNCTION public.trg_competition_status_hub_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_old_status TEXT;
  v_new_status TEXT;
  v_comp_name  TEXT;
  v_priority   TEXT;
  v_title      TEXT;
  v_message    TEXT;
BEGIN
  v_old_status := COALESCE(OLD.status, '');
  v_new_status := COALESCE(NEW.status, '');
  v_comp_name  := COALESCE(NEW.name, 'Compétition');

  -- Only fire on status change
  IF v_old_status = v_new_status THEN
    RETURN NEW;
  END IF;

  -- Determine priority and message based on new status
  CASE v_new_status
    WHEN 'registration_open' THEN
      v_priority := 'high';
      v_title    := 'Inscriptions ouvertes — ' || v_comp_name;
      v_message  := 'Les inscriptions pour ' || v_comp_name || ' sont maintenant ouvertes. Inscrivez vos athlètes dès maintenant.';
    WHEN 'registration_closed' THEN
      v_priority := 'medium';
      v_title    := 'Inscriptions fermées — ' || v_comp_name;
      v_message  := 'Les inscriptions pour ' || v_comp_name || ' sont maintenant fermées.';
    WHEN 'in_progress' THEN
      v_priority := 'high';
      v_title    := 'Compétition en cours — ' || v_comp_name;
      v_message  := v_comp_name || ' est maintenant en cours. Suivez les résultats en temps réel.';
    WHEN 'completed' THEN
      v_priority := 'medium';
      v_title    := 'Compétition terminée — ' || v_comp_name;
      v_message  := v_comp_name || ' est terminée. Les résultats finaux sont disponibles.';
    WHEN 'cancelled' THEN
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
      'competition_update',
      v_priority,
      v_title,
      v_message,
      '/competition-results',
      'Voir la compétition',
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
      'competition_update',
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
  IF v_new_status IN ('cancelled', 'in_progress') THEN
    BEGIN
      INSERT INTO public.staff_competition_alerts (
        alert_type, severity, title, message, target_roles, competition_id
      ) VALUES (
        'competition_status',
        CASE WHEN v_new_status = 'cancelled' THEN 'critical' ELSE 'info' END,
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
$func$;

-- Attach trigger
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competitions'
  ) THEN
    DROP TRIGGER IF EXISTS trg_competition_status_hub_notify ON public.competitions;
    CREATE TRIGGER trg_competition_status_hub_notify
    AFTER UPDATE OF status ON public.competitions
    FOR EACH ROW EXECUTE FUNCTION public.trg_competition_status_hub_notify();
    RAISE NOTICE 'Created trigger trg_competition_status_hub_notify on competitions';
  END IF;
END $$;

-- ─── 4. Trigger: kyorugi score change → notify coaches ───────────────────────
CREATE OR REPLACE FUNCTION public.trg_kyorugi_score_hub_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_comp_name TEXT;
  v_athlete   TEXT;
BEGIN
  -- Get competition name
  BEGIN
    SELECT COALESCE(c.name, 'Compétition') INTO v_comp_name
    FROM public.competitions c
    WHERE c.id = NEW.competition_id
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_comp_name := 'Compétition';
  END;

  -- Get athlete name
  BEGIN
    SELECT COALESCE(up.full_name, 'Athlète') INTO v_athlete
    FROM public.user_profiles up
    WHERE up.id = NEW.athlete_id
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_athlete := 'Athlète';
  END;

  -- Notify coaches of score update
  BEGIN
    PERFORM public.notify_role(
      'coach',
      'score_change',
      'medium',
      'Score mis à jour — ' || v_athlete,
      v_athlete || ' a reçu un nouveau score lors de ' || v_comp_name || '. Score total : ' || COALESCE(NEW.total_score::TEXT, '—'),
      '/live-competition-results',
      'Voir les scores',
      'kyorugi_judge_scores',
      NEW.id,
      'coach'
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'trg_kyorugi_score_hub_notify error: %', SQLERRM;
  END;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_kyorugi_score_hub_notify outer error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

-- Attach trigger
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'kyorugi_judge_scores'
  ) THEN
    DROP TRIGGER IF EXISTS trg_kyorugi_score_hub_notify ON public.kyorugi_judge_scores;
    CREATE TRIGGER trg_kyorugi_score_hub_notify
    AFTER INSERT OR UPDATE ON public.kyorugi_judge_scores
    FOR EACH ROW EXECUTE FUNCTION public.trg_kyorugi_score_hub_notify();
    RAISE NOTICE 'Created trigger trg_kyorugi_score_hub_notify on kyorugi_judge_scores';
  END IF;
END $$;

-- ─── 5. Trigger: bracket approval → notify club managers ─────────────────────
CREATE OR REPLACE FUNCTION public.trg_bracket_approval_hub_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_comp_name TEXT;
  v_status    TEXT;
BEGIN
  v_status := COALESCE(NEW.status, '');

  -- Only on status change
  IF TG_OP = 'UPDATE' AND COALESCE(OLD.status, '') = v_status THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT COALESCE(c.name, 'Compétition') INTO v_comp_name
    FROM public.competitions c
    WHERE c.id = NEW.competition_id
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_comp_name := 'Compétition';
  END;

  IF v_status IN ('approved', 'rejected') THEN
    BEGIN
      PERFORM public.notify_role(
        'club',
        'bracket_update',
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
$func$;

-- Attach trigger
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'bracket_approval_requests'
  ) THEN
    DROP TRIGGER IF EXISTS trg_bracket_approval_hub_notify ON public.bracket_approval_requests;
    CREATE TRIGGER trg_bracket_approval_hub_notify
    AFTER INSERT OR UPDATE ON public.bracket_approval_requests
    FOR EACH ROW EXECUTE FUNCTION public.trg_bracket_approval_hub_notify();
    RAISE NOTICE 'Created trigger trg_bracket_approval_hub_notify on bracket_approval_requests';
  END IF;
END $$;

-- ─── 6. Enable Realtime for new tables ───────────────────────────────────────
DO $$
BEGIN
  -- staff_competition_alerts
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'staff_competition_alerts'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_competition_alerts;
      RAISE NOTICE 'Added staff_competition_alerts to realtime';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add staff_competition_alerts to realtime: %', SQLERRM;
    END;
  END IF;

  -- kyorugi_judge_scores
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'kyorugi_judge_scores'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.kyorugi_judge_scores;
      RAISE NOTICE 'Added kyorugi_judge_scores to realtime';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add kyorugi_judge_scores to realtime: %', SQLERRM;
    END;
  END IF;

  -- competition_workflow_notifications
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_workflow_notifications'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_workflow_notifications;
      RAISE NOTICE 'Added competition_workflow_notifications to realtime';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add competition_workflow_notifications to realtime: %', SQLERRM;
    END;
  END IF;

  -- audit_logs
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'audit_logs'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;
      RAISE NOTICE 'Added audit_logs to realtime';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add audit_logs to realtime: %', SQLERRM;
    END;
  END IF;
END $$;

-- ─── 7. Insert sample system alerts for testing ───────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'staff_competition_alerts' AND column_name = 'alert_type'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.staff_competition_alerts LIMIT 1
  ) THEN
    INSERT INTO public.staff_competition_alerts (alert_type, severity, title, message, target_roles, is_resolved)
    VALUES
      ('system', 'info', 'Hub de notifications activé', 'Le hub de notifications temps réel pour gestionnaires de clubs, coachs et admins est maintenant opérationnel.', ARRAY['club', 'coach', 'federation', 'ligue'], FALSE),
      ('system', 'info', 'Abonnements temps réel configurés', 'Les canaux temps réel pour compétitions, scores et événements système sont actifs.', ARRAY['federation', 'ligue'], FALSE);
    RAISE NOTICE 'Inserted sample system alerts';
  ELSE
    RAISE NOTICE 'Skipping sample alerts insert — table missing alert_type column or already has data';
  END IF;
END $$;
