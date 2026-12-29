BEGIN;
INSERT INTO auth.users(id) SELECT ('f6000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,6)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase386.invalid','Synthetic '||n,(CASE WHEN n=1 THEN 'ligue' WHEN n IN(2,3) THEN 'federation' ELSE 'athlete' END)::public.federation_role,true,false,false
 FROM generate_series(1,6)n JOIN auth.users ON id=('f6000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.athletes(id,name,license_no,user_id) VALUES ('f7000000-0000-0000-0000-000000000001','Same Name','P386-1','f6000000-0000-0000-0000-000000000004'),('f7000000-0000-0000-0000-000000000002','Same Name','P386-2','f6000000-0000-0000-0000-000000000005'),('f7000000-0000-0000-0000-000000000003','Third Name','P386-3','f6000000-0000-0000-0000-000000000006');
INSERT INTO public.competitions(id,name,created_by,date_start) VALUES ('f8000000-0000-0000-0000-000000000001','Ranking','f6000000-0000-0000-0000-000000000001','2026-12-29');
INSERT INTO public.competition_workflow_states(competition_id,phase) VALUES ('f8000000-0000-0000-0000-000000000001','results');
INSERT INTO public.competition_categories(competition_id,name,comp_type,category_difficulty) VALUES ('f8000000-0000-0000-0000-000000000001','Fixture','Kyorugi','standard');
INSERT INTO public.competition_athlete_registrations(competition_id,athlete_id,athlete_name,athlete_club,registration_status) SELECT 'f8000000-0000-0000-0000-000000000001',id,name,'Alpha','approved' FROM public.athletes WHERE license_no LIKE 'P386-%';
INSERT INTO public.competition_final_results(id,competition_id,category_name,athlete_id,athlete_name,athlete_club,final_rank,medal,ranking_points_awarded,publish_status)
 VALUES ('fc700000-0000-0000-0000-000000000001','f8000000-0000-0000-0000-000000000001','Fixture','f6000000-0000-0000-0000-000000000004','Same Name','Alpha',1,'gold',100,'draft'),('fc700000-0000-0000-0000-000000000002','f8000000-0000-0000-0000-000000000001','Fixture','f6000000-0000-0000-0000-000000000005','Same Name','Alpha',2,'silver',70,'draft'),('fc700000-0000-0000-0000-000000000003','f8000000-0000-0000-0000-000000000001','Fixture','f6000000-0000-0000-0000-000000000006','Third Name','Alpha',3,'bronze',50,'draft');
INSERT INTO public.competition_categories(competition_id,name,comp_type,category_difficulty) VALUES ('f8000000-0000-0000-0000-000000000001','Forms','Poomsae','regional'),('f8000000-0000-0000-0000-000000000001','Break','Casse','local');
INSERT INTO public.competition_athlete_registrations(competition_id,athlete_id,athlete_name,athlete_club,registration_status,discipline) VALUES
 ('f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000001','Same Name','Alpha','approved','poomsae'),('f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000002','Same Name','Alpha','approved','casse');
INSERT INTO public.competition_final_results(competition_id,category_name,event_type,athlete_id,athlete_name,athlete_club,final_rank,medal,ranking_points_awarded,publish_status) VALUES
 ('f8000000-0000-0000-0000-000000000001','Forms','Poomsae','f6000000-0000-0000-0000-000000000004','Same Name','Alpha',1,'gold',125,'draft'),('f8000000-0000-0000-0000-000000000001','Break','Casse','f6000000-0000-0000-0000-000000000005','Same Name','Alpha',1,'gold',50,'draft');
INSERT INTO public.kyorugi_registrations(id,competition_id,athlete_id,athlete_name,club_name,registration_status) VALUES
 ('fa000000-0000-0000-0000-000000000001','f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000001','Same Name','Alpha','approved'),('fa000000-0000-0000-0000-000000000002','f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000002','Same Name','Alpha','approved'),('fa000000-0000-0000-0000-000000000005','f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000003','Third Name','Alpha','approved');
INSERT INTO public.kyorugi_final_results(competition_id,registration_id,category_name,athlete_name,athlete_club,final_rank,medal) VALUES
 ('f8000000-0000-0000-0000-000000000001','fa000000-0000-0000-0000-000000000001','Fixture','Same Name','Alpha',1,'gold'),('f8000000-0000-0000-0000-000000000001','fa000000-0000-0000-0000-000000000002','Fixture','Same Name','Alpha',2,'silver'),('f8000000-0000-0000-0000-000000000001','fa000000-0000-0000-0000-000000000005','Fixture','Third Name','Alpha',3,'bronze');
INSERT INTO public.poomsae_registrations(id,competition_id,athlete_name,athlete_license,club_name,registration_status) VALUES ('fa000000-0000-0000-0000-000000000003','f8000000-0000-0000-0000-000000000001','Same Name','P386-1','Alpha','approved');
INSERT INTO public.poomsae_final_results(competition_id,registration_id,category_name,athlete_name,athlete_club,final_rank,medal) VALUES ('f8000000-0000-0000-0000-000000000001','fa000000-0000-0000-0000-000000000003','Forms','Same Name','Alpha',1,'gold');
INSERT INTO public.casse_registrations(id,competition_id,athlete_name,athlete_license,club_name,registration_status) VALUES ('fa000000-0000-0000-0000-000000000004','f8000000-0000-0000-0000-000000000001','Same Name','P386-2','Alpha','approved');
INSERT INTO public.casse_final_results(competition_id,registration_id,category_name,athlete_name,athlete_club,final_rank,medal) VALUES ('f8000000-0000-0000-0000-000000000001','fa000000-0000-0000-0000-000000000004','Break','Same Name','Alpha',1,'gold');
SET ROLE authenticated;
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001'; x jsonb; t timestamptz;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000001',true);
 BEGIN PERFORM public.phase386_rank(c); RAISE EXCEPTION 'Organizer accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase383_director_review(c,'f9000000-0000-0000-0000-000000000001',NULL,'review','Synthetic');t:=(x->'row'->>'updated_at')::timestamptz;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 x:=public.phase383_director_review(c,'f9000000-0000-0000-0000-000000000001',t,'sign','Synthetic');
 BEGIN PERFORM public.phase386_rank(c); RAISE EXCEPTION 'Early ranking'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true); END $$;
UPDATE public.competition_workflow_states SET phase='published',results_published=true WHERE competition_id='f8000000-0000-0000-0000-000000000001';
DO $$ BEGIN
 BEGIN UPDATE public.competition_workflow_states SET federal_ranking_snapshotted=true; RAISE EXCEPTION 'Forged completion'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
CREATE FUNCTION public.phase386_probe_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure' USING ERRCODE='P0001'; END $$;
CREATE TRIGGER phase386_probe_fault BEFORE INSERT ON public.competition_workflow_audit_log FOR EACH ROW EXECUTE FUNCTION public.phase386_probe_fault();
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001'; BEGIN
 BEGIN PERFORM public.phase386_rank(c); RAISE EXCEPTION 'Audit failure ignored' USING ERRCODE='22023'; EXCEPTION WHEN raise_exception THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.federation_ranking_points_history) OR EXISTS(SELECT 1 FROM public.athlete_federal_rankings) OR EXISTS(SELECT 1 FROM public.phase386_ranking_receipts) OR EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE federal_ranking_snapshotted) THEN RAISE EXCEPTION 'Audit failure left writes'; END IF;
END $$;
DROP TRIGGER phase386_probe_fault ON public.competition_workflow_audit_log;
DROP FUNCTION public.phase386_probe_fault();
SET ROLE authenticated;
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001'; x jsonb;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000004',true);
 BEGIN PERFORM public.phase386_rank(c); RAISE EXCEPTION 'Athlete accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 x:=public.phase386_rank(c);
 IF x->>'rows_snapshotted'<>'5' OR x->>'athletes_ranked'<>'3' OR x->>'skipped'<>'false' THEN RAISE EXCEPTION 'Wrong receipt %',x; END IF;
 x:=public.phase386_rank(c);
 IF x->>'skipped'<>'true' THEN RAISE EXCEPTION 'Replay not idempotent'; END IF;
 BEGIN UPDATE public.athlete_federal_rankings SET total_points=999; IF FOUND THEN RAISE EXCEPTION 'Direct update'; END IF; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.federation_ranking_points_history)<>5 OR (SELECT sum(total_points) FROM public.athlete_federal_rankings)<>395 OR (SELECT count(*) FROM public.phase386_ranking_receipts)<>1 OR NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE federal_ranking_snapshotted) THEN RAISE EXCEPTION 'Partial or duplicated ranking'; END IF;
 BEGIN UPDATE public.competition_final_results SET ranking_points_awarded=999; RAISE EXCEPTION 'Sealed source modified'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.competition_workflow_states SET results_published=false; RAISE EXCEPTION 'Sealed publication reverted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.competition_categories SET category_difficulty='national'; RAISE EXCEPTION 'Sealed difficulty modified'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- Recours après publication : le déposant est l'athlète de la seconde place.
SET ROLE authenticated;
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001'; req uuid:='fc000000-0000-0000-0000-000000000001'; target uuid:='fc700000-0000-0000-0000-000000000002'; x jsonb; d text;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000004',true);
 BEGIN PERFORM public.phase388_appeal(c,req,'submit',target,'Synthetic');RAISE EXCEPTION 'Foreign athlete accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000005',true);
 x:=public.phase388_appeal(c,req,'submit',target,'Synthetic appeal');
 IF x->>'status'<>'submitted' THEN RAISE EXCEPTION 'Submission failed'; END IF;
 x:=public.phase388_appeal(c,req,'submit',target,'Synthetic appeal');
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Submit replay failed'; END IF;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000004',true);
 x:=public.phase388_appeal(c,NULL,'list');
 IF jsonb_array_length(x->'rows')<>0 THEN RAISE EXCEPTION 'Foreign appeal exposed'; END IF;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 x:=public.phase388_appeal(c,req,'propose',NULL,'Synthetic authorized correction');d:=x->>'digest';
 IF x->>'status'<>'proposed' OR length(d)<>64 THEN RAISE EXCEPTION 'Proposal failed'; END IF;
 BEGIN PERFORM public.phase388_appeal(c,req,'approve',NULL,NULL,d);RAISE EXCEPTION 'Self approval'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 BEGIN PERFORM public.phase388_appeal(c,req,'approve',NULL,NULL,repeat('a',64));RAISE EXCEPTION 'Forged digest accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase388_appeal(c,req,'approve',NULL,NULL,d);
 IF x->>'status'<>'approved' THEN RAISE EXCEPTION 'Counter-entry failed'; END IF;
 x:=public.phase388_appeal(c,req,'approve',NULL,NULL,d);
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Replay failed'; END IF;
 x:=public.phase387_reconcile(c,'repair','preview');
 IF x->>'issue'<>'no_aggregate_drift' THEN RAISE EXCEPTION 'Prior repair would erase correction %',x; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.phase388_counter_entries)<>2 OR (SELECT sum(total_points) FROM public.athlete_federal_rankings)<>395 OR (SELECT total_points FROM public.athlete_federal_rankings WHERE athlete_id='f6000000-0000-0000-0000-000000000004')<>195 OR (SELECT total_points FROM public.athlete_federal_rankings WHERE athlete_id='f6000000-0000-0000-0000-000000000005')<>150 THEN RAISE EXCEPTION 'Wrong corrected projection'; END IF;
 IF (SELECT computed_points FROM public.federation_ranking_points_history WHERE athlete_id='f6000000-0000-0000-0000-000000000004' AND discipline='Kyorugi')<>100 OR (SELECT final_rank FROM public.competition_final_results WHERE athlete_id='f6000000-0000-0000-0000-000000000004' AND event_type='Kyorugi')<>1 THEN RAISE EXCEPTION 'Original result overwritten'; END IF;
 IF (SELECT sum(total_points) FROM public.club_medal_leaderboard WHERE competition_id='f8000000-0000-0000-0000-000000000001')<>395 THEN RAISE EXCEPTION 'Club projection incorrect'; END IF;
 IF (SELECT count(*) FROM public.notifications WHERE title='Rectification sportive publiée')<>3 THEN RAISE EXCEPTION 'Notification deduplication failed'; END IF;
END $$;

-- A three-way cycle after the original 38.8 swap, then a second correction.
SET ROLE authenticated;
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001';a uuid:='fd100000-0000-0000-0000-000000000001';b uuid:='fd100000-0000-0000-0000-000000000002';stale uuid:='fd100000-0000-0000-0000-000000000003';doc uuid:='fd200000-0000-0000-0000-000000000001';doc2 uuid:='fd200000-0000-0000-0000-000000000002';x jsonb;d text;sd text;
 changes jsonb:='[{"result_id":"fc700000-0000-0000-0000-000000000001","rank":3},{"result_id":"fc700000-0000-0000-0000-000000000002","rank":2},{"result_id":"fc700000-0000-0000-0000-000000000003","rank":1}]';
 inverse jsonb:='[{"result_id":"fc700000-0000-0000-0000-000000000001","rank":1},{"result_id":"fc700000-0000-0000-0000-000000000002","rank":3},{"result_id":"fc700000-0000-0000-0000-000000000003","rank":2}]';
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000004',true);
 BEGIN PERFORM public.phase389_review(c,'list');RAISE EXCEPTION 'Athlete review access';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase389_issue(c,doc);RAISE EXCEPTION 'Athlete issuance';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 x:=public.phase389_issue(c,doc);
 IF x->>'status'<>'current' OR x->>'version'<>'1' THEN RAISE EXCEPTION 'Document v1 missing %',x;END IF;
 BEGIN PERFORM public.phase389_review(c,'propose',a,'[{"result_id":"fc700000-0000-0000-0000-000000000001","rank":1},{"result_id":"fc700000-0000-0000-0000-000000000002","rank":1}]','Invalid');RAISE EXCEPTION 'Duplicate rank accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 x:=public.phase389_review(c,'propose',a,changes,'Synthetic cycle');d:=x->>'digest';
 x:=public.phase389_review(c,'propose',a,changes,'Synthetic cycle');
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Propose replay';END IF;
 x:=public.phase389_review(c,'propose',stale,changes,'Competing proposal');sd:=x->>'digest';
 BEGIN PERFORM public.phase389_review(c,'approve',a,NULL,NULL,d);RAISE EXCEPTION 'Self approval';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 BEGIN PERFORM public.phase389_review(c,'approve',a,NULL,NULL,repeat('a',64));RAISE EXCEPTION 'Forged digest';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 x:=public.phase389_review(c,'approve',a,NULL,NULL,d);
 IF x->>'status'<>'approved' THEN RAISE EXCEPTION 'Cycle approval %',x;END IF;
 x:=public.phase389_review(c,'approve',a,NULL,NULL,d);
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Approval replay';END IF;
 BEGIN PERFORM public.phase389_review(c,'approve',stale,NULL,NULL,sd);RAISE EXCEPTION 'Overlapping stale review accepted';EXCEPTION WHEN invalid_parameter_value OR serialization_failure THEN NULL;END;
 x:=public.phase389_award(c,'read',doc);
 IF x->>'status'<>'superseded' THEN RAISE EXCEPTION 'Stale issued document %',x;END IF;
 x:=public.phase389_review(c,'propose',b,inverse,'Second cycle');d:=x->>'digest';
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 x:=public.phase389_review(c,'approve',b,NULL,NULL,d);
 IF x->>'status'<>'approved' THEN RAISE EXCEPTION 'Second review';END IF;
 x:=public.phase389_issue(c,doc2);
 IF x->>'status'<>'current' OR x->>'version'<>'2' THEN RAISE EXCEPTION 'Document v2 %',x;END IF;
 x:=public.phase389_issue(c,'fd200000-0000-0000-0000-000000000003');
 IF x->>'document_id'<>doc2::text THEN RAISE EXCEPTION 'Identical content reissued';END IF;
 x:=public.phase387_reconcile(c,'repair','preview');
 IF x->>'issue'<>'no_aggregate_drift' THEN RAISE EXCEPTION 'Repair would erase new projection %',x;END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.phase389_entries)<>6 OR (SELECT count(*) FROM public.phase389_documents)<>2 OR (SELECT sum(total_points) FROM public.athlete_federal_rankings)<>395 OR (SELECT sum(total_points) FROM public.club_medal_leaderboard)<>395 OR (SELECT count(*) FROM public.federation_ranking_points_history)<>5 OR (SELECT final_rank FROM public.competition_final_results WHERE id='fc700000-0000-0000-0000-000000000003')<>3 OR (SELECT final_rank FROM public.phase388_effective_history WHERE source_result_id='fc700000-0000-0000-0000-000000000003')<>2 THEN RAISE EXCEPTION 'Version chain invariant';END IF;
END $$;
-- Pair and team certification, without creating personal points.
INSERT INTO auth.users(id) SELECT ('fc100000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,3)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase388.invalid','Member '||n,'athlete',true,false,false FROM generate_series(1,3)n JOIN auth.users ON id=('fc100000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.athletes(id,name,license_no,club,user_id)
 SELECT ('fc200000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'Member '||n,'P388-'||n,'Collective Club',('fc100000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,3)n;
INSERT INTO public.competitions(id,name,created_by,date_start) VALUES ('fc300000-0000-0000-0000-000000000001','Collective','f6000000-0000-0000-0000-000000000001','2026-12-29');
INSERT INTO public.competition_workflow_states(competition_id,phase) VALUES ('fc300000-0000-0000-0000-000000000001','results');
INSERT INTO public.poomsae_registrations(id,competition_id,club_name,registrant_type,athlete_name,athlete_license,pair_partner_name,pair_partner_license,registration_status) VALUES
 ('fc400000-0000-0000-0000-000000000001','fc300000-0000-0000-0000-000000000001','Collective Club','pair','Member 1','P388-1','Member 2','P388-2','approved');
INSERT INTO public.poomsae_registrations(id,competition_id,club_name,registrant_type,team_name,team_members,registration_status) VALUES
 ('fc400000-0000-0000-0000-000000000002','fc300000-0000-0000-0000-000000000001','Collective Club','team','Team A','[{"name":"Member 1","license":"P388-1"},{"name":"Member 2","license":"P388-2"},{"name":"Member 3","license":"P388-3"}]','approved');
INSERT INTO public.poomsae_final_results(competition_id,registration_id,category_name,registrant_type,athlete_name,athlete_club,final_rank,medal) VALUES
 ('fc300000-0000-0000-0000-000000000001','fc400000-0000-0000-0000-000000000001','Pair','pair','Member 1 / Member 2','Collective Club',1,'gold'),
 ('fc300000-0000-0000-0000-000000000001','fc400000-0000-0000-0000-000000000002','Team','team','Team A','Collective Club',1,'gold');
DO $$ DECLARE c uuid:='fc300000-0000-0000-0000-000000000001'; BEGIN
 BEGIN
  UPDATE public.poomsae_registrations SET team_members='[{"name":"Member 1","license":"P388-1"},{"name":"Member 1","license":"P388-1"},{"name":"Member 3","license":"P388-3"}]' WHERE id='fc400000-0000-0000-0000-000000000002';
  PERFORM public.phase388_collective_candidate(c);RAISE EXCEPTION 'Duplicate collective member accepted';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
DO $$ DECLARE c uuid:='fc300000-0000-0000-0000-000000000001';x jsonb;t timestamptz;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000001',true);
 x:=public.phase383_director_review(c,'fc500000-0000-0000-0000-000000000001',NULL,'review','Synthetic');t:=(x->'row'->>'updated_at')::timestamptz;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 x:=public.phase383_director_review(c,'fc500000-0000-0000-0000-000000000001',t,'sign','Synthetic');
 UPDATE public.competition_workflow_states SET phase='published',results_published=true WHERE competition_id=c;
END $$;
SET ROLE authenticated;
DO $$ DECLARE c uuid:='fc300000-0000-0000-0000-000000000001';req uuid:='fc600000-0000-0000-0000-000000000001';x jsonb;d text;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000001',true);
 BEGIN PERFORM public.phase388_collective(c,'preview');RAISE EXCEPTION 'League accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 x:=public.phase388_collective(c,'preview');d:=x->>'digest';
 IF x->>'count'<>'2' OR x->>'status'<>'eligible' THEN RAISE EXCEPTION 'Collective diagnostic %',x; END IF;
 x:=public.phase388_collective(c,'propose',req,d);
 BEGIN PERFORM public.phase388_collective(c,'approve',req,d);RAISE EXCEPTION 'Collective self approval'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 x:=public.phase388_collective(c,'approve',req,d);
 IF x->>'status'<>'approved' THEN RAISE EXCEPTION 'Collective not approved'; END IF;
 x:=public.phase388_collective(c,'approve',req,d);
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Collective replay'; END IF;
 BEGIN PERFORM public.phase386_rank(c);RAISE EXCEPTION 'Collective was credited individually'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.federation_ranking_points_history)<>5 THEN RAISE EXCEPTION 'Collective generated personal points'; END IF;
 BEGIN UPDATE public.poomsae_registrations SET team_name='Changed' WHERE competition_id='fc300000-0000-0000-0000-000000000001';RAISE EXCEPTION 'Collective roster not sealed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SET ROLE authenticated;
DO $$ DECLARE x jsonb;c uuid:='fc300000-0000-0000-0000-000000000001';BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 x:=public.phase389_issue(c,'fd200000-0000-0000-0000-000000000004');
 IF x->>'status'<>'current' OR jsonb_array_length(x->'payload'->'individual')<>0 OR jsonb_array_length(x->'payload'->'collective')<>2 OR x->'collective_clubs'->0->>'gold'<>'2' THEN RAISE EXCEPTION 'Collective document %',x;END IF;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ DECLARE x jsonb;c uuid:='f8000000-0000-0000-0000-000000000001';BEGIN
 x:=public.phase389_award(c,'read','fd200000-0000-0000-0000-000000000001');
 IF x->>'status'<>'superseded' OR x::text LIKE '%Synthetic cycle%' OR x::text LIKE '%f6000000-%' THEN RAISE EXCEPTION 'Private review leaked';END IF;
 x:=public.phase388_public_versions(c);
 IF jsonb_array_length(x->'changes')<>3 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(x->'changes') v WHERE v->>'rank'='3' AND v->>'medal'='bronze') THEN RAISE EXCEPTION 'Effective public podium incomplete';END IF;
 BEGIN PERFORM public.phase389_issue(c,'fd200000-0000-0000-0000-000000000005');RAISE EXCEPTION 'Anonymous issue';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase389_award(c,'issue','fd200000-0000-0000-0000-000000000005');RAISE EXCEPTION 'Read RPC dispatched issuance';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase389_review(c,'list');RAISE EXCEPTION 'Anonymous review';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase389_award('00000000-0000-0000-0000-000000000000','read');RAISE EXCEPTION 'Private document access';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE389_PROBES_PASSED';
