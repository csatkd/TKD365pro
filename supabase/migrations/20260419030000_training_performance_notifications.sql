-- ─── Training Assignments & Performance Alerts — Notification Hub Extension ──
-- Adds training_assignment and performance_alert notification types with:
--   • DB triggers for training session assignments (coach → athlete)
--   • DB triggers for performance threshold alerts
--   • Sample notifications for immediate visibility

-- 1. Extend notification_type ENUM safely
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'training_assignment'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'notification_type' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'training_assignment';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'performance_alert'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'notification_type' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'performance_alert';
  END IF;
END $$;

-- 2. Training Sessions Table (if not exists)
CREATE TABLE IF NOT EXISTS public.training_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_id      UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  session_date    TIMESTAMPTZ,
  duration_mins   INTEGER DEFAULT 60,
  location        TEXT,
  session_type    TEXT DEFAULT 'general',
  status          TEXT DEFAULT 'assigned',
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure all required columns exist (guards against partial previous runs)
ALTER TABLE public.training_sessions
  ADD COLUMN IF NOT EXISTS coach_id    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS athlete_id  UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS title       TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS session_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS duration_mins INTEGER DEFAULT 60,
  ADD COLUMN IF NOT EXISTS location    TEXT,
  ADD COLUMN IF NOT EXISTS session_type TEXT DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS status      TEXT DEFAULT 'assigned',
  ADD COLUMN IF NOT EXISTS notes       TEXT,
  ADD COLUMN IF NOT EXISTS created_at  TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_training_sessions_athlete_id ON public.training_sessions(athlete_id);
CREATE INDEX IF NOT EXISTS idx_training_sessions_coach_id ON public.training_sessions(coach_id);
CREATE INDEX IF NOT EXISTS idx_training_sessions_session_date ON public.training_sessions(session_date DESC);

ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_view_own_training_sessions" ON public.training_sessions;
CREATE POLICY "users_view_own_training_sessions"
ON public.training_sessions
FOR SELECT
TO authenticated
USING (athlete_id = auth.uid() OR coach_id = auth.uid());

DROP POLICY IF EXISTS "coaches_manage_training_sessions" ON public.training_sessions;
CREATE POLICY "coaches_manage_training_sessions"
ON public.training_sessions
FOR ALL
TO authenticated
USING (coach_id = auth.uid())
WITH CHECK (coach_id = auth.uid());

-- 3. Performance Metrics Alerts Table (if not exists)
CREATE TABLE IF NOT EXISTS public.performance_alerts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id      UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  coach_id        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  alert_type      TEXT NOT NULL DEFAULT 'threshold',
  metric_name     TEXT NOT NULL,
  metric_value    NUMERIC,
  threshold_value NUMERIC,
  severity        TEXT DEFAULT 'medium',
  message         TEXT NOT NULL,
  is_acknowledged BOOLEAN DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure all required columns exist (guards against partial previous runs)
ALTER TABLE public.performance_alerts
  ADD COLUMN IF NOT EXISTS athlete_id      UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS coach_id        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS alert_type      TEXT DEFAULT 'threshold',
  ADD COLUMN IF NOT EXISTS metric_name     TEXT,
  ADD COLUMN IF NOT EXISTS metric_value    NUMERIC,
  ADD COLUMN IF NOT EXISTS threshold_value NUMERIC,
  ADD COLUMN IF NOT EXISTS severity        TEXT DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS message         TEXT,
  ADD COLUMN IF NOT EXISTS is_acknowledged BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at      TIMESTAMPTZ DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_performance_alerts_athlete_id ON public.performance_alerts(athlete_id);
CREATE INDEX IF NOT EXISTS idx_performance_alerts_coach_id ON public.performance_alerts(coach_id);
CREATE INDEX IF NOT EXISTS idx_performance_alerts_created_at ON public.performance_alerts(created_at DESC);

ALTER TABLE public.performance_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_view_own_performance_alerts" ON public.performance_alerts;
CREATE POLICY "users_view_own_performance_alerts"
ON public.performance_alerts
FOR SELECT
TO authenticated
USING (athlete_id = auth.uid() OR coach_id = auth.uid());

DROP POLICY IF EXISTS "coaches_manage_performance_alerts" ON public.performance_alerts;
CREATE POLICY "coaches_manage_performance_alerts"
ON public.performance_alerts
FOR ALL
TO authenticated
USING (coach_id = auth.uid())
WITH CHECK (coach_id = auth.uid());

-- 4. updated_at trigger for training_sessions
CREATE OR REPLACE FUNCTION public.set_training_sessions_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $func$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS set_training_sessions_updated_at ON public.training_sessions;
CREATE TRIGGER set_training_sessions_updated_at
BEFORE UPDATE ON public.training_sessions
FOR EACH ROW EXECUTE FUNCTION public.set_training_sessions_updated_at();

-- 5. Trigger: Training Session Assignment → notify athlete
CREATE OR REPLACE FUNCTION public.trg_training_assignment_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_coach_name TEXT;
  v_session_date TEXT;
BEGIN
  -- Resolve coach name
  SELECT COALESCE(full_name, 'Votre coach')
    INTO v_coach_name
    FROM public.user_profiles
   WHERE id = NEW.coach_id
   LIMIT 1;

  v_session_date := COALESCE(
    to_char(NEW.session_date AT TIME ZONE 'UTC', 'DD/MM/YYYY à HH24h'),
    'date à confirmer'
  );

  IF TG_OP = 'INSERT' AND NEW.athlete_id IS NOT NULL THEN
    -- Notify the assigned athlete
    PERFORM public.notify_user(
      NEW.athlete_id,
      'training_assignment',
      'high',
      'Nouvelle séance assignée — ' || COALESCE(NEW.title, 'Entraînement'),
      v_coach_name || ' vous a assigné une séance d''entraînement le ' || v_session_date || '. ' || COALESCE(NEW.description, ''),
      '/athlete-dashboard',
      'Voir ma séance',
      'training_sessions',
      NEW.id
    );

  ELSIF TG_OP = 'UPDATE' THEN
    -- Notify on status change
    IF OLD.status IS DISTINCT FROM NEW.status AND NEW.athlete_id IS NOT NULL THEN
      IF NEW.status = 'cancelled' THEN
        PERFORM public.notify_user(
          NEW.athlete_id,
          'training_assignment',
          'medium',
          'Séance annulée — ' || COALESCE(NEW.title, 'Entraînement'),
          'La séance d''entraînement du ' || v_session_date || ' a été annulée par ' || v_coach_name || '.',
          '/athlete-dashboard',
          'Voir mon planning',
          'training_sessions',
          NEW.id
        );
      ELSIF NEW.status = 'rescheduled' THEN
        PERFORM public.notify_user(
          NEW.athlete_id,
          'training_assignment',
          'medium',
          'Séance reprogrammée — ' || COALESCE(NEW.title, 'Entraînement'),
          'Votre séance d''entraînement a été reprogrammée au ' || v_session_date || '.',
          '/athlete-dashboard',
          'Voir mon planning',
          'training_sessions',
          NEW.id
        );
      END IF;
    END IF;

    -- Notify on date change
    IF OLD.session_date IS DISTINCT FROM NEW.session_date AND NEW.athlete_id IS NOT NULL THEN
      PERFORM public.notify_user(
        NEW.athlete_id,
        'training_assignment',
        'medium',
        'Horaire modifié — ' || COALESCE(NEW.title, 'Entraînement'),
        'L''horaire de votre séance a été modifié. Nouvelle date : ' || v_session_date || '.',
        '/athlete-dashboard',
        'Voir mon planning',
        'training_sessions',
        NEW.id
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_training_assignment_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_training_assignment_notification ON public.training_sessions;
CREATE TRIGGER trg_training_assignment_notification
AFTER INSERT OR UPDATE ON public.training_sessions
FOR EACH ROW EXECUTE FUNCTION public.trg_training_assignment_notification();

-- 6. Trigger: Performance Alert → notify athlete + coach
CREATE OR REPLACE FUNCTION public.trg_performance_alert_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_priority TEXT;
BEGIN
  v_priority := CASE
    WHEN NEW.severity = 'high'   THEN 'high'
    WHEN NEW.severity = 'low'    THEN 'low'
    ELSE 'medium'
  END;

  -- Notify the athlete
  IF NEW.athlete_id IS NOT NULL THEN
    PERFORM public.notify_user(
      NEW.athlete_id,
      'performance_alert',
      v_priority,
      'Alerte performance — ' || COALESCE(NEW.metric_name, 'Métrique'),
      COALESCE(NEW.message, 'Une alerte de performance a été générée pour votre profil.'),
      '/athlete-my-profile',
      'Voir mes performances',
      'performance_alerts',
      NEW.id
    );
  END IF;

  -- Notify the coach if assigned
  IF NEW.coach_id IS NOT NULL AND NEW.coach_id IS DISTINCT FROM NEW.athlete_id THEN
    PERFORM public.notify_user(
      NEW.coach_id,
      'performance_alert',
      v_priority,
      'Alerte athlète — ' || COALESCE(NEW.metric_name, 'Métrique'),
      'Une alerte de performance a été déclenchée pour l''un de vos athlètes. ' || COALESCE(NEW.message, ''),
      '/coach-screen',
      'Voir les détails',
      'performance_alerts',
      NEW.id
    );
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_performance_alert_notification error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_performance_alert_notification ON public.performance_alerts;
CREATE TRIGGER trg_performance_alert_notification
AFTER INSERT ON public.performance_alerts
FOR EACH ROW EXECUTE FUNCTION public.trg_performance_alert_notification();

-- 7. Trigger: athlete_performance_metrics — auto-generate alert on low win rate
CREATE OR REPLACE FUNCTION public.trg_athlete_metrics_performance_alert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_win_rate    NUMERIC;
  v_coach_id    UUID;
  v_athlete_name TEXT;
  v_user_id     UUID;
BEGIN
  -- Only fire on UPDATE when wins/losses change
  IF TG_OP = 'UPDATE' THEN
    -- Use total_matches (actual column name in athlete_performance_metrics)
    IF COALESCE(NEW.total_matches, 0) > 0 THEN
      v_win_rate := (COALESCE(NEW.wins, 0)::NUMERIC / NEW.total_matches::NUMERIC) * 100;

      -- Alert if win rate drops below 30% and athlete has at least 5 matches
      IF v_win_rate < 30 AND NEW.total_matches >= 5 AND
         (OLD.wins IS DISTINCT FROM NEW.wins OR OLD.total_matches IS DISTINCT FROM NEW.total_matches) THEN

        -- athlete_performance_metrics.athlete_id references public.athletes(id)
        -- Try to find a user_profiles entry linked to this athlete via created_by
        SELECT up.id, COALESCE(up.full_name, 'Athlète')
          INTO v_user_id, v_athlete_name
          FROM public.user_profiles up
         WHERE up.role = 'athlete'
           AND up.id IN (
             SELECT created_by FROM public.athletes WHERE id = NEW.athlete_id AND created_by IS NOT NULL
           )
         LIMIT 1;

        -- If no user_profiles link found, skip alert insertion
        IF v_user_id IS NULL THEN
          RAISE NOTICE 'trg_athlete_metrics_performance_alert: no user_profiles link for athlete %, skipping alert', NEW.athlete_id;
          RETURN NEW;
        END IF;

        -- Get coach for this athlete from user_profiles (coach role)
        SELECT up.id INTO v_coach_id
          FROM public.user_profiles up
         WHERE up.role = 'coach'
         LIMIT 1;

        INSERT INTO public.performance_alerts
          (athlete_id, coach_id, alert_type, metric_name, metric_value, threshold_value, severity, message)
        VALUES
          (v_user_id, v_coach_id, 'threshold', 'Taux de victoire',
           ROUND(v_win_rate, 1), 30,
           CASE WHEN v_win_rate < 15 THEN 'high' ELSE 'medium' END,
           'Le taux de victoire de ' || v_athlete_name || ' est de ' || ROUND(v_win_rate, 1) || '% (' || NEW.wins || 'V/' || (NEW.total_matches - NEW.wins) || 'D). Un suivi personnalise est recommande.')
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'trg_athlete_metrics_performance_alert error: %', SQLERRM;
    RETURN NEW;
END;
$func$;

-- Only create trigger if athlete_performance_metrics table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'athlete_performance_metrics'
  ) THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_athlete_metrics_performance_alert ON public.athlete_performance_metrics';
    EXECUTE 'CREATE TRIGGER trg_athlete_metrics_performance_alert
             AFTER UPDATE ON public.athlete_performance_metrics
             FOR EACH ROW EXECUTE FUNCTION public.trg_athlete_metrics_performance_alert()';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Could not create athlete_performance_metrics trigger: %', SQLERRM;
END $$;

-- 8. Sample notifications for training_assignment and performance_alert types
DO $$
DECLARE
  v_user_id   UUID;
  v_user2_id  UUID;
  v_coach_id  UUID;
  v_session_id UUID := gen_random_uuid();
  v_alert_id   UUID := gen_random_uuid();
BEGIN
  SELECT id INTO v_user_id   FROM public.user_profiles WHERE role = 'athlete' LIMIT 1;
  SELECT id INTO v_coach_id  FROM public.user_profiles WHERE role = 'coach'   LIMIT 1;
  SELECT id INTO v_user2_id  FROM public.user_profiles WHERE id != COALESCE(v_user_id, gen_random_uuid()) LIMIT 1;

  -- Fallback: any user
  IF v_user_id IS NULL THEN
    SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  END IF;
  IF v_coach_id IS NULL THEN
    SELECT id INTO v_coach_id FROM public.user_profiles WHERE id != COALESCE(v_user_id, gen_random_uuid()) LIMIT 1;
  END IF;

  -- Sample training session
  IF v_user_id IS NOT NULL THEN
    INSERT INTO public.training_sessions
      (id, coach_id, athlete_id, title, description, session_date, duration_mins, location, session_type, status)
    VALUES
      (v_session_id, v_coach_id, v_user_id,
       'Séance Kyorugi — Techniques de contre',
       'Travail sur les techniques de contre-attaque et la gestion de la distance.',
       now() + INTERVAL '2 days', 90, 'Dojang Principal', 'kyorugi', 'assigned')
    ON CONFLICT (id) DO NOTHING;

    -- Sample performance alert
    INSERT INTO public.performance_alerts
      (id, athlete_id, coach_id, alert_type, metric_name, metric_value, threshold_value, severity, message)
    VALUES
      (v_alert_id, v_user_id, v_coach_id, 'threshold', 'Taux de victoire',
       24.5, 30, 'medium',
       'Le taux de victoire est en dessous du seuil recommande (24.5%). Un plan de progression personnalise est suggere.')
    ON CONFLICT (id) DO NOTHING;

    -- Direct notification inserts for immediate visibility
    INSERT INTO public.notifications
      (user_id, type, priority, title, message, action_url, action_label, source_type, role_target, is_read, is_dismissed)
    VALUES
      (v_user_id, 'training_assignment', 'high',
       'Nouvelle séance assignée — Kyorugi Contre-attaques',
       'Votre coach vous a assigné une séance d''entraînement dans 2 jours. Durée : 90 min au Dojang Principal.',
       '/athlete-dashboard', 'Voir ma séance', 'training_sessions', 'athlete', false, false),

      (v_user_id, 'performance_alert', 'medium',
       'Alerte performance — Taux de victoire',
       'Votre taux de victoire (24.5%) est en dessous du seuil recommandé (30%). Consultez votre coach pour un plan de progression.',
       '/athlete-my-profile', 'Voir mes performances', 'performance_alerts', 'athlete', false, false),

      (v_user_id, 'training_assignment', 'medium',
       'Séance reprogrammée — Poomsae Taegeuk',
       'Votre séance de Poomsae a été reprogrammée au vendredi 25 avril à 17h00.',
       '/athlete-dashboard', 'Voir mon planning', 'training_sessions', 'athlete', false, false)
    ON CONFLICT DO NOTHING;

    -- Notifications for coach
    IF v_coach_id IS NOT NULL THEN
      INSERT INTO public.notifications
        (user_id, type, priority, title, message, action_url, action_label, source_type, role_target, is_read, is_dismissed)
      VALUES
        (v_coach_id, 'performance_alert', 'medium',
         'Alerte athlète — Taux de victoire faible',
         'Un de vos athlètes affiche un taux de victoire de 24.5%, en dessous du seuil de 30%. Un suivi est recommandé.',
         '/coach-screen', 'Voir les détails', 'performance_alerts', 'coach', false, false),

        (v_coach_id, 'training_assignment', 'low',
         'Séance confirmée — Kyorugi Contre-attaques',
         'La séance d''entraînement assignée à votre athlète a été confirmée pour dans 2 jours.',
         '/coach-team-dashboard', 'Voir le planning', 'training_sessions', 'coach', false, false)
      ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    RAISE NOTICE 'No user_profiles found — sample training/performance notifications skipped.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample training/performance notifications failed: %', SQLERRM;
END $$;
