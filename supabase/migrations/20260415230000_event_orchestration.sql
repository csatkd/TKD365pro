-- ─── Event Orchestration: Broadcasts Table ────────────────────────────────────
-- Timestamp: 20260415230000 (higher than all existing migrations)

-- 1. Create broadcasts table (referee_bouts, competition_brackets, match_protests already exist)
CREATE TABLE IF NOT EXISTS public.event_orchestration_broadcasts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  message         TEXT NOT NULL,
  type            TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'warning', 'result', 'announcement')),
  sent_by         TEXT NOT NULL DEFAULT 'Staff',
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ DEFAULT now()
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_orch_broadcasts_comp_id ON public.event_orchestration_broadcasts(competition_id);
CREATE INDEX IF NOT EXISTS idx_orch_broadcasts_sent_at  ON public.event_orchestration_broadcasts(sent_at DESC);

-- 3. Enable RLS
ALTER TABLE public.event_orchestration_broadcasts ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
DROP POLICY IF EXISTS "staff_manage_broadcasts" ON public.event_orchestration_broadcasts;
CREATE POLICY "staff_manage_broadcasts"
  ON public.event_orchestration_broadcasts
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 5. Mock data
DO $$
DECLARE
  existing_comp_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competitions'
  ) THEN
    SELECT id INTO existing_comp_id FROM public.competitions LIMIT 1;

    IF existing_comp_id IS NOT NULL THEN
      INSERT INTO public.event_orchestration_broadcasts (id, competition_id, message, type, sent_by, sent_at)
      VALUES
        (gen_random_uuid(), existing_comp_id, 'Bienvenue à la compétition nationale de Taekwondo 2026 ! Les combats débutent dans 10 minutes.', 'announcement', 'Staff Fédération', now() - interval '30 minutes'),
        (gen_random_uuid(), existing_comp_id, 'Tatami 2 — Finale Kyorugi -58kg : résultat en attente de validation.', 'result', 'Staff Fédération', now() - interval '15 minutes'),
        (gen_random_uuid(), existing_comp_id, 'Pause de 20 minutes avant les demi-finales Poomsae Individuel.', 'warning', 'Staff Fédération', now() - interval '5 minutes')
      ON CONFLICT (id) DO NOTHING;
    ELSE
      RAISE NOTICE 'No competitions found. Skipping mock broadcasts.';
    END IF;
  ELSE
    RAISE NOTICE 'Table competitions does not exist. Skipping mock broadcasts.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
