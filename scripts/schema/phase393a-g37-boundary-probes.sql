BEGIN;
DO $$
DECLARE rn text;tb text;admin1 uuid:=gen_random_uuid();admin2 uuid:=gen_random_uuid();member uuid:=gen_random_uuid();
 i_archive uuid:=gen_random_uuid();i_queue uuid:=gen_random_uuid();audit_a uuid:=gen_random_uuid();audit_q uuid:=gen_random_uuid();snap uuid:=gen_random_uuid();
 j uuid:=gen_random_uuid();orphan uuid:=gen_random_uuid();o public.phase393a_g36_observations;r public.phase393a_public_verification_receipts;
 t timestamptz:=date_trunc('second',clock_timestamp());h timestamptz:=date_trunc('hour',clock_timestamp())-interval '4 hours';
 a jsonb;bad jsonb;body text;env text;sha text;dash jsonb;sc jsonb;sig text:=replace(encode(decode(repeat('ab',64),'hex'),'base64'),E'\n','');
BEGIN
 FOREACH rn IN ARRAY ARRAY['anon','authenticated','service_role','tkd365_g33_gateway','tkd365_g33_archiver','tkd365_g34_attestor','tkd365_g35_worker','tkd365_g36_monitor','tkd365_g36_recovery','tkd365_g37_auditor','tkd365_g37_witness'] LOOP
  FOREACH tb IN ARRAY ARRAY['phase393a_g37_audits','phase393a_g37_approvals','phase393a_g37_snapshots','phase393a_g37_pairs','phase393a_g37_anchors'] LOOP
   IF has_table_privilege(rn,'public.'||tb,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Direct G37 table grant';END IF;
  END LOOP;
  IF has_function_privilege(rn,'public.phase393a_g37_register_audit(uuid,uuid,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g37_auditor')
  OR has_function_privilege(rn,'public.phase393a_g37_capture(uuid)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g37_auditor')
  OR has_function_privilege(rn,'public.phase393a_g37_record_pair(uuid,uuid,uuid,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g37_auditor')
  OR has_function_privilege(rn,'public.phase393a_g37_prepare(text,uuid)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g37_witness')
  OR has_function_privilege(rn,'public.phase393a_g37_anchor(text,timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g37_witness')
  OR has_function_privilege(rn,'public.phase393a_g37_approve(uuid)','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g37_dashboard()','EXECUTE') IS DISTINCT FROM (rn='authenticated')
  OR has_function_privilege(rn,'public.phase393a_g37_clearable(text)','EXECUTE') THEN RAISE EXCEPTION 'G37 role boundary';END IF;
 END LOOP;
 INSERT INTO auth.users(id) VALUES(admin1),(admin2),(member);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer) VALUES
 (admin1,admin1::text||'@test.invalid','federation',true,true,false),(admin2,admin2::text||'@test.invalid','federation',true,true,false),(member,member::text||'@test.invalid','federation',true,false,false);
 r.id:=gen_random_uuid();r.checked_at:=h+interval '1 minute';r.kind:='license';r.document_state:='issued';r.period:='elapsed';r.proof_commitment:=repeat('a',64);r.seal_sha256:=public.phase393a_g32_receipt_digest(r);
 INSERT INTO public.phase393a_public_verification_receipts SELECT(r).*;
 EXECUTE 'SET LOCAL ROLE tkd365_g33_archiver';PERFORM public.phase393a_g33_archive_hour(h);EXECUTE 'RESET ROLE';
 INSERT INTO public.phase393a_g35_archive_jobs VALUES(j,h,t),(orphan,h+interval '1 hour',t);
 PERFORM public.phase393a_g35_append(j,'queued','prepare',0,NULL,NULL,t,NULL,NULL,NULL,'discovered',NULL);
 -- Old sealed observation, simulate a prior detected anomaly without fabricating any real evidence.
 o.id:=gen_random_uuid();o.sequence:=1;o.observed_at:=t-interval '2 minutes';o.bucket:=date_trunc('minute',o.observed_at);o.public_probe:='responsive';o.probe_ms:=1;o.metrics:='{}';o.alerts:=ARRAY['integrity_archive','integrity_queue'];o.previous_sha256:=repeat('0',64);o.seal_sha256:=public.phase393a_g36_observation_digest(o);
 INSERT INTO public.phase393a_g36_observations SELECT(o).*;
 INSERT INTO public.phase393a_g36_incidents VALUES(i_archive,'integrity_archive','critical',o.observed_at,o.id),(i_queue,'integrity_queue','critical',o.observed_at,o.id);
 PERFORM public.phase393a_g36_append(i_archive,'opened','detected',NULL,o.id);PERFORM public.phase393a_g36_append(i_queue,'opened','detected',NULL,o.id);
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.phase393a_g36_decide(i_archive,'acknowledge');PERFORM public.phase393a_g36_decide(i_queue,'acknowledge');
 BEGIN PERFORM public.phase393a_g36_decide(i_archive,'request_resolution');RAISE EXCEPTION 'Latched without audit';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 EXECUTE 'RESET ROLE';EXECUTE 'SET LOCAL ROLE tkd365_g37_auditor';
 a:=public.phase393a_g37_register_audit(audit_a,i_archive,repeat('a',64));
 bad:=public.phase393a_g37_register_audit(audit_q,i_queue,repeat('b',64));
 IF (a->>'body')::jsonb->'snapshot'->>'errors'<>'0' OR (bad->>'body')::jsonb->'snapshot'->>'errors'<>'1' THEN RAISE EXCEPTION 'Full audit missed orphan or archive';END IF;
 IF a IS DISTINCT FROM public.phase393a_g37_register_audit(audit_a,i_archive,repeat('a',64)) THEN RAISE EXCEPTION 'Audit replay';END IF;
 BEGIN PERFORM public.phase393a_g37_register_audit(audit_a,i_archive,repeat('c',64));RAISE EXCEPTION 'Audit replay overwritten';EXCEPTION WHEN check_violation THEN NULL;END;
 PERFORM public.phase393a_g37_capture(snap);
 BEGIN PERFORM public.phase393a_g37_record_pair(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),repeat('a',64));RAISE EXCEPTION 'Unqualified pair accepted';EXCEPTION WHEN check_violation THEN NULL;END;
 EXECUTE 'RESET ROLE';
 -- Structural SQL fixture only; true Ed25519 quorum and RFC3161 verification run in Node tests.
 EXECUTE 'SET LOCAL ROLE tkd365_g37_witness';
 body:=public.phase393a_g37_prepare('integrity_audit',audit_a);
 env:=jsonb_build_object('schema','tkd365.g37.anchor.v1','body',body,'signatures',jsonb_build_array(jsonb_build_object('key_id',repeat('1',64),'signature',sig),jsonb_build_object('key_id',repeat('2',64),'signature',sig)),'timestamp',jsonb_build_object('tsa_id',repeat('3',64),'query','YQ==','response','Yg=='))::text;
 t:=date_trunc('second',clock_timestamp());sha:=public.phase393a_g37_anchor(env,t);
 IF sha IS DISTINCT FROM public.phase393a_g37_anchor(env,t) THEN RAISE EXCEPTION 'Anchor replay';END IF;
 body:=public.phase393a_g37_prepare('continuity_snapshot',snap);
 IF (body::jsonb->>'previous_sha256')<>sha OR (body::jsonb->>'sequence')::int<>2 THEN RAISE EXCEPTION 'Chain head mismatch';END IF;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g37_approve(audit_a);RAISE EXCEPTION 'Self approval';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',member::text,true);
 BEGIN PERFORM public.phase393a_g37_dashboard();RAISE EXCEPTION 'Ordinary member accessed qualification';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin2::text,true);
 BEGIN PERFORM public.phase393a_g37_approve(audit_q);RAISE EXCEPTION 'Unanchored/error audit approved';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM public.phase393a_g37_approve(audit_a);dash:=public.phase393a_g37_dashboard();
 IF dash->>'publication'<>'blocked' OR dash->>'physical_worm'<>'not-qualified' OR (dash->>'anchors')::int<>1 THEN RAISE EXCEPTION 'Unsafe qualification response';END IF;
 EXECUTE 'RESET ROLE';
 IF NOT public.phase393a_g37_clearable('integrity_archive') OR public.phase393a_g37_clearable('integrity_queue') THEN RAISE EXCEPTION 'Clearance boundary';END IF;
 EXECUTE 'SET LOCAL ROLE tkd365_g36_monitor';sc:=public.phase393a_g36_scan('responsive',1);EXECUTE 'RESET ROLE';
 IF sc->'alerts'?'integrity_archive' OR NOT(sc->'alerts'?'integrity_queue') THEN RAISE EXCEPTION 'Latch reconciliation failed';END IF;
 PERFORM set_config('fixture.uid',admin1::text,true);EXECUTE 'SET LOCAL ROLE authenticated';PERFORM public.phase393a_g36_decide(i_archive,'request_resolution');
 PERFORM set_config('fixture.uid',admin2::text,true);PERFORM public.phase393a_g36_decide(i_archive,'close');EXECUTE 'RESET ROLE';
 IF (public.phase393a_g36_latest(i_archive)).state<>'closed' OR (public.phase393a_g36_latest(i_queue)).state='closed' THEN RAISE EXCEPTION 'Incident closure boundary';END IF;
 BEGIN DELETE FROM public.phase393a_g37_anchors;RAISE EXCEPTION 'Anchor deleted';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE public.phase393a_g37_audits SET evidence_sha256=repeat('f',64);RAISE EXCEPTION 'Audit overwritten';EXCEPTION WHEN check_violation THEN NULL;END;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G37_PROBES_PASSED';
