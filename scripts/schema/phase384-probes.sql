BEGIN;
INSERT INTO auth.users(id) SELECT ('e1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,6)n;
INSERT INTO public.clubs(id,name,code) VALUES ('e3000000-0000-0000-0000-000000000001','Club A','P384-A');
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer,club_id)
 SELECT id,n::text||'@phase384.invalid','Synthetic '||n,(CASE WHEN n IN(1,2) THEN 'ligue' WHEN n IN(3,4,6) THEN 'federation' ELSE 'club' END)::public.federation_role,n<>6,false,false,CASE WHEN n=5 THEN 'e3000000-0000-0000-0000-000000000001' END
 FROM generate_series(1,6)n JOIN auth.users ON id=('e1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,created_by) VALUES
 ('e2000000-0000-0000-0000-000000000001','A','e1000000-0000-0000-0000-000000000001'),
 ('e2000000-0000-0000-0000-000000000002','B','e1000000-0000-0000-0000-000000000002');
INSERT INTO public.competition_workflow_states(competition_id,phase) SELECT id,'results' FROM public.competitions;
UPDATE public.competition_workflow_states SET phase='scoring' WHERE competition_id='e2000000-0000-0000-0000-000000000002';
INSERT INTO public.referee_bouts(id,competition_id,bout_status,category_name,red_athlete_name,blue_athlete_name,winner) VALUES ('e4000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000002','completed','Fixture','Red','Blue','red');
INSERT INTO public.bracket_matches(id,competition_id,category_name,round_number,match_position) VALUES ('e4000000-0000-0000-0000-000000000003','e2000000-0000-0000-0000-000000000002','Fixture',2,1);
INSERT INTO public.bracket_matches(id,competition_id,category_name,round_number,match_position,athlete1_name,athlete2_name,bout_id,next_match_id) VALUES ('e4000000-0000-0000-0000-000000000002','e2000000-0000-0000-0000-000000000002','Fixture',1,1,'Red','Blue','e4000000-0000-0000-0000-000000000001','e4000000-0000-0000-0000-000000000003');
INSERT INTO public.competition_athlete_registrations(competition_id,athlete_name,club_id,registration_status) VALUES ('e2000000-0000-0000-0000-000000000001','Athlete A','e3000000-0000-0000-0000-000000000001','approved');
INSERT INTO public.competition_final_results(id,competition_id,category_name,athlete_name,final_rank,medal,total_score,publish_status) VALUES ('e5000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001','Fixture','Red',1,'gold',12,'draft');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.competition_protests,public.formal_appeal_timeline_events,public.leaderboard_publish_log TO authenticated,anon;
CREATE POLICY phase384_probe_claim ON public.competition_protests FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
CREATE POLICY phase384_probe_timeline ON public.formal_appeal_timeline_events FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
GRANT USAGE ON SCHEMA storage TO authenticated,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
CREATE POLICY phase384_probe_storage ON storage.objects FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $$
DECLARE owner uuid:='e1000000-0000-0000-0000-000000000001'; foreign_league uuid:='e1000000-0000-0000-0000-000000000002'; fed uuid:='e1000000-0000-0000-0000-000000000003'; fed2 uuid:='e1000000-0000-0000-0000-000000000004'; club uuid:='e1000000-0000-0000-0000-000000000005'; c uuid:='e2000000-0000-0000-0000-000000000001'; other_c uuid:='e2000000-0000-0000-0000-000000000002'; claim uuid:='e6000000-0000-0000-0000-000000000001'; attachment uuid:='e6000000-0000-0000-0000-000000000002'; director uuid:='e6000000-0000-0000-0000-000000000003'; x jsonb; ct timestamptz; dt timestamptz; path text; affected int;
BEGIN
 PERFORM set_config('fixture.uid',club::text,true);
 BEGIN PERFORM public.phase384_appeal(other_c,claim,NULL,'create','{"protest_type":"score","description":"Synthetic"}'); RAISE EXCEPTION 'Foreign club accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase384_appeal(c,claim,NULL,'create','{"protest_type":"score","description":"Synthetic"}');ct:=(x->'row'->>'updated_at')::timestamptz;
 IF x->'row'->>'submitted_by' IS DISTINCT FROM club::text THEN RAISE EXCEPTION 'Wrong actor'; END IF;
 BEGIN PERFORM public.phase384_appeal(c,claim,ct,'review','{}'); RAISE EXCEPTION 'Club review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase384_attachment(c,claim,attachment,'reserve','{"filename":"test.pdf","size":123,"type":"application/pdf"}');path:=x->>'path';
 BEGIN PERFORM public.phase384_attachment(c,claim,attachment,'seal','{}'); RAISE EXCEPTION 'Absent object sealed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO storage.objects VALUES('phase384-appeal-evidence','unreserved'); RAISE EXCEPTION 'Unreserved uploaded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO storage.objects VALUES('phase384-appeal-evidence',path);
 IF EXISTS(SELECT 1 FROM storage.objects WHERE name=path) THEN RAISE EXCEPTION 'Unsealed object visible'; END IF;
 x:=public.phase384_attachment(c,claim,attachment,'seal','{}');ct:=(x->'row'->>'updated_at')::timestamptz;
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE name=path) THEN RAISE EXCEPTION 'Sealed object missing'; END IF;
 PERFORM set_config('fixture.uid',foreign_league::text,true);
 IF EXISTS(SELECT 1 FROM public.competition_protests) OR EXISTS(SELECT 1 FROM public.formal_appeal_timeline_events) OR EXISTS(SELECT 1 FROM storage.objects WHERE name=path) THEN RAISE EXCEPTION 'Cross competition leak'; END IF;
 x:=public.phase384_advance(other_c,'e4000000-0000-0000-0000-000000000001');
 IF x->>'advanced'<>'true' THEN RAISE EXCEPTION 'Bracket not advanced'; END IF;
 x:=public.phase384_advance(other_c,'e4000000-0000-0000-0000-000000000001');
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Advancement replay failed';END IF;
 PERFORM set_config('fixture.uid',owner::text,true);
 BEGIN PERFORM public.phase384_advance(other_c,'e4000000-0000-0000-0000-000000000001'); RAISE EXCEPTION 'Foreign advancement';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 x:=public.phase384_appeal(c,claim,ct,'review','{}');ct:=(x->'row'->>'updated_at')::timestamptz;
 x:=public.phase384_appeal(c,claim,ct,'escalate','{"reason":"Synthetic","target":"federation_director"}');ct:=(x->'row'->>'updated_at')::timestamptz;
 x:=public.phase383_director_review(c,director,NULL,'review','Synthetic');dt:=(x->'row'->>'updated_at')::timestamptz;
 PERFORM set_config('fixture.uid',fed::text,true);
 BEGIN PERFORM public.phase383_director_review(c,director,dt,'sign','Synthetic'); RAISE EXCEPTION 'Open appeal bypass'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM public.phase384_appeal(c,claim,NULL,'decide','{"decision":"dismissed","reason":"Synthetic"}'); RAISE EXCEPTION 'Stale accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 x:=public.phase384_appeal(c,claim,ct,'decide','{"decision":"dismissed","reason":"Synthetic"}');
 IF x->'row'->>'status'<>'rejected' THEN RAISE EXCEPTION 'Unexpected decision'; END IF;
 UPDATE public.competition_protests SET status='resolved';GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'Direct mutation';END IF;
 DELETE FROM public.formal_appeal_timeline_events;GET DIAGNOSTICS affected=ROW_COUNT;IF affected<>0 THEN RAISE EXCEPTION 'Deleted timeline'; END IF;
 x:=public.phase383_director_review(c,director,dt,'sign','Synthetic');
 IF NOT public.phase383_publication_ready(c) THEN RAISE EXCEPTION 'Dismissed appeal blocks'; END IF;
 BEGIN PERFORM public.phase384_leaderboards(c,'[{"key":"Kyorugi__Fixture","expected":"draft","next":"published"}]'); RAISE EXCEPTION 'Premature publication'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- The real workflow transition checks the current caller and attestation.
DO $$ BEGIN PERFORM set_config('fixture.uid','e1000000-0000-0000-0000-000000000003',true); END $$;
UPDATE public.competition_workflow_states SET phase='published',results_published=true WHERE competition_id='e2000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $$
DECLARE c uuid:='e2000000-0000-0000-0000-000000000001';x jsonb;
BEGIN
 x:=public.phase384_leaderboards(c,'[{"key":"Kyorugi__Fixture","expected":"draft","next":"published"}]');
 IF x->>'count'<>'1' THEN RAISE EXCEPTION 'Batch failed';END IF;
 BEGIN PERFORM public.phase384_leaderboards(c,'[{"key":"Kyorugi__Fixture","expected":"published","next":"draft"},{"key":"Unknown","expected":"draft","next":"published"}]'); RAISE EXCEPTION 'Invalid category accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT publish_status FROM public.leaderboard_publish_log WHERE competition_id=c)<>'published' THEN RAISE EXCEPTION 'Partial batch';END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.formal_appeal_timeline_events)<>5 OR (SELECT count(*) FROM public.phase384_leaderboard_actions)<>1 OR (SELECT count(*) FROM public.bracket_advancement_log)<>1 THEN RAISE EXCEPTION 'Audit count mismatch';END IF;
END $$;
SET ROLE anon;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.competition_protests) OR EXISTS(SELECT 1 FROM public.formal_appeal_timeline_events) OR EXISTS(SELECT 1 FROM storage.objects) THEN RAISE EXCEPTION 'Anon leak';END IF;END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE384_PROBES_PASSED';
