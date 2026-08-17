-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: competition_auto_publish_notifications
-- Adds competition_results_publications table and extends workflow tables
-- for automated publication and step notifications
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. competition_results_publications ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.competition_results_publications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  published_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  total_athletes    INT NOT NULL DEFAULT 0,
  categories_count  INT NOT NULL DEFAULT 0,
  pub_status        TEXT NOT NULL DEFAULT 'published' CHECK (pub_status IN ('draft', 'published', 'archived')),
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (competition_id)
);

-- ── 1b. Ensure pub_status column exists (handles tables created before rename) ─
DO $$
BEGIN
  -- If old 'status' column exists, rename it to 'pub_status'
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_results_publications'
      AND column_name  = 'status'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_results_publications'
      AND column_name  = 'pub_status'
  ) THEN
    ALTER TABLE public.competition_results_publications
      RENAME COLUMN status TO pub_status;
  END IF;

  -- If neither column exists, add pub_status
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_results_publications'
      AND column_name  = 'pub_status'
  ) THEN
    ALTER TABLE public.competition_results_publications
      ADD COLUMN pub_status TEXT NOT NULL DEFAULT 'published'
        CHECK (pub_status IN ('draft', 'published', 'archived'));
  END IF;
END $$;

-- ── 2. Extend competition_workflow_notifications (from previous migration) ────
-- Add notification_type column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_workflow_notifications'
      AND column_name  = 'notification_type'
  ) THEN
    ALTER TABLE public.competition_workflow_notifications
      ADD COLUMN notification_type TEXT DEFAULT 'step_transition';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_workflow_notifications'
      AND column_name  = 'recipients_count'
  ) THEN
    ALTER TABLE public.competition_workflow_notifications
      ADD COLUMN recipients_count INT DEFAULT 0;
  END IF;
END $$;

-- ── 3. Extend competition_workflow_states with per-step timestamps ─────────────
DO $$
DECLARE
  col TEXT;
  cols TEXT[] := ARRAY[
    'enrollment_completed_at', 'enrollment_completed_by',
    'validation_completed_at', 'validation_completed_by',
    'draws_completed_at',      'draws_completed_by',
    'tatami_completed_at',     'tatami_completed_by',
    'scoring_completed_at',    'scoring_completed_by',
    'results_completed_at',    'results_completed_by'
  ];
BEGIN
  FOREACH col IN ARRAY cols LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name   = 'competition_workflow_states'
        AND column_name  = col
    ) THEN
      IF col LIKE '%_at' THEN
        EXECUTE format('ALTER TABLE public.competition_workflow_states ADD COLUMN %I TIMESTAMPTZ', col);
      ELSE
        EXECUTE format('ALTER TABLE public.competition_workflow_states ADD COLUMN %I UUID REFERENCES auth.users(id) ON DELETE SET NULL', col);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ── 4. Add notification_sent column to competition_final_results if missing ───
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'competition_final_results'
      AND column_name  = 'notification_sent'
  ) THEN
    ALTER TABLE public.competition_final_results
      ADD COLUMN notification_sent BOOLEAN NOT NULL DEFAULT false;
  END IF;
END $$;

-- ── 5. RLS for competition_results_publications ───────────────────────────────
ALTER TABLE public.competition_results_publications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "federation_staff_manage_publications" ON public.competition_results_publications;
CREATE POLICY "federation_staff_manage_publications"
  ON public.competition_results_publications
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

DROP POLICY IF EXISTS "public_read_publications" ON public.competition_results_publications;
CREATE POLICY "public_read_publications"
  ON public.competition_results_publications
  FOR SELECT
  USING (pub_status = 'published');

-- ── 6. Index for fast lookups ─────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_comp_results_pub_competition_id
  ON public.competition_results_publications (competition_id);

CREATE INDEX IF NOT EXISTS idx_comp_workflow_notif_competition_step
  ON public.competition_workflow_notifications (competition_id, step);

-- ── 7. updated_at trigger for publications ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_comp_results_pub_updated_at ON public.competition_results_publications;
CREATE TRIGGER trg_comp_results_pub_updated_at
  BEFORE UPDATE ON public.competition_results_publications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
