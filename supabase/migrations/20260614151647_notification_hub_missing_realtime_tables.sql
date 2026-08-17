-- ─── Notification Hub — Enable Realtime for Missing Tables ──────────────────
-- Ensures all tables subscribed to by the notification hub client are
-- included in the supabase_realtime publication.
-- Tables already covered by 20260510140000 are guarded with IF NOT EXISTS.

DO $$
BEGIN
  -- live_match_scores (hub-scores channel)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'live_match_scores'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.live_match_scores;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add live_match_scores to realtime: %', SQLERRM;
    END;
  END IF;

  -- training_sessions (hub-training channel)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'training_sessions'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.training_sessions;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add training_sessions to realtime: %', SQLERRM;
    END;
  END IF;

  -- competition_public_entries (already in 20260510140000 but guard again)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_public_entries'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_public_entries;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add competition_public_entries to realtime: %', SQLERRM;
    END;
  END IF;

  -- grade_passages (already in 20260510140000 but guard again)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'grade_passages'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.grade_passages;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add grade_passages to realtime: %', SQLERRM;
    END;
  END IF;

  -- participation_fees (already in 20260510140000 but guard again)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'participation_fees'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.participation_fees;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add participation_fees to realtime: %', SQLERRM;
    END;
  END IF;

  -- event_registrations (hub-registrations channel)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'event_registrations'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.event_registrations;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add event_registrations to realtime: %', SQLERRM;
    END;
  END IF;

  -- competition_entry_payments (hub-payments channel)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_entry_payments'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_entry_payments;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add competition_entry_payments to realtime: %', SQLERRM;
    END;
  END IF;

  -- competitions (hub-competitions channel)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competitions'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.competitions;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add competitions to realtime: %', SQLERRM;
    END;
  END IF;

  -- bracket_approval_requests (hub-bracket channel)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bracket_approval_requests'
  ) THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.bracket_approval_requests;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not add bracket_approval_requests to realtime: %', SQLERRM;
    END;
  END IF;

END $$;
