-- Competition Workflow States
-- Tracks the current workflow step for each competition
-- Steps: enrollment → validation → draws → tatami → scoring → results

-- ── Table ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_workflow_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  current_step text NOT NULL DEFAULT 'enrollment'
    CHECK (current_step IN ('enrollment', 'validation', 'draws', 'tatami', 'scoring', 'results')),
  completed_steps text[] NOT NULL DEFAULT '{}',
  enrollment_count integer NOT NULL DEFAULT 0,
  validated_count integer NOT NULL DEFAULT 0,
  draws_published_count integer NOT NULL DEFAULT 0,
  tatami_slots_count integer NOT NULL DEFAULT 0,
  matches_completed_count integer NOT NULL DEFAULT 0,
  results_published boolean NOT NULL DEFAULT false,
  notifications_sent_at timestamptz,
  last_transition_at timestamptz DEFAULT now(),
  last_transition_by uuid REFERENCES auth.users(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id)
);

-- ── RLS ───────────────────────────────────────────────────────────────────────

ALTER TABLE public.competition_workflow_states ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'competition_workflow_states'
      AND policyname = 'Staff can manage workflow states'
  ) THEN
    CREATE POLICY "Staff can manage workflow states"
      ON public.competition_workflow_states
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- ── Trigger: updated_at ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_competition_workflow_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_workflow_updated_at ON public.competition_workflow_states;
CREATE TRIGGER trg_competition_workflow_updated_at
  BEFORE UPDATE ON public.competition_workflow_states
  FOR EACH ROW EXECUTE FUNCTION public.update_competition_workflow_updated_at();

-- ── Workflow transition notifications table ───────────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_workflow_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  step text NOT NULL,
  notification_type text NOT NULL DEFAULT 'step_transition',
  recipient_role text,
  title text NOT NULL,
  message text NOT NULL,
  sent_at timestamptz DEFAULT now(),
  sent_by uuid REFERENCES auth.users(id),
  recipients_count integer DEFAULT 0
);

ALTER TABLE public.competition_workflow_notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'competition_workflow_notifications'
      AND policyname = 'Staff can manage workflow notifications'
  ) THEN
    CREATE POLICY "Staff can manage workflow notifications"
      ON public.competition_workflow_notifications
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- ── Realtime ──────────────────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'competition_workflow_states'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_workflow_states;
  END IF;
END $$;
