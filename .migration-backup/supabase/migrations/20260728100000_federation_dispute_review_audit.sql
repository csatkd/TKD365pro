-- Federation Dispute Review: ensure resolution columns exist and add audit trigger
-- Migration: 20260728100000_federation_dispute_review_audit

-- Add missing columns to competition_protests if they don't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competition_protests'
      AND column_name = 'evidence_notes'
  ) THEN
    ALTER TABLE public.competition_protests ADD COLUMN evidence_notes TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competition_protests'
      AND column_name = 'discrepancy_flag'
  ) THEN
    ALTER TABLE public.competition_protests ADD COLUMN discrepancy_flag TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competition_protests'
      AND column_name = 'score_ref_id'
  ) THEN
    ALTER TABLE public.competition_protests ADD COLUMN score_ref_id UUID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competition_protests'
      AND column_name = 'resolved_by'
  ) THEN
    ALTER TABLE public.competition_protests ADD COLUMN resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competition_protests'
      AND column_name = 'resolved_at'
  ) THEN
    ALTER TABLE public.competition_protests ADD COLUMN resolved_at TIMESTAMPTZ;
  END IF;
END $$;

-- Trigger: notify federation staff when a dispute is resolved or rejected
CREATE OR REPLACE FUNCTION public.trg_dispute_decision_notify_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF (NEW.status IN ('resolved', 'rejected')) AND (OLD.status NOT IN ('resolved', 'rejected')) THEN
    INSERT INTO public.notifications (
      user_id,
      role_target,
      type,
      title,
      message,
      metadata,
      is_read,
      created_at
    )
    SELECT
      NULL,
      'coach',
      'score_dispute',
      CASE WHEN NEW.status = 'resolved' THEN 'Litige approuvé' ELSE 'Litige rejeté' END,
      COALESCE('Litige pour ' || NEW.athlete_name || ' — ' || NEW.category_name, 'Décision sur litige'),
      jsonb_build_object(
        'dispute_id', NEW.id,
        'status', NEW.status,
        'athlete_name', NEW.athlete_name,
        'club_name', NEW.club_name,
        'category_name', NEW.category_name,
        'resolution_notes', NEW.resolution_notes,
        'resolved_at', NEW.resolved_at
      ),
      false,
      NOW()
    WHERE EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispute_decision_notify ON public.competition_protests;
CREATE TRIGGER trg_dispute_decision_notify
  AFTER UPDATE ON public.competition_protests
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_dispute_decision_notify_fn();
