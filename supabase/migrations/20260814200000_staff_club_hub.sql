-- Staff Club Operations Hub
-- Adds performance indexes for club hub queries

-- Index on user_profiles role for coach/member queries
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON public.user_profiles(role);
CREATE INDEX IF NOT EXISTS idx_user_profiles_club_id ON public.user_profiles(club_id);
CREATE INDEX IF NOT EXISTS idx_user_profiles_is_active ON public.user_profiles(is_active);

-- Index on clubs status for filtering
CREATE INDEX IF NOT EXISTS idx_clubs_status ON public.clubs(status);
CREATE INDEX IF NOT EXISTS idx_clubs_name ON public.clubs(name);

-- Index on participation_fees payment_status for fee queries
CREATE INDEX IF NOT EXISTS idx_participation_fees_payment_status ON public.participation_fees(payment_status);
CREATE INDEX IF NOT EXISTS idx_participation_fees_due_date ON public.participation_fees(due_date);

-- Index on messages for communication tab
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON public.messages(sender_id);

-- Ensure clubs table has all required columns
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS president_name TEXT;
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS coach_name TEXT;
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS website TEXT;
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS founded_year INTEGER;
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS member_count INTEGER;
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS license_number TEXT;

-- RLS: staff can read all clubs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clubs' AND policyname = 'staff_read_all_clubs'
  ) THEN
    CREATE POLICY "staff_read_all_clubs" ON public.clubs
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
          AND up.role IN ('federation', 'ligue', 'maitre')
        )
        OR auth.uid() IN (
          SELECT id FROM public.user_profiles WHERE is_super_admin = true
        )
      );
  END IF;
END $$;

-- RLS: staff can update clubs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clubs' AND policyname = 'staff_update_clubs'
  ) THEN
    CREATE POLICY "staff_update_clubs" ON public.clubs
      FOR UPDATE
      USING (
        EXISTS (
          SELECT 1 FROM public.user_profiles up
          WHERE up.id = auth.uid()
          AND up.role IN ('federation', 'ligue', 'maitre')
        )
      );
  END IF;
END $$;
