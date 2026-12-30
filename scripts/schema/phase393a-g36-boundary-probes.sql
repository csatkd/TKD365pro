BEGIN;
DO $$
DECLARE rn text;tb text;h timestamptz:=date_trunc('hour',clock_timestamp())-interval '3 hours';until_utc timestamptz:=date_trunc('hour',clock_timestamp());
 admin1 uuid:=gen_random_uuid();admin2 uuid:=gen_random_uuid();member uuid:=gen_random_uuid();req uuid:=gen_random_uuid();revoke_id uuid:=gen_random_uuid();
 rid uuid:=gen_random_uuid();inv_id uuid:=gen_random_uuid();incident uuid:=gen_random_uuid();sat_incident uuid;
 r public.phase393a_public_verification_receipts;o public.phase393a_g36_observations;inv jsonb;report jsonb;scan jsonb;dash jsonb;sha text;
 t timestamptz:=date_trunc('second',clock_timestamp());m text;head text;key_id text;spki text;pkg text:=repeat('d',64);
BEGIN
 FOREACH rn IN ARRAY ARRAY['anon','authenticated','service_role','tkd365_g33_gateway','tkd365_g33_archiver','tkd365_g34_attestor','tkd365_g35_worker','tkd365_g36_monitor','tkd365_g36_recovery'] LOOP
  FOREACH tb IN ARRAY ARRAY['phase393a_g36_inventories','phase393a_g36_exercises','phase393a_g36_observations','phase393a_g36_incidents','phase393a_g36_incident_events'] LOOP
   IF has_table_privilege(rn,'public.'||tb,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Direct continuity grant';END IF;
  END LOOP;
  IF has_function_privilege(rn,'public.phase393a_g36_scan(text,integer)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g36_monitor')
  OR has_function_privilege(rn,'public.phase393a_g36_inventory(uuid,timestamptz,timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g36_recovery')
  OR has_function_privilege(rn,'public.phase393a_g36_record_exercise(uuid,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g36_recovery')
  OR has_function_privilege(rn,'public.phase393a_g36_decide(uuid,text)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g36_dashboard()','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g36_append(uuid,text,text,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Continuity role boundary';END IF;
 END LOOP;
 INSERT INTO auth.users(id) VALUES(admin1),(admin2),(member);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer) VALUES
 (admin1,admin1::text||'@test.invalid','federation',true,true,false),(admin2,admin2::text||'@test.invalid','federation',true,true,false),(member,member::text||'@test.invalid','federation',true,false,false);
 r.id:=gen_random_uuid();r.checked_at:=h+interval '1 minute';r.kind:='license';r.document_state:='issued';r.period:='elapsed';r.proof_commitment:=repeat('a',64);r.seal_sha256:=public.phase393a_g32_receipt_digest(r);
 INSERT INTO public.phase393a_public_verification_receipts SELECT(r).*;
 EXECUTE 'SET LOCAL ROLE tkd365_g33_archiver';m:=public.phase393a_g33_archive_hour(h)->>'sha256';EXECUTE 'RESET ROLE';
 t:=date_trunc('second',clock_timestamp());spki:=encode(decode('302a300506032b6570032100'||repeat('11',32),'hex'),'base64');key_id:=encode(sha256(decode(spki,'base64')),'hex');head:=public.phase393a_g33_mdigest('g36 structural event');
 INSERT INTO public.phase393a_g34_key_requests VALUES(req,'activate',key_id,spki,NULL,'initial',admin1,t);
 INSERT INTO public.phase393a_g34_key_approvals VALUES(req,admin2,t);
 INSERT INTO public.phase393a_g34_key_events VALUES(1,req,repeat('0',64),head,'g36 structural event',t,t);
 EXECUTE 'SET LOCAL ROLE tkd365_g34_attestor';PERFORM public.phase393a_g34_anchor_archive(h,1,m,pkg,key_id,t,repeat('e',64),head);EXECUTE 'RESET ROLE';
 EXECUTE 'SET LOCAL ROLE tkd365_g36_recovery';
 inv:=public.phase393a_g36_inventory(inv_id,until_utc-interval '24 hours',until_utc);
 IF inv IS DISTINCT FROM public.phase393a_g36_inventory(inv_id,until_utc-interval '24 hours',until_utc) OR ((inv->>'inventory')::jsonb->>'expected_count')::int<>1 OR ((inv->>'inventory')::jsonb->>'missing_eligible_hours')::int<>0 THEN RAISE EXCEPTION 'Inventory mismatch';END IF;
 BEGIN PERFORM public.phase393a_g36_inventory(inv_id,h,until_utc);RAISE EXCEPTION 'Inventory replay changed';EXCEPTION WHEN check_violation THEN NULL;END;
 report:=jsonb_build_object('schema','tkd365.g36.recovery-report.v1','run_id',rid,'inventory_sha256',inv->>'sha256','backup_sha256',repeat('f',64),'ledger_head',head,'policy_sha256',repeat('e',64),'expected_count',1,'verified_count',1,'quarantined_count',0,'failed_count',0,'duration_ms',100,'qualified',true);
 BEGIN PERFORM public.phase393a_g36_record_exercise(inv_id,(report||'{"qualified":false}'::jsonb)::text);RAISE EXCEPTION 'Bad report verdict';EXCEPTION WHEN check_violation THEN NULL;END;
 sha:=public.phase393a_g36_record_exercise(inv_id,report::text);
 IF sha IS DISTINCT FROM public.phase393a_g36_record_exercise(inv_id,report::text) THEN RAISE EXCEPTION 'Report replay';END IF;
 EXECUTE 'RESET ROLE';
 -- Prior sealed observation, fixture only; avoids waiting for a real minute.
 o.id:=gen_random_uuid();o.sequence:=1;o.observed_at:=t-interval '2 minutes';o.bucket:=date_trunc('minute',o.observed_at);o.public_probe:='unavailable';o.probe_ms:=100;o.metrics:='{}';o.alerts:=ARRAY['public_probe'];o.previous_sha256:=repeat('0',64);o.seal_sha256:=public.phase393a_g36_observation_digest(o);
 INSERT INTO public.phase393a_g36_observations SELECT(o).*;
 INSERT INTO public.phase393a_g36_incidents VALUES(incident,'public_probe','critical',o.observed_at,o.id);PERFORM public.phase393a_g36_append(incident,'opened','detected',NULL,o.id);
 INSERT INTO public.phase393a_g33_service_windows(bucket,admitted) SELECT date_trunc('minute',t)-n*interval '1 minute',180 FROM generate_series(1,3)n;
 EXECUTE 'SET LOCAL ROLE tkd365_g36_monitor';scan:=public.phase393a_g36_scan('responsive',100);
 IF scan->>'status'<>'recorded' OR NOT(scan->'alerts'?'public_saturation') OR scan->'alerts'?'public_probe' OR scan->'alerts'?'exercise_stale' THEN RAISE EXCEPTION 'Observation mismatch';END IF;
 IF public.phase393a_g36_scan('responsive',100)->>'status'<>'reused' THEN RAISE EXCEPTION 'Observation not idempotent';END IF;
 EXECUTE 'RESET ROLE';SELECT id INTO sat_incident FROM public.phase393a_g36_incidents WHERE kind='public_saturation';
 PERFORM set_config('fixture.uid',member::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g36_dashboard();RAISE EXCEPTION 'Member read dashboard';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase393a_g36_decide(incident,'acknowledge');RAISE EXCEPTION 'Member acted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin1::text,true);PERFORM public.phase393a_g36_decide(incident,'acknowledge');PERFORM public.phase393a_g36_decide(incident,'request_resolution');
 BEGIN PERFORM public.phase393a_g36_decide(incident,'close');RAISE EXCEPTION 'Self approval';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM public.phase393a_g36_decide(sat_incident,'acknowledge');
 BEGIN PERFORM public.phase393a_g36_decide(sat_incident,'request_resolution');RAISE EXCEPTION 'Active signal closed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin2::text,true);PERFORM public.phase393a_g36_decide(incident,'close');dash:=public.phase393a_g36_dashboard();
 IF (dash->>'closed')::int<>1 OR (dash->>'open')::int<1 OR dash::text LIKE '%@test.invalid%' THEN RAISE EXCEPTION 'Private dashboard mismatch';END IF;
 EXECUTE 'RESET ROLE';
 -- A newer revocation cannot be classified as an eligible restoration.
 INSERT INTO public.phase393a_g34_key_requests VALUES(revoke_id,'revoke',key_id,NULL,NULL,'compromise',admin1,t);
 INSERT INTO public.phase393a_g34_key_approvals VALUES(revoke_id,admin2,t);
 INSERT INTO public.phase393a_g34_key_events VALUES(2,revoke_id,head,public.phase393a_g33_mdigest('g36 revoked'),'g36 revoked',t,t);
 report:=report||jsonb_build_object('run_id',gen_random_uuid(),'ledger_head',public.phase393a_g34_tip());
 EXECUTE 'SET LOCAL ROLE tkd365_g36_recovery';
 BEGIN PERFORM public.phase393a_g36_record_exercise(inv_id,report::text);RAISE EXCEPTION 'Revoked evidence eligible';EXCEPTION WHEN check_violation THEN NULL;END;
 EXECUTE 'RESET ROLE';
 IF EXISTS(SELECT 1 FROM public.phase393a_g36_observations x WHERE seal_sha256 IS DISTINCT FROM public.phase393a_g36_observation_digest(x))
 OR EXISTS(SELECT 1 FROM public.phase393a_g36_incident_events x WHERE seal_sha256 IS DISTINCT FROM public.phase393a_g36_event_digest(x)) THEN RAISE EXCEPTION 'G36 seal failure';END IF;
 BEGIN DELETE FROM public.phase393a_g36_incident_events;RAISE EXCEPTION 'History erased';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE public.phase393a_g36_exercises SET qualified=false;RAISE EXCEPTION 'Report changed';EXCEPTION WHEN check_violation THEN NULL;END;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G36_PROBES_PASSED';
