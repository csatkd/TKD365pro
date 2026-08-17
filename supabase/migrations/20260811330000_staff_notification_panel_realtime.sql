-- ─── Staff Notification Panel — Real-Time Support ───────────────────────────
-- Enables Supabase Realtime publication for athlete_competition_entries so the
-- StaffNotificationPanel can subscribe to INSERT/UPDATE events in real time.
-- Also adds a helper index for fast pending-status queries.

-- ─── 1. Enable Realtime for athlete_competition_entries ───────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'athlete_competition_entries'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.athlete_competition_entries;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add athlete_competition_entries to realtime: %', SQLERRM;
    END;
  END IF;
END $$;

-- ─── 2. Index for fast pending-status queries ─────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_ace_admin_approval_status
  ON public.athlete_competition_entries (admin_approval_status);

CREATE INDEX IF NOT EXISTS idx_ace_created_at_desc
  ON public.athlete_competition_entries (created_at DESC);

-- ─── 3. RLS: staff can read all entries for review ────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'athlete_competition_entries'
      AND policyname = 'staff_can_read_all_entries_for_review'
  ) THEN
    CREATE POLICY staff_can_read_all_entries_for_review
      ON public.athlete_competition_entries
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = auth.uid()
            AND profiles.federation_role IN ('federation', 'ligue', 'club')
        )
        OR auth.uid() = athlete_id
      );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Policy staff_can_read_all_entries_for_review already exists or error: %', SQLERRM;
END $$;
