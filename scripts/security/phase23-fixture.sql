-- Disposable PostgreSQL database only; exercises the actual repository fix.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated;
CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA storage TO anon,authenticated;
CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,bucket_id text,name text,created_at timestamptz DEFAULT now());
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
CREATE POLICY old_dangerously_permissive ON storage.objects FOR ALL TO PUBLIC USING (true) WITH CHECK(true);

CREATE TABLE public.user_profiles(id uuid PRIMARY KEY,role text,is_active boolean,is_super_admin boolean DEFAULT false,is_admin boolean DEFAULT false,club_id text,ligue_id text);
CREATE TABLE public.clubs(id uuid PRIMARY KEY,ligue_id uuid);
CREATE TABLE public.athletes(id uuid PRIMARY KEY,user_id uuid,club_id uuid,name text,club text,ligue text,belt text,age int,gender text,weight numeric,category text,coach text,national_ranking integer,bio text,profile_photo_url text,join_date date,is_public boolean,status text,date_of_birth date);
CREATE TABLE public.coach_athlete_roster(coach_id uuid,athlete_id uuid,is_active boolean);
CREATE TABLE public.club_competition_dossiers(id uuid PRIMARY KEY,club_id uuid,submitted_by uuid);
CREATE FUNCTION public.is_club_dossier_accessible(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE public.athlete_competition_entries(id uuid PRIMARY KEY,athlete_id uuid,medical_cert_url text,medical_cert_status text DEFAULT 'pending',medical_cert_expiry date,medical_cert_valid boolean DEFAULT false,licence_url text,licence_status text DEFAULT 'pending',payment_proof_url text,payment_proof_status text DEFAULT 'pending');
CREATE TABLE public.public_registrations(id uuid PRIMARY KEY,user_id uuid,club_id uuid,club_link_verified_at timestamptz,club_link_verified_by uuid,medical_cert_url text,medical_cert_expiry date,medical_cert_status text DEFAULT 'missing');
CREATE TABLE public.event_registrations(LIKE public.public_registrations INCLUDING ALL);
CREATE TABLE public.club_documents(id uuid PRIMARY KEY,club_id uuid,uploaded_by uuid,file_url text);
CREATE TABLE public.club_registration_documents(id uuid PRIMARY KEY,dossier_id uuid,file_path text,is_validated boolean,parent_doc_id uuid);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['athlete_competition_entries','public_registrations','event_registrations','club_documents','club_registration_documents'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO anon,authenticated',t);
    EXECUTE format('CREATE POLICY old_wide ON public.%I FOR ALL TO PUBLIC USING(true) WITH CHECK(true)',t);
  END LOOP;
END $$;

INSERT INTO public.clubs VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021'),('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000022');
INSERT INTO public.user_profiles(id,role,is_active,club_id,ligue_id,is_super_admin) VALUES
 ('00000000-0000-0000-0000-000000000001','athlete',true,NULL,NULL,false),
 ('00000000-0000-0000-0000-000000000002','athlete',true,NULL,NULL,false),
 ('00000000-0000-0000-0000-000000000003','club',true,'00000000-0000-0000-0000-000000000011',NULL,false),
 ('00000000-0000-0000-0000-000000000004','club',true,'00000000-0000-0000-0000-000000000012',NULL,false),
 ('00000000-0000-0000-0000-000000000005','ligue',true,NULL,'00000000-0000-0000-0000-000000000021',false),
 ('00000000-0000-0000-0000-000000000006','federation',true,NULL,NULL,true),
 ('00000000-0000-0000-0000-000000000007','athlete',false,NULL,NULL,false),
 ('00000000-0000-0000-0000-000000000008','coach',true,NULL,NULL,false),
 ('00000000-0000-0000-0000-000000000009','referee',true,NULL,NULL,false),
 ('00000000-0000-0000-0000-000000000010','coach',true,NULL,NULL,false);
INSERT INTO public.coach_athlete_roster VALUES
 ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000101',true),
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000101',false);
INSERT INTO public.club_competition_dossiers VALUES
 ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000003'),
 ('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000004');
INSERT INTO public.club_registration_documents VALUES
 ('00000000-0000-0000-0000-000000000401','00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000301/forms/ok.pdf',true,NULL),
 ('00000000-0000-0000-0000-000000000402','00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000301/forms/pending.pdf',false,NULL),
 ('00000000-0000-0000-0000-000000000403','00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000302/forms/other.pdf',false,NULL);
INSERT INTO public.athletes(id,user_id,club_id,name,is_public,status,date_of_birth) VALUES
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011','Synthetic minor',true,'actif',current_date-interval '12 years'),
 ('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000012','Synthetic adult',true,'actif',current_date-interval '25 years');
INSERT INTO storage.buckets VALUES ('athlete-certificates',true,NULL,NULL),('athlete-files',true,NULL,NULL),('athlete-documents',true,NULL,NULL),('club-registration-docs',true,NULL,NULL),('other',true,NULL,NULL);
INSERT INTO storage.objects(bucket_id,name) VALUES
 ('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf'),
 ('athlete-certificates','athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf'),
 ('club-registration-docs','00000000-0000-0000-0000-000000000301/forms/ok.pdf'),
 ('club-registration-docs','00000000-0000-0000-0000-000000000301/forms/pending.pdf'),
 ('club-registration-docs','00000000-0000-0000-0000-000000000302/forms/other.pdf'),
 ('other','ordinary.png');
INSERT INTO public.athlete_competition_entries(id,athlete_id) VALUES
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000101'),
 ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000102');

\ir ../../supabase/fixes/20261228_secure_registration_documents.sql
-- Reapply exactly the same fix: no duplicated policies/triggers or failure.
\ir ../../supabase/fixes/20261228_secure_registration_documents.sql

SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000001',false);
DO $$ BEGIN
  IF NOT public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',false) THEN RAISE EXCEPTION 'owner denied'; END IF;
  IF public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf',false) THEN RAISE EXCEPTION 'cross athlete'; END IF;
  IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='athlete-certificates') THEN RAISE EXCEPTION 'direct storage read'; END IF;
  IF (SELECT count(*) FROM public.athlete_competition_entries)<>1 THEN RAISE EXCEPTION 'metadata isolation'; END IF;
  BEGIN
    UPDATE public.athlete_competition_entries SET medical_cert_url='tkd-doc:athlete-certificates/athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf' WHERE id='00000000-0000-0000-0000-000000000201';
    RAISE EXCEPTION 'wrong athlete reference accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.athlete_competition_entries SET medical_cert_url='tkd-doc:athlete-certificates/athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',medical_cert_status='approved',medical_cert_valid=true WHERE id='00000000-0000-0000-0000-000000000201';
  IF EXISTS(SELECT 1 FROM public.athlete_competition_entries WHERE medical_cert_status<>'pending' OR medical_cert_valid) THEN RAISE EXCEPTION 'unsafe validation'; END IF;
  BEGIN
    UPDATE public.athlete_competition_entries SET medical_cert_status='approved' WHERE id='00000000-0000-0000-0000-000000000201';
    RAISE EXCEPTION 'self validation accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO storage.objects(bucket_id,name) VALUES ('athlete-certificates','athlete/00000000-0000-0000-0000-000000000102/medical-certs/forged.pdf');
    RAISE EXCEPTION 'cross upload accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO storage.objects(bucket_id,name) VALUES ('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/new.pdf');
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000003',false);
DO $$ BEGIN
  IF NOT public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',false) THEN RAISE EXCEPTION 'club owner denied'; END IF;
  IF public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf',false) THEN RAISE EXCEPTION 'cross club access'; END IF;
  IF EXISTS (SELECT 1 FROM public.phase23_document_audit()) THEN RAISE EXCEPTION 'club audit leakage'; END IF;
  IF (SELECT count(*) FROM public.club_registration_documents)<>2 THEN RAISE EXCEPTION 'club dossier metadata isolation'; END IF;
  IF public.phase23_request_document_access('club-registration-docs','00000000-0000-0000-0000-000000000301/forms/ok.pdf',true) THEN RAISE EXCEPTION 'validated object deletion'; END IF;
  IF NOT public.phase23_request_document_access('club-registration-docs','00000000-0000-0000-0000-000000000301/forms/pending.pdf',true) THEN RAISE EXCEPTION 'pending object deletion denied'; END IF;
  DELETE FROM public.club_registration_documents WHERE id='00000000-0000-0000-0000-000000000401';
  IF NOT EXISTS(SELECT 1 FROM public.club_registration_documents WHERE id='00000000-0000-0000-0000-000000000401') THEN RAISE EXCEPTION 'validated metadata deleted'; END IF;
  BEGIN
    UPDATE public.club_registration_documents SET is_validated=true WHERE id='00000000-0000-0000-0000-000000000402';
    RAISE EXCEPTION 'club self validation accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.club_registration_documents SET is_validated=false WHERE id='00000000-0000-0000-0000-000000000401';
    RAISE EXCEPTION 'club unvalidation accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000008',false);
DO $$ DECLARE affected integer; BEGIN
  IF NOT public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',false) THEN RAISE EXCEPTION 'assigned coach denied'; END IF;
  IF public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf',false) THEN RAISE EXCEPTION 'coach cross roster'; END IF;
  IF (SELECT count(*) FROM public.athlete_competition_entries)<>1 THEN RAISE EXCEPTION 'coach read scope'; END IF;
  UPDATE public.athlete_competition_entries SET medical_cert_status='rejected' WHERE id='00000000-0000-0000-0000-000000000201';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected<>0 THEN RAISE EXCEPTION 'coach edited metadata'; END IF;
  DELETE FROM public.athlete_competition_entries WHERE id='00000000-0000-0000-0000-000000000201';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected<>0 THEN RAISE EXCEPTION 'coach deleted metadata'; END IF;
  BEGIN
    INSERT INTO public.athlete_competition_entries(id,athlete_id) VALUES ('00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000101');
    RAISE EXCEPTION 'coach inserted metadata';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO storage.objects(bucket_id,name) VALUES ('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/coach.pdf');
    RAISE EXCEPTION 'coach write accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000010',false);
DO $$ BEGIN
  IF public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',false) THEN RAISE EXCEPTION 'inactive assignment accepted'; END IF;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000009',false);
DO $$ BEGIN
  IF public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',false) THEN RAISE EXCEPTION 'referee access'; END IF;
  IF EXISTS(SELECT 1 FROM public.athlete_competition_entries) THEN RAISE EXCEPTION 'referee metadata exposure'; END IF;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000005',false);
DO $$ BEGIN
  IF public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000102/medical-certs/b.pdf',false) THEN RAISE EXCEPTION 'cross league'; END IF;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000007',false);
DO $$ BEGIN
  IF public.phase23_request_document_access('athlete-certificates','athlete/00000000-0000-0000-0000-000000000101/medical-certs/a.pdf',false) THEN RAISE EXCEPTION 'inactive access'; END IF;
END $$;
SELECT set_config('fixture.uid','00000000-0000-0000-0000-000000000006',false);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.phase23_document_audit() WHERE operation='access_granted') THEN RAISE EXCEPTION 'missing audit'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.phase23_document_audit() WHERE operation='access_denied') THEN RAISE EXCEPTION 'missing refusal audit'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.phase23_document_audit() WHERE operation='update') THEN RAISE EXCEPTION 'missing changes audit'; END IF;
  IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='athlete-certificates') THEN RAISE EXCEPTION 'staff direct storage'; END IF;
END $$;
RESET ROLE;
SET ROLE anon;
SELECT set_config('fixture.uid','',false);
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='athlete-certificates') THEN RAISE EXCEPTION 'anonymous document leakage'; END IF;
  IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='other') THEN RAISE EXCEPTION 'other media regression'; END IF;
  IF (SELECT count(*) FROM public.public_athlete_profiles)<>1 THEN RAISE EXCEPTION 'minor profile exposure'; END IF;
END $$;
RESET ROLE;
SELECT 'PHASE23_FIXTURE_PASSED: metadata, ownership, private storage, audit and minor profiles';
