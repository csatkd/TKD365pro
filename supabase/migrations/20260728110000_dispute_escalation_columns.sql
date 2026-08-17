-- Migration: Add escalation columns to competition_protests
-- Adds escalation workflow: staff can route undecidable disputes to a director/national authority

-- Add escalation columns if they don't exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'competition_protests' AND column_name = 'escalation_reason') THEN
    ALTER TABLE public.competition_protests ADD COLUMN escalation_reason TEXT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'competition_protests' AND column_name = 'escalation_target') THEN
    ALTER TABLE public.competition_protests ADD COLUMN escalation_target TEXT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'competition_protests' AND column_name = 'escalated_by') THEN
    ALTER TABLE public.competition_protests ADD COLUMN escalated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'competition_protests' AND column_name = 'escalated_at') THEN
    ALTER TABLE public.competition_protests ADD COLUMN escalated_at TIMESTAMPTZ;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'competition_protests' AND column_name = 'escalation_notes') THEN
    ALTER TABLE public.competition_protests ADD COLUMN escalation_notes TEXT;
  END IF;
END $$;

-- Drop existing status check constraint if it exists (to add 'escalated')
DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.competition_protests'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.competition_protests DROP CONSTRAINT ' || quote_ident(constraint_name);
  END IF;
END $$;

-- Re-add status check constraint including 'escalated'
ALTER TABLE public.competition_protests
  ADD CONSTRAINT competition_protests_status_check
  CHECK (status IN ('open', 'pending', 'under_review', 'resolved', 'rejected', 'withdrawn', 'escalated'));

-- Notification trigger for escalation: notify federation role when a dispute is escalated
CREATE OR REPLACE FUNCTION public.trg_dispute_escalation_notify_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NEW.status = 'escalated' AND (OLD.status IS NULL OR OLD.status <> 'escalated') THEN
    INSERT INTO public.notifications (
      type,
      title,
      message,
      role_target,
      metadata,
      is_read,
      created_at
    ) VALUES (
      'dispute_escalated',
      'Litige escaladé — Appel final requis',
      'Un litige a été escaladé vers ' || COALESCE(NEW.escalation_target, 'une autorité supérieure') || ' pour décision finale. Athlète : ' || COALESCE(NEW.athlete_name, 'N/A'),
      'federation',
      jsonb_build_object(
        'dispute_id', NEW.id,
        'competition_id', NEW.competition_id,
        'athlete_name', NEW.athlete_name,
        'protest_type', NEW.protest_type,
        'escalation_target', NEW.escalation_target,
        'escalation_reason', NEW.escalation_reason,
        'escalated_at', NEW.escalated_at
      ),
      false,
      NOW()
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispute_escalation_notify ON public.competition_protests;
CREATE TRIGGER trg_dispute_escalation_notify
  AFTER UPDATE ON public.competition_protests
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_dispute_escalation_notify_fn();
