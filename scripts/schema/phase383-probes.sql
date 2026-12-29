BEGIN;
INSERT INTO auth.users(id) SELECT ('d1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,7)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase383.invalid','Synthetic '||n,(CASE WHEN n IN(1,2) THEN 'ligue' WHEN n IN(3,4,7) THEN 'federation' WHEN n=5 THEN 'arbitre' ELSE 'athlete' END)::public.federation_role,n<>7,false,false
 FROM generate_series(1,7)n JOIN auth.users ON id=('d1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,created_by) VALUES
 ('d2000000-0000-0000-0000-000000000001','A','d1000000-0000-0000-0000-000000000001'),
 ('d2000000-0000-0000-0000-000000000002','B','d1000000-0000-0000-0000-000000000002');
INSERT INTO public.competition_workflow_states(competition_id,phase) SELECT id,'results' FROM public.competitions;
INSERT INTO public.match_rounds(id,competition_id,event_type,category,stage) VALUES ('d3000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','Kyorugi','Fixture','finale');
INSERT INTO public.match_scores(id,competition_id,round_id,athlete_red_name,athlete_blue_name,score_red,score_blue,winner_side) VALUES ('d4000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','Red','Blue',12,8,'red');
INSERT INTO public.competition_final_results(id,competition_id,category_name,athlete_name,final_rank,publish_status) VALUES ('d5000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','Fixture','Red',1,'draft');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.match_protests,public.match_result_validations,public.match_result_audit_trail,public.director_results_approvals TO authenticated,anon;
CREATE POLICY phase383_probe_claim ON public.match_protests FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
CREATE POLICY phase383_probe_validation ON public.match_result_validations FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
CREATE POLICY phase383_probe_audit ON public.match_result_audit_trail FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
CREATE POLICY phase383_probe_director ON public.director_results_approvals FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $$
DECLARE owner uuid:='d1000000-0000-0000-0000-000000000001'; foreign_league uuid:='d1000000-0000-0000-0000-000000000002'; fed uuid:='d1000000-0000-0000-0000-000000000003'; fed2 uuid:='d1000000-0000-0000-0000-000000000004'; c uuid:='d2000000-0000-0000-0000-000000000001'; other_c uuid:='d2000000-0000-0000-0000-000000000002'; score uuid:='d4000000-0000-0000-0000-000000000001'; claim uuid:='d6000000-0000-0000-0000-000000000001'; review uuid:='d6000000-0000-0000-0000-000000000002'; director uuid:='d6000000-0000-0000-0000-000000000003'; x jsonb; ct timestamptz; rt timestamptz; dt timestamptz; who uuid; affected int;
fields jsonb:='{"match_reference":"M1","protesting_club":"Synthetic","protest_reason":"Score"}';
corrected jsonb:='{"score_red":13,"score_blue":8,"penalties_red":0,"penalties_blue":0,"winner":"red","correction_reason":"Synthetic correction","review_notes":"Reviewed","protest_flag":false}';
BEGIN
 FOREACH who IN ARRAY ARRAY[foreign_league,'d1000000-0000-0000-0000-000000000005'::uuid,'d1000000-0000-0000-0000-000000000006'::uuid,'d1000000-0000-0000-0000-000000000007'::uuid] LOOP
  PERFORM set_config('fixture.uid',who::text,true);
  BEGIN PERFORM public.phase383_protest(c,claim,NULL,'create',fields); RAISE EXCEPTION 'Foreign claim accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.phase383_match_review(c,review,score,NULL,'submit','{}'); RAISE EXCEPTION 'Foreign review accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 PERFORM set_config('fixture.uid',owner::text,true);
 x:=public.phase383_protest(c,claim,NULL,'create',fields);ct:=(x->'row'->>'updated_at')::timestamptz;
 IF x->>'status' IS DISTINCT FROM 'applied' OR x->'row'->>'submitted_by' IS DISTINCT FROM owner::text THEN RAISE EXCEPTION 'Claim intake invalid'; END IF;
 BEGIN PERFORM public.phase383_protest(c,claim,ct,'review','{}'); RAISE EXCEPTION 'Self review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase383_protest(c,claim,ct,'edit',fields||'{"submitted_by":"fake"}'); RAISE EXCEPTION 'Forged identity'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 x:=public.phase383_match_review(c,review,score,NULL,'submit','{}');rt:=(x->'row'->>'updated_at')::timestamptz;
 IF x->'row'->>'snapshot_score_red' IS DISTINCT FROM '12' THEN RAISE EXCEPTION 'Snapshot not canonical'; END IF;
 BEGIN PERFORM public.phase383_match_review(c,review,score,rt,'review',corrected); RAISE EXCEPTION 'Self review accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase383_director_review(c,director,NULL,'review','Synthetic');dt:=(x->'row'->>'updated_at')::timestamptz;
 PERFORM set_config('fixture.uid',fed::text,true);
 BEGIN PERFORM public.phase383_director_review(c,director,dt,'sign','Synthetic'); RAISE EXCEPTION 'Open claims bypass'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 x:=public.phase383_protest(c,claim,ct,'review','{}');ct:=(x->'row'->>'updated_at')::timestamptz;
 BEGIN PERFORM public.phase383_protest(c,claim,ct,'accept','{}'); RAISE EXCEPTION 'Reason omitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase383_protest(c,claim,ct,'reject','{"resolution_notes":"Synthetic reason"}');ct:=(x->'row'->>'updated_at')::timestamptz;
 BEGIN PERFORM public.phase383_protest(c,claim,ct,'review','{}'); RAISE EXCEPTION 'Final claim overwritten'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase383_match_review(c,review,score,rt,'validate',corrected||'{"correction_reason":""}'); RAISE EXCEPTION 'Correction without reason'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 x:=public.phase383_match_review(c,review,score,rt,'validate',corrected);rt:=(x->'row'->>'updated_at')::timestamptz;
 BEGIN PERFORM public.phase383_match_review(c,review,score,rt,'sign','{}'); RAISE EXCEPTION 'Self attestation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',fed2::text,true);
 x:=public.phase383_match_review(c,review,score,rt,'sign','{}');rt:=(x->'row'->>'updated_at')::timestamptz;
 IF length(x->'row'->>'signature_hash')<>64 THEN RAISE EXCEPTION 'Invalid attestation'; END IF;
 BEGIN PERFORM public.phase383_match_review(c,review,score,rt,'publish','{}'); RAISE EXCEPTION 'Early publication'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 x:=public.phase383_director_review(c,director,dt,'sign','Synthetic');
 IF NOT public.phase383_publication_ready(c) OR public.phase383_publication_ready(other_c) THEN RAISE EXCEPTION 'Director gate failed'; END IF;
 UPDATE public.match_result_validations SET corrected_score_red=999;GET DIAGNOSTICS affected=ROW_COUNT;IF affected<>0 THEN RAISE EXCEPTION 'Direct review mutation';END IF;
 UPDATE public.match_protests SET protest_status='accepted';GET DIAGNOSTICS affected=ROW_COUNT;IF affected<>0 THEN RAISE EXCEPTION 'Direct claim mutation';END IF;
 DELETE FROM public.match_result_audit_trail;GET DIAGNOSTICS affected=ROW_COUNT;IF affected<>0 THEN RAISE EXCEPTION 'Direct audit deletion';END IF;
 PERFORM set_config('fixture.uid',foreign_league::text,true);
 IF EXISTS(SELECT 1 FROM public.match_protests) OR EXISTS(SELECT 1 FROM public.match_result_validations) OR EXISTS(SELECT 1 FROM public.match_result_audit_trail) OR EXISTS(SELECT 1 FROM public.director_results_approvals) THEN RAISE EXCEPTION 'Cross league leak';END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.match_result_audit_trail)<>3 OR (SELECT count(*) FROM public.phase383_sport_actions)<>8 THEN RAISE EXCEPTION 'Atomic audit count'; END IF;
 BEGIN UPDATE public.match_scores SET score_red=99 WHERE id='d4000000-0000-0000-0000-000000000001';RAISE EXCEPTION 'Freeze bypass';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
UPDATE public.competition_final_results SET final_rank=2 WHERE id='d5000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $$ BEGIN
 PERFORM set_config('fixture.uid','d1000000-0000-0000-0000-000000000004',true);
 IF public.phase383_publication_ready('d2000000-0000-0000-0000-000000000001') THEN RAISE EXCEPTION 'Stale standings signed'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 BEGIN UPDATE public.competition_workflow_states SET phase='published' WHERE competition_id='d2000000-0000-0000-0000-000000000001';RAISE EXCEPTION 'Stale direct publication';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SET ROLE anon;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.match_protests) OR EXISTS(SELECT 1 FROM public.match_result_validations) OR EXISTS(SELECT 1 FROM public.match_result_audit_trail) THEN RAISE EXCEPTION 'Anonymous read';END IF; END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE383_PROBES_PASSED';
