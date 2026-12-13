-- Extend bout journal to staff Kyorugi pairings + athlete linking / timestamps on pairings
-- Migration: 20261031220000_bout_events_pairings_support.sql

-- 1. Pairings: athlete links and live timestamps
ALTER TABLE public.kyorugi_match_pairings
  ADD COLUMN IF NOT EXISTS athlete1_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS athlete2_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_kyorugi_pairings_athlete1 ON public.kyorugi_match_pairings(athlete1_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_pairings_athlete2 ON public.kyorugi_match_pairings(athlete2_id);

-- 2. Journal: allow events attached to a pairing instead of a referee bout
ALTER TABLE public.bout_events
  ADD COLUMN IF NOT EXISTS pairing_id UUID REFERENCES public.kyorugi_match_pairings(id) ON DELETE CASCADE;

ALTER TABLE public.bout_events ALTER COLUMN bout_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bout_events_target_check'
  ) THEN
    ALTER TABLE public.bout_events
      ADD CONSTRAINT bout_events_target_check CHECK (bout_id IS NOT NULL OR pairing_id IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bout_events_pairing_id ON public.bout_events(pairing_id, occurred_at);
