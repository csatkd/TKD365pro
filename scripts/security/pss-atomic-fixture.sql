-- Synthetic schema and roles. Executed only inside the existing disposable cluster.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth, public TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('fixture.pss_uid',true),'')::uuid
$$;
CREATE TABLE public.user_profiles (
  id uuid PRIMARY KEY, role text, is_active boolean, is_super_admin boolean, is_independent_organizer boolean, account_locked boolean
);
CREATE TABLE public.tatami_sessions (
  id uuid PRIMARY KEY, competition_id uuid NOT NULL, tatami_number integer NOT NULL,
  current_match_id uuid NOT NULL, round_number integer NOT NULL, updated_at timestamptz NOT NULL,
  red_score integer NOT NULL DEFAULT 0, blue_score integer NOT NULL DEFAULT 0,
  red_gam_jeom integer NOT NULL DEFAULT 0, blue_gam_jeom integer NOT NULL DEFAULT 0,
  time_remaining_secs integer, tatami_status text, UNIQUE (competition_id,tatami_number)
);
CREATE TYPE public.pss_source AS ENUM ('daedo','kpnp','manual');
CREATE TABLE public.pss_data_feeds (
  id uuid PRIMARY KEY, competition_id uuid NOT NULL, tatami_number integer NOT NULL,
  match_id uuid NOT NULL, round_number integer NOT NULL, pss_source public.pss_source NOT NULL,
  red_score integer NOT NULL, blue_score integer NOT NULL, red_gam_jeom integer NOT NULL,
  blue_gam_jeom integer NOT NULL, time_remaining_secs integer, is_active boolean NOT NULL,
  raw_payload jsonb NOT NULL
);
INSERT INTO public.user_profiles VALUES
 ('10000000-0000-0000-0000-000000000001','arbitre',true,false,false,false),
 ('10000000-0000-0000-0000-000000000002','federation',true,false,false,false),
 ('10000000-0000-0000-0000-000000000003','arbitre',false,false,false,false),
 ('10000000-0000-0000-0000-000000000004','arbitre',true,false,true,false),
 ('10000000-0000-0000-0000-000000000005','arbitre',true,false,false,false),
 ('10000000-0000-0000-0000-000000000006','arbitre',true,false,false,true),
 ('10000000-0000-0000-0000-000000000007','arbitre',true,false,false,NULL),
 ('10000000-0000-0000-0000-000000000008','federation',true,true,false,true);
INSERT INTO public.tatami_sessions(id,competition_id,tatami_number,current_match_id,round_number,updated_at,time_remaining_secs,tatami_status)
VALUES ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',1,'40000000-0000-0000-0000-000000000001',1,'2027-01-01T10:00:00Z',120,'active'),
 ('20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002',1,'40000000-0000-0000-0000-000000000002',1,'2027-01-01T10:00:00Z',120,'active');
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tatami_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pss_data_feeds ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.user_profiles TO authenticated;
GRANT SELECT, UPDATE ON public.tatami_sessions TO authenticated;
GRANT SELECT, INSERT ON public.pss_data_feeds TO authenticated;
CREATE POLICY profile_self ON public.user_profiles FOR SELECT TO authenticated USING(id=auth.uid());
CREATE POLICY session_scope ON public.tatami_sessions FOR SELECT TO authenticated
USING(competition_id='30000000-0000-0000-0000-000000000001');
CREATE POLICY session_write ON public.tatami_sessions FOR UPDATE TO authenticated
USING(competition_id='30000000-0000-0000-0000-000000000001')
WITH CHECK(competition_id='30000000-0000-0000-0000-000000000001');
CREATE POLICY feed_read ON public.pss_data_feeds FOR SELECT TO authenticated
USING(competition_id='30000000-0000-0000-0000-000000000001');
CREATE POLICY feed_write ON public.pss_data_feeds FOR INSERT TO authenticated
WITH CHECK(competition_id='30000000-0000-0000-0000-000000000001');
-- Fixture-only trigger models a closure guard refusing the scoreboard after insert.
CREATE FUNCTION public.fixture_refuse_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.red_score=99 THEN RETURN NULL; END IF; RETURN NEW; END $$;
CREATE TRIGGER fixture_refuse BEFORE UPDATE ON public.tatami_sessions
FOR EACH ROW EXECUTE FUNCTION public.fixture_refuse_score();
\ir ../../docs/sql/phase12-pss-atomic-proposal.sql

SET ROLE authenticated;
DO $$
DECLARE v_initial timestamptz:='2027-01-01T10:00:00Z'; v_next timestamptz;
 e1 uuid:='50000000-0000-0000-0000-000000000001';
 e2 uuid:='50000000-0000-0000-0000-000000000002';
 c uuid:='30000000-0000-0000-0000-000000000001';
 m uuid:='40000000-0000-0000-0000-000000000001';
 v_result jsonb; actor text;
BEGIN
  FOREACH actor IN ARRAY ARRAY['10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000008',''] LOOP
    PERFORM set_config('fixture.pss_uid',actor,true);
    v_result:=public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',4,5,0,1,NULL);
    IF v_result->>'outcome' IS DISTINCT FROM 'denied' THEN RAISE EXCEPTION 'Role gate failed'; END IF;
  END LOOP;
  PERFORM set_config('fixture.pss_uid','10000000-0000-0000-0000-000000000001',true);
  IF (public.tkd365_submit_pss_v2(e1,'30000000-0000-0000-0000-000000000002',1,
      '40000000-0000-0000-0000-000000000002',1,v_initial,'manual',4,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
  THEN RAISE EXCEPTION 'Cross competition write allowed'; END IF;
  IF (public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',-1,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'invalid'
  THEN RAISE EXCEPTION 'Negative score allowed'; END IF;
  UPDATE public.tatami_sessions SET tatami_status='closed' WHERE competition_id=c;
  IF (public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',4,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
    OR (SELECT count(*) FROM public.pss_data_feeds)<>0 THEN RAISE EXCEPTION 'Closed scoreboard reopened'; END IF;
  UPDATE public.tatami_sessions SET tatami_status='break' WHERE competition_id=c;
  IF (public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',4,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
    OR (SELECT count(*) FROM public.pss_data_feeds)<>0 THEN RAISE EXCEPTION 'Paused scoreboard reopened'; END IF;
  UPDATE public.tatami_sessions SET tatami_status='active' WHERE competition_id=c;
  v_result:=public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',4,5,0,1,NULL);
  IF v_result->>'outcome' IS DISTINCT FROM 'applied' THEN RAISE EXCEPTION 'First apply failed: %',v_result; END IF;
  SELECT updated_at INTO v_next FROM public.tatami_sessions WHERE competition_id=c;
  IF v_next<=v_initial OR (SELECT red_score FROM public.tatami_sessions WHERE competition_id=c)<>4
    OR (SELECT time_remaining_secs FROM public.tatami_sessions WHERE competition_id=c)<>120
  THEN RAISE EXCEPTION 'Score/version/clock update failed'; END IF;
  IF (public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',4,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'replayed'
  THEN RAISE EXCEPTION 'Idempotent replay failed'; END IF;
  IF (SELECT updated_at FROM public.tatami_sessions WHERE competition_id=c) IS DISTINCT FROM v_next
  THEN RAISE EXCEPTION 'Replay changed scoreboard'; END IF;
  IF (public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',9,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
  THEN RAISE EXCEPTION 'Changed replay allowed'; END IF;
  PERFORM set_config('fixture.pss_uid','10000000-0000-0000-0000-000000000005',true);
  IF (public.tkd365_submit_pss_v2(e1,c,1,m,1,v_initial,'manual',4,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
  THEN RAISE EXCEPTION 'Other actor replay allowed'; END IF;
  PERFORM set_config('fixture.pss_uid','10000000-0000-0000-0000-000000000001',true);
  IF (public.tkd365_submit_pss_v2(e2,c,1,m,1,v_initial,'manual',7,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
  THEN RAISE EXCEPTION 'Stale version allowed'; END IF;
  IF (public.tkd365_submit_pss_v2(e2,c,1,m,2,v_next,'manual',7,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
  THEN RAISE EXCEPTION 'Wrong round allowed'; END IF;
  IF (public.tkd365_submit_pss_v2(e2,c,1,m,1,v_next,'manual',99,5,0,1,NULL)->>'outcome') IS DISTINCT FROM 'conflict'
  THEN RAISE EXCEPTION 'Refused update returned success'; END IF;
  IF (SELECT count(*) FROM public.pss_data_feeds)<>1 THEN RAISE EXCEPTION 'Orphan or duplicate event'; END IF;
  IF (public.tkd365_submit_pss_v2(e2,c,1,m,1,v_next,'manual',7,5,0,1,90)->>'outcome') IS DISTINCT FROM 'applied'
  THEN RAISE EXCEPTION 'New version could not apply'; END IF;
  UPDATE public.tatami_sessions SET tatami_status='closed' WHERE competition_id=c;
  IF (public.tkd365_submit_pss_v2(e2,c,1,m,1,v_next,'manual',7,5,0,1,90)->>'outcome') IS DISTINCT FROM 'replayed'
  OR (SELECT tatami_status FROM public.tatami_sessions WHERE competition_id=c)<>'closed'
  THEN RAISE EXCEPTION 'Closed replay altered scoreboard'; END IF;
  IF (SELECT count(*) FROM public.pss_data_feeds)<>2 OR (SELECT red_score FROM public.tatami_sessions WHERE competition_id=c)<>7
  THEN RAISE EXCEPTION 'Final event/score inconsistency'; END IF;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM public.tkd365_submit_pss_v2(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
    RAISE EXCEPTION 'Anonymous RPC was executable';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT 'PSS_ATOMIC_FIXTURE_PASSED: role, scope, version, duplicate, replay and rollback' AS verdict;
