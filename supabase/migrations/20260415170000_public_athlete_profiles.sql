-- ─── Public Athlete Profiles ──────────────────────────────────────────────────
-- Adds is_public flag to athletes table so athletes can opt-in to public discovery
-- Adds public read RLS policy for clubs/coaches to discover athletes

-- 1. Add is_public column to athletes table
ALTER TABLE public.athletes
ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT true;

-- 2. Add national_ranking column for display
ALTER TABLE public.athletes
ADD COLUMN IF NOT EXISTS national_ranking INTEGER;

-- 3. Add bio column for public profile
ALTER TABLE public.athletes
ADD COLUMN IF NOT EXISTS bio TEXT DEFAULT '';

-- 4. Index for public profile queries
CREATE INDEX IF NOT EXISTS idx_athletes_is_public ON public.athletes(is_public);
CREATE INDEX IF NOT EXISTS idx_athletes_belt ON public.athletes(belt);
CREATE INDEX IF NOT EXISTS idx_athletes_club ON public.athletes(club);
CREATE INDEX IF NOT EXISTS idx_athletes_status ON public.athletes(status);

-- 5. Public read policy for athlete discovery (clubs & coaches can browse)
DROP POLICY IF EXISTS "public_can_read_athlete_profiles" ON public.athletes;
CREATE POLICY "public_can_read_athlete_profiles"
ON public.athletes
FOR SELECT
TO public
USING (is_public = true AND status = 'actif');

-- 6. Public read policy for competition entries (for history display)
DROP POLICY IF EXISTS "public_can_read_athlete_competition_entries" ON public.athlete_competition_entries;
CREATE POLICY "public_can_read_athlete_competition_entries"
ON public.athlete_competition_entries
FOR SELECT
TO public
USING (
  EXISTS (
    SELECT 1 FROM public.athletes a
    WHERE a.id = athlete_competition_entries.athlete_id
    AND a.is_public = true
    AND a.status = 'actif'
  )
);

-- 7. Update existing athletes to be public by default
DO $$
BEGIN
  UPDATE public.athletes
  SET is_public = true
  WHERE is_public IS NULL;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Update is_public failed: %', SQLERRM;
END $$;

-- 8. Add sample national rankings to existing athletes
DO $$
DECLARE
  athlete_rec RECORD;
  rank_counter INTEGER := 1;
BEGIN
  FOR athlete_rec IN
    SELECT id FROM public.athletes ORDER BY created_at
  LOOP
    UPDATE public.athletes
    SET national_ranking = rank_counter
    WHERE id = athlete_rec.id AND national_ranking IS NULL;
    rank_counter := rank_counter + 1;
  END LOOP;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Ranking update failed: %', SQLERRM;
END $$;
