-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: workflow_notifications_email_tracking
-- Adds email tracking columns to competition_workflow_notifications
-- so we can record how many emails were sent per step notification
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Add emails_sent column if missing ────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_workflow_notifications'
      AND column_name  = 'emails_sent'
  ) THEN
    ALTER TABLE public.competition_workflow_notifications
      ADD COLUMN emails_sent INT NOT NULL DEFAULT 0;
  END IF;
END $$;

-- ── Add triggered_at column if missing (alias for sent_at used by API) ────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_workflow_notifications'
      AND column_name  = 'triggered_at'
  ) THEN
    ALTER TABLE public.competition_workflow_notifications
      ADD COLUMN triggered_at TIMESTAMPTZ DEFAULT now();
  END IF;
END $$;

-- ── Add triggered_by column if missing ───────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_workflow_notifications'
      AND column_name  = 'triggered_by'
  ) THEN
    ALTER TABLE public.competition_workflow_notifications
      ADD COLUMN triggered_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ── Add athlete_email column to event_registrations if missing ────────────────
-- Allows direct email lookup without joining profiles
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'event_registrations'
      AND column_name  = 'athlete_email'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD COLUMN athlete_email TEXT;
  END IF;
END $$;

-- ── Index for fast step notification lookups ──────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_workflow_notif_step_sent
  ON public.competition_workflow_notifications (competition_id, step, triggered_at DESC);
