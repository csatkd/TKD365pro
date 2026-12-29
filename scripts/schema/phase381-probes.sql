BEGIN;
INSERT INTO auth.users(id) SELECT ('b1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,6)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase381.invalid','Synthetic '||n,(CASE WHEN n IN(1,2) THEN 'ligue' WHEN n IN(3,6) THEN 'federation' WHEN n=4 THEN 'athlete' ELSE 'club' END)::public.federation_role,n<>6,false,false
 FROM generate_series(1,6)n JOIN auth.users ON id=('b1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.tkd_events(id,title,event_status,date_start,created_by) VALUES
 ('b2000000-0000-0000-0000-000000000001','Event A','publié',CURRENT_DATE,'b1000000-0000-0000-0000-000000000001'),
 ('b2000000-0000-0000-0000-000000000002','Event B','publié',CURRENT_DATE,'b1000000-0000-0000-0000-000000000002');
INSERT INTO public.athletes(id,user_id,name,license_no) VALUES ('b3000000-0000-0000-0000-000000000001','b1000000-0000-0000-0000-000000000004','Synthetic','P381-A');
INSERT INTO public.event_registrations(event_id,user_id,full_name,email,registration_status) VALUES
 ('b2000000-0000-0000-0000-000000000001','b1000000-0000-0000-0000-000000000004','Synthetic','athlete@phase381.invalid','approved'),
 ('b2000000-0000-0000-0000-000000000002','b1000000-0000-0000-0000-000000000004','Synthetic','athlete@phase381.invalid','pending');
INSERT INTO public.competitions(id,name,created_by) VALUES ('b4000000-0000-0000-0000-000000000001','Comp A','b1000000-0000-0000-0000-000000000001');
INSERT INTO public.competition_brackets(id,competition_id,category_name,is_generated,bracket_data,red_score,blue_score,winner_side)
VALUES ('b5000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000001','Category A',true,'{"rounds":[{"matches":[{}]}]}'::jsonb,NULL,NULL,NULL);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.event_checkins,public.bracket_approval_requests,public.competition_brackets TO authenticated,anon;
CREATE POLICY phase381_probe_event_legacy ON public.event_checkins FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
CREATE POLICY phase381_probe_draw_legacy ON public.bracket_approval_requests FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
CREATE POLICY phase381_probe_bracket_legacy ON public.competition_brackets FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $$
DECLARE owner uuid:='b1000000-0000-0000-0000-000000000001'; other uuid:='b1000000-0000-0000-0000-000000000002'; fed uuid:='b1000000-0000-0000-0000-000000000003'; athlete uuid:='b3000000-0000-0000-0000-000000000001'; e uuid:='b2000000-0000-0000-0000-000000000001'; other_e uuid:='b2000000-0000-0000-0000-000000000002'; c uuid:='b4000000-0000-0000-0000-000000000001'; b uuid:='b5000000-0000-0000-0000-000000000001'; x jsonb;y jsonb; req uuid; presence uuid; who uuid; affected int;
BEGIN
 FOREACH who IN ARRAY ARRAY[other,'b1000000-0000-0000-0000-000000000004'::uuid,'b1000000-0000-0000-0000-000000000005'::uuid,'b1000000-0000-0000-0000-000000000006'::uuid] LOOP
  PERFORM set_config('fixture.uid',who::text,true);
  BEGIN PERFORM public.phase381_event_arrive(e,athlete,'Général','qr',NULL); RAISE EXCEPTION 'Unauthorized event'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.phase381_submit_draw(c,b,'{"rounds":[{"matches":[{}]}]}'); RAISE EXCEPTION 'Unauthorized draw'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 PERFORM set_config('fixture.uid',owner::text,true);
 x:=public.phase381_event_arrive(e,athlete,'Général','qr',NULL);presence:=(x->>'id')::uuid;
 IF x->>'status' IS DISTINCT FROM 'applied' OR presence IS NULL THEN RAISE EXCEPTION 'Check-in failed'; END IF;
 y:=public.phase381_event_arrive(e,athlete,'Général','manual',NULL);
 IF y->>'status' IS DISTINCT FROM 'already_present' OR y->>'id' IS DISTINCT FROM x->>'id' THEN RAISE EXCEPTION 'Duplicate active presence'; END IF;
 UPDATE public.event_checkins SET notes='forged'; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'Direct event update'; END IF;
 BEGIN INSERT INTO public.event_checkins(event_id,athlete_id,athlete_name,license_no) VALUES(e,athlete,'Fake','Fake'); RAISE EXCEPTION 'Direct event insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase381_submit_draw(c,b,'{}'); RAISE EXCEPTION 'Stale draw accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 x:=public.phase381_submit_draw(c,b,'{"rounds":[{"matches":[{}]}]}'); req:=(x->>'id')::uuid;
 y:=public.phase381_submit_draw(c,b,'{"rounds":[{"matches":[{}]}]}');
 IF x IS DISTINCT FROM y OR req IS NULL THEN RAISE EXCEPTION 'Draw replay changed'; END IF;
 BEGIN UPDATE public.competition_brackets SET publication_status='published' WHERE id=b; RAISE EXCEPTION 'Direct publication accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.competition_brackets WHERE id=b; RAISE EXCEPTION 'Submitted draw deleted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase381_publish_draw(c,b,req); RAISE EXCEPTION 'League publication accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',other::text,true);
 IF EXISTS(SELECT 1 FROM public.event_checkins) OR EXISTS(SELECT 1 FROM public.bracket_approval_requests) THEN RAISE EXCEPTION 'Foreign league read'; END IF;
 BEGIN PERFORM public.phase381_event_arrive(other_e,athlete,'Général','qr',NULL); RAISE EXCEPTION 'Pending registration accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase381_event_leave(other_e,presence); RAISE EXCEPTION 'Wrong event checkout'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('fixture.uid',fed::text,true);
 x:=public.phase381_event_leave(e,presence);y:=public.phase381_event_leave(e,presence);
 IF x->>'status' IS DISTINCT FROM 'applied' OR y->>'status' IS DISTINCT FROM 'already_left' THEN RAISE EXCEPTION 'Checkout failed'; END IF;
 x:=public.phase381_publish_draw(c,b,req);y:=public.phase381_publish_draw(c,b,req);
 IF x IS DISTINCT FROM y OR x->>'status' IS DISTINCT FROM 'applied' OR x->>'published_at' IS NULL THEN RAISE EXCEPTION 'Publication failed'; END IF;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.event_checkins) OR EXISTS(SELECT 1 FROM public.bracket_approval_requests) THEN RAISE EXCEPTION 'Anonymous read'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM public.event_checkins)<>1 OR (SELECT count(*) FROM public.bracket_approval_requests)<>1 THEN RAISE EXCEPTION 'Duplicate rows'; END IF; END $$;
ROLLBACK;
SELECT 'PHASE381_PROBES_PASSED';
