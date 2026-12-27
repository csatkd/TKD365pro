-- Synthetic records only. No real athletes, users, receipts, payments or clubs.
DO $test$
DECLARE r text; t text;
 allowed text[] := ARRAY['user_profiles','athletes','event_registrations','public_registrations',
  'participation_fees','poomsae_judge_assignments','poomsae_match_pairings','match_referee_assignments','kyorugi_match_pairings'];
BEGIN
 IF (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>45 OR
    (SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typtype='e')<>29
 THEN RAISE EXCEPTION 'unexpected schema object count'; END IF;
 IF to_regtype('public.approval_status') IS NOT NULL THEN RAISE EXCEPTION 'ambiguous approval type'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity))
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (rolsuper OR rolbypassrls OR rolcanlogin))
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND cmd='SELECT')<>9
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND (cmd<>'SELECT' OR roles<>ARRAY['authenticated'::name]))
 THEN RAISE EXCEPTION 'unexpected access configuration'; END IF;
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
   FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(r,'public.'||t,'INSERT,UPDATE,REFERENCES')
     THEN RAISE EXCEPTION 'unexpected table-wide or write privilege: % %',r,t; END IF;
     IF has_any_column_privilege(r,'public.'||t,'SELECT') IS DISTINCT FROM (r='authenticated' AND t=ANY(allowed))
     THEN RAISE EXCEPTION 'unexpected projected column privilege: % %',r,t; END IF;
   END LOOP;
 END LOOP;
END;
$test$;

-- Two clubs intentionally share a display name. UUID is the only scope key.
INSERT INTO public.clubs(id,name,code) VALUES
 (md5('club-a')::uuid,'Fixture Same Name','FIX-A'),
 (md5('club-b')::uuid,'Fixture Same Name','FIX-B');
INSERT INTO auth.users(id) SELECT md5(x)::uuid FROM unnest(ARRAY[
 'operator','club-user-a','club-user-b','athlete-user-a','athlete-user-b','judge-a','judge-b','judge-disabled','judge-locked','judge-independent','club-unknown','judge-unassigned']) x;
INSERT INTO public.user_profiles(id,email,role,club_id,is_active,account_locked,is_independent_organizer)
VALUES
 (md5('operator')::uuid,'operator@example.invalid','federation',NULL,true,false,false),
 (md5('club-user-a')::uuid,'club-a@example.invalid','club',md5('club-a')::uuid::text,true,false,false),
 (md5('club-user-b')::uuid,'club-b@example.invalid','club',md5('club-b')::uuid::text,true,false,false),
 (md5('athlete-user-a')::uuid,'athlete-a@example.invalid','athlete',md5('club-a')::uuid::text,true,false,false),
 (md5('athlete-user-b')::uuid,'athlete-b@example.invalid','athlete',md5('club-b')::uuid::text,true,false,false),
 (md5('judge-a')::uuid,'judge-a@example.invalid','arbitre',NULL,true,false,false),
 (md5('judge-b')::uuid,'judge-b@example.invalid','arbitre',NULL,true,false,false),
 (md5('judge-disabled')::uuid,'disabled@example.invalid','arbitre',NULL,false,false,false),
 (md5('judge-locked')::uuid,'locked@example.invalid','arbitre',NULL,true,true,false),
 (md5('judge-independent')::uuid,'independent@example.invalid','arbitre',NULL,true,false,true),
 (md5('club-unknown')::uuid,'unknown@example.invalid','club','not-a-uuid',true,false,false),
 (md5('judge-unassigned')::uuid,'unassigned@example.invalid','arbitre',NULL,true,false,false);
INSERT INTO public.athletes(id,name,license_no,club_id,user_id) VALUES
 (md5('athlete-a')::uuid,'Synthetic A','FIX-LIC-A',md5('club-a')::uuid,md5('athlete-user-a')::uuid),
 (md5('athlete-b')::uuid,'Synthetic B','FIX-LIC-B',md5('club-b')::uuid,md5('athlete-user-b')::uuid);
INSERT INTO public.tkd_events(id,title,date_start) VALUES (md5('event')::uuid,'Fixture event','2027-01-01');
INSERT INTO public.competitions(id,name) VALUES
 (md5('competition-a')::uuid,'Fixture competition A'),(md5('competition-b')::uuid,'Fixture competition B');
INSERT INTO public.event_registrations(id,event_id,user_id,full_name,email,club_name,club_id,club_link_verified_at,club_link_verified_by) VALUES
 (md5('event-reg-a')::uuid,md5('event')::uuid,md5('athlete-user-a')::uuid,'A','a@example.invalid','Fixture Same Name',md5('club-a')::uuid,now(),md5('operator')::uuid),
 (md5('event-reg-b')::uuid,md5('event')::uuid,md5('athlete-user-b')::uuid,'B','b@example.invalid','Fixture Same Name',md5('club-b')::uuid,now(),md5('operator')::uuid),
 (md5('event-reg-unverified')::uuid,md5('event')::uuid,md5('athlete-user-a')::uuid,'Unverified','unverified@example.invalid','Fixture Same Name',md5('club-a')::uuid,NULL,NULL),
 (md5('event-reg-name-only')::uuid,md5('event')::uuid,md5('athlete-user-a')::uuid,'Name only','other@example.invalid','Fixture Same Name',NULL,now(),md5('operator')::uuid);
INSERT INTO public.public_registrations(id,user_id,full_name,email,club_id,club_link_verified_at,club_link_verified_by) VALUES
 (md5('public-reg-a')::uuid,md5('athlete-user-a')::uuid,'A','a@example.invalid',md5('club-a')::uuid,now(),md5('operator')::uuid),
 (md5('public-reg-b')::uuid,md5('athlete-user-b')::uuid,'B','b@example.invalid',md5('club-b')::uuid,now(),md5('operator')::uuid),
 (md5('public-reg-unverified')::uuid,md5('athlete-user-a')::uuid,'Unverified','unverified@example.invalid',md5('club-a')::uuid,now(),NULL);
INSERT INTO public.participation_fees(id,athlete_id,user_id,club_id,label,amount_due,mobile_money_transaction_code) VALUES
 (md5('fee-a')::uuid,md5('athlete-a')::uuid,md5('athlete-user-a')::uuid,md5('club-a')::uuid,'Synthetic fee',1000,'synthetic-not-a-real-transaction'),
 (md5('fee-b')::uuid,md5('athlete-b')::uuid,md5('athlete-user-b')::uuid,md5('club-b')::uuid,'Synthetic fee',1000,NULL),
 (md5('fee-conflict')::uuid,md5('athlete-b')::uuid,md5('athlete-user-a')::uuid,md5('club-a')::uuid,'Conflicting scope',1000,NULL),
 (md5('fee-no-club')::uuid,md5('athlete-a')::uuid,md5('athlete-user-a')::uuid,NULL,'Unlinked scope',1000,NULL),
 (md5('fee-club-a')::uuid,NULL,NULL,md5('club-a')::uuid,'Club-level fee',2000,NULL);
INSERT INTO public.payment_verifications(id,participation_fee_id,currency,payer_phone) VALUES
 (md5('verification')::uuid,md5('fee-a')::uuid,'XOF','fixture-phone');
INSERT INTO public.payment_receipts(verification_id,file_name,file_path) VALUES
 (md5('verification')::uuid,'fixture.txt','fixture-only');
INSERT INTO public.poomsae_registrations(id,competition_id,athlete_name) VALUES
 (md5('poom-reg-a')::uuid,md5('competition-a')::uuid,'Synthetic A'),
 (md5('poom-reg-b')::uuid,md5('competition-b')::uuid,'Synthetic B');
INSERT INTO public.poomsae_judge_assignments(competition_id,tatami_label,judge_number,panel_size,judge_id) VALUES
 (md5('competition-a')::uuid,'Tatami 1',7,7,md5('judge-a')::uuid),
 (md5('competition-a')::uuid,'Tatami 2',1,5,md5('judge-b')::uuid),
 (md5('competition-b')::uuid,'Tatami 1',1,5,md5('judge-b')::uuid),
 (md5('competition-a')::uuid,'Tatami 1',1,7,md5('judge-disabled')::uuid),
 (md5('competition-a')::uuid,'Tatami 1',2,7,md5('judge-locked')::uuid),
 (md5('competition-a')::uuid,'Tatami 1',3,7,md5('judge-independent')::uuid);
INSERT INTO public.poomsae_match_pairings(id,competition_id,tatami,athlete1_registration_id) VALUES
 (md5('poom-match-a')::uuid,md5('competition-a')::uuid,'Tatami 1',md5('poom-reg-a')::uuid),
 (md5('poom-match-b')::uuid,md5('competition-a')::uuid,'Tatami 2',md5('poom-reg-a')::uuid),
 (md5('poom-match-c')::uuid,md5('competition-b')::uuid,'Tatami 1',md5('poom-reg-b')::uuid);
INSERT INTO public.poomsae_judge_scores(competition_id,registration_id,judge_number,entered_by)
 VALUES (md5('competition-a')::uuid,md5('poom-reg-a')::uuid,7,md5('judge-a')::uuid);
INSERT INTO public.poomsae_final_results(competition_id,registration_id,medal) VALUES
 (md5('competition-a')::uuid,md5('poom-reg-a')::uuid,'gold');
INSERT INTO public.kyorugi_match_pairings(id,competition_id,weight_category,age_category,gender,format,athlete1_name,tatami)
VALUES
 (md5('ky-match-a')::uuid,md5('competition-a')::uuid,'Fixture','Senior','H','double_elimination','A','Tatami 1'),
 (md5('ky-match-b')::uuid,md5('competition-a')::uuid,'Fixture','Senior','H','knockout','B','Tatami 1'),
 (md5('ky-match-c')::uuid,md5('competition-a')::uuid,'Fixture','Senior','H','knockout','C','Tatami 1');
INSERT INTO public.match_referee_assignments(pairing_id,referee_user_id) VALUES
 (md5('ky-match-a')::uuid,md5('judge-a')::uuid),(md5('ky-match-b')::uuid,md5('judge-b')::uuid),
 (md5('ky-match-c')::uuid,md5('judge-disabled')::uuid);
INSERT INTO public.pss_data_feeds(competition_id,tatami_number,raw_payload) VALUES
 (md5('competition-a')::uuid,1,'{"fixture":true}');
INSERT INTO public.grade_passages(candidate_name,approval_status) VALUES ('Fixture','soumis');
INSERT INTO public.bracket_approval_requests(competition_id,competition_name,discipline,category,approval_status)
 VALUES (md5('competition-a')::uuid,'Fixture','poomsae','Fixture','pending');
INSERT INTO public.federation_ranking_points_history(competition_id,athlete_name,competition_name,category_name,final_rank,discipline,source_result_id)
 VALUES (md5('competition-a')::uuid,'Fixture','Fixture','Fixture',1,'Poomsae',md5('source-result')::uuid);

DO $test$
BEGIN
 IF (SELECT approval_status::text FROM public.grade_passages)<>'soumis' OR
    (SELECT approval_status::text FROM public.bracket_approval_requests)<>'pending'
 THEN RAISE EXCEPTION 'approval definitions not preserved'; END IF;
 BEGIN
  INSERT INTO public.grade_passages(candidate_name,approval_status) VALUES ('Fixture','pending');
  RAISE EXCEPTION 'wrong approval enum accepted';
 EXCEPTION WHEN invalid_text_representation THEN NULL; END;
 BEGIN
  INSERT INTO public.poomsae_judge_assignments(competition_id,tatami_label,judge_number,panel_size,judge_id)
   VALUES (md5('competition-a')::uuid,'Tatami 3',6,5,md5('judge-a')::uuid);
  RAISE EXCEPTION 'invalid five-judge panel accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.poomsae_judge_scores(competition_id,registration_id,judge_number)
   VALUES (md5('competition-b')::uuid,md5('poom-reg-a')::uuid,1);
  RAISE EXCEPTION 'cross-competition score accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.poomsae_match_pairings(competition_id,athlete1_registration_id)
   VALUES (md5('competition-a')::uuid,md5('poom-reg-b')::uuid);
  RAISE EXCEPTION 'cross-competition pairing accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.poomsae_final_results(competition_id,registration_id,medal)
   VALUES (md5('competition-a')::uuid,md5('poom-reg-a')::uuid,'invalid');
  RAISE EXCEPTION 'invalid medal accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.federation_ranking_points_history(competition_id,athlete_name,competition_name,category_name,final_rank,discipline,source_result_id)
   VALUES (md5('competition-a')::uuid,'Fixture','Fixture','Fixture',1,'Poomsae',md5('source-result')::uuid);
  RAISE EXCEPTION 'duplicate ranking snapshot accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.payment_verifications(participation_fee_id) VALUES (md5('fee-a')::uuid);
  RAISE EXCEPTION 'implicit currency accepted';
 EXCEPTION WHEN not_null_violation THEN NULL; END;
END;
$test$;

-- A failed permission check must not be confused with zero scoped rows:
-- these checks run under the real fixture authenticated role.
SELECT set_config('request.jwt.claim.sub',md5('club-user-a')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('club-user-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-a / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('athlete-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-a / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('event-reg-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-a / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('public-reg-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-a / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('fee-a')::uuid,md5('fee-club-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-a / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-user-a / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-user-a / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: club-user-a'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('club-user-b')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('club-user-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-b / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('athlete-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-b / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('event-reg-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-b / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('public-reg-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-b / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('fee-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-user-b / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-user-b / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-user-b / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: club-user-b'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('athlete-user-a')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('athlete-user-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-a / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('athlete-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-a / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('event-reg-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-a / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('public-reg-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-a / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('fee-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-a / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-a / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-a / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: athlete-user-a'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('athlete-user-b')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('athlete-user-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-b / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('athlete-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-b / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('event-reg-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-b / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('public-reg-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-b / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('fee-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-b / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-b / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: athlete-user-b / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: athlete-user-b'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('judge-a')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('judge-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: judge-a / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-a / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-a / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-a / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-a / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('poom-match-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: judge-a / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('ky-match-a')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: judge-a / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>1 OR (SELECT count(id) FROM public.match_referee_assignments)<>1
 THEN RAISE EXCEPTION 'assignment scope mismatch: judge-a'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('judge-b')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('judge-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: judge-b / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-b / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-b / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-b / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-b / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('poom-match-b')::uuid,md5('poom-match-c')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: judge-b / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('ky-match-b')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: judge-b / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>2 OR (SELECT count(id) FROM public.match_referee_assignments)<>1
 THEN RAISE EXCEPTION 'assignment scope mismatch: judge-b'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('judge-disabled')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-disabled / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-disabled / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-disabled / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-disabled / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-disabled / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-disabled / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-disabled / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: judge-disabled'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('judge-locked')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-locked / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-locked / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-locked / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-locked / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-locked / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-locked / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-locked / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: judge-locked'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('judge-independent')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-independent / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-independent / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-independent / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-independent / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-independent / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-independent / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-independent / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: judge-independent'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('club-unknown')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('club-unknown')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: club-unknown / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-unknown / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-unknown / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-unknown / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-unknown / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-unknown / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: club-unknown / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: club-unknown'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('judge-unassigned')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('judge-unassigned')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: judge-unassigned / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-unassigned / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-unassigned / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-unassigned / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-unassigned / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-unassigned / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: judge-unassigned / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: judge-unassigned'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('operator')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM ARRAY(SELECT x FROM unnest(ARRAY[md5('operator')::uuid]::uuid[]) x ORDER BY x)
 THEN RAISE EXCEPTION 'scope mismatch: operator / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: operator / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: operator / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: operator / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: operator / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: operator / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: operator / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: operator'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',md5('nonexistent')::uuid::text,false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: nonexistent / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: nonexistent / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: nonexistent / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: nonexistent / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: nonexistent / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: nonexistent / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: nonexistent / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: nonexistent'; END IF;
END;
$matrix$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',false);
SET ROLE authenticated;
DO $matrix$
BEGIN
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.user_profiles),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: missing / user_profiles'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.athletes),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: missing / athletes'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.event_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: missing / event_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.public_registrations),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: missing / public_registrations'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.participation_fees),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: missing / participation_fees'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.poomsae_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: missing / poomsae_match_pairings'; END IF;
 IF COALESCE((SELECT array_agg(id ORDER BY id) FROM public.kyorugi_match_pairings),'{}'::uuid[]) IS DISTINCT FROM '{}'::uuid[]
 THEN RAISE EXCEPTION 'scope mismatch: missing / kyorugi_match_pairings'; END IF;
 IF (SELECT count(id) FROM public.poomsae_judge_assignments)<>0 OR (SELECT count(id) FROM public.match_referee_assignments)<>0
 THEN RAISE EXCEPTION 'assignment scope mismatch: missing'; END IF;
END;
$matrix$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub',md5('club-user-a')::uuid::text,false);
SET ROLE authenticated;
DO $deny$
BEGIN
 BEGIN EXECUTE 'SELECT email FROM public.user_profiles'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT full_name FROM public.event_registrations'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT mobile_money_transaction_code FROM public.participation_fees'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.payment_verifications'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.payment_receipts'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.payment_admin_audit_trail'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.pss_data_feeds'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.poomsae_final_results'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.kyorugi_final_results'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.federation_ranking_points_history'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM public.poomsae_judge_scores'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SELECT * FROM auth.users'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'UPDATE public.user_profiles SET role=''federation'''; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'UPDATE public.participation_fees SET amount_paid=1000'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'DELETE FROM public.event_registrations'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'INSERT INTO public.poomsae_judge_assignments(competition_id,tatami_label,judge_number,judge_id) VALUES (NULL,''x'',1,NULL)'; RAISE EXCEPTION 'forbidden query accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$deny$;
RESET ROLE;
