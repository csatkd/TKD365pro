-- ─── Tournament Live Hub ──────────────────────────────────────────────────────
-- Enables realtime on referee_bouts and bracket_pools (already exist)
-- Adds a hub_ring_assignments view for ring status aggregation

-- Enable realtime on referee_bouts if not already
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'referee_bouts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE referee_bouts;
  END IF;
END $$;

-- Enable realtime on bracket_pools if not already
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'bracket_pools'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE bracket_pools;
  END IF;
END $$;

-- Enable realtime on bracket_configs if not already
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'bracket_configs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE bracket_configs;
  END IF;
END $$;

-- ─── View: tournament_ring_status ─────────────────────────────────────────────
-- Aggregates ring activity from referee_bouts for the hub dashboard

CREATE OR REPLACE VIEW public.tournament_ring_status AS
SELECT
  rb.competition_id,
  rb.tatami_number AS ring_number,
  CONCAT('Ring ', rb.tatami_number) AS ring_name,
  COUNT(*) FILTER (WHERE rb.bout_status = 'in_progress') AS active_matches,
  COUNT(*) FILTER (WHERE rb.bout_status = 'pending') AS pending_matches,
  COUNT(*) FILTER (WHERE rb.bout_status = 'completed') AS completed_matches,
  MAX(rb.updated_at) AS last_activity
FROM public.referee_bouts rb
GROUP BY rb.competition_id, rb.tatami_number;

-- Grant read access
GRANT SELECT ON public.tournament_ring_status TO authenticated;
GRANT SELECT ON public.tournament_ring_status TO anon;

-- ─── View: tournament_pool_progress ──────────────────────────────────────────
-- Shows pool completion progress per bracket config

CREATE OR REPLACE VIEW public.tournament_pool_progress AS
SELECT
  bp.competition_id,
  bp.bracket_config_id,
  bc.discipline,
  bc.category_name,
  COUNT(bp.id) AS total_pools,
  COUNT(bp.id) FILTER (WHERE bp.pool_status = 'completed') AS completed_pools,
  COUNT(bp.id) FILTER (WHERE bp.pool_status = 'active') AS active_pools,
  COUNT(bp.id) FILTER (WHERE bp.pool_status IN ('pending', 'seeded')) AS pending_pools,
  SUM(bp.athlete_count) AS total_athletes
FROM public.bracket_pools bp
JOIN public.bracket_configs bc ON bc.id = bp.bracket_config_id
GROUP BY bp.competition_id, bp.bracket_config_id, bc.discipline, bc.category_name;

-- Grant read access
GRANT SELECT ON public.tournament_pool_progress TO authenticated;
GRANT SELECT ON public.tournament_pool_progress TO anon;

-- ─── RLS: ensure referee_bouts is readable ────────────────────────────────────
-- Allow authenticated users to read all bouts (hub is read-only)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'referee_bouts'
      AND policyname = 'referee_bouts_hub_read'
  ) THEN
    CREATE POLICY referee_bouts_hub_read
      ON public.referee_bouts
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;

-- Allow anon read for public spectator access
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'referee_bouts'
      AND policyname = 'referee_bouts_anon_read'
  ) THEN
    CREATE POLICY referee_bouts_anon_read
      ON public.referee_bouts
      FOR SELECT
      TO anon
      USING (true);
  END IF;
END $$;
