BEGIN;
DO $$ DECLARE rn text; t timestamptz:=date_trunc('minute',clock_timestamp()); h timestamptz:=date_trunc('hour',clock_timestamp())-interval '3 hours';
 a jsonb; r public.phase393a_public_verification_receipts; admin_id uuid:=gen_random_uuid(); member_id uuid:=gen_random_uuid(); i int;
BEGIN
 FOREACH rn IN ARRAY ARRAY['anon','authenticated','service_role','tkd365_g33_gateway','tkd365_g33_archiver'] LOOP
  IF has_function_privilege(rn,'public.phase393a_g32_verify_document(text,uuid,text,text)','EXECUTE')
   OR has_table_privilege(rn,'public.phase393a_g33_source_windows','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_table_privilege(rn,'public.phase393a_g33_archives','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_table_privilege(rn,'public.phase393a_g33_service_windows','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_function_privilege(rn,'public.phase393a_g33_verify(text,text,uuid,text,text)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g33_gateway')
   OR has_function_privilege(rn,'public.phase393a_g33_archive_hour(timestamptz)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g33_archiver')
   OR has_function_privilege(rn,'public.phase393a_g33_prune_sources(integer)','EXECUTE') IS DISTINCT FROM (rn='tkd365_g33_archiver')
   OR has_function_privilege(rn,'public.phase393a_g33_supervision()','EXECUTE') IS DISTINCT FROM (rn='authenticated')
   THEN RAISE EXCEPTION 'G33 role boundary failed: %',rn; END IF;
 END LOOP;
 EXECUTE 'SET LOCAL ROLE tkd365_g33_gateway';
 FOR i IN 1..8 LOOP
  IF public.phase393a_g33_verify(repeat('a',64),'document',gen_random_uuid(),repeat('0',64),NULL)->>'status' IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'First eight misses must be admitted';END IF;
 END LOOP;
 IF public.phase393a_g33_verify(repeat('a',64),'document',gen_random_uuid(),repeat('0',64),NULL)->>'status' IS DISTINCT FROM 'busy'
 OR public.phase393a_g33_verify(repeat('b',64),'document',gen_random_uuid(),repeat('0',64),NULL)->>'status' IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'G33 source isolation failed';END IF;
 EXECUTE 'RESET ROLE';
 IF (SELECT admitted FROM public.phase393a_g33_service_windows WHERE bucket=t) IS DISTINCT FROM 9 OR
  (SELECT limited_sources FROM public.phase393a_g33_service_windows WHERE bucket=t) IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'G33 accounting failed';END IF;
 UPDATE public.phase393a_g33_service_windows SET admitted=180 WHERE bucket=t;
 EXECUTE 'SET LOCAL ROLE tkd365_g33_gateway';
 IF public.phase393a_g33_verify(repeat('c',64),'document',gen_random_uuid(),repeat('0',64),NULL)->>'status' IS DISTINCT FROM 'busy' THEN RAISE EXCEPTION 'G33 ceiling failed';END IF;
 EXECUTE 'RESET ROLE';
 IF EXISTS(SELECT 1 FROM public.phase393a_g33_source_windows WHERE source_key=repeat('c',64)) OR EXISTS(SELECT 1 FROM public.phase393a_public_verification_receipts) THEN RAISE EXCEPTION 'G33 unbounded or unmatched persistence';END IF;
 -- Synthetic closed-hour receipt; no document identity retained.
 r.id:=gen_random_uuid(); r.checked_at:=h+interval '1 minute';r.kind:='license';r.document_state:='issued';r.period:='elapsed';
 r.proof_commitment:=repeat('d',64);r.seal_sha256:=public.phase393a_g32_receipt_digest(r);
 INSERT INTO public.phase393a_public_verification_receipts SELECT (r).*;
 INSERT INTO public.phase393a_g33_service_windows(bucket,admitted) VALUES(t-interval '49 hours',1);
 INSERT INTO public.phase393a_g33_source_windows(bucket,source_key,attempts) VALUES(t-interval '49 hours',repeat('d',64),1);
 EXECUTE 'SET LOCAL ROLE tkd365_g33_archiver';
 a:=public.phase393a_g33_archive_hour(h);
 IF a->>'status' IS DISTINCT FROM 'sealed' OR (a->>'receipt_count')::int IS DISTINCT FROM 1 OR
  a IS DISTINCT FROM public.phase393a_g33_archive_hour(h) OR public.phase393a_g33_prune_sources(10000)<>1 THEN RAISE EXCEPTION 'G33 archive or prune failed';END IF;
 EXECUTE 'RESET ROLE';
 IF a->>'sha256' IS DISTINCT FROM public.phase393a_g33_mdigest(a->>'manifest') OR NOT EXISTS(SELECT 1 FROM public.phase393a_public_verification_receipts WHERE id=r.id) THEN RAISE EXCEPTION 'Archived proof lost';END IF;
 BEGIN UPDATE public.phase393a_g33_archives SET receipt_count=2 WHERE hour_utc=h; RAISE EXCEPTION 'Archive changed'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN DELETE FROM public.phase393a_g33_archives WHERE hour_utc=h; RAISE EXCEPTION 'Archive deleted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN r.id:=gen_random_uuid();r.seal_sha256:=public.phase393a_g32_receipt_digest(r); INSERT INTO public.phase393a_public_verification_receipts SELECT (r).*; RAISE EXCEPTION 'Late receipt accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO auth.users(id) VALUES(admin_id),(member_id);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer) VALUES
 (admin_id,admin_id::text||'@test.invalid','federation',true,true,false),(member_id,member_id::text||'@test.invalid','federation',true,false,false);
 PERFORM set_config('fixture.uid',member_id::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.phase393a_g33_supervision();RAISE EXCEPTION 'Ordinary member accessed metrics';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',admin_id::text,true);
 a:=public.phase393a_g33_supervision();
 IF a->>'scope' IS DISTINCT FROM 'national-aggregate' OR (SELECT count(*) FROM jsonb_object_keys(a))<>12 OR a::text LIKE '%source_key%' OR a::text LIKE '%proof_commitment%' THEN RAISE EXCEPTION 'Supervision privacy failed';END IF;
 EXECUTE 'RESET ROLE';
END $$;
ROLLBACK;
SELECT 'PHASE393A_G33_BOUNDARY_PASSED';
