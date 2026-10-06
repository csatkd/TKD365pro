-- ─── TKD Events: Add Archive Status ─────────────────────────────────────────
-- Timestamp: 20261006110000
-- Purpose:
--   Add 'archivé' status to tkd_event_status enum so events can be archived
--   rather than deleted, preserving historical data.
-- ─────────────────────────────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.tkd_event_status'::regtype
      AND enumlabel = 'archivé'
  ) THEN
    ALTER TYPE public.tkd_event_status ADD VALUE 'archivé';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Could not add archivé to tkd_event_status: %', SQLERRM;
END $$;

-- Index to efficiently query events by status
-- Note: partial index on new enum value cannot be used in the same transaction;
-- a plain index on event_status is used instead.
CREATE INDEX IF NOT EXISTS idx_tkd_events_status
  ON public.tkd_events(event_status);
