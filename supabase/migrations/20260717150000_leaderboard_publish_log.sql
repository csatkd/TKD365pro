-- ─── Leaderboard Publish Log ──────────────────────────────────────────────────
-- Tracks per-category publish status for the results validation & publisher screen

CREATE TABLE IF NOT EXISTS public.leaderboard_publish_log (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_key      text NOT NULL,
  publish_status    text NOT NULL DEFAULT 'draft' CHECK (publish_status IN ('draft', 'published', 'archived')),
  published_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id, category_key)
);

-- Index for fast lookups by competition
CREATE INDEX IF NOT EXISTS idx_leaderboard_publish_log_competition
  ON public.leaderboard_publish_log (competition_id);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_leaderboard_publish_log_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leaderboard_publish_log_updated_at ON public.leaderboard_publish_log;
CREATE TRIGGER trg_leaderboard_publish_log_updated_at
  BEFORE UPDATE ON public.leaderboard_publish_log
  FOR EACH ROW EXECUTE FUNCTION public.set_leaderboard_publish_log_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.leaderboard_publish_log ENABLE ROW LEVEL SECURITY;

-- Federation/admin staff can read and write
CREATE POLICY "leaderboard_publish_log_select" ON public.leaderboard_publish_log
  FOR SELECT USING (true);

CREATE POLICY "leaderboard_publish_log_insert" ON public.leaderboard_publish_log
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "leaderboard_publish_log_update" ON public.leaderboard_publish_log
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "leaderboard_publish_log_delete" ON public.leaderboard_publish_log
  FOR DELETE USING (auth.uid() IS NOT NULL);
