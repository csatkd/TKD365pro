-- Les identités et toutes les données sont synthétiques.
DO $assert$
DECLARE t text; r text;
BEGIN
 IF (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>63
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public')<>17
 OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND cmd<>'SELECT')
 OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity))
 OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')
 THEN RAISE EXCEPTION 'unexpected phase20 schema or policy'; END IF;
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
   FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR has_any_column_privilege(r,'public.'||t,'INSERT,UPDATE,REFERENCES')
     OR (r='service_role' AND has_any_column_privilege(r,'public.'||t,'SELECT'))
     THEN RAISE EXCEPTION 'unexpected privilege: % %',r,t; END IF;
   END LOOP;
 END LOOP;
END;
$assert$;

INSERT INTO public.clubs(id,name,code) VALUES
 (md5('club-a')::uuid,'Synthetic same name','FIX-A'),
 (md5('club-b')::uuid,'Synthetic same name','FIX-B');
INSERT INTO auth.users(id) SELECT md5(x)::uuid FROM unnest(ARRAY['club-a-user','club-b-user','locked','inactive','independent','unknown','judge']) x;
INSERT INTO public.user_profiles(id,email,role,club_id,is_active,account_locked,is_independent_organizer)
SELECT md5(x)::uuid,x||'@example.invalid',CASE WHEN x='judge' THEN 'arbitre'::public.federation_role ELSE 'club'::public.federation_role END,
 CASE WHEN x='club-b-user' THEN md5('club-b')::uuid::text WHEN x='unknown' THEN 'unverified' ELSE md5('club-a')::uuid::text END,
 x<>'inactive',x='locked',x='independent'
FROM unnest(ARRAY['club-a-user','club-b-user','locked','inactive','independent','unknown','judge']) x;

INSERT INTO public.competitions(id,name) SELECT md5(x)::uuid,x FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.competition_workflow_states(competition_id,phase,results_published)
SELECT md5(x)::uuid,CASE WHEN x IN ('archived','draft') THEN x ELSE 'published' END,x<>'not-confirmed'
FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.competition_results_publications(competition_id,pub_status)
SELECT md5(x)::uuid,CASE WHEN x='draft-publication' THEN 'draft' WHEN x='archived' THEN 'archived' ELSE 'published' END
FROM unnest(ARRAY['official','archived','draft','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.accreditation_badges(id,holder_name,holder_email,access_level,qr_token,valid_from,club_id,club_link_status,club_name)
VALUES (md5('badge-a')::uuid,'Synthetic A','a@example.invalid','athlete','fixture-token-a',now(),md5('club-a')::uuid,'verified','Synthetic same name'),
 (md5('badge-b')::uuid,'Synthetic B','b@example.invalid','coach','fixture-token-b',now(),md5('club-b')::uuid,'verified','Synthetic same name'),
 (md5('badge-uncertain')::uuid,'Synthetic C','c@example.invalid','athlete','fixture-token-c',now(),NULL,'needs_review','Synthetic same name');
INSERT INTO public.accreditation_scan_logs(badge_id,scan_result,reason)
 SELECT id,'granted','synthetic only' FROM public.accreditation_badges;

INSERT INTO public.casse_registrations(id,competition_id)
SELECT md5('casse-'||x)::uuid,md5(x)::uuid FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.poomsae_registrations(id,competition_id,athlete_name)
SELECT md5('poom-'||x)::uuid,md5(x)::uuid,'Synthetic' FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.kyorugi_registrations(id,competition_id,athlete_name)
SELECT md5('ky-'||x)::uuid,md5(x)::uuid,'Synthetic' FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.casse_final_results(competition_id,registration_id,category_name,athlete_name,medal,published_at)
SELECT md5(x)::uuid,md5('casse-'||x)::uuid,'Fixture','Synthetic','gold',CASE WHEN x='row-unpublished' THEN NULL ELSE now() END
FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.poomsae_final_results(competition_id,registration_id,category_name,medal,published_at)
SELECT md5(x)::uuid,md5('poom-'||x)::uuid,'Fixture','gold',CASE WHEN x='row-unpublished' THEN NULL ELSE now() END
FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.kyorugi_final_results(competition_id,registration_id,category_name,medal,published_at)
SELECT md5(x)::uuid,md5('ky-'||x)::uuid,'Fixture','gold',CASE WHEN x='row-unpublished' THEN NULL ELSE now() END
FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.competition_final_results(competition_id,category_name,athlete_name,final_rank,publish_status)
SELECT md5(x)::uuid,'Fixture','Synthetic',1,CASE WHEN x='row-unpublished' THEN 'draft' WHEN x='archived' THEN 'archived' ELSE 'published' END
FROM unnest(ARRAY['official','archived','draft','no-publication','draft-publication','not-confirmed','row-unpublished']) x;
INSERT INTO public.national_leaderboard_pushes(id,competition_id,status) VALUES(md5('push')::uuid,md5('official')::uuid,'completed');

DO $invariants$
BEGIN
 BEGIN
 INSERT INTO public.casse_judge_scores(competition_id,registration_id,round_number,judge_number)
 VALUES(md5('draft')::uuid,md5('casse-official')::uuid,1,1);
 RAISE EXCEPTION 'cross-competition score accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.casse_match_results(competition_id,category,athlete_name,medal)
 VALUES(md5('official')::uuid,'Fixture','Synthetic','invalid');
 RAISE EXCEPTION 'invalid medal accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.accreditation_badges(holder_name,access_level,qr_token,valid_from,club_link_status)
 VALUES('Synthetic','athlete','fixture-token-invalid',now(),'verified');
 RAISE EXCEPTION 'unlinked verified badge accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.accreditation_badges(holder_name,access_level,qr_token,valid_from)
 VALUES('Synthetic','athlete','fixture-token-a',now());
 RAISE EXCEPTION 'duplicate token accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.club_competition_standings(competition_id,push_id,club_name)
 VALUES(md5('draft')::uuid,md5('push')::uuid,'Synthetic');
 RAISE EXCEPTION 'cross-competition push accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END;
$invariants$;

SET ROLE authenticated;
DO $scope$
DECLARE x text; expected uuid; seen uuid[];
BEGIN
 FOREACH x IN ARRAY ARRAY['club-a-user','club-b-user','locked','inactive','independent','unknown','judge','nonexistent'] LOOP
   PERFORM set_config('request.jwt.claim.sub',md5(x)::uuid::text,false);
   expected:=CASE WHEN x='club-a-user' THEN md5('badge-a')::uuid WHEN x='club-b-user' THEN md5('badge-b')::uuid ELSE NULL END;
   SELECT array_agg(id) INTO seen FROM public.accreditation_badges;
   IF seen IS DISTINCT FROM (CASE WHEN expected IS NULL THEN NULL::uuid[] ELSE ARRAY[expected] END)
   THEN RAISE EXCEPTION 'badge scope failed: %',x; END IF;
   SELECT array_agg(badge_id) INTO seen FROM public.accreditation_scan_logs;
   IF seen IS DISTINCT FROM (CASE WHEN expected IS NULL THEN NULL::uuid[] ELSE ARRAY[expected] END)
   THEN RAISE EXCEPTION 'scan scope failed: %',x; END IF;
 END LOOP;
END;
$scope$;
RESET ROLE;

-- Both public and authenticated identities must see only official/archived results.
SET ROLE anon;
DO $published$
DECLARE t text; n bigint; unexpected bigint;
BEGIN
 FOREACH t IN ARRAY ARRAY['competition_final_results','casse_final_results','poomsae_final_results','kyorugi_final_results'] LOOP
  EXECUTE format('SELECT count(*),count(*) FILTER(WHERE competition_id NOT IN (md5(''official'')::uuid,md5(''archived'')::uuid)) FROM public.%I',t) INTO n,unexpected;
  IF n<>2 OR unexpected<>0 THEN RAISE EXCEPTION 'public gate failed %: % %',t,n,unexpected; END IF;
 END LOOP;
END;
$published$;
RESET ROLE;
SET ROLE authenticated;
DO $published$
DECLARE t text; n bigint; unexpected bigint;
BEGIN
 FOREACH t IN ARRAY ARRAY['competition_final_results','casse_final_results','poomsae_final_results','kyorugi_final_results'] LOOP
  EXECUTE format('SELECT count(*),count(*) FILTER(WHERE competition_id NOT IN (md5(''official'')::uuid,md5(''archived'')::uuid)) FROM public.%I',t) INTO n,unexpected;
  IF n<>2 OR unexpected<>0 THEN RAISE EXCEPTION 'authenticated gate failed %: % %',t,n,unexpected; END IF;
 END LOOP;
END;
$published$;
RESET ROLE;
