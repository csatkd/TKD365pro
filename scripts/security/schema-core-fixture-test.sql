-- Synthetic fixture rows only; this file is never part of a deployment.
DO $test$
DECLARE
  expected text[] := ARRAY['user_profiles','ligues','clubs','belt_config','athletes',
    'competitions','competition_rule_profiles','category_template_sets','category_template_set_items',
    'competition_categories','competition_brackets','athlete_weigh_ins','tatami_sessions',
    'tatami_match_slots','athlete_competition_entries','kyorugi_registrations','competition_workflow_states'];
  t text;
  r text;
  n integer;
BEGIN
  IF inet_server_addr() IS NOT NULL OR current_database()<>'tkd365_phase18_fixture' THEN
    RAISE EXCEPTION 'not a local fixture';
  END IF;
  SELECT count(*) INTO n FROM pg_tables WHERE schemaname='public';
  IF n<>cardinality(expected) THEN RAISE EXCEPTION 'unexpected table count: %',n; END IF;
  IF (SELECT count(*) FROM pg_type t JOIN pg_namespace ns ON ns.oid=t.typnamespace
       WHERE ns.nspname='public' AND t.typtype='e')<>10 THEN RAISE EXCEPTION 'unexpected enum count'; END IF;
  IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public') OR
     EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace
       WHERE ns.nspname='public') THEN RAISE EXCEPTION 'unexpected policy or routine'; END IF;
  FOREACH t IN ARRAY expected LOOP
    IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
      WHERE ns.nspname='public' AND c.relname=t AND c.relrowsecurity AND c.relforcerowsecurity)
    THEN RAISE EXCEPTION 'missing RLS/force: %',t; END IF;
    EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'historical data present: %',t; END IF;
    FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      THEN RAISE EXCEPTION 'unexpected grant: % %',r,t; END IF;
    END LOOP;
  END LOOP;
END;
$test$;

INSERT INTO auth.users(id) VALUES ('00000000-0000-4000-8000-000000000001');
INSERT INTO public.user_profiles(id,email,full_name) VALUES
 ('00000000-0000-4000-8000-000000000001','fixture@example.invalid','Fixture Operator');
INSERT INTO public.ligues(id,name,code) VALUES ('00000000-0000-4000-8000-000000000002','Fixture Ligue','TEST-L');
INSERT INTO public.clubs(id,name,code,ligue_id) VALUES ('00000000-0000-4000-8000-000000000003','Fixture Club','TEST-C','00000000-0000-4000-8000-000000000002');
INSERT INTO public.athletes(id,name,license_no,club_id,user_id) VALUES
 ('00000000-0000-4000-8000-000000000004','Fixture Athlete','TEST-A','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001');
INSERT INTO public.competitions(id,name,created_by) VALUES
 ('00000000-0000-4000-8000-000000000005','Fixture Competition','00000000-0000-4000-8000-000000000001');
INSERT INTO public.competition_categories(id,competition_id,name) VALUES
 ('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000005','Fixture Category');
INSERT INTO public.competition_brackets(id,competition_id,category_name) VALUES
 ('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000005','Fixture Category');
INSERT INTO public.tatami_sessions(id,competition_id,tatami_number) VALUES
 ('00000000-0000-4000-8000-000000000008','00000000-0000-4000-8000-000000000005',1);
INSERT INTO public.tatami_match_slots(competition_id,bracket_id,tatami_number,scheduled_time) VALUES
 ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000007',1,'2027-01-01T12:00:00Z');
INSERT INTO public.athlete_weigh_ins(id,competition_id,athlete_id,athlete_name) VALUES
 ('00000000-0000-4000-8000-000000000009','00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000004','Fixture Athlete');
INSERT INTO public.athlete_competition_entries(athlete_id,competition_id,category_id,weigh_in_id) VALUES
 ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000009');
INSERT INTO public.kyorugi_registrations(athlete_id,competition_id,club_id) VALUES
 ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000003');
INSERT INTO public.competition_workflow_states(competition_id) VALUES ('00000000-0000-4000-8000-000000000005');

DO $test$
BEGIN
  IF EXISTS(SELECT 1 FROM public.competitions WHERE published OR staging_status<>'draft') OR
     EXISTS(SELECT 1 FROM public.clubs WHERE pays<>'' OR federation<>'') OR
     EXISTS(SELECT 1 FROM public.user_profiles WHERE is_super_admin OR is_admin) OR
     EXISTS(SELECT 1 FROM public.athlete_competition_entries WHERE entry_status<>'pending' OR payment_status<>'unpaid') OR
     EXISTS(SELECT 1 FROM public.tatami_sessions WHERE red_score<>0 OR blue_score<>0)
  THEN RAISE EXCEPTION 'unsafe defaults'; END IF;
  BEGIN
    INSERT INTO public.athlete_competition_entries(athlete_id) VALUES ('00000000-0000-4000-8000-000000000099');
    RAISE EXCEPTION 'foreign key accepted orphan';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.athletes(name,license_no) VALUES ('Duplicate','TEST-A');
    RAISE EXCEPTION 'duplicate license accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.competition_workflow_states(competition_id) VALUES ('00000000-0000-4000-8000-000000000005');
    RAISE EXCEPTION 'duplicate workflow accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    UPDATE public.kyorugi_registrations SET attendance_status='incorrect';
    RAISE EXCEPTION 'invalid attendance accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END;
$test$;
