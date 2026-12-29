-- Phase 29 — read-only schema preflight for competition waitlist work.
-- Run in Supabase SQL Editor against the TARGET database before designing
-- any transactional promotion function. This script performs no writes.
--
-- It intentionally reports metadata instead of assuming that historical
-- migration files describe the currently deployed schema.

-- 1) Required tables and their columns, types, defaults, nullability.
SELECT
  t.table_name,
  CASE WHEN c.table_name IS NULL THEN 'MISSING' ELSE 'PRESENT' END AS table_status,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default
FROM (VALUES
  ('athlete_competition_entries'),
  ('competition_categories'),
  ('competitions'),
  ('kyorugi_registrations'),
  ('competition_public_entries')
) AS t(table_name)
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name = t.table_name
ORDER BY t.table_name, c.ordinal_position;

-- 2) Constraints and indexes that can affect concurrency, uniqueness,
-- category ownership, and valid status values.
SELECT
  tbl.relname AS table_name,
  con.conname AS object_name,
  CASE con.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'c' THEN 'CHECK'
    WHEN 'x' THEN 'EXCLUSION'
    ELSE con.contype::text
  END AS object_type,
  pg_get_constraintdef(con.oid, true) AS definition
FROM pg_constraint con
JOIN pg_class tbl ON tbl.oid = con.conrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
WHERE ns.nspname = 'public'
  AND tbl.relname IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY tbl.relname, con.contype, con.conname;

SELECT
  tablename AS table_name,
  indexname AS index_name,
  indexdef AS definition
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY tablename, indexname;

-- 3) RLS state and policies. Promotion must be server-authorized and must
-- not broaden ordinary athlete/club access.
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY c.relname;

SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY tablename, policyname;

-- 4) Triggers and existing routines that may already mutate registration
-- state or category counters. Review definitions before adding another path.
SELECT
  c.relname AS table_name,
  tg.tgname AS trigger_name,
  pg_get_triggerdef(tg.oid, true) AS definition,
  p.proname AS function_name,
  pg_get_functiondef(p.oid) AS function_definition
FROM pg_trigger tg
JOIN pg_class c ON c.oid = tg.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = tg.tgfoid
WHERE n.nspname = 'public'
  AND NOT tg.tgisinternal
  AND c.relname IN (
    'athlete_competition_entries',
    'competition_categories',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY c.relname, tg.tgname;

-- 5) Existing routines mentioning competition registration or waitlist.
SELECT
  p.oid::regprocedure AS routine_signature,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND (
    p.proname ILIKE '%competition%registr%'
    OR p.proname ILIKE '%waitlist%'
    OR p.proname ILIKE '%wait_list%'
  )
ORDER BY p.proname, p.oid::regprocedure::text;

-- 6) Existing status distribution, only for status columns that actually
-- exist. Dynamic SQL avoids referencing a missing column and returns counts
-- without exposing athlete names, contact details, or documents.
DO $preflight$
DECLARE
  item record;
  status_column text;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('athlete_competition_entries', 'entry_status'),
      ('athlete_competition_entries', 'admin_approval_status'),
      ('kyorugi_registrations', 'registration_status'),
      ('competition_public_entries', 'status'),
      ('competition_public_entries', 'entry_status')
    ) AS candidates(table_name, column_name)
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns c
      WHERE c.table_schema = 'public'
        AND c.table_name = item.table_name
        AND c.column_name = item.column_name
    ) THEN
      status_column := quote_ident(item.column_name);
      RAISE NOTICE 'Status counts for %.%:', item.table_name, item.column_name;
      EXECUTE format(
        'SELECT %L AS table_name, %L AS column_name, %I::text AS status, count(*) AS row_count FROM public.%I GROUP BY %I ORDER BY %I',
        item.table_name,
        item.column_name,
        item.column_name,
        item.table_name,
        item.column_name,
        item.column_name
      );
    END IF;
  END LOOP;
END
$preflight$;

-- Note: the DO block emits notices only. For a tabular status report, run
-- separate SELECT statements after reviewing which status columns exist.
