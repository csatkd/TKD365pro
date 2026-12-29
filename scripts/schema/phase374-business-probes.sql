BEGIN;
INSERT INTO auth.users(id) SELECT ('81000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,8)n;
INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase374.invalid',
 (CASE WHEN n IN (3,4) THEN 'ligue' WHEN n=5 THEN 'federation' WHEN n=6 THEN 'maitre' WHEN n=7 THEN 'athlete' ELSE 'arbitre' END)::public.federation_role,
 n<>8,false,false
 FROM generate_series(1,8)n JOIN auth.users ON id=('81000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,created_by) VALUES
 ('82000000-0000-0000-0000-000000000001','Fixture A','81000000-0000-0000-0000-000000000003'),
 ('82000000-0000-0000-0000-000000000002','Fixture B','81000000-0000-0000-0000-000000000004');
INSERT INTO public.referee_assignments(id,competition_id,referee_id,discipline,assignment_status) VALUES
 ('83000000-0000-0000-0000-000000000001','82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','casse','pending'),
 ('83000000-0000-0000-0000-000000000002','82000000-0000-0000-0000-000000000002','81000000-0000-0000-0000-000000000002','kyorugi','pending');
INSERT INTO public.judge_assignments(id,competition_id,judge_id,judge_name,judge_role) VALUES
 ('83000000-0000-0000-0000-000000000003','82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','Synthetic','juge_central');
INSERT INTO public.exam_sessions(id,title,exam_date,target_belt_id,workflow_status,scoring_open,created_by) VALUES
 ('84000000-0000-0000-0000-000000000001','Grade A',CURRENT_DATE,'blue','en_cours',true,'81000000-0000-0000-0000-000000000003'),
 ('84000000-0000-0000-0000-000000000002','Grade B',CURRENT_DATE,'blue','en_cours',true,'81000000-0000-0000-0000-000000000006');
INSERT INTO public.exam_session_candidates(id,session_id,full_name,current_belt) VALUES
 ('85000000-0000-0000-0000-000000000001','84000000-0000-0000-0000-000000000001','Synthetic A','green'),
 ('85000000-0000-0000-0000-000000000002','84000000-0000-0000-0000-000000000002','Synthetic B','green'),
 ('85000000-0000-0000-0000-000000000003','84000000-0000-0000-0000-000000000001','Synthetic C','green');
INSERT INTO public.clubs(id,name,code) VALUES ('86000000-0000-0000-0000-000000000001','Club A','P374-A'),('86000000-0000-0000-0000-000000000002','Club B','P374-B');
INSERT INTO public.club_members(id,club_id,user_id,full_name) VALUES
 ('87000000-0000-0000-0000-000000000001','86000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','Synthetic member'),
 ('87000000-0000-0000-0000-000000000002','86000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000002','Synthetic waitlist');
INSERT INTO public.club_events(id,club_id,title,event_status,start_datetime,end_datetime,max_participants,registration_open,registration_visibility) VALUES
 ('88000000-0000-0000-0000-000000000001','86000000-0000-0000-0000-000000000001','Public fixture','confirme',now()+interval '2 days',now()+interval '3 days',1,true,'public'),
 ('88000000-0000-0000-0000-000000000002','86000000-0000-0000-0000-000000000001','Private fixture','confirme',now()+interval '2 days',now()+interval '3 days',1,true,'club');
INSERT INTO public.club_event_registrations(event_id,club_id,member_id,user_id,status) VALUES
 ('88000000-0000-0000-0000-000000000001','86000000-0000-0000-0000-000000000001','87000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','inscrit'),
 ('88000000-0000-0000-0000-000000000001','86000000-0000-0000-0000-000000000001','87000000-0000-0000-0000-000000000002','81000000-0000-0000-0000-000000000002','liste_attente'),
 ('88000000-0000-0000-0000-000000000002','86000000-0000-0000-0000-000000000001','87000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','inscrit');
SET ROLE authenticated;
DO $p$
DECLARE
 a uuid:='82000000-0000-0000-0000-000000000001'; b uuid:='82000000-0000-0000-0000-000000000002';
 r uuid:='83000000-0000-0000-0000-000000000001'; r2 uuid:='83000000-0000-0000-0000-000000000002';
 e uuid:='84000000-0000-0000-0000-000000000001'; e2 uuid:='84000000-0000-0000-0000-000000000002';
 c uuid:='85000000-0000-0000-0000-000000000001'; c2 uuid:='85000000-0000-0000-0000-000000000002';
 ev uuid:='88000000-0000-0000-0000-000000000001'; ev2 uuid:='88000000-0000-0000-0000-000000000002';
 myself uuid:='81000000-0000-0000-0000-000000000001';
 scores jsonb:='[{"judge_name":"Synthetic","technique_score":8,"presentation_score":7,"difficulty_score":6}]';
 result jsonb; affected integer;
BEGIN
 PERFORM set_config('fixture.uid',myself::text,true);
 IF (SELECT count(*) FROM public.referee_assignments)<>1 OR (SELECT count(*) FROM public.judge_assignments)<>1 THEN RAISE EXCEPTION 'Own official read scope'; END IF;
 BEGIN INSERT INTO public.referee_assignments(competition_id,referee_id,discipline,assignment_status) VALUES(a,myself,'casse','confirmed'); RAISE EXCEPTION 'self insertion accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.judge_assignments(competition_id,judge_id,judge_name,judge_role) VALUES(a,myself,'Self','juge_central'); RAISE EXCEPTION 'self judge insert accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.referee_assignments SET competition_id=b,assignment_status='confirmed' WHERE id=r; RAISE EXCEPTION 'self competition change accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.referee_assignments SET discipline='kyorugi',assignment_status='confirmed' WHERE id=r; RAISE EXCEPTION 'self discipline change accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.referee_assignments SET assignment_status='confirmed' WHERE id=r AND assignment_status='pending'; GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 OR NOT EXISTS(SELECT 1 FROM public.referee_assignments WHERE id=r AND confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'confirmation not persisted'; END IF;
 BEGIN UPDATE public.referee_assignments SET assignment_status='declined' WHERE id=r; RAISE EXCEPTION 'response replay accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.referee_assignments SET assignment_status='confirmed' WHERE id=r2; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'cross-official write'; END IF;
 DELETE FROM public.referee_assignments WHERE id=r; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'self delete'; END IF;
 UPDATE public.judge_assignments SET availability_status='unavailable'; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'self judge write'; END IF;
 IF (SELECT count(*) FROM public.get_my_public_club_activity_registrations(ARRAY[ev,ev2]))<>1 THEN RAISE EXCEPTION 'public registrations scope'; END IF;
 result:=public.cancel_club_event_registration(ev);
 IF result->>'status'<>'annule' OR (result->>'promoted_from_waitlist')::boolean IS NOT TRUE OR (result->>'registered_count')::integer<>1 THEN RAISE EXCEPTION 'waitlist promotion failed'; END IF;
 result:=public.cancel_club_event_registration(ev);
 IF (result->>'already_cancelled')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'cancellation not idempotent'; END IF;
 PERFORM set_config('fixture.uid','81000000-0000-0000-0000-000000000007',true);
 BEGIN PERFORM public.cancel_club_event_registration(ev); RAISE EXCEPTION 'outsider cancellation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.get_my_public_club_activity_registrations(ARRAY[ev,ev2])) THEN RAISE EXCEPTION 'outsider read'; END IF;
 PERFORM set_config('fixture.uid','81000000-0000-0000-0000-000000000003',true);
 UPDATE public.referee_assignments SET notes='League A' WHERE id=r; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>1 THEN RAISE EXCEPTION 'legitimate staff update blocked'; END IF;
 UPDATE public.referee_assignments SET notes='Cross league' WHERE id=r2; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'cross league write'; END IF;
 BEGIN UPDATE public.referee_assignments SET competition_id=b WHERE id=r; RAISE EXCEPTION 'cross league relocation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.save_exam_candidate_round_scores(e2,c2,1,scores,'[]'); RAISE EXCEPTION 'cross exam write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 result:=public.save_exam_candidate_round_scores(e,c,1,scores,'[{"deduction_type":"test","deduction_value":1}]');
 IF (result->>'judge_count')::int<>1 THEN RAISE EXCEPTION 'grade save failed'; END IF;
 BEGIN PERFORM public.save_exam_candidate_round_scores(e,c,1,jsonb_set(scores,'{0,technique_score}','null'),'[]'); RAISE EXCEPTION 'missing score accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.save_exam_candidate_round_scores(e,c,1,scores,'[{"deduction_type":"test","deduction_value":null}]'); RAISE EXCEPTION 'NULL deduction accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('fixture.uid','81000000-0000-0000-0000-000000000006',true);
 result:=public.save_exam_candidate_round_scores(e2,c2,1,scores,'[]');
 IF (result->>'judge_count')::int<>1 THEN RAISE EXCEPTION 'owner maitre score rejected'; END IF;
END
$p$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT net_score FROM public.exam_candidate_round_aggregates WHERE candidate_id='85000000-0000-0000-0000-000000000001') IS DISTINCT FROM 20 THEN RAISE EXCEPTION 'grade atomicity incorrect'; END IF;
 IF (SELECT count(*) FROM public.exam_score_audit_trail)<>2 THEN RAISE EXCEPTION 'grade audit mismatch'; END IF;
 IF (SELECT status FROM public.club_event_registrations WHERE member_id='87000000-0000-0000-0000-000000000002') IS DISTINCT FROM 'inscrit' THEN RAISE EXCEPTION 'waitlist persisted mismatch'; END IF;
END $$;
UPDATE public.exam_final_rankings SET published=true WHERE candidate_id='85000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $$ BEGIN
 PERFORM set_config('fixture.uid','81000000-0000-0000-0000-000000000003',true);
 BEGIN
  PERFORM public.save_exam_candidate_round_scores('84000000-0000-0000-0000-000000000001','85000000-0000-0000-0000-000000000003',1,'[]','[]');
  RAISE EXCEPTION 'published session changed';
 EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 PERFORM set_config('fixture.uid','',true);
 IF EXISTS(SELECT 1 FROM public.get_my_public_club_activity_registrations(ARRAY['88000000-0000-0000-0000-000000000001'::uuid])) THEN RAISE EXCEPTION 'anonymous registration exposure'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE374_BUSINESS_PROBES_PASSED';
