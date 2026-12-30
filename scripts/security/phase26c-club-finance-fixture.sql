-- Isolated Phase 26C fixture. Synthetic schema reproducing the migration's RLS contracts.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
CREATE SCHEMA private;
CREATE TABLE public.clubs(id uuid PRIMARY KEY);
CREATE TABLE public.user_profiles(
 id uuid PRIMARY KEY, role text NOT NULL, club_id text,
 is_active boolean, account_locked boolean, is_super_admin boolean
);
INSERT INTO public.clubs VALUES
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002');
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
CREATE TABLE public.club_subscription_invoices(LIKE public.club_budgets INCLUDING ALL);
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
CREATE TABLE private.club_finance_permission_events(
 event_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,event_id uuid DEFAULT gen_random_uuid() UNIQUE NOT NULL,
 user_id uuid NOT NULL REFERENCES public.user_profiles(id),club_id uuid NOT NULL REFERENCES public.clubs(id),
 event_type text NOT NULL CHECK(event_type IN ('granted','revoked')),
 actor_id uuid NOT NULL REFERENCES public.user_profiles(id),reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ON private.club_finance_permission_events(user_id,club_id,event_no DESC);
ALTER TABLE private.club_finance_permission_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.club_finance_permission_events FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.reject_finance_event_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'append only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON private.club_finance_permission_events
 FOR EACH ROW EXECUTE FUNCTION private.reject_finance_event_mutation();
CREATE FUNCTION private.club_finance_permission_active(p_user_id uuid,p_club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT COALESCE((SELECT event_type='granted' FROM private.club_finance_permission_events
 WHERE user_id=p_user_id AND club_id=p_club_id ORDER BY event_no DESC LIMIT 1),false)
$$;
GRANT USAGE ON SCHEMA private TO authenticated;
-- Internal helper: executable only through the SECURITY DEFINER access checker.
CREATE FUNCTION private.club_finance_access(p_club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_club_id IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.role='club'
   AND p.is_active IS TRUE AND COALESCE(p.account_locked,false) IS FALSE
   AND NULLIF(btrim(p.club_id),'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   AND p.club_id::uuid=p_club_id AND EXISTS(SELECT 1 FROM public.clubs c WHERE c.id=p_club_id)
   AND private.club_finance_permission_active(p.id,p_club_id))
$$;
REVOKE ALL ON FUNCTION private.club_finance_access(uuid) FROM PUBLIC,anon;\nGRANT EXECUTE ON FUNCTION private.club_finance_access(uuid) TO authenticated;
CREATE FUNCTION public.grant_club_finance_permission(p_user_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); c uuid; e uuid;
BEGIN
 IF a IS NULL OR p_user_id IS NULL OR a=p_user_id OR length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 3 AND 1000
 OR NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=a AND is_super_admin IS TRUE AND is_active IS TRUE AND COALESCE(account_locked,false)=false)
 THEN RAISE EXCEPTION 'not authorized' USING ERRCODE='42501'; END IF;
 SELECT CASE WHEN NULLIF(btrim(club_id),'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN club_id::uuid END
 INTO c FROM public.user_profiles WHERE id=p_user_id AND role='club' AND is_active IS TRUE AND COALESCE(account_locked,false)=false FOR UPDATE;
 IF c IS NULL OR NOT EXISTS(SELECT 1 FROM public.clubs WHERE id=c) THEN RAISE EXCEPTION 'invalid target' USING ERRCODE='42501'; END IF;
 IF private.club_finance_permission_active(p_user_id,c) THEN RAISE EXCEPTION 'already active'; END IF;
 INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
 VALUES(p_user_id,c,'granted',a,btrim(p_reason)) RETURNING event_id INTO e; RETURN e;
END $$;
CREATE FUNCTION public.revoke_club_finance_permission(p_user_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=auth.uid(); c uuid; e uuid;
BEGIN
 IF a IS NULL OR p_user_id IS NULL OR a=p_user_id OR length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 3 AND 1000
 OR NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=a AND is_super_admin IS TRUE AND is_active IS TRUE AND COALESCE(account_locked,false)=false)
 THEN RAISE EXCEPTION 'not authorized' USING ERRCODE='42501'; END IF;
 SELECT CASE WHEN NULLIF(btrim(club_id),'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN club_id::uuid END
 INTO c FROM public.user_profiles WHERE id=p_user_id AND role='club' AND is_active IS TRUE AND COALESCE(account_locked,false)=false FOR UPDATE;
 IF c IS NULL OR NOT private.club_finance_permission_active(p_user_id,c) THEN RAISE EXCEPTION 'not active' USING ERRCODE='42501'; END IF;
 INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
 VALUES(p_user_id,c,'revoked',a,btrim(p_reason)) RETURNING event_id INTO e; RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.grant_club_finance_permission(uuid,text) FROM PUBLIC,anon,authenticated;\nGRANT EXECUTE ON FUNCTION public.grant_club_finance_permission(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.revoke_club_finance_permission(uuid,text) FROM PUBLIC,anon,authenticated;\nGRANT EXECUTE ON FUNCTION public.revoke_club_finance_permission(uuid,text) TO authenticated;

DO $$
DECLARE t text; p record;
BEGIN
 FOREACH t IN ARRAY ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'] LOOP
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,t);
  END LOOP;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (club_id IS NOT NULL AND private.club_finance_access(club_id))',t||'_s',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id))',t||'_i',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (club_id IS NOT NULL AND private.club_finance_access(club_id)) WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id))',t||'_u',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (club_id IS NOT NULL AND private.club_finance_access(club_id))',t||'_d',t);
 END LOOP;
END $$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
SELECT public.grant_club_finance_permission('20000000-0000-0000-0000-000000000004','approved financial staff');
DO $$
DECLARE actor uuid; allowed boolean; t text; n integer; rows integer;
BEGIN
 -- Federation, league, super-admin, other club, suspended, locked and unknown identities never inherit data access.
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
  EXECUTE format('INSERT INTO public.%I VALUES ($1,$2,$3,$4)',t)
   USING ('60000000-0000-0000-0000-'||lpad(array_position(ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'],t)::text,12,'0'))::uuid,
   '10000000-0000-0000-0000-000000000001'::uuid,
   '20000000-0000-0000-0000-000000000004'::uuid,'phase26c';
  EXECUTE format('SELECT count(*) FROM public.%I WHERE label=$1',t) INTO rows USING 'phase26c';
  IF rows<>1 THEN RAISE EXCEPTION 'insert/select failed: %',t; END IF;
  EXECUTE format('UPDATE public.%I SET label=$1 WHERE label=$2',t) USING 'updated','phase26c';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'update failed: %',t; END IF;
  EXECUTE format('DELETE FROM public.%I WHERE label=$1',t) USING 'updated';
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'delete failed: %',t; END IF;
  BEGIN
   EXECUTE format('INSERT INTO public.%I VALUES ($1,$2,$3,$4)',t)
    USING gen_random_uuid(),'10000000-0000-0000-0000-000000000002'::uuid,
    '20000000-0000-0000-0000-000000000004'::uuid,'cross-club';
   RAISE EXCEPTION 'cross-club insert unexpectedly succeeded: %',t;
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
 END LOOP;
 IF (SELECT count(*) FROM public.club_budgets)<>0 OR
    (SELECT count(*) FROM public.club_transactions)<>0 OR
    (SELECT count(*) FROM public.club_subscription_plans)<>0 OR
    (SELECT count(*) FROM public.club_subscription_invoices)<>0 THEN
  RAISE EXCEPTION 'legacy NULL rows exposed';
 END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false);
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
SELECT 'PHASE26C_FINANCE_RLS_PASSED: CRUD, identity matrix, grant/revoke, immutable history, 40 legacy NULL rows' AS verdict;
