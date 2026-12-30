-- Isolated Phase 26C fixture: applies the actual proposed migration to a minimal
-- source-derived schema. The cluster is created by run-rls-fixture.mjs only.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;

CREATE TABLE public.clubs(id uuid PRIMARY KEY);
CREATE TABLE public.user_profiles(
 id uuid PRIMARY KEY, role text NOT NULL, club_id text,
 is_active boolean, account_locked boolean, is_super_admin boolean
);
INSERT INTO public.clubs VALUES
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002');
CREATE TABLE public.club_members(id uuid PRIMARY KEY,club_id uuid NOT NULL REFERENCES public.clubs(id));
INSERT INTO public.club_members VALUES
 ('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
 ('70000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
INSERT INTO public.user_profiles VALUES
 ('20000000-0000-0000-0000-000000000001','superadmin',NULL,true,false,true),
 ('20000000-0000-0000-0000-000000000002','federation',NULL,true,false,false),
 ('20000000-0000-0000-0000-000000000003','ligue',NULL,true,false,false),
 ('20000000-0000-0000-0000-000000000004','club','10000000-0000-0000-0000-000000000001',true,false,false),
 ('20000000-0000-0000-0000-000000000005','club','10000000-0000-0000-0000-000000000001',true,false,false),
 ('20000000-0000-0000-0000-000000000006','club','10000000-0000-0000-0000-000000000002',true,false,false),
 ('20000000-0000-0000-0000-000000000007','club','10000000-0000-0000-0000-000000000001',false,false,false),
 ('20000000-0000-0000-0000-000000000008','club','10000000-0000-0000-0000-000000000001',true,true,false),
 ('20000000-0000-0000-0000-000000000009','unknown','10000000-0000-0000-0000-000000000001',true,false,false);

CREATE TABLE public.club_budgets(id uuid PRIMARY KEY,club_id uuid,created_by uuid,label text);
CREATE TABLE public.club_transactions(LIKE public.club_budgets INCLUDING ALL);
CREATE TABLE public.club_subscription_plans(LIKE public.club_budgets INCLUDING ALL);
CREATE TABLE public.club_subscription_invoices(
 id uuid PRIMARY KEY,club_id uuid,created_by uuid,label text,
 member_id uuid REFERENCES public.club_members(id),
 plan_id uuid REFERENCES public.club_subscription_plans(id) ON DELETE CASCADE
);
INSERT INTO public.club_subscription_plans(id,club_id,created_by,label)
VALUES('50000000-0000-0000-0000-000000000100',
 '10000000-0000-0000-0000-000000000001',
 '20000000-0000-0000-0000-000000000001','plan-with-history');
INSERT INTO public.club_budgets
 SELECT ('30000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,NULL,
        '20000000-0000-0000-0000-000000000007'::uuid,'legacy budget '||n FROM generate_series(1,10) n;
INSERT INTO public.club_transactions
 SELECT ('40000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,NULL,
        '20000000-0000-0000-0000-000000000007'::uuid,'legacy transaction '||n FROM generate_series(1,27) n;
INSERT INTO public.club_subscription_plans
 SELECT ('50000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,NULL,
        '20000000-0000-0000-0000-000000000007'::uuid,'legacy plan '||n FROM generate_series(1,3) n;

GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.club_budgets,public.club_transactions,
 public.club_subscription_plans,public.club_subscription_invoices TO authenticated;
-- Seed a legacy permissive policy on each table: migration must remove every
-- permissive policy, not merely add a restrictive one beside it.
ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY legacy_open ON public.club_budgets FOR ALL TO authenticated USING(true) WITH CHECK(true);
CREATE POLICY legacy_open ON public.club_transactions FOR ALL TO authenticated USING(true) WITH CHECK(true);
CREATE POLICY legacy_open ON public.club_subscription_plans FOR ALL TO authenticated USING(true) WITH CHECK(true);
CREATE POLICY legacy_open ON public.club_subscription_invoices FOR ALL TO authenticated USING(true) WITH CHECK(true);

-- Model the existing same-club member DELETE path for a non-finance Club user.
ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON public.club_members TO authenticated;
CREATE POLICY fixture_member_select_scoped ON public.club_members
  FOR SELECT TO authenticated
  USING (club_id='10000000-0000-0000-0000-000000000001');
CREATE POLICY fixture_member_delete_scoped ON public.club_members
  FOR DELETE TO authenticated
  USING (club_id='10000000-0000-0000-0000-000000000001');

-- Anonymous requests must fail at the SQL privilege boundary as well as RLS.
-- This verifies the anon role is not accidentally granted table or RPC access.
-- Apply the real Phase 26C migration file inside this disposable cluster.
\ir ../../supabase/fixes/20261230_phase26c_club_finance_permission.sql

SET ROLE anon;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'] LOOP
  BEGIN
   EXECUTE format('SELECT count(*) FROM public.%I',t);
   RAISE EXCEPTION 'anonymous SELECT unexpectedly succeeded: %',t;
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
 END LOOP;
 BEGIN
  PERFORM public.grant_club_finance_permission(
   '20000000-0000-0000-0000-000000000004','anonymous attempt');
  RAISE EXCEPTION 'anonymous grant RPC unexpectedly succeeded';
 EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
SELECT public.grant_club_finance_permission('20000000-0000-0000-0000-000000000004','approved financial staff');
-- RPC negative cases: only an active, unlocked super-admin may grant/revoke.
DO $rpc_grant_negative_cases$
BEGIN
  BEGIN
    PERFORM public.grant_club_finance_permission('20000000-0000-0000-0000-000000000001','self grant');
    RAISE EXCEPTION 'self grant unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
  BEGIN
    PERFORM public.grant_club_finance_permission('20000000-0000-0000-0000-000000000004','duplicate grant');
    RAISE EXCEPTION 'duplicate grant unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN NULL; END;
  BEGIN
    PERFORM public.grant_club_finance_permission('20000000-0000-0000-0000-000000000009','unknown role target');
    RAISE EXCEPTION 'unknown-role target grant unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    PERFORM public.grant_club_finance_permission('20000000-0000-0000-0000-000000000007','inactive target');
    RAISE EXCEPTION 'inactive target grant unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    PERFORM public.grant_club_finance_permission('20000000-0000-0000-0000-000000000008','locked target');
    RAISE EXCEPTION 'locked target grant unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    PERFORM public.revoke_club_finance_permission('99999999-0000-0000-0000-000000000099','missing target');
    RAISE EXCEPTION 'missing target revoke unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
END $rpc_grant_negative_cases$;
-- The RPC must reject an otherwise valid super-admin when inactive or locked.
RESET ROLE;
UPDATE public.user_profiles SET is_active=false
 WHERE id='20000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $inactive_superadmin$
BEGIN
  BEGIN
    PERFORM public.grant_club_finance_permission('20000000-0000-0000-0000-000000000005','inactive actor');
    RAISE EXCEPTION 'inactive super-admin grant unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
END $inactive_superadmin$;
RESET ROLE;
UPDATE public.user_profiles SET is_active=true, account_locked=true
 WHERE id='20000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $locked_superadmin$
BEGIN
  BEGIN
    PERFORM public.revoke_club_finance_permission('20000000-0000-0000-0000-000000000004','locked actor');
    RAISE EXCEPTION 'locked super-admin revoke unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
END $locked_superadmin$;
RESET ROLE;
UPDATE public.user_profiles SET account_locked=false
 WHERE id='20000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);

DO $phase26c_acl$
DECLARE actor uuid; allowed boolean; t text; n integer; rows integer;
BEGIN
 IF current_setting('server_version_num')::integer >= 170000 THEN
  FOREACH t IN ARRAY ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'] LOOP
   IF has_table_privilege('authenticated',format('public.%I',t),'MAINTAIN') THEN
    RAISE EXCEPTION 'authenticated retains MAINTAIN on %',t;
   END IF;
  END LOOP;
 END IF;
 IF NOT has_schema_privilege('authenticated','private','USAGE')
    OR has_schema_privilege('authenticated','private','CREATE') THEN
  RAISE EXCEPTION 'private schema must grant USAGE only to authenticated';
 END IF;
 IF NOT has_function_privilege('authenticated','private.club_finance_access(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','private.club_finance_permission_active(uuid,uuid)','EXECUTE') THEN
  RAISE EXCEPTION 'private function execution grants are too broad or missing';
 END IF;
 FOR actor,allowed IN SELECT * FROM (VALUES
  ('20000000-0000-0000-0000-000000000001'::uuid,false),
  ('20000000-0000-0000-0000-000000000002'::uuid,false),
  ('20000000-0000-0000-0000-000000000003'::uuid,false),
  ('20000000-0000-0000-0000-000000000004'::uuid,true),
  ('20000000-0000-0000-0000-000000000005'::uuid,false),
  ('20000000-0000-0000-0000-000000000006'::uuid,false),
  ('20000000-0000-0000-0000-000000000007'::uuid,false),
  ('20000000-0000-0000-0000-000000000008'::uuid,false),
  ('20000000-0000-0000-0000-000000000009'::uuid,false)
 ) v(id,ok) LOOP
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  IF private.club_finance_access('10000000-0000-0000-0000-000000000001') IS DISTINCT FROM allowed THEN
   RAISE EXCEPTION 'identity matrix failed: %',actor;
  END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
 BEGIN
  PERFORM public.grant_club_finance_permission('20000000-0000-0000-0000-000000000005','not authorized');
  RAISE EXCEPTION 'federation grant unexpectedly succeeded';
 EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',true);
 FOREACH t IN ARRAY ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'] LOOP
  EXECUTE format('INSERT INTO public.%I (id,club_id,created_by,label) VALUES ($1,$2,$3,$4)',t)
   USING ('60000000-0000-0000-0000-'||lpad(array_position(ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'],t)::text,12,'0'))::uuid,
   '10000000-0000-0000-0000-000000000001'::uuid,
   '20000000-0000-0000-0000-000000000004'::uuid,'phase26c';
  EXECUTE format('SELECT count(*) FROM public.%I WHERE label=$1',t) INTO rows USING 'phase26c';
  IF rows<>1 THEN RAISE EXCEPTION 'insert/select failed: %',t; END IF;

  -- Exercise the actual table policies for every denied identity, not only
  -- the SECURITY DEFINER predicate. Seed one protected row as the grantee.
  EXECUTE format('INSERT INTO public.%I (id,club_id,created_by,label) VALUES ($1,$2,$3,$4)',t)
   USING gen_random_uuid(),
   '10000000-0000-0000-0000-000000000001'::uuid,
   '20000000-0000-0000-0000-000000000004'::uuid,'restricted';
  FOR actor IN SELECT id FROM (VALUES
    ('20000000-0000-0000-0000-000000000001'::uuid),
    ('20000000-0000-0000-0000-000000000002'::uuid),
    ('20000000-0000-0000-0000-000000000003'::uuid),
    ('20000000-0000-0000-0000-000000000005'::uuid),
    ('20000000-0000-0000-0000-000000000006'::uuid),
    ('20000000-0000-0000-0000-000000000007'::uuid),
    ('20000000-0000-0000-0000-000000000008'::uuid),
    ('20000000-0000-0000-0000-000000000009'::uuid)
  ) AS denied(id)
  LOOP
   PERFORM set_config('request.jwt.claim.sub',actor::text,true);
   EXECUTE format('SELECT count(*) FROM public.%I WHERE label=$1',t) INTO rows USING 'restricted';
   IF rows<>0 THEN RAISE EXCEPTION 'unauthorized SELECT exposed row: %, %',t,actor; END IF;
   EXECUTE format('UPDATE public.%I SET label=$1 WHERE label=$2',t) USING 'tampered','restricted';
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>0 THEN RAISE EXCEPTION 'unauthorized UPDATE changed row: %, %',t,actor; END IF;
   EXECUTE format('DELETE FROM public.%I WHERE label=$1',t) USING 'restricted';
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>0 THEN RAISE EXCEPTION 'unauthorized DELETE changed row: %, %',t,actor; END IF;
   BEGIN
    EXECUTE format('INSERT INTO public.%I (id,club_id,created_by,label) VALUES ($1,$2,$3,$4)',t)
     USING gen_random_uuid(),'10000000-0000-0000-0000-000000000001'::uuid,
     actor,'unauthorized-insert';
    RAISE EXCEPTION 'unauthorized INSERT unexpectedly succeeded: %, %',t,actor;
   EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',true);
  EXECUTE format('DELETE FROM public.%I WHERE label=$1',t) USING 'restricted';

  BEGIN
   EXECUTE format('UPDATE public.%I SET club_id=$1 WHERE label=$2',t)
    USING '10000000-0000-0000-0000-000000000002'::uuid,'phase26c';
   RAISE EXCEPTION 'club reassignment unexpectedly succeeded: %',t;
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  EXECUTE format('SELECT count(*) FROM public.%I WHERE label=$1 AND club_id=$2',t) INTO rows
   USING 'phase26c','10000000-0000-0000-0000-000000000001'::uuid;
  IF rows<>1 THEN RAISE EXCEPTION 'failed update changed ownership: %',t; END IF;
  EXECUTE format('UPDATE public.%I SET label=$1 WHERE label=$2',t) USING 'updated','phase26c';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'update failed: %',t; END IF;
  EXECUTE format('DELETE FROM public.%I WHERE label=$1',t) USING 'updated';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'delete failed: %',t; END IF;
  BEGIN
   EXECUTE format('INSERT INTO public.%I (id,club_id,created_by,label) VALUES ($1,$2,$3,$4)',t)
    USING gen_random_uuid(),'10000000-0000-0000-0000-000000000002'::uuid,
    '20000000-0000-0000-0000-000000000004'::uuid,'cross-club';
   RAISE EXCEPTION 'cross-club insert unexpectedly succeeded: %',t;
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
 END LOOP;
 -- Invoice tenant must be derived/validated against the referenced member.
 INSERT INTO public.club_subscription_invoices(id,club_id,created_by,label,member_id)
 VALUES(gen_random_uuid(),'10000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000004','invoice-same-club',
   '70000000-0000-0000-0000-000000000001');
 INSERT INTO public.club_subscription_invoices(id,club_id,created_by,label,member_id)
 VALUES(gen_random_uuid(),NULL,'20000000-0000-0000-0000-000000000004',
   'invoice-derived-club','70000000-0000-0000-0000-000000000001');
 IF NOT EXISTS (SELECT 1 FROM public.club_subscription_invoices
   WHERE label='invoice-derived-club'
     AND club_id='10000000-0000-0000-0000-000000000001') THEN
  RAISE EXCEPTION 'invoice club_id was not derived from member';
 END IF;
 BEGIN
  UPDATE public.club_subscription_invoices SET member_id='70000000-0000-0000-0000-000000000002'
  WHERE label='invoice-same-club';
  RAISE EXCEPTION 'cross-club invoice/member update unexpectedly succeeded';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
 BEGIN
  INSERT INTO public.club_subscription_invoices(id,club_id,created_by,label,member_id)
  VALUES(gen_random_uuid(),'10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000004','invoice-cross-club',
    '70000000-0000-0000-0000-000000000002');
  RAISE EXCEPTION 'cross-club invoice/member association unexpectedly succeeded';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;

 -- Keep invoice-same-club linked until the member reassignment trigger is tested.
DELETE FROM public.club_subscription_invoices WHERE label='invoice-derived-club';
 -- Verify the migration removed the permissive policy from all four tables.
 IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public'
   AND tablename IN ('club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices')
   AND policyname='legacy_open') THEN RAISE EXCEPTION 'legacy permissive policy survived'; END IF;
 IF (SELECT count(*) FROM public.club_budgets WHERE club_id IS NULL)<>0 OR
    (SELECT count(*) FROM public.club_transactions WHERE club_id IS NULL)<>0 OR
    (SELECT count(*) FROM public.club_subscription_plans WHERE club_id IS NULL)<>0 OR
    (SELECT count(*) FROM public.club_subscription_invoices WHERE club_id IS NULL)<>0 THEN
  RAISE EXCEPTION 'legacy NULL rows exposed';
 END IF;
END $phase26c_acl$;

-- Restore the fixture owner before trigger-only historical invoice checks.
RESET ROLE;

-- Test the member/invoice integrity trigger as the fixture owner. This is not
-- an RLS policy test on club_members; authenticated must not gain member UPDATE.
-- Verify that a plan referenced by an invoice cannot cascade-delete
-- historical invoice data. The plan row is intentionally retained.
INSERT INTO public.club_subscription_invoices(id,club_id,created_by,label,plan_id)
VALUES(gen_random_uuid(),'10000000-0000-0000-0000-000000000001',
 '20000000-0000-0000-0000-000000000001','invoice-plan-linked',
 '50000000-0000-0000-0000-000000000100');
DO $plan_delete_guard$
BEGIN
  BEGIN
    DELETE FROM public.club_subscription_plans
    WHERE id='50000000-0000-0000-0000-000000000100';
    RAISE EXCEPTION 'plan with invoices was unexpectedly deleted';
  EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
  IF NOT EXISTS (SELECT 1 FROM public.club_subscription_invoices
    WHERE label='invoice-plan-linked'
      AND plan_id='50000000-0000-0000-0000-000000000100') THEN
    RAISE EXCEPTION 'invoice was lost after denied plan deletion';
  END IF;
END $plan_delete_guard$;
DELETE FROM public.club_subscription_invoices WHERE label='invoice-plan-linked';

-- A same-club Club account without finance permission must not be able to
-- cascade-delete invoices by deleting their member row.
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000005',false);
DO $member_delete_guard$
BEGIN
  BEGIN
    DELETE FROM public.club_members
    WHERE id='70000000-0000-0000-0000-000000000001';
    -- Use a distinct SQLSTATE so this assertion cannot be mistaken for the
    -- integrity trigger's expected 23514 rejection.
    RAISE EXCEPTION 'member with invoices was unexpectedly deleted'
      USING ERRCODE = 'P0001';
  EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
END $member_delete_guard$;
RESET ROLE;

-- Verify the invoice as fixture owner: the authenticated Club user has no
-- finance permission, so RLS correctly hides the invoice from that identity.
DO $member_delete_owner_check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.club_subscription_invoices
    WHERE label='invoice-same-club'
      AND member_id='70000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'invoice was lost after denied member deletion';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.club_members
    WHERE id='70000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'member was deleted despite linked invoice';
  END IF;
END $member_delete_owner_check$;

-- The preceding CRUD matrix runs as authenticated; restore the fixture owner
-- for this trigger-specific check, then re-enter authenticated for the RPC.
DO $member_reassignment_guard$
BEGIN
 BEGIN
  UPDATE public.club_members SET club_id='10000000-0000-0000-0000-000000000002'
  WHERE id='70000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'member with invoices was unexpectedly reassigned across clubs';
 EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
 IF NOT EXISTS (SELECT 1 FROM public.club_members
   WHERE id='70000000-0000-0000-0000-000000000001'
     AND club_id='10000000-0000-0000-0000-000000000001') THEN
  RAISE EXCEPTION 'member club changed despite linked invoices';
 END IF;
END $member_reassignment_guard$;
DELETE FROM public.club_subscription_invoices WHERE label='invoice-same-club';
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);

-- A profile move automatically revokes the old club grant, which must remain
-- revoked even if the profile later returns to that club.
SET ROLE authenticated;
SELECT public.grant_club_finance_permission(
 '20000000-0000-0000-0000-000000000005','profile move regression fixture');
RESET ROLE;
UPDATE public.user_profiles
 SET club_id='10000000-0000-0000-0000-000000000002'
 WHERE id='20000000-0000-0000-0000-000000000005';
DO $profile_move_check$
BEGIN
 IF private.club_finance_permission_active(
   '20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001') THEN
  RAISE EXCEPTION 'profile move did not revoke former-club finance permission';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM private.club_finance_permission_events
   WHERE user_id='20000000-0000-0000-0000-000000000005'
     AND club_id='10000000-0000-0000-0000-000000000001'
     AND event_type='revoked' AND actor_id='20000000-0000-0000-0000-000000000001'
     AND reason LIKE 'Automatically revoked:%') THEN
  RAISE EXCEPTION 'system revocation event was not audited as an automatic event';
 END IF;
END $profile_move_check$;
UPDATE public.user_profiles
 SET club_id='10000000-0000-0000-0000-000000000001'
 WHERE id='20000000-0000-0000-0000-000000000005';
DO $profile_return_check$
BEGIN
 IF private.club_finance_permission_active(
   '20000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001') THEN
  RAISE EXCEPTION 'stale former-club permission reactivated after profile returned';
 END IF;
END $profile_return_check$;
SET ROLE authenticated;
SELECT public.revoke_club_finance_permission('20000000-0000-0000-0000-000000000004','access no longer required');
RESET ROLE;

DO $$
BEGIN
 IF (SELECT count(*) FROM private.club_finance_permission_events WHERE user_id='20000000-0000-0000-0000-000000000004')<>2
 OR private.club_finance_permission_active('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001')
 THEN RAISE EXCEPTION 'revocation or append-only history failure'; END IF;
 BEGIN
  UPDATE private.club_finance_permission_events SET reason='tampered' WHERE event_no=1;
  RAISE EXCEPTION 'history update unexpectedly succeeded';
 EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
 IF (SELECT count(*) FROM public.club_budgets WHERE club_id IS NULL)<>10
 OR (SELECT count(*) FROM public.club_transactions WHERE club_id IS NULL)<>27
 OR (SELECT count(*) FROM public.club_subscription_plans WHERE club_id IS NULL)<>3
 OR (SELECT count(*) FROM public.club_subscription_invoices WHERE club_id IS NULL)<>0
 THEN RAISE EXCEPTION 'legacy row counts changed'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
DO $rpc_revoke_repeat$
BEGIN
  BEGIN
    PERFORM public.revoke_club_finance_permission('20000000-0000-0000-0000-000000000004','repeat revoke');
    RAISE EXCEPTION 'repeated revoke unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23514' THEN NULL; END;
END $rpc_revoke_repeat$;
RESET ROLE;

SELECT 'PHASE26C_FINANCE_RLS_PASSED: actual migration, CRUD, identity matrix, grant/revoke, immutable history, 40 legacy NULL rows' AS verdict;
