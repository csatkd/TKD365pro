-- Live Match Score Recorder — ensure referee_bouts has updated_at and realtime
-- Migration: 20261006140000_live_match_score_recorder.sql

-- Add updated_at column if missing
ALTER TABLE public.referee_bouts
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- Create or replace trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at_referee_bouts()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_referee_bouts_updated_at ON public.referee_bouts;
CREATE TRIGGER trg_referee_bouts_updated_at
  BEFORE UPDATE ON public.referee_bouts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_referee_bouts();

-- Ensure RLS is enabled
ALTER TABLE public.referee_bouts ENABLE ROW LEVEL SECURITY;

-- Open read policy for authenticated users
DROP POLICY IF EXISTS "authenticated_read_referee_bouts" ON public.referee_bouts;
CREATE POLICY "authenticated_read_referee_bouts"
  ON public.referee_bouts
  FOR SELECT
  TO authenticated
  USING (true);

-- Allow authenticated users to insert/update/delete
DROP POLICY IF EXISTS "authenticated_write_referee_bouts" ON public.referee_bouts;
CREATE POLICY "authenticated_write_referee_bouts"
  ON public.referee_bouts
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Enable realtime for referee_bouts (idempotent guard)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'referee_bouts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.referee_bouts;
  END IF;
END $$;
