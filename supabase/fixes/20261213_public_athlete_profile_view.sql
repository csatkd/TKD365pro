-- Keep the athlete directory public without exposing full athlete records.
-- Public clients must use public_athlete_profiles; authenticated users keep
-- their existing role-scoped access to public.athletes.

BEGIN;

DROP POLICY IF EXISTS public_can_read_athlete_profiles ON public.athletes;

CREATE OR REPLACE VIEW public.public_athlete_profiles
WITH (security_barrier = true)
AS
SELECT
  id,
  name,
  club,
  ligue,
  belt,
  age,
  gender,
  weight,
  category,
  coach,
  national_ranking,
  bio,
  profile_photo_url,
  join_date
FROM public.athletes
WHERE is_public = true
  AND status = 'actif';

REVOKE ALL ON TABLE public.public_athlete_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.public_athlete_profiles TO anon, authenticated, service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
