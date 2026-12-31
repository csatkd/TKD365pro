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
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 PERFORM public.refresh_club_medal_leaderboard(c);
 IF (SELECT count(*) FROM public.club_medal_leaderboard WHERE competition_id=c)<>1
 OR (SELECT sum(total_points) FROM public.club_medal_leaderboard WHERE competition_id=c)<>345
 THEN RAISE EXCEPTION 'Valid Kyorugi mirror rejected or club ranking incorrect'; END IF;
END $$;
RESET ROLE;
-- Corrupt only the disposable fixture while bypassing projection triggers;
-- restore normal trigger behavior before invoking the guard explicitly.
SET session_replication_role = replica;
INSERT INTO public.competition_final_results(competition_id,category_name,event_type,athlete_id,athlete_name,athlete_club,final_rank,medal,ranking_points_awarded,publish_status)
VALUES ('f8000000-0000-0000-0000-000000000001','Orphan fixture','Kyorugi','f6000000-0000-0000-0000-000000000004','Same Name','Alpha',1,'gold',100,'draft');
SET session_replication_role = origin;
SET ROLE authenticated;
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001'; before_count integer; before_points numeric;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 SELECT count(*),coalesce(sum(total_points),0) INTO before_count,before_points FROM public.club_medal_leaderboard WHERE competition_id=c;
 BEGIN PERFORM public.refresh_club_medal_leaderboard(c); RAISE EXCEPTION 'Orphan generic Kyorugi result accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT count(*) FROM public.club_medal_leaderboard WHERE competition_id=c)<>before_count
 OR (SELECT coalesce(sum(total_points),0) FROM public.club_medal_leaderboard WHERE competition_id=c)<>before_points
 THEN RAISE EXCEPTION 'Failed Kyorugi integrity check changed existing club ranking'; END IF;
END $$;
RESET ROLE;
-- Isolate deliberately inconsistent fixture mutations from automatic projections.
SET session_replication_role = replica;
-- Remove the first negative fixture so this case isolates a missing mirror.
DELETE FROM public.competition_final_results
WHERE competition_id='f8000000-0000-0000-0000-000000000001'
 AND event_type='Kyorugi' AND category_name='Orphan fixture';
-- Negative case 2: a missing generic mirror must also fail closed.
DELETE FROM public.competition_final_results
WHERE competition_id='f8000000-0000-0000-0000-000000000001'
 AND event_type='Kyorugi' AND category_name='Fixture'
 AND athlete_id='f6000000-0000-0000-0000-000000000004';
SET session_replication_role = origin;
SET ROLE authenticated;
DO $$ DECLARE before_count bigint; before_points bigint;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000003',true);
 SELECT count(*),coalesce(sum(total_points),0) INTO before_count,before_points FROM public.club_medal_leaderboard WHERE competition_id='f8000000-0000-0000-0000-000000000001';
 BEGIN PERFORM public.refresh_club_medal_leaderboard('f8000000-0000-0000-0000-000000000001'); RAISE EXCEPTION 'Missing generic Kyorugi mirror accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT count(*) FROM public.club_medal_leaderboard WHERE competition_id='f8000000-0000-0000-0000-000000000001')<>before_count
 OR (SELECT coalesce(sum(total_points),0) FROM public.club_medal_leaderboard WHERE competition_id='f8000000-0000-0000-0000-000000000001')<>before_points
 THEN RAISE EXCEPTION 'Missing Kyorugi mirror check changed existing club ranking'; END IF;
END $$;
RESET ROLE;
INSERT INTO public.competition_final_results(competition_id,category_name,event_type,athlete_id,athlete_name,athlete_club,final_rank,medal,ranking_points_awarded,publish_status)
VALUES ('f8000000-0000-0000-0000-000000000001','Fixture','Kyorugi','f6000000-0000-0000-0000-000000000004','Same Name','Alpha',1,'gold',100,'draft');
-- The negative mirror probes deliberately mutate the standings. Start a fresh
-- director review only after restoring the exact fixture, then sign that snapshot.
SET ROLE authenticated;
DO $$ DECLARE c uuid:='f8000000-0000-0000-0000-000000000001'; x jsonb; t timestamptz;
BEGIN
 PERFORM set_config('fixture.uid','f6000000-0000-0000-0000-000000000001',true);
 x:=public.phase383_director_review(c,'f9000000-0000-0000-0000-000000000001',NULL,'review','Synthetic');
 t:=(x->'row'->>'updated_at')::timestamptz;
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
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.phase386_rank('f8000000-0000-0000-0000-000000000001'); RAISE EXCEPTION 'Anonymous rank'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE386_PROBES_PASSED';
