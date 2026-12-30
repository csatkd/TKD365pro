REVOKE ALL ON FUNCTION public.phase391_check(uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE tok uuid:=current_setting('fixture.phase391.token')::uuid; proof text; x jsonb; rid uuid;
BEGIN
 proof:=public.phase391_check(tok)->>'fingerprint';
 PERFORM set_config('fixture.uid','',true);
 EXECUTE 'SET LOCAL ROLE tkd365_g33_gateway';
 x:=public.phase393a_g33_verify(repeat('f',64),'document',tok,proof,NULL);
 IF x->>'status' IS DISTINCT FROM 'verified' OR x->>'document_state' IS DISTINCT FROM 'current' OR x->>'kind' IS DISTINCT FROM 'diplome_grade'
 OR (SELECT count(*) FROM jsonb_object_keys(x))<>9 OR x::text LIKE '%Homonyme%' OR x::text LIKE '%'||proof||'%' THEN RAISE EXCEPTION 'G44 grade gateway disclosure or mismatch'; END IF;
 rid:=(x->>'receipt_id')::uuid;
 BEGIN PERFORM public.phase391_check(tok); RAISE EXCEPTION 'G44 direct grade bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_public_verification_receipts r WHERE r.id=rid AND r.seal_sha256=public.phase393a_g32_receipt_digest(r)) THEN RAISE EXCEPTION 'G44 grade receipt invalid'; END IF;
END $$;
