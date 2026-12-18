-- Stores a league logo URL (including public Supabase Storage image URLs).
-- New league creation requires a logo in the application; existing rows remain nullable.
ALTER TABLE public.ligues
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

NOTIFY pgrst, 'reload schema';
