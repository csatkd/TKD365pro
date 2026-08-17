-- Fix: Allow unauthenticated (anon) users to read ligues
-- The clubs/page.tsx fetches ligues for the filter dropdown, which must work
-- even before authentication. Ligues are public reference data.

-- Drop the existing authenticated-only read policy
DROP POLICY IF EXISTS "ligues_read_all" ON public.ligues;

-- Recreate with public (anon + authenticated) read access
CREATE POLICY "ligues_read_all"
ON public.ligues
FOR SELECT
TO public
USING (true);
