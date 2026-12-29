-- Apply the exact Phase 40A migration in an isolated disposable database.
-- This exercises the nested weigh-in -> registration trigger path for Maître.
CREATE DATABASE phase40a_migration;
\connect phase40a_migration

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='postgres') THEN CREATE ROLE postgres SUPERUSER NOLOGIN; END IF;
END
$roles$;

CREATE SCHEMA auth;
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

CREATE TABLE public.athletes (id uuid PRIMARY KEY, license_no text);
INSERT INTO public.athletes VALUES
 ('10000000-0000-0000-0000-000000000001','TKD-MASTER-001');

CREATE TABLE public.athlete_competition_entries (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  athlete_id uuid NOT NULL,
  submitted_by_user_id uuid,
  submitted_by_role text,
  submitted_at timestamptz,
  created_at timestamptz DEFAULT now(),
  entry_status text DEFAULT 'pending',
  admin_approval_status text DEFAULT 'pending',
  admin_notes text,
  rejection_reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  resubmission_deadline timestamptz,
  payment_status text DEFAULT 'unpaid',
  payment_proof_status text,
  entry_fee numeric,
  fee_amount numeric,
  fee_confirmed boolean,
  licence_valid boolean,
  license_valid boolean,
  licence_status text,
  belt_verified boolean,
  medical_cert_valid boolean,
  medical_cert_status text,
  weigh_in_status text,
  weigh_in_id integer,
  weigh_in_measured_weight numeric,
  weigh_in_declared_weight numeric,
  weigh_in_category_confirmed text,
  weigh_in_at timestamptz,
  weight_category text,
  result text,
  rank_position integer
);
INSERT INTO public.athlete_competition_entries
  (id, competition_id, athlete_id, submitted_at, weight_category)
VALUES
 ('20000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  now(), 'Initial');

ALTER TABLE public.athlete_competition_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.athlete_competition_entries TO authenticated;
CREATE POLICY fixture_entry_access ON public.athlete_competition_entries
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE SCHEMA private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE FUNCTION private.is_competition_entry_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $staff$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id=auth.uid() AND p.is_active IS TRUE
      AND (p.role IN ('federation','ligue') OR p.is_super_admin IS TRUE)
  );
$staff$;
CREATE FUNCTION private.guard_athlete_competition_entry_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $guard$
BEGIN
  RETURN NEW;
END;
$guard$;
CREATE TRIGGER trg_guard_athlete_competition_entry_update
BEFORE UPDATE ON public.athlete_competition_entries
FOR EACH ROW EXECUTE FUNCTION private.guard_athlete_competition_entry_update();

CREATE TABLE public.athlete_weigh_ins (
  id integer PRIMARY KEY,
  weight numeric NOT NULL,
  competition_id uuid,
  athlete_id uuid,
  license_no text,
  weigh_in_status text,
  measured_weight numeric,
  declared_weight numeric,
  category_confirmed boolean,
  category_name text,
  weigh_in_time timestamptz,
  notes text,
  auto_assignment_status text,
  auto_assigned_category_name text
);
INSERT INTO public.athlete_weigh_ins (id,weight) VALUES (1,50),(2,60);
ALTER TABLE public.athlete_weigh_ins ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.athlete_weigh_ins TO authenticated, anon;
CREATE POLICY auth_all_weigh_ins ON public.athlete_weigh_ins
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Apply the exact committed migration as its intended owner.
SET ROLE postgres;
\ir ../../supabase/fixes/20261229_phase40a_weigh_in_rls.sql
RESET ROLE;

-- Model the already-existing live AFTER trigger on athlete_weigh_ins.
CREATE TRIGGER trg_sync_weigh_in_to_registration
AFTER INSERT OR UPDATE ON public.athlete_weigh_ins
FOR EACH ROW EXECUTE FUNCTION public.fn_sync_weigh_in_to_registration();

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
    ) THEN RAISE EXCEPTION 'Helper EXECUTE leaked to anon or PUBLIC'; END IF;
  IF NOT has_schema_privilege('authenticated','private','USAGE')
    OR has_schema_privilege('authenticated','private','CREATE') THEN
    RAISE EXCEPTION 'private schema grants are not least-privilege';
  END IF;
  IF has_function_privilege('authenticated','public.fn_sync_weigh_in_to_registration()','EXECUTE')
    OR has_function_privilege('anon','public.fn_sync_weigh_in_to_registration()','EXECUTE') THEN
    RAISE EXCEPTION 'Trigger function remains directly executable by API roles';
  END IF;
END
$verify$;

-- Retain the original CRUD matrix against the actual migration.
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
      INSERT INTO public.athlete_weigh_ins (id,weight) VALUES (100+n,70);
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
      INSERT INTO public.athlete_weigh_ins (id,weight) VALUES (2,60);
      DELETE FROM public.athlete_weigh_ins WHERE id=100+n;
    END IF;
  END LOOP;
END
$matrix$;
RESET ROLE;

-- Maître: a real INSERT fires the nested sync trigger and updates only the
-- weigh-in-derived fields, including the bracket category, atomically.
SET ROLE authenticated;
DO $master_sync$
DECLARE
  v_entry public.athlete_competition_entries%ROWTYPE;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
  INSERT INTO public.athlete_weigh_ins
    (id,weight,competition_id,athlete_id,license_no,weigh_in_status,
     measured_weight,declared_weight,category_confirmed,category_name,
     weigh_in_time,notes,auto_assignment_status,auto_assigned_category_name)
  VALUES
    (501,70,'30000000-0000-0000-0000-000000000001',
     '10000000-0000-0000-0000-000000000001','TKD-MASTER-001','passed',
     70,69,true,'Senior -68',now(),'','assigned','Senior -68');

  SELECT * INTO v_entry FROM public.athlete_competition_entries
   WHERE id='20000000-0000-0000-0000-000000000001';
  IF v_entry.weigh_in_status <> 'passed'
     OR v_entry.weigh_in_id <> 501
     OR v_entry.weigh_in_measured_weight <> 70
     OR v_entry.weigh_in_declared_weight <> 69
     OR v_entry.weigh_in_category_confirmed <> 'Senior -68'
     OR v_entry.weight_category <> 'Senior -68' THEN
    RAISE EXCEPTION 'Maître nested weigh-in sync did not update the expected fields';
  END IF;

  -- A direct client UPDATE is depth 1 and must not gain the nested-trigger exception.
  BEGIN
    UPDATE public.athlete_competition_entries SET payment_status='paid'
     WHERE id='20000000-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'Maître directly changed payment_status';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.athlete_competition_entries SET weigh_in_status='failed'
     WHERE id='20000000-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'Maître directly changed weigh-in fields outside the trigger';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.athlete_competition_entries
       SET weigh_in_status='passed', payment_status='paid'
     WHERE id='20000000-0000-0000-0000-000000000001';
    RAISE EXCEPTION 'Maître combined a permitted weigh-in field with a financial change';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$master_sync$;
RESET ROLE;

SET ROLE anon;
DO $anon$
BEGIN
  IF (SELECT count(*) FROM public.athlete_weigh_ins) <> 0
    THEN RAISE EXCEPTION 'Actual migration allows anonymous SELECT'; END IF;
  BEGIN
    INSERT INTO public.athlete_weigh_ins (id,weight) VALUES (999,80);
    RAISE EXCEPTION 'Actual migration allows anonymous INSERT';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$anon$;
RESET ROLE;

SELECT 'PHASE40A_ACTUAL_MIGRATION_PASSED: actual migration; CRUD role matrix; nested Maître sync; direct financial/workflow tampering denied' AS verdict;
