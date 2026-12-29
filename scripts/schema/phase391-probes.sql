BEGIN;
INSERT INTO auth.users(id) SELECT ('39100000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,6)n;
INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase391.invalid',(CASE WHEN n<=2 THEN 'federation' WHEN n=6 THEN 'ligue' ELSE 'athlete' END)::public.federation_role,true,false,false
 FROM generate_series(1,6)n JOIN auth.users ON id=('39100000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.athletes(id,name,license_no,user_id,date_of_birth) VALUES
 ('39110000-0000-0000-0000-000000000001','Homonyme synthétique','P391-1','39100000-0000-0000-0000-000000000003',CURRENT_DATE-interval '12 years'),
 ('39110000-0000-0000-0000-000000000002','Homonyme synthétique','P391-2','39100000-0000-0000-0000-000000000005',CURRENT_DATE-interval '24 years');
INSERT INTO public.exam_sessions(id,title,exam_date,target_belt_id,workflow_status,scoring_open,created_by) VALUES
 ('39120000-0000-0000-0000-000000000001','Synthetic grade',CURRENT_DATE,'bleue','terminée',false,'39100000-0000-0000-0000-000000000001');
INSERT INTO public.exam_session_candidates(id,session_id,athlete_id,full_name,current_belt,eligibility_status) VALUES
 ('39130000-0000-0000-0000-000000000001','39120000-0000-0000-0000-000000000001','39110000-0000-0000-0000-000000000001','Synthetic','verte','éligible'),
 ('39130000-0000-0000-0000-000000000002','39120000-0000-0000-0000-000000000001','39110000-0000-0000-0000-000000000002','Synthetic','verte','éligible');
INSERT INTO public.exam_final_rankings(session_id,candidate_id,decision,decision_by,published,published_at) VALUES
 ('39120000-0000-0000-0000-000000000001','39130000-0000-0000-0000-000000000001','réussi','39100000-0000-0000-0000-000000000001',true,now()),
 ('39120000-0000-0000-0000-000000000001','39130000-0000-0000-0000-000000000002','échoué','39100000-0000-0000-0000-000000000001',true,now());
INSERT INTO public.exam_score_audit_trail(session_id,candidate_id,action_type,action_detail,performed_by) VALUES
 ('39120000-0000-0000-0000-000000000001','39130000-0000-0000-0000-000000000001','results_published','{"decision":"réussi"}','39100000-0000-0000-0000-000000000001'),
 ('39120000-0000-0000-0000-000000000001','39130000-0000-0000-0000-000000000002','results_published','{"decision":"échoué"}','39100000-0000-0000-0000-000000000001');
GRANT USAGE ON SCHEMA storage TO authenticated,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
SET ROLE authenticated;
DO $$ DECLARE c uuid:='39130000-0000-0000-0000-000000000001'; failed uuid:='39130000-0000-0000-0000-000000000002';g uuid:='39140000-0000-0000-0000-000000000001'; h uuid:='39150000-0000-0000-0000-000000000001'; a uuid:='39110000-0000-0000-0000-000000000001'; proof uuid:='39160000-0000-0000-0000-000000000001'; representative uuid:='39100000-0000-0000-0000-000000000004'; minor uuid:='39100000-0000-0000-0000-000000000003'; sess uuid:='39120000-0000-0000-0000-000000000001';x jsonb;d text;pd text:=repeat('a',64);path text:='39100000-0000-0000-0000-000000000001/39160000-0000-0000-0000-000000000002.pdf';
BEGIN
 PERFORM set_config('fixture.uid','39100000-0000-0000-0000-000000000006',true);
 BEGIN PERFORM public.phase391_registry('propose',p_request=>g,p_candidate=>c);RAISE EXCEPTION 'League issuance accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid','39100000-0000-0000-0000-000000000001',true);
 BEGIN PERFORM public.phase391_registry('propose',p_request=>gen_random_uuid(),p_candidate=>failed);RAISE EXCEPTION 'Failed exam certified';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 x:=public.phase391_registry('propose',p_request=>g,p_candidate=>c);d:=x->>'fingerprint';
 IF x->>'status'<>'pending' OR x->>'token' IS NOT NULL THEN RAISE EXCEPTION 'Pending exposed';END IF;
 BEGIN PERFORM public.phase391_registry('approve',p_id=>g,p_request=>gen_random_uuid(),p_digest=>d);RAISE EXCEPTION 'Self approval';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 INSERT INTO storage.objects(bucket_id,name) VALUES('federation-documents',path);
 INSERT INTO public.federation_documents(id,title,category,uploaded_by,file_path,related_entity,related_id) VALUES(proof,'Synthetic authority','document_federation',auth.uid(),path,'guardian_authority',a);
 PERFORM public.phase391_registry('guardian_propose',p_request=>h,p_athlete=>a,p_representative=>representative,p_proof=>proof,p_digest=>pd,p_until=>CURRENT_DATE+30);
 BEGIN PERFORM public.phase391_registry('guardian_approve',p_id=>h,p_request=>gen_random_uuid(),p_digest=>pd);RAISE EXCEPTION 'Self mandate approved';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid','39100000-0000-0000-0000-000000000002',true);
 x:=public.phase391_registry('approve',p_id=>g,p_request=>'39140000-0000-0000-0000-000000000002',p_digest=>d);
 IF x->>'status'<>'current' OR x->>'token' IS NULL THEN RAISE EXCEPTION 'Issue failed';END IF;
 PERFORM set_config('fixture.phase391.token',x->>'token',true);
 BEGIN PERFORM public.phase391_registry('notify',p_id=>g,p_request=>gen_random_uuid(),p_digest=>d,p_target=>minor);RAISE EXCEPTION 'Minor delivery accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase391_registry('notify',p_id=>g,p_request=>gen_random_uuid(),p_digest=>d,p_target=>representative);RAISE EXCEPTION 'Pending mandate accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM public.phase391_registry('guardian_approve',p_id=>h,p_request=>'39150000-0000-0000-0000-000000000002',p_digest=>pd);
 PERFORM public.phase391_registry('notify',p_id=>g,p_request=>'39140000-0000-0000-0000-000000000003',p_digest=>d,p_target=>representative);
 PERFORM public.phase391_registry('notify',p_id=>g,p_request=>'39140000-0000-0000-0000-000000000003',p_digest=>d,p_target=>representative);
 x:=public.phase391_result_notice(sess);
 IF (x->>'sent')::int<>2 OR (public.phase391_result_notice(sess)->>'sent')::int<>0 THEN RAISE EXCEPTION 'Notice replay or scope failure %',x;END IF;
 PERFORM set_config('fixture.uid',representative::text,true);
 IF public.phase391_registry('read',p_id=>g)->'payload'->>'target_belt'<>'bleue' THEN RAISE EXCEPTION 'Authorized guardian denied';END IF;
 PERFORM set_config('fixture.uid','39100000-0000-0000-0000-000000000005',true);
 BEGIN PERFORM public.phase391_registry('read',p_id=>g);RAISE EXCEPTION 'Homonym leak';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',minor::text,true);
 IF jsonb_array_length(public.phase391_registry('list')->'rows')<>1 THEN RAISE EXCEPTION 'Own diploma missing';END IF;
 BEGIN PERFORM * FROM public.phase391_grades;RAISE EXCEPTION 'Direct ledger read';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid','39100000-0000-0000-0000-000000000001',true);
 PERFORM public.phase391_registry('guardian_revoke',p_id=>h,p_request=>'39150000-0000-0000-0000-000000000003',p_digest=>pd,p_reason=>'Synthetic withdrawal');
 PERFORM set_config('fixture.uid',representative::text,true);
 BEGIN PERFORM public.phase391_registry('read',p_id=>g);RAISE EXCEPTION 'Revoked mandate retained';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ DECLARE x jsonb;BEGIN
 x:=public.phase391_check(current_setting('fixture.phase391.token')::uuid);
 IF x->>'status'<>'current' OR (SELECT count(*) FROM jsonb_object_keys(x))<>4 OR x::text LIKE '%Homonyme%' THEN RAISE EXCEPTION 'Public leak %',x; END IF;
 BEGIN PERFORM public.phase391_registry('list');RAISE EXCEPTION 'Anonymous private registry';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.phase391_result_notices)<>2 OR (SELECT count(*) FROM public.phase391_events WHERE action='notified')<>1 THEN RAISE EXCEPTION 'Receipt counts';END IF;
 BEGIN UPDATE public.phase391_grades SET payload='{}';RAISE EXCEPTION 'Archive mutation accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
ROLLBACK;
SELECT 'PHASE391_PROBES_PASSED';
