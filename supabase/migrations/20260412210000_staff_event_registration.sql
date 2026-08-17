-- ─── Staff Event Registration: Eligibility & Check-in columns ───────────────
-- Adds eligibility tracking and check-in-by columns to event_registrations

DO $$
BEGIN
  -- eligibility_status
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_registrations'
      AND column_name = 'eligibility_status'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD COLUMN eligibility_status TEXT DEFAULT 'pending_review'
        CHECK (eligibility_status IN ('eligible', 'ineligible', 'pending_review'));
  END IF;

  -- eligibility_notes
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_registrations'
      AND column_name = 'eligibility_notes'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD COLUMN eligibility_notes TEXT;
  END IF;

  -- check_in_by (staff user id who performed check-in)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_registrations'
      AND column_name = 'check_in_by'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD COLUMN check_in_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  -- check_in_time
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_registrations'
      AND column_name = 'check_in_time'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD COLUMN check_in_time TIMESTAMPTZ;
  END IF;

  -- updated_at
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_registrations'
      AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW();
  END IF;
END $$;

-- Index for eligibility lookups
CREATE INDEX IF NOT EXISTS idx_event_registrations_eligibility
  ON public.event_registrations(eligibility_status);

-- Index for check-in queries
CREATE INDEX IF NOT EXISTS idx_event_registrations_checkin
  ON public.event_registrations(check_in_time, event_id);

-- Index for category lookups
CREATE INDEX IF NOT EXISTS idx_event_registrations_category
  ON public.event_registrations(event_id, weight_category);
