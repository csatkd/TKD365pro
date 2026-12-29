BEGIN;
INSERT INTO auth.users(id) SELECT ('a1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,7)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase38.invalid','Synthetic '||n,
 (CASE WHEN n IN (1,2) THEN 'ligue' WHEN n IN (3,7) THEN 'federation' WHEN n=4 THEN 'arbitre' WHEN n=5 THEN 'club' ELSE 'athlete' END)::public.federation_role,
 n<>7,false,false FROM generate_series(1,7)n JOIN auth.users ON id=('a1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,created_by) VALUES
 ('a2000000-0000-0000-0000-000000000001','A','a1000000-0000-0000-0000-000000000001'),
 ('a2000000-0000-0000-0000-000000000002','B','a1000000-0000-0000-0000-000000000002');
INSERT INTO public.athletes(id,user_id,name,license_no) VALUES ('a3000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000006','Synthetic','P38-A');
INSERT INTO public.athlete_competition_entries(id,athlete_id,competition_id,entry_status,discipline) VALUES
 ('a4000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','pending','poomsae'),
 ('a4000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002','pending','poomsae');
INSERT INTO public.kyorugi_registrations(id,competition_id,athlete_id,athlete_name,registration_status) VALUES
 ('a4000000-0000-0000-0000-000000000003','a2000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001','Synthetic','approved');
-- Prove restrictive policies defeat historical broad grants/policies.
GRANT SELECT,INSERT,UPDATE,DELETE ON public.competition_attendance TO authenticated,anon;
CREATE POLICY phase38_probe_legacy ON public.competition_attendance FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $$
DECLARE a uuid:='a1000000-0000-0000-0000-000000000001'; b uuid:='a1000000-0000-0000-0000-000000000002'; fed uuid:='a1000000-0000-0000-0000-000000000003'; c uuid:='a2000000-0000-0000-0000-000000000001'; e uuid:='a4000000-0000-0000-0000-000000000001'; other uuid:='a4000000-0000-0000-0000-000000000002'; k uuid:='a4000000-0000-0000-0000-000000000003'; action uuid:='a5000000-0000-0000-0000-000000000001'; action2 uuid:='a5000000-0000-0000-0000-000000000002'; x jsonb; y jsonb; identity uuid; affected int;
BEGIN
 FOREACH identity IN ARRAY ARRAY[b,'a1000000-0000-0000-0000-000000000004'::uuid,'a1000000-0000-0000-0000-000000000005'::uuid,'a1000000-0000-0000-0000-000000000006'::uuid,'a1000000-0000-0000-0000-000000000007'::uuid] LOOP
  PERFORM set_config('fixture.uid',identity::text,true);
  BEGIN PERFORM public.phase38_sync_attendance(identity,action,c,e,'athlete_competition_entries','poomsae','checked_in',false,NULL,NULL); RAISE EXCEPTION 'Unauthorized attendance'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 PERFORM set_config('fixture.uid',a::text,true);
 BEGIN PERFORM public.phase38_sync_attendance(b,action,c,e,'athlete_competition_entries','poomsae','checked_in',false,NULL,NULL); RAISE EXCEPTION 'Impersonation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase38_sync_attendance(a,action,c,other,'athlete_competition_entries','poomsae','checked_in',false,NULL,NULL); RAISE EXCEPTION 'Foreign competition entry accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.phase38_sync_attendance(a,action,c,e,'athlete_competition_entries','kyorugi','checked_in',false,NULL,NULL); RAISE EXCEPTION 'Wrong discipline accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN INSERT INTO public.competition_attendance(competition_id,entry_id,discipline) VALUES(c,e,'poomsae'); RAISE EXCEPTION 'Direct insertion accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase38_sync_attendance(a,action,c,e,'athlete_competition_entries','poomsae','checked_in',false,NULL,NULL);
 IF x->>'status' IS DISTINCT FROM 'applied' OR x->>'marked_at' IS NULL THEN RAISE EXCEPTION 'Missing receipt'; END IF;
 y:=public.phase38_sync_attendance(a,action,c,e,'athlete_competition_entries','poomsae','checked_in',false,NULL,NULL);
 IF x IS DISTINCT FROM y THEN RAISE EXCEPTION 'Replay not idempotent'; END IF;
 BEGIN PERFORM public.phase38_sync_attendance(a,action,c,e,'athlete_competition_entries','poomsae','absent',false,NULL,NULL); RAISE EXCEPTION 'Changed replay applied'; EXCEPTION WHEN unique_violation THEN NULL; END;
 UPDATE public.competition_attendance SET attendance_status='absent'; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'Direct update accepted'; END IF;
 DELETE FROM public.competition_attendance; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'Direct deletion accepted'; END IF;
 PERFORM set_config('fixture.uid',fed::text,true);
 y:=public.phase38_sync_attendance(fed,action2,c,e,'athlete_competition_entries','poomsae','absent',false,NULL,NULL);
 IF y->>'status' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'Stale base accepted'; END IF;
 y:=public.phase38_sync_attendance(fed,action2,c,e,'athlete_competition_entries','poomsae','absent',true,'checked_in',(x->>'marked_at')::timestamptz);
 IF y->>'status' IS DISTINCT FROM 'applied' THEN RAISE EXCEPTION 'Valid CAS denied'; END IF;
 IF public.phase38_sync_attendance(fed,'a5000000-0000-0000-0000-000000000003',c,k,'kyorugi_registrations','kyorugi','checked_in',false,NULL,NULL)->>'status' IS DISTINCT FROM 'applied' THEN RAISE EXCEPTION 'Kyorugi route denied'; END IF;
 PERFORM set_config('fixture.uid',a::text,true);
 IF public.phase38_sync_attendance(a,action,c,e,'athlete_competition_entries','poomsae','checked_in',false,NULL,NULL)->>'status' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'Old replay overwrote newer state'; END IF;
 PERFORM set_config('fixture.uid',b::text,true);
 IF EXISTS(SELECT 1 FROM public.competition_attendance) THEN RAISE EXCEPTION 'Foreign league read'; END IF;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.competition_attendance) THEN RAISE EXCEPTION 'Anonymous attendance read'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM public.competition_attendance)<>2 OR (SELECT count(*) FROM public.phase38_attendance_receipts)<>3 THEN RAISE EXCEPTION 'Attendance receipt count mismatch'; END IF; END $$;
ROLLBACK;
SELECT 'PHASE38_ATTENDANCE_PROBES_PASSED';
