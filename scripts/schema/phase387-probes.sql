BEGIN;
INSERT INTO auth.users(id) SELECT ('f6000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,5)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase386.invalid','Synthetic '||n,(CASE WHEN n=1 THEN 'ligue' WHEN n IN(2,3) THEN 'federation' ELSE 'athlete' END)::public.federation_role,true,false,false
 FROM generate_series(1,5)n JOIN auth.users ON id=('f6000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.athletes(id,name,license_no,user_id) VALUES ('f7000000-0000-0000-0000-000000000001','Same Name','P386-1','f6000000-0000-0000-0000-000000000004'),('f7000000-0000-0000-0000-000000000002','Same Name','P386-2','f6000000-0000-0000-0000-000000000005');
INSERT INTO public.competitions(id,name,created_by,date_start) VALUES ('f8000000-0000-0000-0000-000000000001','Ranking','f6000000-0000-0000-0000-000000000001','2026-12-29');
INSERT INTO public.competition_workflow_states(competition_id,phase) VALUES ('f8000000-0000-0000-0000-000000000001','results');
INSERT INTO public.competition_categories(competition_id,name,comp_type,category_difficulty) VALUES ('f8000000-0000-0000-0000-000000000001','Fixture','Kyorugi','standard');
INSERT INTO public.competition_athlete_registrations(competition_id,athlete_id,athlete_name,athlete_club,registration_status) SELECT 'f8000000-0000-0000-0000-000000000001',id,name,'Alpha','approved' FROM public.athletes WHERE license_no LIKE 'P386-%';
INSERT INTO public.competition_final_results(competition_id,category_name,athlete_id,athlete_name,athlete_club,final_rank,medal,ranking_points_awarded,publish_status)
 VALUES ('f8000000-0000-0000-0000-000000000001','Fixture','f6000000-0000-0000-0000-000000000004','Same Name','Alpha',1,'gold',100,'draft'),('f8000000-0000-0000-0000-000000000001','Fixture','f6000000-0000-0000-0000-000000000005','Same Name','Alpha',2,'silver',70,'draft');
INSERT INTO public.competition_categories(competition_id,name,comp_type,category_difficulty) VALUES ('f8000000-0000-0000-0000-000000000001','Forms','Poomsae','regional'),('f8000000-0000-0000-0000-000000000001','Break','Casse','local');
INSERT INTO public.competition_athlete_registrations(competition_id,athlete_id,athlete_name,athlete_club,registration_status,discipline) VALUES
 ('f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000001','Same Name','Alpha','approved','poomsae'),('f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000002','Same Name','Alpha','approved','casse');
INSERT INTO public.competition_final_results(competition_id,category_name,event_type,athlete_id,athlete_name,athlete_club,final_rank,medal,ranking_points_awarded,publish_status) VALUES
 ('f8000000-0000-0000-0000-000000000001','Forms','Poomsae','f6000000-0000-0000-0000-000000000004','Same Name','Alpha',1,'gold',125,'draft'),('f8000000-0000-0000-0000-000000000001','Break','Casse','f6000000-0000-0000-0000-000000000005','Same Name','Alpha',1,'gold',50,'draft');
INSERT INTO public.kyorugi_registrations(id,competition_id,athlete_id,athlete_name,club_name,registration_status) VALUES
 ('fa000000-0000-0000-0000-000000000001','f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000001','Same Name','Alpha','approved'),('fa000000-0000-0000-0000-000000000002','f8000000-0000-0000-0000-000000000001','f7000000-0000-0000-0000-000000000002','Same Name','Alpha','approved');
INSERT INTO public.kyorugi_final_results(competition_id,registration_id,category_name,athlete_name,athlete_club,final_rank,medal) VALUES
 ('f8000000-0000-0000-0000-000000000001','fa000000-0000-0000-0000-000000000001','Fixture','Same Name','Alpha',1,'gold'),('f8000000-0000-0000-0000-000000000001','fa000000-0000-0000-0000-000000000002','Fixture','Same Name','Alpha',2,'silver');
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
 IF x->>'rows_snapshotted'<>'4' OR x->>'athletes_ranked'<>'2' OR x->>'skipped'<>'false' THEN RAISE EXCEPTION 'Wrong receipt %',x; END IF;
 x:=public.phase386_rank(c);
 IF x->>'skipped'<>'true' THEN RAISE EXCEPTION 'Replay not idempotent'; END IF;
 BEGIN UPDATE public.athlete_federal_rankings SET total_points=999; IF FOUND THEN RAISE EXCEPTION 'Direct update'; END IF; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.federation_ranking_points_history)<>4 OR (SELECT sum(total_points) FROM public.athlete_federal_rankings)<>345 OR (SELECT count(*) FROM public.phase386_ranking_receipts)<>1 OR NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE federal_ranking_snapshotted) THEN RAISE EXCEPTION 'Partial or duplicated ranking'; END IF;
 BEGIN UPDATE public.competition_final_results SET ranking_points_awarded=999; RAISE EXCEPTION 'Sealed source modified'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.competition_workflow_states SET results_published=false; RAISE EXCEPTION 'Sealed publication reverted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.competition_categories SET category_difficulty='national'; RAISE EXCEPTION 'Sealed difficulty modified'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- Synthetic legacy import simulation, never run on an existing database.
DELETE FROM public.phase386_ranking_receipts WHERE competition_id='f8000000-0000-0000-0000-000000000001';
UPDATE public.competition_workflow_states SET federal_ranking_snapshotted=false,federal_ranking_snapshotted_at=NULL;
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001'; x jsonb; d text; req uuid:='fb000000-0000-0000-0000-000000000001';
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 -- Existing rows with wrong award cannot receive a legacy certificate.
 UPDATE public.federation_ranking_points_history SET computed_points=computed_points+1 WHERE discipline='Kyorugi';
 x:=public.phase387_reconcile(c,'adopt','preview');
 IF x->>'issue'<>'history_source_mismatch' THEN RAISE EXCEPTION 'Mismatching legacy accepted %',x; END IF;
 UPDATE public.federation_ranking_points_history SET computed_points=computed_points-1 WHERE discipline='Kyorugi';
 x:=public.phase387_reconcile(c,'adopt','preview');d:=x->>'digest';
 IF x->>'status'<>'eligible' OR length(d)<>64 THEN RAISE EXCEPTION 'Valid legacy not eligible %',x; END IF;
 x:=public.phase387_reconcile(c,'adopt','propose',req,d);
 IF x->>'status'<>'pending' THEN RAISE EXCEPTION 'Proposal not recorded'; END IF;
 x:=public.phase387_reconcile(c,'adopt','propose',req,d);
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Proposal replay failed'; END IF;
 BEGIN PERFORM public.phase387_reconcile(c,'adopt','approve',req,d);RAISE EXCEPTION 'Self approval'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 UPDATE public.athlete_federal_rankings SET total_points=total_points+1;
 BEGIN PERFORM public.phase387_reconcile(c,'adopt','approve',req,d);RAISE EXCEPTION 'Stale approval'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 UPDATE public.athlete_federal_rankings SET total_points=total_points-1;
 -- Replay after rollback of the simulated drift; the original exact digest applies.
 x:=public.phase387_reconcile(c,'adopt','approve',req,d);
 IF x->>'status'<>'approved' THEN RAISE EXCEPTION 'Adoption failed'; END IF;
 x:=public.phase387_reconcile(c,'adopt','approve',req,d);
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Adoption replay failed'; END IF;
 IF (SELECT count(*) FROM public.federation_ranking_points_history)<>4 OR (SELECT sum(total_points) FROM public.athlete_federal_rankings)<>345 OR (SELECT count(*) FROM public.phase386_ranking_receipts)<>1 THEN RAISE EXCEPTION 'Adoption rewrote history'; END IF;
 BEGIN UPDATE public.federation_ranking_points_history SET computed_points=99;RAISE EXCEPTION 'Sealed ledger modified'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Projection repair cannot alter signed awards or their receipts.
 x:=public.phase387_reconcile(c,'repair','preview');
 IF x->>'issue'<>'no_aggregate_drift' THEN RAISE EXCEPTION 'Clean projection misdiagnosed %',x; END IF;
 UPDATE public.athlete_federal_rankings SET total_points=999 WHERE athlete_id='f6000000-0000-0000-0000-000000000004';
 x:=public.phase387_reconcile(c,'repair','preview');d:=x->>'digest';
 IF x->>'status'<>'eligible' THEN RAISE EXCEPTION 'Projection repair blocked %',x; END IF;
 req:='fb000000-0000-0000-0000-000000000002';
 PERFORM public.phase387_reconcile(c,'repair','propose',req,d);
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000002',true);
 x:=public.phase387_reconcile(c,'repair','approve',req,d);
 IF x->>'status'<>'approved' OR (SELECT sum(total_points) FROM public.athlete_federal_rankings)<>345 OR (SELECT count(*) FROM public.federation_ranking_points_history)<>4 THEN RAISE EXCEPTION 'Projection repair failed %',x; END IF;
END $$;
SET ROLE authenticated;
DO $$ BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000001',true);
 BEGIN PERFORM public.phase387_reconcile('f8000000-0000-0000-0000-000000000001','adopt','preview');RAISE EXCEPTION 'League accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000004',true);
 BEGIN PERFORM public.phase387_reconcile('f8000000-0000-0000-0000-000000000001','repair','preview');RAISE EXCEPTION 'Athlete accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM count(*) FROM public.phase387_ranking_reviews;RAISE EXCEPTION 'Private review exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.phase387_reconcile('f8000000-0000-0000-0000-000000000001','adopt','preview');RAISE EXCEPTION 'Anonymous accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE387_PROBES_PASSED';
