BEGIN;
-- Deliberately fake structural attestation in a rollback-only database.
-- Actual Ed25519/RFC3161/nonce/cert verification is exercised independently by the G34 Node suite.
-- This fixture tests what even a valid technical attestor cannot bypass: decisions, order,
-- exact bindings, current key state, immutable custody and role separation.
CREATE FUNCTION pg_temp.g34_structural_event(b jsonb) RETURNS text LANGUAGE sql AS $$
 SELECT jsonb_build_object('schema','tkd365.g34.key-event.v1','body',b,'signatures',jsonb_build_array(
 jsonb_build_object('root_id',repeat('1',64),'signature',repeat('A',86)||'=='),
 jsonb_build_object('root_id',repeat('2',64),'signature',repeat('B',86)||'==')),
 'timestamp',jsonb_build_object('tsa_id',repeat('3',64),'query','QQ==','response','Qg=='))::text
$$;
DO $$
DECLARE rn text;tab text;admin1 uuid:=gen_random_uuid();admin2 uuid:=gen_random_uuid();ordinary uuid:=gen_random_uuid();
 id1 uuid:=gen_random_uuid();id2 uuid:=gen_random_uuid();id3 uuid:=gen_random_uuid();id4 uuid:=gen_random_uuid();
 k1 text;k2 text;sp1 text;sp2 text;t1 timestamptz;t2 timestamptz;t3 timestamptz;
 e1 text;e2 text;e3 text;bad_event text;head1 text;head2 text;head3 text;b jsonb;arc jsonb;receipt public.phase393a_public_verification_receipts;
 h timestamptz:=date_trunc('hour',clock_timestamp())-interval '4 hours';ts timestamptz;seal text;restore_id uuid:=gen_random_uuid();dash jsonb;
BEGIN
 FOREACH rn IN ARRAY ARRAY['anon','authenticated','service_role','tkd365_g33_gateway','tkd365_g33_archiver','tkd365_g34_attestor'] LOOP
  FOREACH tab IN ARRAY ARRAY['phase393a_g34_key_requests','phase393a_g34_key_approvals','phase393a_g34_key_events','phase393a_g34_archive_anchors','phase393a_g34_restorations'] LOOP
   IF has_table_privilege(rn,'public.'||tab,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'G34 direct table grant';END IF;
  END LOOP;
  IF has_function_privilege(rn,'public.phase393a_g34_dashboard()','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g34_request_key(uuid,text,text,text,text,text)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g34_approve_key(uuid)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g34_prepare_event(uuid)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g34_import_event(text,timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g34_attestor')
  OR has_function_privilege(rn,'public.phase393a_g34_anchor_archive(timestamptz,integer,text,text,text,timestamptz,text,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g34_attestor')
  OR has_function_privilege(rn,'public.phase393a_g34_record_restoration(uuid,text,text,text,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g34_attestor')
  THEN RAISE EXCEPTION 'G34 role boundary';END IF;
 END LOOP;
 IF NOT has_function_privilege('tkd365_g33_gateway','public.phase393a_g33_verify(text,text,uuid,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Public transport regression';END IF;
 INSERT INTO auth.users(id) VALUES(admin1),(admin2),(ordinary);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer) VALUES
 (admin1,admin1::text||'@test.invalid','federation',true,true,false),
 (admin2,admin2::text||'@test.invalid','federation',true,true,false),
 (ordinary,ordinary::text||'@test.invalid','federation',true,false,false);
 sp1:=encode(decode('302a300506032b6570032100'||repeat('11',32),'hex'),'base64');
 sp2:=encode(decode('302a300506032b6570032100'||repeat('22',32),'hex'),'base64');
 k1:=encode(sha256(decode(sp1,'base64')),'hex');k2:=encode(sha256(decode(sp2,'base64')),'hex');
 PERFORM set_config('fixture.uid',ordinary::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g34_request_key(id1,'activate',k1,sp1,NULL,'initial');RAISE EXCEPTION 'Ordinary actor proposed key';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase393a_g34_dashboard();RAISE EXCEPTION 'Ordinary actor read governance';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin1::text,true);
 BEGIN PERFORM public.phase393a_g34_request_key(id1,'activate',repeat('0',64),sp1,NULL,'initial');RAISE EXCEPTION 'Invalid SPKI fingerprint admitted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF public.phase393a_g34_request_key(id1,'activate',k1,sp1,NULL,'initial') IS DISTINCT FROM id1 OR public.phase393a_g34_request_key(id1,'activate',k1,sp1,NULL,'initial') IS DISTINCT FROM id1 THEN RAISE EXCEPTION 'Request replay';END IF;
 BEGIN PERFORM public.phase393a_g34_approve_key(id1);RAISE EXCEPTION 'Self approval';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase393a_g34_prepare_event(id1);RAISE EXCEPTION 'Unapproved event export';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin2::text,true);
 PERFORM public.phase393a_g34_approve_key(id1);
 b:=public.phase393a_g34_prepare_event(id1);
 IF (b->>'seq')::int<>1 OR b->>'key_id' IS DISTINCT FROM k1 OR b->>'previous' IS DISTINCT FROM repeat('0',64) THEN RAISE EXCEPTION 'Incorrect prepared event';END IF;
 EXECUTE 'RESET ROLE';e1:=pg_temp.g34_structural_event(b);bad_event:=pg_temp.g34_structural_event(jsonb_set(b,'{previous}',to_jsonb(repeat('f',64))));t1:=date_trunc('second',clock_timestamp());EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g34_import_event(e1,t1);RAISE EXCEPTION 'Human administrator imported event';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 EXECUTE 'RESET ROLE';EXECUTE 'SET LOCAL ROLE tkd365_g34_attestor';
 BEGIN PERFORM public.phase393a_g34_import_event(e1,t1-interval '5 seconds');RAISE EXCEPTION 'Backdated approval accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase393a_g34_import_event(bad_event,t1);RAISE EXCEPTION 'Wrong prior head accepted';EXCEPTION WHEN check_violation THEN NULL;END;
 head1:=public.phase393a_g34_import_event(e1,t1);
 IF head1 IS DISTINCT FROM public.phase393a_g34_import_event(e1,t1) THEN RAISE EXCEPTION 'Import replay duplicated';END IF;
 EXECUTE 'RESET ROLE';
 IF public.phase393a_g34_key_state(k1)<>'active' OR head1<>public.phase393a_g33_mdigest(e1) THEN RAISE EXCEPTION 'Initial activation failed';END IF;
 -- G33 evidence remains immutable and anchors bind the actual G33 manifest.
 receipt.id:=gen_random_uuid();receipt.checked_at:=h+interval '1 minute';receipt.kind:='license';receipt.document_state:='issued';receipt.period:='elapsed';
 receipt.proof_commitment:=repeat('a',64);receipt.seal_sha256:=public.phase393a_g32_receipt_digest(receipt);
 INSERT INTO public.phase393a_public_verification_receipts SELECT(receipt).*;
 EXECUTE 'SET LOCAL ROLE tkd365_g33_archiver';arc:=public.phase393a_g33_archive_hour(h);EXECUTE 'RESET ROLE';
 ts:=date_trunc('second',clock_timestamp());
 EXECUTE 'SET LOCAL ROLE tkd365_g34_attestor';
 BEGIN PERFORM public.phase393a_g34_anchor_archive(h,1,repeat('f',64),repeat('a',64),k1,ts,repeat('d',64),head1);RAISE EXCEPTION 'Wrong G33 manifest anchored';EXCEPTION WHEN check_violation THEN NULL;END;
 seal:=public.phase393a_g34_anchor_archive(h,1,arc->>'sha256',repeat('a',64),k1,ts,repeat('d',64),head1);
 IF seal IS DISTINCT FROM public.phase393a_g34_anchor_archive(h,1,arc->>'sha256',repeat('a',64),k1,ts,repeat('d',64),head1) THEN RAISE EXCEPTION 'Anchor replay';END IF;
 PERFORM public.phase393a_g34_record_restoration(restore_id,repeat('a',64),head1,'verified','secondary');
 EXECUTE 'RESET ROLE';
 -- Enforce a later trusted second so archival time is strictly before retirement.
 PERFORM pg_sleep(1.1);
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.phase393a_g34_request_key(id2,'rotate',k2,sp2,k1,'scheduled_rotation');
 PERFORM set_config('fixture.uid',admin2::text,true);PERFORM public.phase393a_g34_approve_key(id2);
 b:=public.phase393a_g34_prepare_event(id2);EXECUTE 'RESET ROLE';e2:=pg_temp.g34_structural_event(b);t2:=date_trunc('second',clock_timestamp());
 EXECUTE 'SET LOCAL ROLE tkd365_g34_attestor';head2:=public.phase393a_g34_import_event(e2,t2);
 BEGIN PERFORM public.phase393a_g34_record_restoration(gen_random_uuid(),repeat('a',64),head1,'verified','primary');RAISE EXCEPTION 'Stale restore checkpoint';EXCEPTION WHEN check_violation THEN NULL;END;
 PERFORM public.phase393a_g34_record_restoration(gen_random_uuid(),repeat('a',64),head2,'verified','primary');
 EXECUTE 'RESET ROLE';
 IF public.phase393a_g34_key_state(k1)<>'retired' OR public.phase393a_g34_key_state(k2)<>'active' OR public.phase393a_g34_key_state(k1,ts)<>'active' THEN RAISE EXCEPTION 'Atomic rotation failed'; END IF;
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.phase393a_g34_request_key(id3,'revoke',k1,NULL,NULL,'compromise');
 PERFORM set_config('fixture.uid',admin2::text,true);PERFORM public.phase393a_g34_approve_key(id3);
 b:=public.phase393a_g34_prepare_event(id3);EXECUTE 'RESET ROLE';e3:=pg_temp.g34_structural_event(b);t3:=date_trunc('second',clock_timestamp());
 EXECUTE 'SET LOCAL ROLE tkd365_g34_attestor';head3:=public.phase393a_g34_import_event(e3,t3);
 BEGIN PERFORM public.phase393a_g34_record_restoration(gen_random_uuid(),repeat('a',64),head3,'verified','secondary');RAISE EXCEPTION 'Revoked archive restored as verified';EXCEPTION WHEN check_violation THEN NULL;END;
 PERFORM public.phase393a_g34_record_restoration(gen_random_uuid(),repeat('a',64),head3,'quarantined',NULL);
 BEGIN PERFORM public.phase393a_g34_anchor_archive(h,1,arc->>'sha256',repeat('b',64),k1,ts,repeat('d',64),head3);RAISE EXCEPTION 'Revoked archive anchored';EXCEPTION WHEN check_violation THEN NULL;END;
 EXECUTE 'RESET ROLE';
 IF public.phase393a_g34_key_state(k1)<>'revoked' OR NOT EXISTS(SELECT 1 FROM public.phase393a_g34_archive_anchors WHERE package_sha256=repeat('a',64))
 OR NOT EXISTS(SELECT 1 FROM public.phase393a_public_verification_receipts WHERE id=receipt.id) THEN RAISE EXCEPTION 'Revocation erased evidence';END IF;
 FOREACH tab IN ARRAY ARRAY['phase393a_g34_key_requests','phase393a_g34_key_approvals','phase393a_g34_key_events','phase393a_g34_archive_anchors','phase393a_g34_restorations'] LOOP
  BEGIN EXECUTE format('DELETE FROM public.%I',tab);RAISE EXCEPTION 'G34 immutable record deleted';EXCEPTION WHEN check_violation THEN NULL;END;
 END LOOP;
 BEGIN UPDATE public.phase393a_g34_key_events SET event_sha256=repeat('e',64);RAISE EXCEPTION 'G34 event changed';EXCEPTION WHEN check_violation THEN NULL;END;
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g34_request_key(id4,'rotate',k1,sp1,k2,'scheduled_rotation');RAISE EXCEPTION 'Revoked key reused';EXCEPTION WHEN check_violation THEN NULL;END;
 dash:=public.phase393a_g34_dashboard();
 IF dash->>'scope' IS DISTINCT FROM 'g34-private-governance' OR (dash->>'sequence')::int<>3 OR (dash->>'quarantined_packages')::int<>1 OR (dash->>'unanchored_hours')::int<>1
 OR dash::text LIKE '%@test.invalid%' OR dash::text LIKE '%'||admin1::text||'%' THEN RAISE EXCEPTION 'G34 aggregate governance privacy or count failed';END IF;
 EXECUTE 'RESET ROLE';
END $$;
ROLLBACK;
SELECT 'PHASE393A_G34_PROBES_PASSED';
