-- ─────────────────────────────────────────────────────────────────────────────
-- Bloqueur #1 : Initialisation automatique de competition_workflow_states
--   - Trigger SQL : crée automatiquement la ligne workflow à la création d'une compétition
--   - Backfill : initialise les compétitions existantes sans état workflow
-- Bloqueur #2 : Journal d'audit des transitions de workflow
--   - Table competition_workflow_audit_log
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Table d'audit des transitions ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_workflow_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  from_step text,
  to_step text NOT NULL,
  transitioned_by uuid REFERENCES auth.users(id),
  transitioned_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  prerequisites_checked jsonb DEFAULT '{}',
  metadata jsonb DEFAULT '{}'
);

ALTER TABLE public.competition_workflow_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can manage workflow audit log" ON public.competition_workflow_audit_log;
CREATE POLICY "Staff can manage workflow audit log"
  ON public.competition_workflow_audit_log
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_workflow_audit_competition_id
  ON public.competition_workflow_audit_log(competition_id);

CREATE INDEX IF NOT EXISTS idx_workflow_audit_transitioned_at
  ON public.competition_workflow_audit_log(transitioned_at DESC);

-- ── 2. Realtime pour la table d'audit ────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'competition_workflow_audit_log'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_workflow_audit_log;
  END IF;
END $$;

-- ── 3. Fonction trigger : auto-init workflow à la création d'une compétition ──

CREATE OR REPLACE FUNCTION public.auto_init_competition_workflow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
BEGIN
  INSERT INTO public.competition_workflow_states (
    competition_id,
    current_step,
    completed_steps,
    last_transition_at,
    last_transition_by
  )
  VALUES (
    NEW.id,
    'enrollment',
    ARRAY[]::text[],
    now(),
    NEW.created_by
  )
  ON CONFLICT (competition_id) DO NOTHING;
  RETURN NEW;
END;
$func$;

-- ── 4. Trigger sur la table competitions ─────────────────────────────────────

DROP TRIGGER IF EXISTS trg_auto_init_competition_workflow ON public.competitions;
CREATE TRIGGER trg_auto_init_competition_workflow
  AFTER INSERT ON public.competitions
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_init_competition_workflow();

-- ── 5. Backfill : initialiser les compétitions existantes sans état workflow ──

DO $$
DECLARE
  comp RECORD;
  inserted_count integer := 0;
BEGIN
  FOR comp IN
    SELECT c.id, c.created_by
    FROM public.competitions c
    LEFT JOIN public.competition_workflow_states ws ON ws.competition_id = c.id
    WHERE ws.id IS NULL
  LOOP
    INSERT INTO public.competition_workflow_states (
      competition_id,
      current_step,
      completed_steps,
      last_transition_at,
      last_transition_by
    )
    VALUES (
      comp.id,
      'enrollment',
      ARRAY[]::text[],
      now(),
      comp.created_by
    )
    ON CONFLICT (competition_id) DO NOTHING;
    inserted_count := inserted_count + 1;
  END LOOP;

  RAISE NOTICE 'Backfill workflow states: % compétition(s) initialisée(s)', inserted_count;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Backfill workflow states failed: %', SQLERRM;
END $$;
