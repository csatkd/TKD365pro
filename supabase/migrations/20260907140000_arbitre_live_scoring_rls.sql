-- Migration: Arbitre Live Scoring RLS policies
-- Ensures arbitre role can insert into referee scoring tables

-- referee_bouts: arbitres can insert, staff/federation can read
ALTER TABLE public.referee_bouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbitre_insert_referee_bouts" ON public.referee_bouts;
CREATE POLICY "arbitre_insert_referee_bouts"
ON public.referee_bouts
FOR INSERT
TO authenticated
WITH CHECK (submitted_by = auth.uid());

DROP POLICY IF EXISTS "arbitre_select_referee_bouts" ON public.referee_bouts;
CREATE POLICY "arbitre_select_referee_bouts"
ON public.referee_bouts
FOR SELECT
TO authenticated
USING (true);

-- referee_poomsae_scores
ALTER TABLE public.referee_poomsae_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbitre_insert_referee_poomsae_scores" ON public.referee_poomsae_scores;
CREATE POLICY "arbitre_insert_referee_poomsae_scores"
ON public.referee_poomsae_scores
FOR INSERT
TO authenticated
WITH CHECK (submitted_by = auth.uid());

DROP POLICY IF EXISTS "arbitre_select_referee_poomsae_scores" ON public.referee_poomsae_scores;
CREATE POLICY "arbitre_select_referee_poomsae_scores"
ON public.referee_poomsae_scores
FOR SELECT
TO authenticated
USING (true);

-- referee_casse_scores
ALTER TABLE public.referee_casse_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbitre_insert_referee_casse_scores" ON public.referee_casse_scores;
CREATE POLICY "arbitre_insert_referee_casse_scores"
ON public.referee_casse_scores
FOR INSERT
TO authenticated
WITH CHECK (submitted_by = auth.uid());

DROP POLICY IF EXISTS "arbitre_select_referee_casse_scores" ON public.referee_casse_scores;
CREATE POLICY "arbitre_select_referee_casse_scores"
ON public.referee_casse_scores
FOR SELECT
TO authenticated
USING (true);

-- kyorugi_match_pairings: read access for arbitres
ALTER TABLE public.kyorugi_match_pairings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbitre_select_kyorugi_pairings" ON public.kyorugi_match_pairings;
CREATE POLICY "arbitre_select_kyorugi_pairings"
ON public.kyorugi_match_pairings
FOR SELECT
TO authenticated
USING (true);

-- poomsae_match_pairings: read access for arbitres
ALTER TABLE public.poomsae_match_pairings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbitre_select_poomsae_pairings" ON public.poomsae_match_pairings;
CREATE POLICY "arbitre_select_poomsae_pairings"
ON public.poomsae_match_pairings
FOR SELECT
TO authenticated
USING (true);

-- casse_match_pairings: read access for arbitres
ALTER TABLE public.casse_match_pairings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbitre_select_casse_pairings" ON public.casse_match_pairings;
CREATE POLICY "arbitre_select_casse_pairings"
ON public.casse_match_pairings
FOR SELECT
TO authenticated
USING (true);
