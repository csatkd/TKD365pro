-- Inserted inside the existing Phase36 synthetic transaction before SET ROLE.
INSERT INTO storage.objects(bucket_id,name) VALUES
 ('athlete-certificates','athlete/21000000-0000-0000-0000-000000000001/medical-certs/a.pdf'),
 ('athlete-certificates','athlete/21000000-0000-0000-0000-000000000002/medical-certs/b.pdf');
SET ROLE authenticated;
DO $docs$
DECLARE own text:='athlete/21000000-0000-0000-0000-000000000001/medical-certs/a.pdf';
 foreign_path text:='athlete/21000000-0000-0000-0000-000000000002/medical-certs/b.pdf';
BEGIN
 PERFORM set_config('fixture.uid','10000000-0000-0000-0000-000000000005',true);
 IF public.phase23_request_document_access('athlete-certificates',own,false) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Athlete own document denied'; END IF;
 IF public.phase23_request_document_access('athlete-certificates',foreign_path,false) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Foreign document accessible'; END IF;
 IF public.phase23_request_document_access('athlete-certificates',own,true) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Medical evidence deletion'; END IF;
 IF public.phase23_request_document_access('athlete-certificates','athlete/21000000-0000-0000-0000-000000000001/medical-certs/missing.pdf',false) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Missing object grant'; END IF;
 IF public.phase23_request_document_access('athlete-certificates','athlete/21000000-0000-0000-0000-000000000001/medical-certs/../a.pdf',false) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Traversal grant'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase23_document_audit(100)) THEN RAISE EXCEPTION 'Athlete audit leak'; END IF;
 BEGIN PERFORM permission_overrides FROM public.user_profiles; RAISE EXCEPTION 'Permission data leak'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.user_profiles SET role_config='{}'; RAISE EXCEPTION 'Role config writable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','10000000-0000-0000-0000-000000000004',true);
 IF public.phase23_request_document_access('athlete-certificates',own,false) IS DISTINCT FROM true OR public.phase23_request_document_access('athlete-certificates',foreign_path,false) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Club isolation failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase23_document_audit(100)) THEN RAISE EXCEPTION 'Club audit leak'; END IF;
 PERFORM set_config('fixture.uid','10000000-0000-0000-0000-000000000006',true);
 IF public.phase23_request_document_access('athlete-certificates',own,false) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Inactive document grant'; END IF;
 PERFORM set_config('fixture.uid','10000000-0000-0000-0000-000000000009',true);
 IF NOT EXISTS(SELECT 1 FROM public.phase23_document_audit(100) WHERE operation='access_granted' AND object_path=own) OR NOT EXISTS(SELECT 1 FROM public.phase23_document_audit(100) WHERE operation='access_denied' AND object_path IS NULL) THEN RAISE EXCEPTION 'Missing or unredacted audit'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase23_document_audit(100) WHERE operation='access_denied' AND object_path IS NOT NULL) THEN RAISE EXCEPTION 'Denied path leaked'; END IF;
END $docs$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.phase23_document_audit(100); RAISE EXCEPTION 'Anonymous audit RPC'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase23_request_document_access('athlete-certificates','x',false); RAISE EXCEPTION 'Anonymous document RPC'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
