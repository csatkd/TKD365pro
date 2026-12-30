-- Appended inside the Phase39 synthetic rollback, after the original checks.
REVOKE ALL ON FUNCTION public.phase39_check(uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE check_token uuid:=current_setting('fixture.phase39.token')::uuid; proof text; pending_token uuid; pending_proof text; x jsonb;
BEGIN
 SELECT fingerprint INTO STRICT proof FROM public.phase39_records WHERE phase39_records.token=check_token;
 SELECT r.token,r.fingerprint INTO STRICT pending_token,pending_proof FROM public.phase39_records r WHERE r.id='39000000-0000-0000-0000-000000000004';
 PERFORM set_config('fixture.uid','',true);
 EXECUTE 'SET LOCAL ROLE anon';
 x:=public.phase393a_g32_verify_document('document',check_token,proof,NULL);
 IF x->>'status' IS DISTINCT FROM 'verified' OR x->>'document_state' IS DISTINCT FROM 'revoked' OR x->>'kind' IS DISTINCT FROM 'diplome_medaille'
  OR x->>'version' IS DISTINCT FROM '1' OR x->'period' IS DISTINCT FROM 'null'::jsonb OR x->'current_entitlement_verified' IS DISTINCT FROM 'false'::jsonb
  OR (SELECT count(*) FROM jsonb_object_keys(x))<>9 OR x::text LIKE '%Same Name%' OR x::text LIKE '%'||proof||'%' THEN RAISE EXCEPTION 'Revoked document verification failed or leaked proof'; END IF;
 IF public.phase393a_g32_verify_document('document',pending_token,pending_proof,NULL) IS DISTINCT FROM '{"status":"unavailable"}'::jsonb
 OR public.phase393a_g32_verify_document('document',check_token,repeat('0',64),NULL) IS DISTINCT FROM '{"status":"unavailable"}'::jsonb
 OR public.phase393a_g32_verify_document('document',gen_random_uuid(),proof,NULL) IS DISTINCT FROM '{"status":"unavailable"}'::jsonb THEN RAISE EXCEPTION 'Pending or wrong document proof accepted'; END IF;
 BEGIN PERFORM public.phase39_check(check_token); RAISE EXCEPTION 'Legacy public bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
END $$;
