-- Compose with Phase 23 synthetic schema and data, in an independent cluster.
\ir phase23-fixture.sql
ALTER TABLE public.athletes ADD COLUMN license_expiry_date date;
UPDATE public.athletes SET license_expiry_date=current_date+10 WHERE id='00000000-0000-0000-0000-000000000101';
UPDATE public.athletes SET license_expiry_date=current_date-5 WHERE id='00000000-0000-0000-0000-000000000102';
INSERT INTO public.public_registrations(id,user_id,medical_cert_expiry) VALUES
 ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000001',current_date+20),
 ('00000000-0000-0000-0000-000000000502','00000000-0000-0000-0000-000000000002',current_date-10);
INSERT INTO storage.objects(bucket_id,name) VALUES
 ('club-registration-docs','00000000-0000-0000-0000-000000000301/forms/reserve.pdf');
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000006',false);
INSERT INTO public.club_registration_documents(id,dossier_id,file_path,is_validated) VALUES
 ('00000000-0000-0000-0000-000000000404','00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000301/forms/reserve.pdf',false);
RESET ROLE;
\ir ../../supabase/fixes/20261228_secure_registration_documents_inspection.sql
\ir ../../supabase/fixes/20261228_secure_registration_documents_inspection.sql

SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000001',false);
DO $$ BEGIN
  IF public.phase25_document_overview() IS NOT NULL THEN RAISE EXCEPTION 'overview exposed to athlete'; END IF;
  BEGIN
    UPDATE public.athlete_competition_entries SET medical_cert_url='tkd-doc:athlete-certificates/athlete/00000000-0000-0000-0000-000000000101/medical-certs/new.pdf' WHERE id='00000000-0000-0000-0000-000000000201';
    RAISE EXCEPTION 'uninspected reference attached';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.phase25_document_state('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf');
    RAISE EXCEPTION 'client saw privileged object state';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.phase25_record_inspection('athlete-certificates','test',gen_random_uuid(),'clean','clean',repeat('a',64),100,'application/pdf');
    RAISE EXCEPTION 'client fabricated technical verdict';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000006',false);
DO $$ BEGIN
  BEGIN
    UPDATE public.athlete_competition_entries SET medical_cert_status='approved' WHERE id='00000000-0000-0000-0000-000000000201';
    RAISE EXCEPTION 'uninspected certificate approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- ONLY the service role records a result. These are simulated verdicts and
-- digests, not a claim that a real AV engine ran in the SQL fixture.
SET ROLE service_role;
DO $$ DECLARE state jsonb; p text; obj uuid; BEGIN
  FOREACH p IN ARRAY ARRAY[
    'athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',
    'athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf'
  ] LOOP
    state:=public.phase25_document_state('athlete-certificates',p); obj:=(state->>'object_id')::uuid;
    IF obj IS NULL OR NOT public.phase25_record_inspection('athlete-certificates',p,obj,'clean','clean',repeat('a',64),100,'application/pdf') THEN
      RAISE EXCEPTION 'clean recording failed'; END IF;
    IF public.phase25_record_inspection('athlete-certificates',p,gen_random_uuid(),'clean','clean',repeat('a',64),100,'application/pdf') THEN
      RAISE EXCEPTION 'stale object ID accepted'; END IF;
  END LOOP;
  p:='00000000-0000-0000-0000-000000000301/forms/pending.pdf';
  state:=public.phase25_document_state('club-registration-docs',p);obj:=(state->>'object_id')::uuid;
  IF NOT public.phase25_record_inspection('club-registration-docs',p,obj,'quarantined','malware',repeat('b',64),100,'application/pdf') THEN RAISE EXCEPTION 'quarantine not recorded'; END IF;
  IF public.phase25_record_inspection('club-registration-docs',p,obj,'clean','clean',repeat('b',64),100,'application/pdf') THEN RAISE EXCEPTION 'quarantine cleared'; END IF;
  IF public.phase25_reserve_deletion('club-registration-docs',p,obj) THEN RAISE EXCEPTION 'quarantine could be removed'; END IF;
  IF (public.phase25_document_state('club-registration-docs',p)->>'quarantined')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'quarantine not sticky'; END IF;
  p:='00000000-0000-0000-0000-000000000301/forms/ok.pdf';
  obj:=(public.phase25_document_state('club-registration-docs',p)->>'object_id')::uuid;
  IF public.phase25_reserve_deletion('club-registration-docs',p,obj) THEN RAISE EXCEPTION 'approved object reserved for deletion'; END IF;
  p:='00000000-0000-0000-0000-000000000301/forms/reserve.pdf';
  obj:=(public.phase25_document_state('club-registration-docs',p)->>'object_id')::uuid;
  IF NOT public.phase25_record_inspection('club-registration-docs',p,obj,'clean','clean',repeat('c',64),100,'application/pdf') THEN RAISE EXCEPTION 'pending object clean failed'; END IF;
  IF NOT public.phase25_reserve_deletion('club-registration-docs',p,obj) THEN RAISE EXCEPTION 'pending deletion reservation failed'; END IF;
  IF (public.phase25_document_state('club-registration-docs',p)->>'deletion_pending')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'reservation missing'; END IF;
  IF public.phase25_record_inspection('club-registration-docs',p,obj,'clean','clean',repeat('c',64),100,'application/pdf') THEN RAISE EXCEPTION 'reserved object inspected'; END IF;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000006',false);
DO $$ DECLARE report jsonb; BEGIN
  UPDATE public.athlete_competition_entries SET medical_cert_status='approved' WHERE id='00000000-0000-0000-0000-000000000201';
  IF NOT EXISTS(SELECT 1 FROM public.athlete_competition_entries WHERE id='00000000-0000-0000-0000-000000000201' AND medical_cert_status='approved') THEN RAISE EXCEPTION 'review of clean object denied'; END IF;
  BEGIN
    UPDATE public.club_registration_documents SET is_validated=true WHERE id='00000000-0000-0000-0000-000000000402';
    RAISE EXCEPTION 'quarantined object approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.club_registration_documents SET is_validated=true WHERE id='00000000-0000-0000-0000-000000000404';
    RAISE EXCEPTION 'reserved object approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  report:=public.phase25_document_overview();
  IF (report->>'duplicate_groups')::int<>1 OR (report->>'quarantined')::int<>1 OR (report->>'deletion_pending')::int<>1
     OR (report->>'medical_expired')::int<>1 OR (report->>'medical_due')::int<>1 OR (report->>'license_expired')::int<>1 OR (report->>'license_due')::int<>1
     THEN RAISE EXCEPTION 'incorrect aggregate report: %',report; END IF;
  IF report::text LIKE '%aaaaaaaa%' OR report::text LIKE '%/forms/%' THEN RAISE EXCEPTION 'aggregate leaked digest/path'; END IF;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000003',false);
DO $$ BEGIN
  DELETE FROM public.club_registration_documents WHERE id='00000000-0000-0000-0000-000000000402';
  IF NOT EXISTS(SELECT 1 FROM public.club_registration_documents WHERE id='00000000-0000-0000-0000-000000000402') THEN RAISE EXCEPTION 'quarantine metadata removed'; END IF;
END $$;
RESET ROLE;
SELECT 'PHASE25_FIXTURE_PASSED: private verdicts, object identity, approval gate, quarantine, reservation, aggregates';
