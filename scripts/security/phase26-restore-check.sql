-- Runs only against the private disposable restored database.
-- Metadata, grants, RLS and document audit must survive backup/restore.
BEGIN;
DO $$ BEGIN
  IF (SELECT count(*) FROM tkd23_private.document_inspections WHERE status='quarantined')<>1 THEN RAISE EXCEPTION 'quarantine lost'; END IF;
  IF (SELECT count(*) FROM tkd23_private.document_removals)<>1 THEN RAISE EXCEPTION 'reservation lost'; END IF;
  IF has_table_privilege('authenticated','tkd23_private.document_inspections','SELECT') THEN RAISE EXCEPTION 'private verdict grant reopened'; END IF;
  IF has_function_privilege('authenticated','public.phase25_record_inspection(text,text,uuid,text,text,text,bigint,text)','EXECUTE') THEN RAISE EXCEPTION 'service RPC grant reopened'; END IF;
  IF NOT has_function_privilege('service_role','public.phase25_record_inspection(text,text,uuid,text,text,text,bigint,text)','EXECUTE') THEN RAISE EXCEPTION 'service RPC missing'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass) THEN RAISE EXCEPTION 'Storage RLS lost'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000001',true);
DO $$ BEGIN
  IF public.phase25_document_overview() IS NOT NULL THEN RAISE EXCEPTION 'private overview exposed'; END IF;
  IF (public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',false)) IS DISTINCT FROM true THEN RAISE EXCEPTION 'owner denied'; END IF;
  IF (public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf',false)) IS DISTINCT FROM false THEN RAISE EXCEPTION 'cross-athlete grant'; END IF;
  IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='athlete-certificates') THEN RAISE EXCEPTION 'direct access reopened'; END IF;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000006',true);
DO $$ DECLARE report jsonb; BEGIN
  report:=public.phase25_document_overview();
  IF (report->>'duplicate_groups')::int IS DISTINCT FROM 1 OR (report->>'quarantined')::int IS DISTINCT FROM 1 OR (report->>'deletion_pending')::int IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'overview inconsistent'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.athlete_competition_entries WHERE id='00000000-0000-0000-0000-000000000201' AND medical_cert_status='approved') THEN RAISE EXCEPTION 'approved entry lost'; END IF;
  BEGIN
    UPDATE public.club_registration_documents SET is_validated=true WHERE id='00000000-0000-0000-0000-000000000404';
    RAISE EXCEPTION 'restored reserved object approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE26_RESTORE_PASSED: exact synthetic database snapshot, private verdicts, RLS, ACL and approval gates';
