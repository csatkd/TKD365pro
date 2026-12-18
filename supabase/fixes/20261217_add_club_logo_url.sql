-- Stores each club's logo URL, including public Supabase Storage image URLs.
-- Existing clubs remain nullable; application creation forms require a logo for new clubs.
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

NOTIFY pgrst, 'reload schema';
