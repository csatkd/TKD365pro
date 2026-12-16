-- Store one public App Storage object path for each club profile.
-- This is additive and does not change existing row-level security policies.
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

-- Public scoreboard pages need logos, but must not read club contact or licence data.
CREATE OR REPLACE VIEW public.club_public_logos
WITH (security_barrier = true)
AS
SELECT id, name, logo_url
FROM public.clubs;

GRANT SELECT ON public.club_public_logos TO anon, authenticated;

COMMENT ON VIEW public.club_public_logos IS
  'Minimal public directory for club names and logos; excludes contact and licence details.';
