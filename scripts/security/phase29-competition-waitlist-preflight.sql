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

-- 6) Status-related columns and their native types. The preceding constraint
-- inventory shows CHECK/ENUM restrictions; compare these with the values
-- observed in the application before introducing any new status transition.
SELECT
  table_name,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'athlete_competition_entries'
      AND column_name IN ('entry_status', 'admin_approval_status', 'payment_status', 'created_at', 'category_id', 'competition_id'))
    OR (table_name = 'competition_categories'
      AND column_name IN ('max_participants', 'current_participants', 'competition_id', 'is_active'))
    OR (table_name = 'kyorugi_registrations'
      AND column_name IN ('registration_status', 'created_at', 'competition_id'))
    OR (table_name = 'competition_public_entries'
      AND column_name IN ('status', 'entry_status', 'created_at', 'competition_id'))
  )
ORDER BY table_name, ordinal_position;

-- This is a metadata-only preflight. It deliberately does not create tables,
-- alter policies, mutate registrations, or claim that historical migrations
-- are the deployed schema. Use its output to design the transaction and
-- concurrency fixture for the exact target database.


-- 7) Effective SQL privileges granted directly to application roles.
-- RLS does not replace SQL GRANT/REVOKE; inspect table- and column-level ACLs.
SELECT
  table_name,
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY table_name, grantee, privilege_type;

SELECT
  table_name,
  column_name,
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND table_name IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY table_name, column_name, grantee, privilege_type;

-- 8) Definitions and EXECUTE grants for helper routines referenced by RLS.
-- This captures SECURITY DEFINER boundaries and their actual search_path.
SELECT
  p.oid::regprocedure AS routine_signature,
  p.prosecdef AS security_definer,
  p.provolatile AS volatility,
  p.proconfig AS routine_settings,
  pg_get_functiondef(p.oid) AS definition,
  COALESCE(array_agg(DISTINCT
    CASE WHEN acl.privilege_type = 'EXECUTE'
      THEN acl.grantee::regrole::text END
  ) FILTER (WHERE acl.privilege_type = 'EXECUTE'), ARRAY[]::text[]) AS execute_grantees
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl ON true
WHERE n.nspname = 'public'
  AND p.proname IN (
    'is_staff_user',
    'ap_can_read_athlete',
    'ap_can_manage_roster_entry',
    'is_club_dossier_accessible'
  )
GROUP BY p.oid
ORDER BY p.proname, p.oid::regprocedure::text;


 
-- 9) Complete ACL inventory, including PUBLIC grants and table owners.
-- information_schema.role_table_grants can omit PUBLIC; inspect PostgreSQL
-- ACL arrays directly, then compare with effective privileges for app roles.
SELECT
  c.relname AS table_name,
  CASE WHEN acl.grantee = 0 THEN 'PUBLIC'
       ELSE pg_get_userbyid(acl.grantee) END AS grantee,
  pg_get_userbyid(acl.grantor) AS grantor,
  acl.privilege_type,
  acl.is_grantable
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(
  COALESCE(c.relacl, acldefault('r', c.relowner))
) AS acl
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND c.relname IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY c.relname, grantee, acl.privilege_type;

-- Column-level ACLs (including explicit PUBLIC grants).
SELECT
  c.relname AS table_name,
  a.attname AS column_name,
  CASE WHEN acl.grantee = 0 THEN 'PUBLIC'
       ELSE pg_get_userbyid(acl.grantee) END AS grantee,
  pg_get_userbyid(acl.grantor) AS grantor,
  acl.privilege_type,
  acl.is_grantable
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid
CROSS JOIN LATERAL aclexplode(a.attacl) AS acl
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND a.attnum > 0
  AND NOT a.attisdropped
  AND c.relname IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
ORDER BY c.relname, a.attname, grantee, acl.privilege_type;

-- Effective table privileges for the standard Supabase API roles.
-- Rows are returned only for roles that exist in this database.
SELECT
  c.relname AS table_name,
  r.rolname AS role_name,
  has_table_privilege(r.oid, c.oid, 'SELECT') AS can_select,
  has_table_privilege(r.oid, c.oid, 'INSERT') AS can_insert,
  has_table_privilege(r.oid, c.oid, 'UPDATE') AS can_update,
  has_table_privilege(r.oid, c.oid, 'DELETE') AS can_delete,
  has_table_privilege(r.oid, c.oid, 'TRUNCATE') AS can_truncate,
  has_table_privilege(r.oid, c.oid, 'REFERENCES') AS can_reference,
  has_table_privilege(r.oid, c.oid, 'TRIGGER') AS can_trigger
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN pg_roles r
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
  AND r.rolname IN ('anon', 'authenticated', 'service_role', 'postgres')
ORDER BY c.relname, r.rolname;

-- Effective column privileges. This matters when a table-wide UPDATE is
-- absent but a role has UPDATE on selected sensitive columns.
SELECT
  c.relname AS table_name,
  a.attname AS column_name,
  r.rolname AS role_name,
  has_column_privilege(r.oid, c.oid, a.attnum, 'SELECT') AS can_select,
  has_column_privilege(r.oid, c.oid, a.attnum, 'INSERT') AS can_insert,
  has_column_privilege(r.oid, c.oid, a.attnum, 'UPDATE') AS can_update,
  has_column_privilege(r.oid, c.oid, a.attnum, 'REFERENCES') AS can_reference
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid
CROSS JOIN pg_roles r
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND a.attnum > 0
  AND NOT a.attisdropped
  AND c.relname IN (
    'athlete_competition_entries',
    'competition_categories',
    'competitions',
    'kyorugi_registrations',
    'competition_public_entries'
  )
  AND r.rolname IN ('anon', 'authenticated', 'service_role', 'postgres')
ORDER BY c.relname, a.attnum, r.rolname;

-- Role membership and ownership context for the API roles.
SELECT
  member_role.rolname AS member_role,
  granted_role.rolname AS granted_role,
  membership.admin_option
FROM pg_auth_members membership
JOIN pg_roles member_role ON member_role.oid = membership.member
JOIN pg_roles granted_role ON granted_role.oid = membership.roleid
WHERE member_role.rolname IN ('anon', 'authenticated', 'service_role')
   OR granted_role.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY member_role.rolname, granted_role.rolname;

-- Compare the above output with pg_policies. Multiple permissive policies
-- combine with OR; restrictive policies combine with AND. Review both layers.
