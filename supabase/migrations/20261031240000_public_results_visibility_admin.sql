-- Admin control of what spectators see on the public results page
-- One row per competition: toggles for brackets, schedule, scores and standings.

CREATE TABLE IF NOT EXISTS public.public_results_settings (
  competition_id   UUID PRIMARY KEY REFERENCES public.competitions(id) ON DELETE CASCADE,
  show_brackets    BOOLEAN NOT NULL DEFAULT true,
  show_schedule    BOOLEAN NOT NULL DEFAULT true,
  show_scores      BOOLEAN NOT NULL DEFAULT true,
  show_standings   BOOLEAN NOT NULL DEFAULT true,
  is_listed        BOOLEAN NOT NULL DEFAULT true,
  updated_by       UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_results_settings_listed
  ON public.public_results_settings(is_listed);

CREATE OR REPLACE FUNCTION public.is_results_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role::TEXT IN ('federation', 'ligue', 'maitre', 'super_admin')
  )
$func$;

ALTER TABLE public.public_results_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_results_settings" ON public.public_results_settings;
CREATE POLICY "public_read_results_settings"
  ON public.public_results_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_insert_results_settings" ON public.public_results_settings;
CREATE POLICY "staff_insert_results_settings"
  ON public.public_results_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_results_staff());

DROP POLICY IF EXISTS "staff_update_results_settings" ON public.public_results_settings;
CREATE POLICY "staff_update_results_settings"
  ON public.public_results_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_results_staff())
  WITH CHECK (public.is_results_staff());

DROP POLICY IF EXISTS "staff_delete_results_settings" ON public.public_results_settings;
CREATE POLICY "staff_delete_results_settings"
  ON public.public_results_settings
  FOR DELETE
  TO authenticated
  USING (public.is_results_staff());
