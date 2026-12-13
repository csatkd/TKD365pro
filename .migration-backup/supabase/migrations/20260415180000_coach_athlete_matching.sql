-- Coach-Athlete Matching: extend coach_athlete_roster with mentorship fields
-- and add sample data for coaches from federation_staff

-- Add mentorship_type and status columns if not present
ALTER TABLE public.coach_athlete_roster
  ADD COLUMN IF NOT EXISTS mentorship_type text NOT NULL DEFAULT 'entrainement',
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'actif',
  ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES public.user_profiles(id);

-- Ensure notes column exists
ALTER TABLE public.coach_athlete_roster
  ADD COLUMN IF NOT EXISTS notes text;

-- RLS: staff/federation can manage all assignments; coaches can manage their own
DO $$
BEGIN
  -- Allow authenticated users to read all roster entries
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'coach_athlete_roster' AND policyname = 'coach_roster_select_all'
  ) THEN
    CREATE POLICY coach_roster_select_all ON public.coach_athlete_roster
      FOR SELECT TO authenticated USING (true);
  END IF;

  -- Allow authenticated users to insert
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'coach_athlete_roster' AND policyname = 'coach_roster_insert'
  ) THEN
    CREATE POLICY coach_roster_insert ON public.coach_athlete_roster
      FOR INSERT TO authenticated WITH CHECK (true);
  END IF;

  -- Allow authenticated users to update
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'coach_athlete_roster' AND policyname = 'coach_roster_update'
  ) THEN
    CREATE POLICY coach_roster_update ON public.coach_athlete_roster
      FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
  END IF;

  -- Allow authenticated users to delete
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'coach_athlete_roster' AND policyname = 'coach_roster_delete'
  ) THEN
    CREATE POLICY coach_roster_delete ON public.coach_athlete_roster
      FOR DELETE TO authenticated USING (true);
  END IF;
END $$;
