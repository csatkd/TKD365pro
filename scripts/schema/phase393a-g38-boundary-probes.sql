BEGIN;
DO $$
DECLARE rn text;tb text;admin1 uuid:=gen_random_uuid();admin2 uuid:=gen_random_uuid();member uuid:=gen_random_uuid();
 campaign uuid:=gen_random_uuid();seg1 uuid:=gen_random_uuid();seg2 uuid:=gen_random_uuid();rq uuid:=gen_random_uuid();rv uuid:=gen_random_uuid();dos uuid:=gen_random_uuid();
 h timestamptz:=date_trunc('hour',clock_timestamp())-interval '6 hours';t timestamptz;body text;env text;sha text;s1 jsonb;s2 jsonb;c jsonb;w jsonb;dash jsonb;roster jsonb;target text;sig text:=replace(encode(decode(repeat('ab',64),'hex'),'base64'),E'\n','');revision text:=repeat('a',40);
 j uuid:=gen_random_uuid();e public.phase393a_g35_job_events;
BEGIN
 FOREACH rn IN ARRAY ARRAY['anon','authenticated','service_role','tkd365_g33_gateway','tkd365_g33_archiver','tkd365_g34_attestor','tkd365_g35_worker','tkd365_g36_monitor','tkd365_g36_recovery','tkd365_g37_auditor','tkd365_g37_witness','tkd365_g38_auditor','tkd365_g38_attestor','tkd365_g38_qualifier'] LOOP
  FOREACH tb IN ARRAY ARRAY['phase393a_g38_campaigns','phase393a_g38_segments','phase393a_g38_rechecks','phase393a_g38_campaign_seals','phase393a_g38_witness_requests','phase393a_g38_witness_approvals','phase393a_g38_witness_events','phase393a_g38_evidence','phase393a_g38_dossiers'] LOOP
   IF has_table_privilege(rn,'public.'||tb,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Direct G38 grant';END IF;
  END LOOP;
  IF has_function_privilege(rn,'public.phase393a_g38_open(uuid,timestamptz,timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g38_auditor')
  OR has_function_privilege(rn,'public.phase393a_g38_append_segment(uuid,uuid,timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g38_auditor')
  OR has_function_privilege(rn,'public.phase393a_g38_recheck(uuid,uuid)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g38_auditor')
  OR has_function_privilege(rn,'public.phase393a_g38_seal_campaign(uuid)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g38_auditor')
  OR has_function_privilege(rn,'public.phase393a_g38_record_witness(text,timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g38_attestor')
  OR has_function_privilege(rn,'public.phase393a_g38_propose_witness(uuid,text,jsonb,text)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g38_approve_witness(uuid)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g38_record_evidence(uuid,text,text,text,text,text,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g38_qualifier')
  OR has_function_privilege(rn,'public.phase393a_g38_dossier(uuid,text,uuid,uuid)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g38_qualifier')
  OR has_function_privilege(rn,'public.phase393a_g38_dashboard()','EXECUTE') IS DISTINCT FROM (rn='authenticated') THEN RAISE EXCEPTION 'G38 role boundary';END IF;
 END LOOP;
 INSERT INTO auth.users(id) VALUES(admin1),(admin2),(member);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer) VALUES
 (admin1,admin1::text||'@test.invalid','federation',true,true,false),(admin2,admin2::text||'@test.invalid','federation',true,true,false),(member,member::text||'@test.invalid','federation',true,false,false);
 -- Owner-only synthetic historical seed. G33 package content verification tested separately.
 INSERT INTO public.phase393a_g33_archives VALUES(h-interval '2 hours',h+interval '1 minute',1,'synthetic historical archive',public.phase393a_g33_mdigest('synthetic historical archive'));
 INSERT INTO public.phase393a_g35_archive_jobs VALUES(j,h,h+interval '61 minutes');
 e.job_id:=j;e.sequence:=1;e.state:='queued';e.phase:='prepare';e.attempt:=0;e.retry_at:=h+interval '61 minutes';e.reason:='discovered';e.recorded_at:=h+interval '61 minutes';e.previous_sha256:=repeat('0',64);e.seal_sha256:=public.phase393a_g35_event_digest(e);
 INSERT INTO public.phase393a_g35_job_events SELECT(e).*;
 EXECUTE 'SET LOCAL ROLE tkd365_g38_auditor';
 PERFORM public.phase393a_g38_open(campaign,h,h+interval '2 hours');
 s1:=public.phase393a_g38_append_segment(campaign,seg1,h+interval '1 hour');
 IF s1 IS DISTINCT FROM public.phase393a_g38_append_segment(campaign,seg1,h+interval '1 hour') THEN RAISE EXCEPTION 'Segment replay';END IF;
 BEGIN PERFORM public.phase393a_g38_seal_campaign(campaign);RAISE EXCEPTION 'Partial campaign sealed';EXCEPTION WHEN check_violation THEN NULL;END;
 s2:=public.phase393a_g38_append_segment(campaign,seg2,h+interval '2 hours');
 IF (s2->>'body')::jsonb->>'previous_sha256'<>s1->>'sha256' THEN RAISE EXCEPTION 'Segment chain';END IF;
 BEGIN PERFORM public.phase393a_g38_seal_campaign(campaign);RAISE EXCEPTION 'Missing rechecks accepted';EXCEPTION WHEN check_violation THEN NULL;END;
 PERFORM public.phase393a_g38_recheck(seg1,gen_random_uuid());PERFORM public.phase393a_g38_recheck(seg2,gen_random_uuid());
 c:=public.phase393a_g38_seal_campaign(campaign);
 IF (c->>'body')::jsonb->>'segment_count'<>'2' OR (c->>'body')::jsonb->>'archives'<>'1' OR (c->>'body')::jsonb->>'events'<>'1' OR (c->>'body')::jsonb->>'jobs'<>'1' THEN RAISE EXCEPTION 'Campaign counts';END IF;
 EXECUTE 'RESET ROLE';
 -- Synthetic witness identities and structural envelope only; Node tests verify real signatures and TSA.
 SELECT jsonb_agg(jsonb_build_object('id',encode(sha256(der),'hex'),'spki',encode(der,'base64')) ORDER BY encode(sha256(der),'hex')) INTO roster
 FROM (SELECT decode('302a300506032b6570032100'||repeat(k,32),'hex') der FROM unnest(ARRAY['11','22','33']) AS keys(k))q;
 target:=roster->0->>'id';
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';w:=public.phase393a_g38_propose_witness(rq,'initialize',roster,NULL);
 BEGIN PERFORM public.phase393a_g38_approve_witness(rq);RAISE EXCEPTION 'Self approval';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin2::text,true);PERFORM public.phase393a_g38_approve_witness(rq);EXECUTE 'RESET ROLE';
 body:=w->>'body';env:=jsonb_build_object('schema','tkd365.g38.witness-event.v1','body',body,'signatures',jsonb_build_array(jsonb_build_object('key_id',repeat('1',64),'signature',sig),jsonb_build_object('key_id',repeat('2',64),'signature',sig)),'timestamp',jsonb_build_object('tsa_id',repeat('3',64),'query','YQ==','response','Yg=='))::text;
 t:=date_trunc('second',clock_timestamp());
 EXECUTE 'SET LOCAL ROLE tkd365_g38_attestor';sha:=public.phase393a_g38_record_witness(env,t);IF sha IS DISTINCT FROM public.phase393a_g38_record_witness(env,t) THEN RAISE EXCEPTION 'Witness replay';END IF;EXECUTE 'RESET ROLE';
 EXECUTE 'SET LOCAL ROLE tkd365_g37_witness';
 body:=public.phase393a_g37_prepare('segmented_audit',campaign);
 env:=jsonb_build_object('schema','tkd365.g37.anchor.v1','body',body,'signatures',jsonb_build_array(jsonb_build_object('key_id',roster->0->>'id','signature',sig),jsonb_build_object('key_id',roster->1->>'id','signature',sig)),'timestamp',jsonb_build_object('tsa_id',repeat('3',64),'query','YQ==','response','Yg=='))::text;
 PERFORM public.phase393a_g37_anchor(env,t);EXECUTE 'RESET ROLE';
 IF public.phase393a_g38_anchor_status(env,t,true)<>'eligible' THEN RAISE EXCEPTION 'Current roster rejected';END IF;
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';w:=public.phase393a_g38_propose_witness(rv,'revoke','[]'::jsonb,target);
 PERFORM set_config('fixture.uid',admin2::text,true);PERFORM public.phase393a_g38_approve_witness(rv);EXECUTE 'RESET ROLE';
 body:=w->>'body';w:=jsonb_build_object('schema','tkd365.g38.witness-event.v1','body',body,'signatures',jsonb_build_array(jsonb_build_object('key_id',repeat('1',64),'signature',sig),jsonb_build_object('key_id',repeat('2',64),'signature',sig)),'timestamp',jsonb_build_object('tsa_id',repeat('3',64),'query','YQ==','response','Yg=='));
 EXECUTE 'SET LOCAL ROLE tkd365_g38_attestor';PERFORM public.phase393a_g38_record_witness(w::text,date_trunc('second',clock_timestamp()));EXECUTE 'RESET ROLE';
 IF public.phase393a_g38_anchor_status(env,t)<>'quarantined' OR public.phase393a_g38_witness_state(target)<>'revoked' THEN RAISE EXCEPTION 'Revocation not quarantined';END IF;
 EXECUTE 'SET LOCAL ROLE tkd365_g38_qualifier';
 PERFORM public.phase393a_g38_record_evidence(gen_random_uuid(),revision,'physical_worm','laboratory','passed',repeat('d',64),repeat('e',64));
 c:=public.phase393a_g38_dossier(dos,revision,campaign,NULL);
 IF (c->>'body')::jsonb->>'review_state'<>'incomplete' OR (c->>'body')::jsonb->>'publication'<>'blocked' THEN RAISE EXCEPTION 'Laboratory falsely qualified';END IF;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('fixture.uid',member::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g38_dashboard();RAISE EXCEPTION 'Member read G38';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin1::text,true);dash:=public.phase393a_g38_dashboard();EXECUTE 'RESET ROLE';
 IF dash->>'publication'<>'blocked' OR (dash->>'witness_events')::int<>2 THEN RAISE EXCEPTION 'Dashboard mismatch';END IF;
 BEGIN DELETE FROM public.phase393a_g38_witness_events;RAISE EXCEPTION 'Witness history deleted';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE public.phase393a_g38_segments SET snapshot='{}';RAISE EXCEPTION 'Segment changed';EXCEPTION WHEN check_violation THEN NULL;END;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G38_PROBES_PASSED';
