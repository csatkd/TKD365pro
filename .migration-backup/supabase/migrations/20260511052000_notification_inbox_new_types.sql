-- ─── Notification Inbox — New Types ─────────────────────────────────────────
-- Extends notification_type ENUM with:
--   • registration  — athlete/club/member registration alerts
--   • insurance     — insurance expiry/renewal reminders
--   • license       — license expiry/renewal reminders
--   • system        — system-wide announcements and alerts
-- Also ensures is_archived column exists on notifications table

-- 1. Add is_archived column if missing
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_notifications_is_archived
  ON public.notifications(is_archived);

-- 2. Extend notification_type ENUM — registration
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'registration'
      AND enumtypid = (
        SELECT oid FROM pg_type
        WHERE typname = 'notification_type'
          AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      )
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'registration';
  END IF;
END $$;

-- 3. Extend notification_type ENUM — insurance
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'insurance'
      AND enumtypid = (
        SELECT oid FROM pg_type
        WHERE typname = 'notification_type'
          AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      )
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'insurance';
  END IF;
END $$;

-- 4. Extend notification_type ENUM — license
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'license'
      AND enumtypid = (
        SELECT oid FROM pg_type
        WHERE typname = 'notification_type'
          AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      )
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'license';
  END IF;
END $$;

-- 5. Extend notification_type ENUM — system
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'system'
      AND enumtypid = (
        SELECT oid FROM pg_type
        WHERE typname = 'notification_type'
          AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      )
  ) THEN
    ALTER TYPE public.notification_type ADD VALUE 'system';
  END IF;
END $$;

-- 6. Update archive action: also set is_archived when is_dismissed is set
CREATE OR REPLACE FUNCTION public.sync_notification_archive()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_dismissed = true AND OLD.is_dismissed = false THEN
    NEW.is_archived := true;
  END IF;
  IF NEW.is_archived = false AND OLD.is_archived = true THEN
    NEW.is_dismissed := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_notification_archive ON public.notifications;
CREATE TRIGGER sync_notification_archive
BEFORE UPDATE ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.sync_notification_archive();

-- 7. Helper function: insert a notification for a specific user
CREATE OR REPLACE FUNCTION public.notify_user(
  p_user_id    UUID,
  p_type       TEXT,
  p_priority   TEXT,
  p_title      TEXT,
  p_message    TEXT,
  p_action_url TEXT DEFAULT NULL,
  p_action_label TEXT DEFAULT NULL,
  p_meta       TEXT DEFAULT NULL,
  p_role_target TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT NULL,
  p_source_id  UUID DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.notifications
    (user_id, type, priority, title, message, action_url, action_label,
     meta, role_target, source_type, source_id, is_read, is_dismissed, is_archived)
  VALUES
    (p_user_id, p_type::public.notification_type, p_priority::public.notification_priority,
     p_title, p_message, p_action_url, p_action_label,
     p_meta, p_role_target, p_source_type, p_source_id, false, false, false);
EXCEPTION
  WHEN OTHERS THEN NULL;
END;
$$;

-- 8. Trigger: notify on new athlete_licenses expiry approaching (if table exists)
-- This is a safe no-op if the table doesn't exist
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'athlete_licenses'
  ) THEN
    -- Placeholder: actual license expiry notifications are sent via scheduled jobs
    NULL;
  END IF;
END $$;
