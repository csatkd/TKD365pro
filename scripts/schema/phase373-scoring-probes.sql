-- Synthetic data only; never real accounts, scores or documents.
BEGIN;
INSERT INTO auth.users(id) SELECT ('71000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,11) n;
INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase373.invalid',
 (CASE WHEN n IN (8,9) THEN 'ligue' WHEN n=10 THEN 'federation' ELSE 'arbitre' END)::public.federation_role,
 n<>11,false,false
 FROM generate_series(1,11)n JOIN auth.users ON id=('71000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,comp_type,created_by) VALUES
 ('72000000-0000-0000-0000-000000000001','Synthetic Casse','Casse','71000000-0000-0000-0000-000000000008'),
 ('72000000-0000-0000-0000-000000000002','Synthetic Poomsae','Poomsae','71000000-0000-0000-0000-000000000008');
INSERT INTO public.competition_workflow_states(competition_id,phase) SELECT id,'scoring' FROM public.competitions;
INSERT INTO public.casse_registrations(id,competition_id,registration_status) VALUES
 ('73000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','approved');
INSERT INTO public.referee_assignments(referee_id,competition_id,assignment_status,discipline) VALUES
 ('71000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','confirmed','casse'),
 ('71000000-0000-0000-0000-000000000002','72000000-0000-0000-0000-000000000002','confirmed','casse'),
 ('71000000-0000-0000-0000-000000000003','72000000-0000-0000-0000-000000000001','pending','casse'),
 ('71000000-0000-0000-0000-000000000004','72000000-0000-0000-0000-000000000001','confirmed','kyorugi'),
 ('71000000-0000-0000-0000-000000000011','72000000-0000-0000-0000-000000000001','confirmed','casse');
INSERT INTO public.poomsae_match_pairings(competition_id,tatami) VALUES ('72000000-0000-0000-0000-000000000002','Tatami 1');
SET ROLE authenticated;
DO $probe$
DECLARE
 c uuid:='72000000-0000-0000-0000-000000000001'; p uuid:='72000000-0000-0000-0000-000000000002';
 r uuid:='73000000-0000-0000-0000-000000000001'; n integer; entries jsonb; panel jsonb; result jsonb;
BEGIN
 SELECT jsonb_agg(jsonb_build_object('judge_number',i,'score_technique',6,'score_presentation',7,'technique_execution',5,'technique_power',8,'technique_speed',9,'board_difficulty_score',4,'deductions',1)) INTO entries FROM generate_series(1,3)i;
 SELECT jsonb_agg(jsonb_build_object('judge_number',i,'judge_id','71000000-0000-0000-0000-'||lpad(i::text,12,'0'))) INTO panel FROM generate_series(1,5)i;
 FOREACH n IN ARRAY ARRAY[2,3,4,11] LOOP
  PERFORM set_config('fixture.uid','71000000-0000-0000-0000-'||lpad(n::text,12,'0'),true);
  BEGIN PERFORM public.save_casse_round_scores(c,r,1,entries,false); RAISE EXCEPTION 'Unauthorized Casse actor %',n;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 PERFORM set_config('fixture.uid','71000000-0000-0000-0000-000000000001',true);
 BEGIN PERFORM public.save_casse_round_scores(c,r,NULL,entries,false); RAISE EXCEPTION 'NULL round accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid Casse score request' THEN RAISE; END IF; END;
 BEGIN PERFORM public.save_casse_round_scores(c,r,1,entries,NULL); RAISE EXCEPTION 'NULL finalize accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid Casse score request' THEN RAISE; END IF; END;
 BEGIN PERFORM public.save_casse_round_scores(c,r,1,jsonb_set(entries,'{0,technique_speed}','null'),false); RAISE EXCEPTION 'NULL score accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid or duplicate Casse judge scores' THEN RAISE; END IF; END;
 BEGIN PERFORM public.save_casse_round_scores(c,r,1,jsonb_set(entries,'{0,score_technique}','11'),false); RAISE EXCEPTION 'Out-of-range score accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid or duplicate Casse judge scores' THEN RAISE; END IF; END;
 BEGIN PERFORM public.save_casse_round_scores(c,r,1,jsonb_set(entries,'{0,judge_number}','2'),false); RAISE EXCEPTION 'Duplicate score accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid or duplicate Casse judge scores' THEN RAISE; END IF; END;
 result:=public.save_casse_round_scores(c,r,1,entries,true);
 IF (result->>'round_total')::numeric IS DISTINCT FROM 18 OR (result->>'judges_count')::integer IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'Casse aggregate incorrect'; END IF;
 BEGIN PERFORM public.save_casse_round_scores(c,r,1,entries,false); RAISE EXCEPTION 'Finalized score accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'This Casse attempt has already been finalized' THEN RAISE; END IF; END;
 PERFORM set_config('fixture.uid','71000000-0000-0000-0000-000000000009',true);
 BEGIN PERFORM public.save_poomsae_judge_panel(p,'Tatami 1',5,panel); RAISE EXCEPTION 'Unrelated league accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.save_poomsae_judge_panel(p,'Tatami 1',panel); RAISE EXCEPTION 'Legacy cross-league accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','71000000-0000-0000-0000-000000000008',true);
 result:=public.save_poomsae_judge_panel(p,'Tatami 1',panel);
 IF (result->>'judge_count')::integer IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'Poomsae panel incorrect'; END IF;
 BEGIN PERFORM public.save_poomsae_judge_panel(p,'Tatami 1',7,panel); RAISE EXCEPTION 'Unapproved seven judge panel accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Sept juges sont permis%' THEN RAISE; END IF; END;
END;
$probe$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.casse_judge_scores)<>3 OR (SELECT round_total FROM public.casse_round_aggregates)<>18
 OR (SELECT count(*) FROM public.poomsae_judge_assignments)<>5 THEN RAISE EXCEPTION 'Atomic persisted results incorrect'; END IF;
END $$;
ROLLBACK;
SELECT 'PHASE373_SCORING_PROBES_PASSED';
