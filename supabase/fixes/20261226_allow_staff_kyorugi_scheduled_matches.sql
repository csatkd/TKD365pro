-- Allow competition staff to create scheduled, zero-score Kyorugi bouts.
-- Referees and super-administrators retain the existing score-write path.
-- Applied to production on 2026-12-26 with explicit user authorization.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $preflight$
BEGIN
  IF to_regclass('public.kyorugi_matches') IS NULL THEN
    RAISE EXCEPTION 'Required table public.kyorugi_matches is missing';
  END IF;

  IF to_regprocedure('public.can_enter_match_scores()') IS NULL
     OR to_regprocedure('public.is_staff_user()') IS NULL THEN
    RAISE EXCEPTION 'Required score-entry or staff authorization function is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'kyorugi_matches'
      AND policyname = 'kyorugi_matches_score_entry_insert'
      AND permissive = 'RESTRICTIVE'
      AND cmd = 'INSERT'
      AND with_check LIKE '%can_enter_match_scores()%'
  ) THEN
    RAISE EXCEPTION 'Expected restrictive Kyorugi score-insert policy is missing or has changed';
  END IF;
END
$preflight$;

DROP POLICY IF EXISTS kyorugi_matches_score_entry_insert
  ON public.kyorugi_matches;

CREATE POLICY kyorugi_matches_score_entry_insert
  ON public.kyorugi_matches AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_enter_match_scores()
    OR (
      public.is_staff_user()
      AND match_status IN ('pending', 'scheduled')
      AND COALESCE(red_score, 0) = 0
      AND COALESCE(blue_score, 0) = 0
      AND COALESCE(red_penalties, 0) = 0
      AND COALESCE(blue_penalties, 0) = 0
      AND winner_side IS NULL
      AND COALESCE(win_method, '') = ''
      AND COALESCE(duration_secs, 0) = 0
    )
  );

DO $postflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'kyorugi_matches'
      AND policyname = 'kyorugi_matches_score_entry_insert'
      AND permissive = 'RESTRICTIVE'
      AND cmd = 'INSERT'
      AND with_check LIKE '%can_enter_match_scores()%'
      AND with_check LIKE '%is_staff_user()%'
      AND with_check LIKE '%scheduled%'
      AND with_check LIKE '%red_score%'
      AND with_check LIKE '%blue_score%'
  ) THEN
    RAISE EXCEPTION 'Staff scheduled-match policy was not installed as expected';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'kyorugi_matches'
      AND policyname = 'kyorugi_matches_score_entry_update'
      AND permissive = 'RESTRICTIVE'
      AND cmd = 'UPDATE'
      AND qual LIKE '%can_enter_match_scores()%'
      AND with_check LIKE '%can_enter_match_scores()%'
  ) THEN
    RAISE EXCEPTION 'Score updates no longer require the referee/super-administrator policy';
  END IF;
END
$postflight$;

COMMIT;
