-- Appended inside Phase391 synthetic rollback, after original checks.
REVOKE ALL ON FUNCTION public.phase391_check(uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE check_token uuid:=current_setting('fixture.phase391.token')::uuid; proof text; x jsonb;rid uuid;
BEGIN
 proof:=public.phase391_check(check_token)->>'fingerprint';
 PERFORM set_config('fixture.uid','',true);
 EXECUTE 'SET LOCAL ROLE anon';
 x:=public.phase393a_g32_verify_document('document',check_token,proof,NULL);
 IF x->>'status' IS DISTINCT FROM 'verified' OR x->>'document_state' IS DISTINCT FROM 'current' OR x->>'kind' IS DISTINCT FROM 'diplome_grade'
 OR (SELECT count(*) FROM jsonb_object_keys(x))<>9 OR x::text LIKE '%Homonyme%' OR x::text LIKE '%'||proof||'%' THEN RAISE EXCEPTION 'Grade verification failed or disclosed source'; END IF;
 rid:=(x->>'receipt_id')::uuid;
 BEGIN PERFORM public.phase391_check(check_token); RAISE EXCEPTION 'Direct grade lookup bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_public_verification_receipts r WHERE r.id=rid AND r.seal_sha256=public.phase393a_g32_receipt_digest(r)) THEN RAISE EXCEPTION 'Grade receipt seal invalid'; END IF;
END $$;
