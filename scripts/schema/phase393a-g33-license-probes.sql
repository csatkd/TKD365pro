-- Nested block in G29 rollback-only fixture, after historical correction and renewal.
DECLARE proof text:=old_receipt_snapshot->>'payload_sha256'; result jsonb; receipt uuid;
BEGIN
 PERFORM set_config('fixture.uid','',true);
 EXECUTE 'SET LOCAL ROLE tkd365_g33_gateway';
 result:=public.phase393a_g33_verify(repeat('e',64),'license',old_lic,proof,'P393-G29-OLD');
 IF result->>'status' IS DISTINCT FROM 'verified' OR result->>'kind' IS DISTINCT FROM 'license'
  OR result->>'document_state' IS DISTINCT FROM 'issued' OR result->>'period' IS DISTINCT FROM 'within_dates'
  OR result->'version' IS DISTINCT FROM 'null'::jsonb OR result->'current_entitlement_verified' IS DISTINCT FROM 'false'::jsonb
  OR (SELECT count(*) FROM jsonb_object_keys(result))<>9 OR result::text LIKE '%P393-G29-OLD%' THEN RAISE EXCEPTION 'G33 historical license not verified or privacy violation';END IF;
 receipt:=(result->>'receipt_id')::uuid;
 IF public.phase393a_g33_verify(repeat('e',64),'license',old_lic,proof,'WRONG') IS DISTINCT FROM '{"status":"unavailable"}'::jsonb
 OR public.phase393a_g33_verify(repeat('e',64),'license',old_lic,repeat('0',64),'P393-G29-OLD') IS DISTINCT FROM '{"status":"unavailable"}'::jsonb
 OR public.phase393a_g33_verify(repeat('e',64),'document',old_lic,proof,NULL) IS DISTINCT FROM '{"status":"unavailable"}'::jsonb THEN RAISE EXCEPTION 'G33 unbound proof accepted';END IF;
 BEGIN PERFORM public.phase393a_public_license_check(old_lic,'P393-G29-OLD',proof); RAISE EXCEPTION 'Direct legacy license verifier bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.phase393a_public_verification_receipts; RAISE EXCEPTION 'Public audit read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.phase393a_public_verification_receipts SET seal_sha256=repeat('0',64); RAISE EXCEPTION 'Public audit write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_public_verification_receipts r WHERE r.id=receipt AND r.seal_sha256=result->>'seal'
  AND r.seal_sha256=public.phase393a_g32_receipt_digest(r)
  AND r.proof_commitment=public.phase393a_g32_proof_commitment(receipt,'license',old_lic,proof,'P393-G29-OLD')) THEN RAISE EXCEPTION 'Missing sealed G33 verification receipt';END IF;
 BEGIN DELETE FROM public.phase393a_public_verification_receipts WHERE id=receipt; RAISE EXCEPTION 'G33 audit receipt deleted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.phase393a_public_verification_receipts SET document_state='revoked' WHERE id=receipt; RAISE EXCEPTION 'G33 audit receipt modified'; EXCEPTION WHEN check_violation THEN NULL; END;
END;
