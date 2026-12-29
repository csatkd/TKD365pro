BEGIN;
DO $$
DECLARE rn text;tb text;h timestamptz:=date_trunc('hour',clock_timestamp())-interval '6 hours';h2 timestamptz:=h+interval '1 hour';
 r public.phase393a_public_verification_receipts;c jsonb;c2 jsonb;a jsonb;j uuid;j2 uuid;l uuid;l2 uuid;expired uuid:=gen_random_uuid();
 m text;spool text:=repeat('c',64);package text:=repeat('d',64);head text;key_id text;spki text;req uuid:=gen_random_uuid();rev uuid:=gen_random_uuid();
 admin1 uuid:=gen_random_uuid();admin2 uuid:=gen_random_uuid();member uuid:=gen_random_uuid();e public.phase393a_g35_job_events;t timestamptz;dash jsonb;
BEGIN
 FOREACH rn IN ARRAY ARRAY['anon','authenticated','service_role','tkd365_g33_gateway','tkd365_g33_archiver','tkd365_g34_attestor','tkd365_g35_worker'] LOOP
  FOREACH tb IN ARRAY ARRAY['phase393a_g35_archive_jobs','phase393a_g35_job_events'] LOOP
   IF has_table_privilege(rn,'public.'||tb,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Direct job table grant';END IF;
  END LOOP;
  IF has_function_privilege(rn,'public.phase393a_g35_discover(integer,timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g35_worker')
  OR has_function_privilege(rn,'public.phase393a_g35_claim()','EXECUTE') IS DISTINCT FROM (rn='tkd365_g35_worker')
  OR has_function_privilege(rn,'public.phase393a_g35_prepare(uuid,uuid)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g35_worker')
  OR has_function_privilege(rn,'public.phase393a_g35_defer(uuid,uuid,text,text,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g35_worker')
  OR has_function_privilege(rn,'public.phase393a_g35_anchor_status(uuid,uuid,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g35_worker')
  OR has_function_privilege(rn,'public.phase393a_g35_complete(uuid,uuid,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g35_worker')
  OR has_function_privilege(rn,'public.phase393a_g35_resume(uuid)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g35_supervision()','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  THEN RAISE EXCEPTION 'Queue role boundary';END IF;
 END LOOP;
 IF NOT has_function_privilege('tkd365_g33_gateway','public.phase393a_g33_verify(text,text,uuid,text,text)','EXECUTE')
 OR has_function_privilege('tkd365_g35_worker','public.phase393a_g34_anchor_archive(timestamptz,integer,text,text,text,timestamptz,text,text)','EXECUTE') THEN RAISE EXCEPTION 'G33/G34 role separation';END IF;
 r.id:=gen_random_uuid();r.checked_at:=h+interval '1 minute';r.kind:='license';r.document_state:='issued';r.period:='elapsed';
 r.proof_commitment:=repeat('a',64);r.seal_sha256:=public.phase393a_g32_receipt_digest(r);
 INSERT INTO public.phase393a_public_verification_receipts SELECT(r).*;
 r.id:=gen_random_uuid();r.checked_at:=h2+interval '1 minute';r.seal_sha256:=public.phase393a_g32_receipt_digest(r);
 INSERT INTO public.phase393a_public_verification_receipts SELECT(r).*;
 EXECUTE 'SET LOCAL ROLE tkd365_g35_worker';
 IF public.phase393a_g35_discover(20)<>2 OR public.phase393a_g35_discover(20)<>0 THEN RAISE EXCEPTION 'Discovery not idempotent';END IF;
 c:=public.phase393a_g35_claim();c2:=public.phase393a_g35_claim();
 IF c->>'status' IS DISTINCT FROM 'claimed' OR c->>'phase' IS DISTINCT FROM 'prepare' OR c2->>'status' IS DISTINCT FROM 'claimed'
 OR c->>'hour' IS DISTINCT FROM to_char(h,'YYYY-MM-DD"T"HH24:MI:SS"Z"') OR public.phase393a_g35_claim()->>'status' IS DISTINCT FROM 'idle' THEN RAISE EXCEPTION 'Exclusive queue claims';END IF;
 j:=(c->>'job_id')::uuid;l:=(c->>'lease_id')::uuid;j2:=(c2->>'job_id')::uuid;l2:=(c2->>'lease_id')::uuid;
 BEGIN PERFORM public.phase393a_g35_prepare(j,l2);RAISE EXCEPTION 'Other lease accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 a:=public.phase393a_g35_prepare(j,l);m:=a->>'sha256';
 IF a IS DISTINCT FROM public.phase393a_g35_prepare(j,l) OR a->>'status' IS DISTINCT FROM 'sealed' THEN RAISE EXCEPTION 'G33 archive replay';END IF;
 BEGIN PERFORM public.phase393a_g35_defer(j,l,'awaiting_timestamp',repeat('f',64),spool);RAISE EXCEPTION 'Wrong manifest advanced';EXCEPTION WHEN check_violation THEN NULL;END;
 PERFORM public.phase393a_g35_defer(j,l,'awaiting_timestamp',m,spool);
 BEGIN PERFORM public.phase393a_g35_prepare(j,l);RAISE EXCEPTION 'Released lease reused';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 EXECUTE 'RESET ROLE';
 -- Structural seed only: put the next phase due and a second lease in the past without waiting.
 -- Owner-only append simulates elapsed time in the local fixture; real worker cannot call it.
 PERFORM public.phase393a_g35_append(j,'deferred','attest',0,NULL,NULL,clock_timestamp()-interval '1 second',m,spool,NULL,'awaiting_timestamp',NULL);
 PERFORM public.phase393a_g35_append(j2,'claimed','prepare',1,expired,clock_timestamp()-interval '1 second',NULL,NULL,NULL,NULL,'claimed',NULL);
 EXECUTE 'SET LOCAL ROLE tkd365_g35_worker';
 c:=public.phase393a_g35_claim();c2:=public.phase393a_g35_claim();
 IF c->>'job_id' IS DISTINCT FROM j::text OR c->>'phase' IS DISTINCT FROM 'attest' OR c->>'spool_sha256' IS DISTINCT FROM spool
 OR c2->>'job_id' IS DISTINCT FROM j2::text OR (c2->>'attempt')::int<>2 OR c2->>'lease_id'=expired::text THEN RAISE EXCEPTION 'Resume phase or lease boundary';END IF;
 l:=(c->>'lease_id')::uuid;l2:=(c2->>'lease_id')::uuid;
 BEGIN PERFORM public.phase393a_g35_prepare(j2,expired);RAISE EXCEPTION 'Expired lease reused';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase393a_g35_defer(j,l,'awaiting_timestamp',m,repeat('e',64));RAISE EXCEPTION 'Spool overwritten';EXCEPTION WHEN check_violation THEN NULL;END;
 IF public.phase393a_g35_anchor_status(j,l,package)<>'pending' THEN RAISE EXCEPTION 'Missing anchor status';END IF;
 BEGIN PERFORM public.phase393a_g35_complete(j,l,package);RAISE EXCEPTION 'Completed without independent anchor';EXCEPTION WHEN check_violation THEN NULL;END;
 PERFORM public.phase393a_g35_defer(j2,l2,'trust_review');
 EXECUTE 'RESET ROLE';
 INSERT INTO auth.users(id) VALUES(admin1),(admin2),(member);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer) VALUES
 (admin1,admin1::text||'@test.invalid','federation',true,true,false),(admin2,admin2::text||'@test.invalid','federation',true,true,false),(member,member::text||'@test.invalid','federation',true,false,false);
 t:=date_trunc('second',clock_timestamp());spki:=encode(decode('302a300506032b6570032100'||repeat('11',32),'hex'),'base64');key_id:=encode(sha256(decode(spki,'base64')),'hex');
 head:=public.phase393a_g33_mdigest('synthetic structural event');
 -- Separate G34 crypto suite verifies real signatures and TSA; this is a fixture-only mirror.
 INSERT INTO public.phase393a_g34_key_requests VALUES(req,'activate',key_id,spki,NULL,'initial',admin1,t);
 INSERT INTO public.phase393a_g34_key_approvals VALUES(req,admin2,t);
 INSERT INTO public.phase393a_g34_key_events VALUES(1,req,repeat('0',64),head,'synthetic structural event',t,t);
 EXECUTE 'SET LOCAL ROLE tkd365_g34_attestor';PERFORM public.phase393a_g34_anchor_archive(h,1,m,package,key_id,t,repeat('e',64),head);EXECUTE 'RESET ROLE';
 EXECUTE 'SET LOCAL ROLE tkd365_g35_worker';IF public.phase393a_g35_anchor_status(j,l,package)<>'eligible' THEN RAISE EXCEPTION 'Eligible anchor status';END IF;PERFORM public.phase393a_g35_complete(j,l,package);EXECUTE 'RESET ROLE';
 IF (public.phase393a_g35_latest(j)).state IS DISTINCT FROM 'completed' THEN RAISE EXCEPTION 'Anchor did not complete job';END IF;
 PERFORM set_config('fixture.uid',member::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g35_resume(j2);RAISE EXCEPTION 'Ordinary user resumed job';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase393a_g35_supervision();RAISE EXCEPTION 'Ordinary user viewed queue';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin1::text,true);
 dash:=public.phase393a_g35_supervision();
 IF (dash->>'completed')::int<>1 OR (dash->>'blocked')::int<>1 OR dash::text LIKE '%lease_id%' OR dash::text LIKE '%@test.invalid%' THEN RAISE EXCEPTION 'Supervision mismatch';END IF;
 PERFORM public.phase393a_g35_resume(j2);
 EXECUTE 'RESET ROLE';
 IF (public.phase393a_g35_latest(j2)).attempt<>0 OR (public.phase393a_g35_latest(j2)).state<>'deferred' THEN RAISE EXCEPTION 'Resume not historized';END IF;
 -- Revocation preserves completed evidence but supervision identifies quarantine.
 INSERT INTO public.phase393a_g34_key_requests VALUES(rev,'revoke',key_id,NULL,NULL,'compromise',admin1,t);
 INSERT INTO public.phase393a_g34_key_approvals VALUES(rev,admin2,t);
 INSERT INTO public.phase393a_g34_key_events VALUES(2,rev,head,public.phase393a_g33_mdigest('synthetic structural revocation'),'synthetic structural revocation',t,t);
 EXECUTE 'SET LOCAL ROLE authenticated';dash:=public.phase393a_g35_supervision();EXECUTE 'RESET ROLE';
 IF (dash->>'quarantined_completed')::int<>1 THEN RAISE EXCEPTION 'Revoked completion not quarantined';END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_g35_job_events x WHERE x.seal_sha256 IS DISTINCT FROM public.phase393a_g35_event_digest(x))
 OR EXISTS(SELECT 1 FROM (SELECT x.*,lag(seal_sha256) OVER(PARTITION BY job_id ORDER BY sequence) AS prev FROM public.phase393a_g35_job_events x) q WHERE q.previous_sha256 IS DISTINCT FROM coalesce(q.prev,repeat('0',64)))
 THEN RAISE EXCEPTION 'Job history seal failure';END IF;
 BEGIN DELETE FROM public.phase393a_g35_job_events;RAISE EXCEPTION 'Job history erased';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE public.phase393a_g35_archive_jobs SET hour_utc=h;RAISE EXCEPTION 'Job changed';EXCEPTION WHEN check_violation THEN NULL;END;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G35_PROBES_PASSED';
