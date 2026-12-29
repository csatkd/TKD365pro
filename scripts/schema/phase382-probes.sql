BEGIN;
INSERT INTO auth.users(id) SELECT ('c1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,7)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase382.invalid','Synthetic '||n,(CASE WHEN n IN(1,2) THEN 'ligue' WHEN n IN(3,7) THEN 'federation' WHEN n IN(4,5) THEN 'arbitre' ELSE 'athlete' END)::public.federation_role,n<>7,false,false
 FROM generate_series(1,7)n JOIN auth.users ON id=('c1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,created_by) VALUES
 ('c2000000-0000-0000-0000-000000000001','A','c1000000-0000-0000-0000-000000000001'),
 ('c2000000-0000-0000-0000-000000000002','B','c1000000-0000-0000-0000-000000000002');
INSERT INTO public.athletes(id,user_id,name,license_no) VALUES
 ('c3000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000006','Synthetic A','P382-A'),
 ('c3000000-0000-0000-0000-000000000002',NULL,'Synthetic B','P382-B');
INSERT INTO public.kyorugi_registrations(competition_id,athlete_id,athlete_name,registration_status) VALUES
 ('c2000000-0000-0000-0000-000000000001','c3000000-0000-0000-0000-000000000001','A','approved'),
 ('c2000000-0000-0000-0000-000000000001','c3000000-0000-0000-0000-000000000002','B','pending');
INSERT INTO public.referee_assignments(competition_id,referee_id,discipline,assignment_status) VALUES
 ('c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000004','kyorugi','confirmed');
INSERT INTO public.referee_bouts(id,competition_id,bout_type,referee_id,red_athlete_id,red_athlete_name) VALUES
 ('c4000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001','kyorugi','c1000000-0000-0000-0000-000000000004','c3000000-0000-0000-0000-000000000001','A');
INSERT INTO public.kyorugi_match_pairings(id,competition_id,weight_category,age_category,gender,format,athlete1_name,athlete1_license) VALUES
 ('c5000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001','Fixture','Senior','H','knockout','A','P382-A');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.bout_events TO authenticated,anon;
CREATE POLICY phase382_probe_legacy ON public.bout_events FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $$
DECLARE c uuid:='c2000000-0000-0000-0000-000000000001'; other_c uuid:='c2000000-0000-0000-0000-000000000002'; a uuid:='c3000000-0000-0000-0000-000000000001'; pending uuid:='c3000000-0000-0000-0000-000000000002'; b uuid:='c4000000-0000-0000-0000-000000000001'; pairing uuid:='c5000000-0000-0000-0000-000000000001'; action uuid:='c6000000-0000-0000-0000-000000000001'; x jsonb; y jsonb; t text; t2 text; badge uuid; who uuid; affected int;
BEGIN
 PERFORM set_config('fixture.uid','c1000000-0000-0000-0000-000000000001',true);
 x:=public.phase382_issue_badges(c,ARRAY[a],now()-interval '1 day',now()+interval '1 day',ARRAY['Pesée']);t:=x->0->>'qr_token';
 IF t IS NULL OR t NOT LIKE 'tkd382:%' THEN RAISE EXCEPTION 'Missing badge'; END IF;
 BEGIN PERFORM public.phase382_issue_badges(c,ARRAY[a,pending],now(),now()+interval '1 day',ARRAY['Pesée']); RAISE EXCEPTION 'Pending batch accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase382_scan_badge(c,t,'G1','Pesée');
 IF x->>'status' IS DISTINCT FROM 'granted' OR x->'badge'->>'athlete_id' IS DISTINCT FROM a::text THEN RAISE EXCEPTION 'Atomic issue or scan failed'; END IF;
 x:=public.phase382_scan_badge(c,t,'G1','VIP');
 IF x->>'status' IS DISTINCT FROM 'denied' OR x->'badge' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Zone bypass'; END IF;
 PERFORM set_config('fixture.uid','c1000000-0000-0000-0000-000000000002',true);
 x:=public.phase382_scan_badge(other_c,t,'G1','Pesée');
 IF x->>'status' IS DISTINCT FROM 'unknown' OR x->'badge' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Foreign badge leaked'; END IF;
 BEGIN PERFORM public.phase382_badge_history(c); RAISE EXCEPTION 'Foreign history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','c1000000-0000-0000-0000-000000000001',true);
 x:=public.phase382_issue_badges(c,ARRAY[a],now(),now()+interval '1 day',ARRAY['Pesée']);t2:=x->0->>'qr_token';badge:=(x->0->>'id')::uuid;
 IF public.phase382_scan_badge(c,t,'G1','Pesée')->>'status' IS DISTINCT FROM 'denied' THEN RAISE EXCEPTION 'Old token active'; END IF;
 IF NOT public.phase382_revoke_badge(c,badge) OR public.phase382_scan_badge(c,t2,'G1','Pesée')->>'status' IS DISTINCT FROM 'denied' THEN RAISE EXCEPTION 'Revocation failed'; END IF;
 FOREACH who IN ARRAY ARRAY['c1000000-0000-0000-0000-000000000002'::uuid,'c1000000-0000-0000-0000-000000000005'::uuid,'c1000000-0000-0000-0000-000000000006'::uuid,'c1000000-0000-0000-0000-000000000007'::uuid] LOOP
  PERFORM set_config('fixture.uid',who::text,true);
  BEGIN PERFORM public.phase382_scan_badge(c,t,'G1','Pesée'); RAISE EXCEPTION 'Unauthorized scanner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.phase382_append_bout(action,c,b,NULL,'point','red',1,1,0,0,0,120,NULL); RAISE EXCEPTION 'Unauthorized journal'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 PERFORM set_config('fixture.uid','c1000000-0000-0000-0000-000000000004',true);
 x:=public.phase382_append_bout(action,c,b,NULL,'point','red',1,1,0,0,0,120,NULL);
 y:=public.phase382_append_bout(action,c,b,NULL,'point','red',1,1,0,0,0,120,NULL);
 IF x IS DISTINCT FROM y OR x->>'status' IS DISTINCT FROM 'applied' THEN RAISE EXCEPTION 'Replay failed'; END IF;
 BEGIN PERFORM public.phase382_append_bout(action,c,b,NULL,'point','red',2,2,0,0,0,120,NULL); RAISE EXCEPTION 'Changed replay'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN PERFORM public.phase382_append_bout(gen_random_uuid(),c,NULL,pairing,'point','red',1,1,0,0,0,120,NULL); RAISE EXCEPTION 'Unassigned pairing'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.bout_events SET note='fake'; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'Journal update'; END IF;
 DELETE FROM public.bout_events; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'Journal deletion'; END IF;
 BEGIN INSERT INTO public.bout_events(bout_id,competition_id,event_type) VALUES(b,c,'point'); RAISE EXCEPTION 'Direct journal insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','c1000000-0000-0000-0000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.bout_events) THEN RAISE EXCEPTION 'Foreign journal read'; END IF;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.bout_events) THEN RAISE EXCEPTION 'Anonymous journal read'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.bout_events)<>1 OR NOT EXISTS(SELECT 1 FROM public.bout_events WHERE recorded_by='c1000000-0000-0000-0000-000000000004' AND athlete_id='c3000000-0000-0000-0000-000000000001') THEN RAISE EXCEPTION 'Journal provenance'; END IF;
 IF (SELECT red_score FROM public.referee_bouts LIMIT 1)<>0 THEN RAISE EXCEPTION 'Official score mutated'; END IF;
END $$;
ROLLBACK;
SELECT 'PHASE382_PROBES_PASSED';
