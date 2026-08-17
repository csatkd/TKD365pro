-- ─── Competition Creation: Phase Dates & Auto-Advance Config ─────────────────
-- Migration: 20260812110000_competition_creation_phase_dates.sql
-- Adds: competition_phase_dates, competition_auto_advance_config

-- ─── 1. competition_phase_dates ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_phase_dates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  label           TEXT NOT NULL DEFAULT '',
  phase_date      TEXT NOT NULL DEFAULT '',
  phase_time      TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_by      UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ─── 2. competition_auto_advance_config ───────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_auto_advance_config (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  enabled               BOOLEAN NOT NULL DEFAULT true,
  advance_on_win        BOOLEAN NOT NULL DEFAULT true,
  advance_delay_seconds INTEGER NOT NULL DEFAULT 30,
  require_confirmation  BOOLEAN NOT NULL DEFAULT false,
  notify_on_advance     BOOLEAN NOT NULL DEFAULT true,
  skip_bye_rounds       BOOLEAN NOT NULL DEFAULT true,
  created_by            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_competition_phase_dates_competition_id
  ON public.competition_phase_dates(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_phase_dates_sort_order
  ON public.competition_phase_dates(competition_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_competition_auto_advance_competition_id
  ON public.competition_auto_advance_config(competition_id);

-- ─── 4. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.competition_phase_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_auto_advance_config ENABLE ROW LEVEL SECURITY;

-- ─── 5. RLS Policies ─────────────────────────────────────────────────────────

-- competition_phase_dates: public read, staff write
DROP POLICY IF EXISTS "public_read_competition_phase_dates" ON public.competition_phase_dates;
CREATE POLICY "public_read_competition_phase_dates"
  ON public.competition_phase_dates
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "staff_write_competition_phase_dates" ON public.competition_phase_dates;
CREATE POLICY "staff_write_competition_phase_dates"
  ON public.competition_phase_dates
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'maitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'maitre')
    )
  );

-- competition_auto_advance_config: public read, staff write
DROP POLICY IF EXISTS "public_read_competition_auto_advance_config" ON public.competition_auto_advance_config;
CREATE POLICY "public_read_competition_auto_advance_config"
  ON public.competition_auto_advance_config
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "staff_write_competition_auto_advance_config" ON public.competition_auto_advance_config;
CREATE POLICY "staff_write_competition_auto_advance_config"
  ON public.competition_auto_advance_config
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'maitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'maitre')
    )
  );

-- ─── 6. Updated_at trigger function (reuse if exists) ────────────────────────

CREATE OR REPLACE FUNCTION public.set_updated_at_competition_creation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_phase_dates_updated_at ON public.competition_phase_dates;
CREATE TRIGGER trg_competition_phase_dates_updated_at
  BEFORE UPDATE ON public.competition_phase_dates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_competition_creation();

DROP TRIGGER IF EXISTS trg_competition_auto_advance_updated_at ON public.competition_auto_advance_config;
CREATE TRIGGER trg_competition_auto_advance_updated_at
  BEFORE UPDATE ON public.competition_auto_advance_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_competition_creation();
