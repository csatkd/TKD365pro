-- ─────────────────────────────────────────────────────────────────────────────
-- Director Match Dispute Review: Evidence Upload & Bracket Rollback
-- Migration: 20260811134300
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add evidence_files column to competition_protests (stores array of storage paths)
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS evidence_files JSONB DEFAULT '[]'::jsonb;

-- 2. Add director_investigation_notes column for "investigate" decision
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS director_investigation_notes TEXT;

-- 3. Add bracket_rollback_triggered flag
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_rollback_triggered BOOLEAN DEFAULT FALSE;

ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_rollback_at TIMESTAMPTZ;

ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_rollback_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- 4. Create bracket_rollback_log table for audit trail
CREATE TABLE IF NOT EXISTS public.bracket_rollback_log (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  dispute_id          UUID REFERENCES public.competition_protests(id) ON DELETE SET NULL,
  bracket_match_id    UUID REFERENCES public.bracket_matches(id) ON DELETE SET NULL,
  original_winner     TEXT,
  new_winner          TEXT,
  original_red_score  INTEGER,
  original_blue_score INTEGER,
  new_red_score       INTEGER,
  new_blue_score      INTEGER,
  category_name       TEXT,
  round_name          TEXT,
  rollback_reason     TEXT NOT NULL,
  rolled_back_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  rolled_back_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  affected_matches    JSONB DEFAULT '[]'::jsonb
);

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_bracket_rollback_log_competition_id
  ON public.bracket_rollback_log(competition_id);

CREATE INDEX IF NOT EXISTS idx_bracket_rollback_log_dispute_id
  ON public.bracket_rollback_log(dispute_id);

CREATE INDEX IF NOT EXISTS idx_competition_protests_rollback
  ON public.competition_protests(bracket_rollback_triggered)
  WHERE bracket_rollback_triggered = TRUE;

-- 6. Enable RLS
ALTER TABLE public.bracket_rollback_log ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies for bracket_rollback_log
DROP POLICY IF EXISTS "bracket_rollback_log_select" ON public.bracket_rollback_log;
CREATE POLICY "bracket_rollback_log_select"
  ON public.bracket_rollback_log FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "bracket_rollback_log_insert" ON public.bracket_rollback_log;
CREATE POLICY "bracket_rollback_log_insert"
  ON public.bracket_rollback_log FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- 8. Trigger: notify coaches when a bracket rollback is performed
CREATE OR REPLACE FUNCTION public.trg_bracket_rollback_notify_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
BEGIN
  INSERT INTO public.notifications (
    type,
    title,
    message,
    role_target,
    metadata,
    is_read,
    created_at
  ) VALUES (
    'bracket_rollback',
    'Résultat de match annulé — Bracket mis à jour',
    'Suite à un litige, le résultat du match de la catégorie ' ||
      COALESCE(NEW.category_name, 'N/A') ||
      ' a été annulé. Vainqueur précédent : ' || COALESCE(NEW.original_winner, 'N/A') ||
      ' → Nouveau vainqueur : ' || COALESCE(NEW.new_winner, 'N/A'),
    'coach',
    jsonb_build_object(
      'rollback_id', NEW.id,
      'competition_id', NEW.competition_id,
      'dispute_id', NEW.dispute_id,
      'original_winner', NEW.original_winner,
      'new_winner', NEW.new_winner,
      'category_name', NEW.category_name,
      'rolled_back_at', NEW.rolled_back_at
    ),
    false,
    NOW()
  );
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_bracket_rollback_notify ON public.bracket_rollback_log;
CREATE TRIGGER trg_bracket_rollback_notify
  AFTER INSERT ON public.bracket_rollback_log
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_bracket_rollback_notify_fn();

-- 9. Enable realtime on bracket_rollback_log
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bracket_rollback_log'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_rollback_log;
  END IF;
END $$;
