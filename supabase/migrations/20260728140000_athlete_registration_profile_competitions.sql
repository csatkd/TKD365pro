-- ─── Athlete Registration Profile + Competition Selection ────────────────────
-- Adds missing columns to athletes table for profile completion screen
-- (user_id, belt_id, phone, emergency_contact) and ensures athlete_competition_entries
-- supports no-payment registration flow.

-- 1. Extend athletes table with profile completion columns
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS belt_id UUID REFERENCES public.belt_config(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact TEXT;

-- 2. Index on belt_id and user_id for lookups
CREATE INDEX IF NOT EXISTS idx_athletes_belt_id ON public.athletes(belt_id);
CREATE INDEX IF NOT EXISTS idx_athletes_user_id ON public.athletes(user_id);

-- 3. Ensure athlete_competition_entries has notes column (used in review)
ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- 4. RLS: Athletes can read/update their own profile
ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "athletes_read_own_profile" ON public.athletes;
CREATE POLICY "athletes_read_own_profile"
  ON public.athletes
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "athletes_update_own_profile" ON public.athletes;
CREATE POLICY "athletes_update_own_profile"
  ON public.athletes
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "athletes_insert_own_profile" ON public.athletes;
CREATE POLICY "athletes_insert_own_profile"
  ON public.athletes
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- 5. Staff can read all athlete profiles
DROP POLICY IF EXISTS "staff_read_all_athletes" ON public.athletes;
CREATE POLICY "staff_read_all_athletes"
  ON public.athletes
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'club', 'coach')
    )
  );

-- 6. belt_config public read (needed for belt selector)
ALTER TABLE public.belt_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "belt_config_public_read" ON public.belt_config;
CREATE POLICY "belt_config_public_read"
  ON public.belt_config
  FOR SELECT
  TO authenticated
  USING (true);

-- 7. clubs public read for selector
DROP POLICY IF EXISTS "clubs_authenticated_read" ON public.clubs;
CREATE POLICY "clubs_authenticated_read"
  ON public.clubs
  FOR SELECT
  TO authenticated
  USING (true);
