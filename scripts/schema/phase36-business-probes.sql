-- Synthetic only; all data in this transaction and rollback after tests.
BEGIN;
INSERT INTO auth.users(id) SELECT ('10000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,9) n;
INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer,club_id)
 SELECT id,n::text||'@fixture.invalid',role::public.federation_role,active,super,independent,club
 FROM (VALUES
 (1,'federation',true,false,false,NULL::text),(2,'arbitre',true,false,false,NULL),
 (3,'arbitre',true,false,false,NULL),(4,'club',true,false,false,'20000000-0000-0000-0000-000000000001'),
 (5,'athlete',true,false,false,NULL),(6,'arbitre',false,false,false,NULL),
 (7,'arbitre',true,false,true,NULL),(8,'ligue',true,false,false,NULL),(9,'athlete',true,true,false,NULL)
 ) x(n,role,active,super,independent,club)
 JOIN auth.users ON id=('10000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.clubs(id,name,code) VALUES ('20000000-0000-0000-0000-000000000001','Club A','TEST-A'),('20000000-0000-0000-0000-000000000002','Club B','TEST-B');
INSERT INTO public.athletes(id,name,license_no,user_id,club_id) VALUES
 ('21000000-0000-0000-0000-000000000001','Athlete A','TEST-A','10000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001'),
 ('21000000-0000-0000-0000-000000000002','Athlete B','TEST-B',NULL,'20000000-0000-0000-0000-000000000002');
INSERT INTO public.competitions(id,name,created_by) VALUES
 ('30000000-0000-0000-0000-000000000001','Competition A','10000000-0000-0000-0000-000000000008'),
 ('30000000-0000-0000-0000-000000000002','Competition B','10000000-0000-0000-0000-000000000001');
INSERT INTO public.competition_workflow_states(competition_id,phase) VALUES
 ('30000000-0000-0000-0000-000000000001','scoring'),('30000000-0000-0000-0000-000000000002','scoring');
INSERT INTO public.competition_athlete_registrations(competition_id,athlete_id,athlete_name,club_id) VALUES
 ('30000000-0000-0000-0000-000000000001','21000000-0000-0000-0000-000000000001','Athlete A','20000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002','21000000-0000-0000-0000-000000000002','Athlete B','20000000-0000-0000-0000-000000000002');
INSERT INTO public.athlete_weigh_ins(competition_id,athlete_id,athlete_name,weigh_in_status) VALUES
 ('30000000-0000-0000-0000-000000000001','21000000-0000-0000-0000-000000000001','Athlete A','passed'),
 ('30000000-0000-0000-0000-000000000002','21000000-0000-0000-0000-000000000002','Athlete B','failed');
INSERT INTO public.competition_brackets(competition_id,category_name) VALUES
 ('30000000-0000-0000-0000-000000000001','Test A'),('30000000-0000-0000-0000-000000000002','Test B');
INSERT INTO public.kyorugi_match_pairings(id,competition_id,weight_category,age_category,gender,format,athlete1_name,athlete2_name,status) VALUES
 ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Test A','senior','H','knockout','A','B','in_progress'),
 ('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','Test B','senior','H','knockout','C','D','in_progress');
INSERT INTO public.match_referee_assignments(pairing_id,referee_user_id) VALUES
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002'),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003'),
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000006'),
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000007');
INSERT INTO public.tatami_sessions(competition_id,tatami_number,current_match_id,round_number,updated_at,tatami_status) VALUES
 ('30000000-0000-0000-0000-000000000001',1,'40000000-0000-0000-0000-000000000001',1,'2025-01-01T00:00:00Z','active'),
 ('30000000-0000-0000-0000-000000000002',1,'40000000-0000-0000-0000-000000000002',1,'2025-01-01T00:00:00Z','active');
INSERT INTO public.competition_final_results(competition_id,category_name,athlete_name,final_rank,publish_status,notes) VALUES
 ('30000000-0000-0000-0000-000000000001','Test A','Athlete A',1,'published','Private fixture note'),
 ('30000000-0000-0000-0000-000000000001','Test A','Athlete B',2,'draft','Private fixture note');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.clubs WHERE pays='Côte d’Ivoire' AND federation='Fédération Ivoirienne de Taekwondo')<>2 THEN RAISE EXCEPTION 'Country default'; END IF;
 BEGIN INSERT INTO public.tatami_sessions(competition_id,tatami_number) VALUES ('30000000-0000-0000-0000-000000000001',1);
 RAISE EXCEPTION 'Duplicate tatami accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
SET ROLE authenticated;
DO $test$
DECLARE n integer; expected integer; actor_identity text; outcome text; next_version timestamptz;
 c uuid:='30000000-0000-0000-0000-000000000001';
 m uuid:='40000000-0000-0000-0000-000000000001';
 e uuid:='50000000-0000-0000-0000-000000000001';
 initial timestamptz:='2025-01-01T00:00:00Z';
BEGIN
 FOR n IN 1..9 LOOP
  actor_identity:='10000000-0000-0000-0000-'||lpad(n::text,12,'0');
  PERFORM set_config('fixture.uid',actor_identity,true);
  expected:=CASE WHEN n IN (1,9) THEN 2 WHEN n IN (4,5,8) THEN 1 ELSE 0 END;
  IF (SELECT count(*) FROM public.competition_athlete_registrations)<>expected THEN RAISE EXCEPTION 'Registration scope %',n; END IF;
  expected:=CASE WHEN n IN (1,9) THEN 2 WHEN n IN (5,8) THEN 1 ELSE 0 END;
  IF (SELECT count(*) FROM public.athlete_weigh_ins)<>expected THEN RAISE EXCEPTION 'Weigh-in scope %',n; END IF;
  expected:=CASE WHEN n IN (1,9) THEN 2 WHEN n=8 THEN 1 ELSE 0 END;
  IF (SELECT count(*) FROM public.competition_brackets)<>expected THEN RAISE EXCEPTION 'Bracket scope %',n; END IF;
  expected:=CASE WHEN n=9 THEN 2 WHEN n IN (2,3) THEN 1 ELSE 0 END;
  IF (SELECT count(*) FROM public.tatami_sessions)<>expected THEN RAISE EXCEPTION 'Scoreboard scope %',n; END IF;
  IF (SELECT count(id) FROM public.user_profiles)<>1 THEN RAISE EXCEPTION 'Profile scope'; END IF;
  IF n NOT IN (2,9) THEN
   outcome:=public.tkd365_submit_pss_v2(e,c,1,m,1,initial,'manual',4,5,0,1,100)->>'outcome';
   IF outcome IS DISTINCT FROM (CASE WHEN n=3 THEN 'conflict' ELSE 'denied' END) THEN RAISE EXCEPTION 'RPC scope %',n; END IF;
  END IF;
 END LOOP;
 PERFORM set_config('fixture.uid','10000000-0000-0000-0000-000000000002',true);
 BEGIN PERFORM pin_hash FROM public.user_profiles; RAISE EXCEPTION 'Credential field leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.user_profiles SET is_super_admin=true; RAISE EXCEPTION 'Privilege escalation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.tkd365_submit_pss_v2(e,c,1,m,1,initial,'manual',4,5,0,1,100)->>'outcome' IS DISTINCT FROM 'applied' THEN RAISE EXCEPTION 'PSS apply failed'; END IF;
 SELECT updated_at INTO next_version FROM public.tatami_sessions WHERE competition_id=c;
 IF next_version<=initial OR (SELECT red_score FROM public.tatami_sessions WHERE competition_id=c)<>4 THEN RAISE EXCEPTION 'Score version'; END IF;
 IF public.tkd365_submit_pss_v2(e,c,1,m,1,initial,'manual',4,5,0,1,100)->>'outcome' IS DISTINCT FROM 'replayed' THEN RAISE EXCEPTION 'PSS replay failed'; END IF;
 IF public.tkd365_submit_pss_v2(e,c,1,m,1,initial,'manual',5,5,0,1,100)->>'outcome' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'Modified replay accepted'; END IF;
 IF (SELECT count(*) FROM public.pss_data_feeds WHERE pss_source='manual')<>1 THEN RAISE EXCEPTION 'Enum/feed mismatch'; END IF;
 BEGIN DELETE FROM public.pss_data_feeds; RAISE EXCEPTION 'Journal deletion'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.tatami_sessions SET competition_id='30000000-0000-0000-0000-000000000002'; RAISE EXCEPTION 'Score scope reassignment'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 IF (SELECT count(id) FROM public.competition_final_results)<>0 THEN RAISE EXCEPTION 'Premature results leak'; END IF;
 BEGIN PERFORM notes FROM public.competition_final_results; RAISE EXCEPTION 'Private notes leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.tkd365_submit_pss_v2(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL); RAISE EXCEPTION 'Anonymous RPC'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Drive the phase fixture as the owner (not an app workflow transition claim).
UPDATE public.competition_workflow_states SET phase='results' WHERE competition_id='30000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $$ BEGIN
 PERFORM set_config('fixture.uid','10000000-0000-0000-0000-000000000002',true);
 IF (SELECT count(*) FROM public.tatami_sessions)<>0 THEN RAISE EXCEPTION 'Closure failed'; END IF;
 IF public.tkd365_submit_pss_v2('50000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001',1,'40000000-0000-0000-0000-000000000001',1,'2025-01-01T00:00:00Z','manual',8,0,0,0,50)->>'outcome' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'Post closure score'; END IF;
END $$;
RESET ROLE;
UPDATE public.competition_workflow_states SET phase='published',results_published=true WHERE competition_id='30000000-0000-0000-0000-000000000001';
SET ROLE anon;
DO $$ BEGIN IF (SELECT count(id) FROM public.competition_final_results)<>1 THEN RAISE EXCEPTION 'Published projection mismatch'; END IF; END $$;
RESET ROLE;
UPDATE public.competition_workflow_states SET phase='archived' WHERE competition_id='30000000-0000-0000-0000-000000000001';
SET ROLE anon;
DO $$ BEGIN IF (SELECT count(id) FROM public.competition_final_results)<>1 THEN RAISE EXCEPTION 'Archived result missing'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT red_score FROM public.tatami_sessions WHERE competition_id='30000000-0000-0000-0000-000000000002')<>0 OR (SELECT count(*) FROM public.pss_data_feeds)<>1 THEN RAISE EXCEPTION 'Cross-competition mutation or duplicate event'; END IF;
END $$;
ROLLBACK;
SELECT 'PHASE36_BUSINESS_PROBES_PASSED';
