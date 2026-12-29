-- Apply the actual Phase 40A migration in its own database inside the disposable cluster.
-- Isolating public avoids collisions with earlier fixtures; the entire cluster is destroyed.
CREATE DATABASE phase40a_migration;
\\connect phase40a_migration
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='postgres') THEN CREATE ROLE postgres SUPERUSER NOLOGIN; END IF;
END
$roles$;

CREATE SCHEMA IF NOT EXISTS auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $uid$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$uid$;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;

CREATE TABLE public.user_profiles (
  id uuid PRIMARY KEY,
  role text,
  is_active boolean,
  is_super_admin boolean,
  is_admin boolean
);
INSERT INTO public.user_profiles (id, role, is_active, is_super_admin, is_admin) VALUES
 ('00000000-0000-0000-0000-000000000001','federation',true,false,false),
 ('00000000-0000-0000-0000-000000000002','ligue',true,false,false),
 ('00000000-0000-0000-0000-000000000003','maitre',true,false,false),
 ('00000000-0000-0000-0000-000000000004','athlete',true,true,false),
 ('00000000-0000-0000-0000-000000000005','athlete',true,false,true),
 ('00000000-0000-0000-0000-000000000006','club',true,false,false),
 ('00000000-0000-0000-0000-000000000007','coach',true,false,false),
 ('00000000-0000-0000-0000-000000000008','athlete',true,false,false),
 ('00000000-0000-0000-0000-000000000009','federation',false,false,false),
 ('00000000-0000-0000-0000-000000000010','athlete',false,true,false),
 ('00000000-0000-0000-0000-000000000011','maitre',null,false,false),
 ('00000000-0000-0000-0000-000000000012','unknown',true,false,false);

CREATE TABLE public.athlete_weigh_ins (
  id integer PRIMARY KEY,
  weight numeric NOT NULL
);
INSERT INTO public.athlete_weigh_ins VALUES (1,50),(2,60);
ALTER TABLE public.athlete_weigh_ins ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.athlete_weigh_ins TO authenticated, anon;
CREATE POLICY auth_all_weigh_ins ON public.athlete_weigh_ins
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Run the exact committed migration with a postgres-like owner.
SET ROLE postgres;
\ir ../../supabase/fixes/20261229_phase40a_weigh_in_rls.sql
RESET ROLE;

-- The migration must install a restrictive policy and a helper callable only
-- by authenticated (anon and PUBLIC receive no EXECUTE).
DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='athlete_weigh_ins'
      AND policyname='phase40a_weigh_ins_staff_only'
      AND permissive='RESTRICTIVE' AND roles=ARRAY['authenticated']::name[]
      AND cmd='ALL'
  ) THEN RAISE EXCEPTION 'Actual migration did not install expected restrictive policy'; END IF;
  IF has_function_privilege('anon','private.is_weigh_in_staff()','EXECUTE')
    OR EXISTS (
      SELECT 1 FROM pg_proc p
      CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a
      WHERE p.oid='private.is_weigh_in_staff()'::regprocedure
        AND a.grantee=0 AND a.privilege_type='EXECUTE'
    ) THEN
    RAISE EXCEPTION 'Helper EXECUTE leaked to anon or PUBLIC';
  END IF;
  IF NOT has_schema_privilege('authenticated','private','USAGE')
    OR has_schema_privilege('authenticated','private','CREATE') THEN
    RAISE EXCEPTION 'private schema grants are not least-privilege';
  END IF;
END
$verify$;

SET ROLE authenticated;
DO $matrix$
DECLARE
  who text;
  identity_uuid uuid;
  expected boolean;
  affected integer;
  inserted boolean;
  n integer := 0;
BEGIN
  FOREACH who IN ARRAY ARRAY[
    'federation','league','master','super','admin-flag-only','club','coach',
    'athlete','suspended','inactive-super','pending','unknown','missing',''
  ] LOOP
    n := n + 1;
    identity_uuid := CASE who
      WHEN 'federation' THEN '00000000-0000-0000-0000-000000000001'::uuid
      WHEN 'league' THEN '00000000-0000-0000-0000-000000000002'::uuid
      WHEN 'master' THEN '00000000-0000-0000-0000-000000000003'::uuid
      WHEN 'super' THEN '00000000-0000-0000-0000-000000000004'::uuid
      WHEN 'admin-flag-only' THEN '00000000-0000-0000-0000-000000000005'::uuid
      WHEN 'club' THEN '00000000-0000-0000-0000-000000000006'::uuid
      WHEN 'coach' THEN '00000000-0000-0000-0000-000000000007'::uuid
      WHEN 'athlete' THEN '00000000-0000-0000-0000-000000000008'::uuid
      WHEN 'suspended' THEN '00000000-0000-0000-0000-000000000009'::uuid
      WHEN 'inactive-super' THEN '00000000-0000-0000-0000-000000000010'::uuid
      WHEN 'pending' THEN '00000000-0000-0000-0000-000000000011'::uuid
      WHEN 'unknown' THEN '00000000-0000-0000-0000-000000000012'::uuid
      WHEN 'missing' THEN '00000000-0000-0000-0000-000000000013'::uuid
      ELSE NULL
    END;
    PERFORM set_config('request.jwt.claim.sub',coalesce(identity_uuid::text,''),true);
    expected := who IN ('federation','league','master','super');

    IF (SELECT count(*) FROM public.athlete_weigh_ins) <> (CASE WHEN expected THEN 2 ELSE 0 END)
      THEN RAISE EXCEPTION 'Actual migration SELECT matrix failed for %',who; END IF;

    inserted := true;
    BEGIN
      INSERT INTO public.athlete_weigh_ins VALUES (100+n,70);
    EXCEPTION WHEN insufficient_privilege THEN inserted := false;
    END;
    IF inserted IS DISTINCT FROM expected
      THEN RAISE EXCEPTION 'Actual migration INSERT matrix failed for %',who; END IF;

    UPDATE public.athlete_weigh_ins SET weight=weight+1 WHERE id=1;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected <> (CASE WHEN expected THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Actual migration UPDATE matrix failed for %',who; END IF;

    DELETE FROM public.athlete_weigh_ins WHERE id=2;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected <> (CASE WHEN expected THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Actual migration DELETE matrix failed for %',who; END IF;

    IF expected THEN
      INSERT INTO public.athlete_weigh_ins VALUES (2,60);
      DELETE FROM public.athlete_weigh_ins WHERE id=100+n;
    END IF;
  END LOOP;
END
$matrix$;
RESET ROLE;

SET ROLE anon;
DO $anon$
BEGIN
  IF (SELECT count(*) FROM public.athlete_weigh_ins) <> 0
    THEN RAISE EXCEPTION 'Actual migration allows anonymous SELECT'; END IF;
  BEGIN
    INSERT INTO public.athlete_weigh_ins VALUES (999,80);
    RAISE EXCEPTION 'Actual migration allows anonymous INSERT';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$anon$;
RESET ROLE;

SELECT 'PHASE40A_ACTUAL_MIGRATION_PASSED: migration applied in disposable PostgreSQL; 14 authenticated identities + anon; schema/function ACL and CRUD matrix' AS verdict;
