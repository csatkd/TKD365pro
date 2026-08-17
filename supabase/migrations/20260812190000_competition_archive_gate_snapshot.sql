-- Competition Archive Gate: Snapshot table for formal archiving of published competitions
-- Captures final results, stats, and participant roster at the moment of archiving

-- ─── Archive Snapshots Table ─────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.competition_archive_snapshots (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  archived_by           UUID REFERENCES auth.users(id),
  archived_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  director_notes        TEXT,

  -- Competition metadata snapshot
  competition_name      TEXT NOT NULL,
  competition_date_start DATE,
  competition_date_end   DATE,
  competition_city       TEXT,
  competition_venue      TEXT,
  competition_type       TEXT,
  competition_level      TEXT,

  -- Aggregate stats snapshot
  total_participants    INTEGER DEFAULT 0,
  total_categories      INTEGER DEFAULT 0,
  total_matches         INTEGER DEFAULT 0,
  total_medals_awarded  INTEGER DEFAULT 0,
  total_clubs           INTEGER DEFAULT 0,

  -- Full JSON snapshots
  final_results_snapshot    JSONB DEFAULT '[]'::jsonb,
  club_rankings_snapshot    JSONB DEFAULT '[]'::jsonb,
  participant_roster_snapshot JSONB DEFAULT '[]'::jsonb,
  category_summary_snapshot JSONB DEFAULT '[]'::jsonb,

  -- Checklist validation at time of archiving
  validation_checklist  JSONB DEFAULT '{}'::jsonb,

  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unique constraint: one snapshot per competition
CREATE UNIQUE INDEX IF NOT EXISTS idx_competition_archive_snapshots_competition_id
  ON public.competition_archive_snapshots(competition_id);

-- Index for lookups
CREATE INDEX IF NOT EXISTS idx_competition_archive_snapshots_archived_at
  ON public.competition_archive_snapshots(archived_at DESC);

CREATE INDEX IF NOT EXISTS idx_competition_archive_snapshots_archived_by
  ON public.competition_archive_snapshots(archived_by);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.competition_archive_snapshots ENABLE ROW LEVEL SECURITY;

-- Federation/admin staff can read all snapshots
CREATE POLICY "archive_snapshots_read_staff" ON public.competition_archive_snapshots
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid()
        AND role IN ('federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre')
    )
  );

-- Only federation/ligue can insert snapshots
CREATE POLICY "archive_snapshots_insert_staff" ON public.competition_archive_snapshots
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid()
        AND role IN ('federation', 'ligue')
    )
  );

-- Only federation/ligue can update snapshots
CREATE POLICY "archive_snapshots_update_staff" ON public.competition_archive_snapshots
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid()
        AND role IN ('federation', 'ligue')
    )
  );

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_competition_archive_snapshot_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_archive_snapshot_updated_at ON public.competition_archive_snapshots;
CREATE TRIGGER trg_competition_archive_snapshot_updated_at
  BEFORE UPDATE ON public.competition_archive_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.set_competition_archive_snapshot_updated_at();
