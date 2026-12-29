BEGIN;
DO $$ DECLARE role_name text; fn text; rc jsonb; bucket_now timestamptz;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF NOT has_function_privilege(role_name,'public.phase393a_g32_verify_document(text,uuid,text,text)','EXECUTE')
   OR has_table_privilege(role_name,'public.phase393a_public_verification_quota','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_table_privilege(role_name,'public.phase393a_public_verification_receipts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   OR has_function_privilege(role_name,'public.phase393a_g32_receipt_digest(public.phase393a_public_verification_receipts)','EXECUTE')
   OR has_function_privilege(role_name,'public.phase393a_g32_proof_commitment(uuid,text,uuid,text,text)','EXECUTE')
   THEN RAISE EXCEPTION 'G32 public privileges not minimal';END IF;
  FOREACH fn IN ARRAY ARRAY['public.phase39_check(uuid)','public.phase391_check(uuid)','public.phase393a_public_license_check(uuid,text,text)'] LOOP
   IF has_function_privilege(role_name,fn,'EXECUTE') THEN RAISE EXCEPTION 'G32 direct source bypass'; END IF;
  END LOOP;
 END LOOP;
 -- Set the synthetic bucket close to its limit; rollback after proof.
 bucket_now:=date_trunc('minute',clock_timestamp());
 INSERT INTO public.phase393a_public_verification_quota(bucket,attempts) VALUES(bucket_now,119);
 EXECUTE 'SET LOCAL ROLE anon';
 rc:=public.phase393a_g32_verify_document('document',gen_random_uuid(),repeat('0',64),NULL);
 IF rc IS DISTINCT FROM '{"status":"unavailable"}'::jsonb THEN RAISE EXCEPTION 'Unexpected first quota result';END IF;
 EXECUTE 'RESET ROLE';
 IF date_trunc('minute',clock_timestamp())<>bucket_now THEN
  bucket_now:=date_trunc('minute',clock_timestamp());
  INSERT INTO public.phase393a_public_verification_quota(bucket,attempts) VALUES(bucket_now,120) ON CONFLICT(bucket) DO UPDATE SET attempts=120;
 END IF;
 EXECUTE 'SET LOCAL ROLE authenticated';
 rc:=public.phase393a_g32_verify_document('license',gen_random_uuid(),repeat('0',64),'SYNTHETIC');
 IF rc IS DISTINCT FROM '{"status":"busy"}'::jsonb THEN RAISE EXCEPTION 'Shared quota bypass';END IF;
 EXECUTE 'RESET ROLE';
 IF (SELECT attempts FROM public.phase393a_public_verification_quota WHERE bucket=bucket_now)<>120 THEN RAISE EXCEPTION 'Quota did not enforce ceiling';END IF;
 IF (SELECT count(*) FROM public.phase393a_public_verification_receipts)<>0 THEN RAISE EXCEPTION 'Unmatched lookup generated receipt'; END IF;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G32_BOUNDARY_PASSED';
