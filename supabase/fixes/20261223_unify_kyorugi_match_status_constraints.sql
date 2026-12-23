-- Unify Kyorugi match statuses so the UI's scheduled default can be stored.
-- Execute manually in Supabase only after explicit approval.
-- This is not called by the application or deployment workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $preflight$
BEGIN
  IF to_regclass('public.kyorugi_matches') IS NULL THEN
    RAISE EXCEPTION 'Required table public.kyorugi_matches is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'kyorugi_matches'
      AND column_name = 'match_status'
      AND data_type = 'text'
  ) THEN
    RAISE EXCEPTION 'public.kyorugi_matches.match_status is missing or is not text';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.kyorugi_matches
    WHERE match_status IS NULL
       OR match_status NOT IN (
         'pending',
         'scheduled',
         'in_progress',
         'completed',
         'cancelled',
         'walkover',
         'disqualified'
       )
  ) THEN
    RAISE EXCEPTION 'Unexpected Kyorugi match statuses exist; review them before changing constraints';
  END IF;
END
$preflight$;

ALTER TABLE public.kyorugi_matches
  DROP CONSTRAINT IF EXISTS chk_match_status_valid,
  DROP CONSTRAINT IF EXISTS kyorugi_matches_match_status_check;

ALTER TABLE public.kyorugi_matches
  ALTER COLUMN match_status SET DEFAULT 'scheduled';

ALTER TABLE public.kyorugi_matches
  ADD CONSTRAINT chk_match_status_valid
  CHECK (
    match_status IN (
      'pending',
      'scheduled',
      'in_progress',
      'completed',
      'cancelled',
      'walkover',
      'disqualified'
    )
  ) NOT VALID;

ALTER TABLE public.kyorugi_matches
  VALIDATE CONSTRAINT chk_match_status_valid;

DO $postflight$
DECLARE
  v_default text;
BEGIN
  SELECT pg_get_expr(d.adbin, d.adrelid)
    INTO v_default
    FROM pg_attrdef d
    JOIN pg_attribute a
      ON a.attrelid = d.adrelid
     AND a.attnum = d.adnum
   WHERE d.adrelid = 'public.kyorugi_matches'::regclass
     AND a.attname = 'match_status';

  IF v_default IS NULL OR position('scheduled' IN v_default) = 0 THEN
    RAISE EXCEPTION 'Kyorugi match_status default is not scheduled';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.kyorugi_matches'::regclass
      AND conname = 'chk_match_status_valid'
      AND contype = 'c'
      AND position('scheduled' IN pg_get_constraintdef(oid)) > 0
  ) THEN
    RAISE EXCEPTION 'Unified Kyorugi match status constraint was not installed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.kyorugi_matches'::regclass
      AND conname = 'kyorugi_matches_match_status_check'
  ) THEN
    RAISE EXCEPTION 'The conflicting Kyorugi match status constraint still exists';
  END IF;
END
$postflight$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Post-application verification:
SELECT
  conname,
  pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.kyorugi_matches'::regclass
  AND contype = 'c'
  AND conname = 'chk_match_status_valid';

SELECT column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'kyorugi_matches'
  AND column_name = 'match_status';

SELECT match_status, count(*) AS match_count
FROM public.kyorugi_matches
GROUP BY match_status
ORDER BY match_status;
