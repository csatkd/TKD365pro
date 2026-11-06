-- Migration: Unified referee/judge live scoring -> bracket + public results realtime
-- Timestamp: 20261101140000
-- Referees and judges (both role 'arbitre') use ONE scoring screen. Their results are
-- written to the *_match_pairings rows, which feed the bracket and the public results page.

-- 1. Helper: can the current user record match results? ---------------------

CREATE OR REPLACE FUNCTION public.is_match_scoring_official()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
SELECT EXISTS (
  SELECT 1 FROM public.user_profiles up
  WHERE up.id = auth.uid()
    AND up.is_active = true
    AND (
      up.role IN (
        'arbitre'::public.federation_role,
        'federation'::public.federation_role,
        'ligue'::public.federation_role
      )
      OR up.is_super_admin = true
    )
)
$$;

-- 2. Officials (referees AND judges) may read + update pairing rows ----------

DROP POLICY IF EXISTS "officials_update_kyorugi_pairings" ON public.kyorugi_match_pairings;
CREATE POLICY "officials_update_kyorugi_pairings"
ON public.kyorugi_match_pairings
FOR UPDATE
TO authenticated
USING (public.is_match_scoring_official())
WITH CHECK (public.is_match_scoring_official());

DROP POLICY IF EXISTS "officials_update_poomsae_pairings" ON public.poomsae_match_pairings;
CREATE POLICY "officials_update_poomsae_pairings"
ON public.poomsae_match_pairings
FOR UPDATE
TO authenticated
USING (public.is_match_scoring_official())
WITH CHECK (public.is_match_scoring_official());

DROP POLICY IF EXISTS "officials_update_casse_pairings" ON public.casse_match_pairings;
CREATE POLICY "officials_update_casse_pairings"
ON public.casse_match_pairings
FOR UPDATE
TO authenticated
USING (public.is_match_scoring_official())
WITH CHECK (public.is_match_scoring_official());

-- 3. Realtime: live bout log + pairing tables ---------------------------------

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'referee_bouts',
    'referee_poomsae_scores',
    'referee_casse_scores',
    'kyorugi_match_pairings',
    'poomsae_match_pairings',
    'casse_match_pairings'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
      EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', tbl);
    END IF;
  END LOOP;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Realtime publication update skipped: %', SQLERRM;
END $$;
