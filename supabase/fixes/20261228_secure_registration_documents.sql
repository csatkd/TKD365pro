-- Phase 23: private personal documents, scoped Storage and audited access grants.
-- Apply after 20261214_close_open_table_access.sql and the other approved fixes.
-- No live data inspection, destructive backfill or production execution.
BEGIN;

CREATE SCHEMA IF NOT EXISTS tkd23_private;
REVOKE ALL ON SCHEMA tkd23_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA tkd23_private TO authenticated;
CREATE TABLE IF NOT EXISTS tkd23_private.document_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id uuid,
  operation text NOT NULL CHECK (operation IN ('access_granted','access_denied','delete_requested','insert','update','delete')),
  bucket text,
  object_path text,
  source_table text,
  source_id text
);
ALTER TABLE tkd23_private.document_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tkd23_private.document_audit FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS phase23_access_grant_idx ON tkd23_private.document_audit
  (actor_id, bucket, object_path, occurred_at DESC) WHERE operation IN ('access_granted','delete_requested');

CREATE OR REPLACE FUNCTION tkd23_private.club_scope(p_club text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id = auth.uid() AND p.is_active IS TRUE AND (
      p.role = 'federation' OR p.is_super_admin IS TRUE
      OR (p.role = 'club' AND p.club_id::text = p_club AND p_club <> '')
      OR (p.role = 'ligue' AND EXISTS (
        SELECT 1 FROM public.clubs c WHERE c.id::text = p_club AND c.ligue_id::text = p.ligue_id::text
      ))
    )
  );
$$;

CREATE OR REPLACE FUNCTION tkd23_private.athlete_scope(p_id text, p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.athletes a JOIN public.user_profiles p ON p.id = auth.uid()
    WHERE a.id::text = p_id AND p.is_active IS TRUE AND (
      (a.user_id = p.id AND p.role = 'athlete')
      OR tkd23_private.club_scope(a.club_id::text)
      OR (NOT p_write AND p.role = 'coach' AND EXISTS (
        SELECT 1 FROM public.coach_athlete_roster r WHERE r.coach_id = p.id AND r.athlete_id = a.id AND r.is_active IS TRUE
      ))
    )
  );
$$;

CREATE OR REPLACE FUNCTION tkd23_private.user_scope(p_id text, p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.is_active IS TRUE
      AND ((p.id::text = p_id AND p.role IN ('athlete','club','coach','federation','ligue')) OR p.role = 'federation' OR p.is_super_admin IS TRUE)
  ) OR EXISTS (
    SELECT 1 FROM public.athletes a WHERE a.user_id::text = p_id AND tkd23_private.athlete_scope(a.id::text, p_write)
  );
$$;

-- Accept only known path layouts. Never use a display name or client role claim.
CREATE OR REPLACE FUNCTION tkd23_private.object_scope(p_bucket text, p_path text, p_write boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE s text[] := string_to_array(p_path,'/'); n int := cardinality(s);
BEGIN
  IF auth.uid() IS NULL OR p_path IS NULL OR length(p_path)>1000 OR
     p_path ~ '[[:cntrl:]\\?#%]' OR EXISTS (SELECT 1 FROM unnest(s) x WHERE x IN ('','.','..'))
  THEN RETURN false; END IF;
  IF p_bucket = 'athlete-certificates' THEN
    IF n = 4 AND s[1] = 'athlete' AND s[3] IN ('medical-certs','licences','payment-proofs','certificates') THEN
      RETURN tkd23_private.athlete_scope(s[2],p_write);
    ELSIF n = 3 AND s[1] IN ('medical-certs','licences','payment-proofs') THEN
      RETURN tkd23_private.user_scope(s[2],p_write);
    ELSIF n = 2 THEN RETURN tkd23_private.user_scope(s[1],p_write);
    END IF;
  ELSIF p_bucket = 'athlete-files' THEN
    IF n = 3 AND s[1] = 'athletes' AND s[3] ~ '^profile[._-]' THEN
      RETURN tkd23_private.athlete_scope(s[2],p_write);
    ELSIF n = 4 AND s[1] = 'athletes' AND s[3] = 'certs' THEN
      RETURN tkd23_private.athlete_scope(s[2],p_write);
    END IF;
  ELSIF p_bucket = 'athlete-documents' THEN
    IF n = 3 AND s[2] = 'certificates' THEN RETURN tkd23_private.athlete_scope(s[1],p_write); END IF;
  ELSIF p_bucket = 'club-registration-docs' THEN
    IF n = 3 AND s[1] = 'club' THEN RETURN tkd23_private.club_scope(s[2]); END IF;
    IF n = 3 AND s[1] = 'club-docs' THEN RETURN tkd23_private.user_scope(s[2],p_write) AND EXISTS (
      SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE
        AND (p.role IN ('club','federation') OR p.is_super_admin IS TRUE)
    ); END IF;
    IF n = 3 THEN RETURN EXISTS (
      SELECT 1 FROM public.club_competition_dossiers d
      WHERE d.id::text = s[1] AND (tkd23_private.club_scope(d.club_id::text) OR (
        d.club_id IS NULL AND d.submitted_by = auth.uid() AND public.is_club_dossier_accessible(d.id)
      ))
    ); END IF;
  END IF;
  RETURN false;
END;
$$;

-- Audited lookup; never returns the file or grants access without a matching
-- active profile and path. Only the authenticated API server can issue a 60-second signed URL.
CREATE OR REPLACE FUNCTION public.phase23_request_document_access(p_bucket text,p_path text,p_delete boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE allowed boolean;
BEGIN
  IF auth.uid() IS NULL OR p_delete IS NULL THEN RETURN false; END IF;
  IF p_bucket NOT IN ('athlete-certificates','athlete-files','athlete-documents','club-registration-docs') OR
     p_path IS NULL OR length(p_path)>1000 THEN RETURN false; END IF;
  allowed := tkd23_private.object_scope(p_bucket,p_path,p_delete)
    AND EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id=p_bucket AND o.name=p_path);
  -- Competition evidence is immutable in Storage. Dossier deletions must also
  -- be blocked when any matching row has been validated.
  IF p_delete THEN
    allowed := allowed AND p_bucket IN ('athlete-files','club-registration-docs')
      AND NOT EXISTS (SELECT 1 FROM public.club_registration_documents d WHERE d.file_path=p_path AND d.is_validated IS TRUE);
  END IF;
  INSERT INTO tkd23_private.document_audit(actor_id,operation,bucket,object_path)
  VALUES (auth.uid(),CASE WHEN NOT allowed THEN 'access_denied' WHEN p_delete THEN 'delete_requested' ELSE 'access_granted' END,
          p_bucket,CASE WHEN allowed THEN p_path ELSE NULL END);
  RETURN allowed;
END;
$$;
REVOKE ALL ON FUNCTION public.phase23_request_document_access(text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.phase23_request_document_access(text,text,boolean) TO authenticated;

-- The legacy portal enumerates its certificate folder. Return only that
-- athlete's names; every actual read still needs its own recorded grant.
CREATE OR REPLACE FUNCTION public.phase23_list_athlete_certificates(p_athlete_id text)
RETURNS TABLE(name text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT o.name, o.created_at FROM storage.objects o
  WHERE tkd23_private.athlete_scope(p_athlete_id,false)
    AND o.bucket_id='athlete-documents'
    AND split_part(o.name,'/',1)=p_athlete_id AND split_part(o.name,'/',2)='certificates'
    AND cardinality(string_to_array(o.name,'/'))=3 ORDER BY o.created_at DESC LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.phase23_list_athlete_certificates(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.phase23_list_athlete_certificates(text) TO authenticated;

-- All four sensitive buckets are private; existing paths remain untouched.
-- Keep a separate media-library bucket for consented public media.
UPDATE storage.buckets SET public=false, file_size_limit=LEAST(COALESCE(file_size_limit,10485760),10485760),
  allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp','application/pdf']
WHERE id IN ('athlete-certificates','athlete-files','athlete-documents');
UPDATE storage.buckets SET public=false WHERE id='club-registration-docs';

-- Restrictive policies intersect ALL existing permissive policies, including
-- unknown legacy names. The complementary permissive rules enable valid flows.
DO $$
DECLARE pol text; expr text; buckets text := 'bucket_id IN (''athlete-certificates'',''athlete-files'',''athlete-documents'',''club-registration-docs'')';
BEGIN
  FOREACH pol IN ARRAY ARRAY['phase23_read','phase23_read_limit','phase23_insert','phase23_insert_limit','phase23_update_limit','phase23_delete','phase23_delete_limit'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects',pol);
  END LOOP;
  EXECUTE format('CREATE POLICY phase23_read_limit ON storage.objects AS RESTRICTIVE FOR SELECT TO PUBLIC USING (NOT (%s))',buckets);
  expr := 'tkd23_private.object_scope(bucket_id,name,true)';
  EXECUTE format('CREATE POLICY phase23_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK ((%s) AND (%s))',buckets,expr);
  EXECUTE format('CREATE POLICY phase23_insert_limit ON storage.objects AS RESTRICTIVE FOR INSERT TO PUBLIC WITH CHECK (NOT (%s) OR (%s))',buckets,expr);
  EXECUTE format('CREATE POLICY phase23_update_limit ON storage.objects AS RESTRICTIVE FOR UPDATE TO PUBLIC USING (NOT (%s)) WITH CHECK (NOT (%s))',buckets,buckets);
  EXECUTE format('CREATE POLICY phase23_delete_limit ON storage.objects AS RESTRICTIVE FOR DELETE TO PUBLIC USING (NOT (%s))',buckets);
END $$;
-- Allow evaluation, not access to the private schema's underlying tables.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA tkd23_private FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION tkd23_private.object_scope(text,text,boolean) TO authenticated,anon;
GRANT USAGE ON SCHEMA tkd23_private TO anon;

-- Defense in depth on metadata: RLS cannot be bypassed by forgotten permissive rules.
CREATE OR REPLACE FUNCTION tkd23_private.registration_scope(p_user text,p_club text,p_verified boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE AND (
     p.id::text=p_user OR p.role='federation' OR p.is_super_admin IS TRUE OR
     (p_verified AND tkd23_private.club_scope(p_club))
  ));
$$;
CREATE OR REPLACE FUNCTION tkd23_private.club_document_scope(p_club text,p_uploader text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT tkd23_private.club_scope(p_club) OR EXISTS (
    SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE
      AND p.role='club' AND p.id::text=p_uploader AND p_club IS NULL
  );
$$;
REVOKE ALL ON FUNCTION tkd23_private.registration_scope(text,text,boolean),tkd23_private.club_document_scope(text,text),
  tkd23_private.athlete_scope(text,boolean),tkd23_private.club_scope(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION tkd23_private.registration_scope(text,text,boolean),tkd23_private.club_document_scope(text,text),
  tkd23_private.athlete_scope(text,boolean),tkd23_private.club_scope(text) TO authenticated,anon;

ALTER TABLE public.athlete_competition_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS phase23_metadata_scope ON public.athlete_competition_entries;
-- A coach may read an actively assigned athlete's dossier, but must never
-- inherit write privileges from a legacy permissive policy.
DROP POLICY IF EXISTS phase23_metadata_read ON public.athlete_competition_entries;
DROP POLICY IF EXISTS phase23_metadata_insert ON public.athlete_competition_entries;
DROP POLICY IF EXISTS phase23_metadata_update ON public.athlete_competition_entries;
DROP POLICY IF EXISTS phase23_metadata_delete ON public.athlete_competition_entries;
CREATE POLICY phase23_metadata_read ON public.athlete_competition_entries AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (tkd23_private.athlete_scope(athlete_id::text,false));
CREATE POLICY phase23_metadata_insert ON public.athlete_competition_entries AS RESTRICTIVE FOR INSERT TO PUBLIC
  WITH CHECK (tkd23_private.athlete_scope(athlete_id::text,true));
CREATE POLICY phase23_metadata_update ON public.athlete_competition_entries AS RESTRICTIVE FOR UPDATE TO PUBLIC
  USING (tkd23_private.athlete_scope(athlete_id::text,true))
  WITH CHECK (tkd23_private.athlete_scope(athlete_id::text,true));
CREATE POLICY phase23_metadata_delete ON public.athlete_competition_entries AS RESTRICTIVE FOR DELETE TO PUBLIC
  USING (tkd23_private.athlete_scope(athlete_id::text,true));
ALTER TABLE public.club_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS phase23_metadata_scope ON public.club_documents;
CREATE POLICY phase23_metadata_scope ON public.club_documents AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (tkd23_private.club_document_scope(club_id::text,uploaded_by::text))
  WITH CHECK (tkd23_private.club_document_scope(club_id::text,uploaded_by::text));
ALTER TABLE public.club_registration_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS phase23_metadata_scope ON public.club_registration_documents;
CREATE POLICY phase23_metadata_scope ON public.club_registration_documents AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (tkd23_private.object_scope('club-registration-docs',dossier_id::text||'/scope/check',false))
  WITH CHECK (tkd23_private.object_scope('club-registration-docs',dossier_id::text||'/scope/check',true));
-- Keep approved evidence even if an older permissive policy grants DELETE.
DROP POLICY IF EXISTS phase23_validated_delete ON public.club_registration_documents;
CREATE POLICY phase23_validated_delete ON public.club_registration_documents AS RESTRICTIVE FOR DELETE TO PUBLIC
  USING (is_validated IS NOT TRUE);
DO $$
DECLARE t text; action text; predicate text := 'tkd23_private.registration_scope(user_id::text,club_id::text,club_link_verified_at IS NOT NULL AND club_link_verified_by IS NOT NULL)';
BEGIN
  FOREACH t IN ARRAY ARRAY['public_registrations','event_registrations'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    FOREACH action IN ARRAY ARRAY['select','update','delete'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I','phase23_'||action,t);
      EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO PUBLIC USING (%s)%s',
        'phase23_'||action,t,action,predicate,CASE WHEN action='update' THEN ' WITH CHECK ('||predicate||')' ELSE '' END);
    END LOOP;
  END LOOP;
END $$;

-- New or changed references must be local, exist in Storage, and be attached
-- to the correct athlete or club, not just to any row visible to a coach.
CREATE OR REPLACE FUNCTION tkd23_private.guard_references()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE old_row jsonb := '{}'::jsonb; new_row jsonb := to_jsonb(NEW);
  field text; value text; path text; kind text; subject text;
  reviewer boolean := EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE
    AND (p.role IN ('federation','ligue') OR p.is_super_admin IS TRUE));
  attachment_changed boolean;
BEGIN
  -- Trusted backend maintenance is separate from end-user requests.
  IF auth.uid() IS NULL AND current_setting('request.jwt.claim.role',true)='service_role' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN old_row:=to_jsonb(OLD); END IF;
  IF TG_TABLE_NAME IN ('athlete_competition_entries','public_registrations','event_registrations') THEN
    IF TG_OP='UPDATE' AND (new_row->>'athlete_id' IS DISTINCT FROM old_row->>'athlete_id' OR
       new_row->>'user_id' IS DISTINCT FROM old_row->>'user_id') AND NOT reviewer THEN
      RAISE EXCEPTION 'Identité de dossier non modifiable' USING ERRCODE='42501';
    END IF;
    FOREACH field IN ARRAY ARRAY['medical_cert_url','licence_url','payment_proof_url'] LOOP
      value := new_row->>field;
      IF value IS NULL OR value IS NOT DISTINCT FROM old_row->>field THEN CONTINUE; END IF;
      kind := CASE field WHEN 'medical_cert_url' THEN 'medical-certs' WHEN 'licence_url' THEN 'licences' ELSE 'payment-proofs' END;
      IF left(value,length('tkd-doc:athlete-certificates/')) <> 'tkd-doc:athlete-certificates/' THEN
        RAISE EXCEPTION 'Nouvelle référence privée obligatoire' USING ERRCODE='42501';
      END IF;
      path := substring(value from length('tkd-doc:athlete-certificates/')+1);
      subject := new_row->>'athlete_id';
      IF TG_TABLE_NAME='athlete_competition_entries' THEN
        IF split_part(path,'/',1)<>'athlete' OR split_part(path,'/',2) IS DISTINCT FROM subject OR split_part(path,'/',3)<>kind THEN
          RAISE EXCEPTION 'Pièce liée à un autre athlète' USING ERRCODE='42501';
        END IF;
      ELSE
        IF split_part(path,'/',1)<>kind OR split_part(path,'/',2) IS DISTINCT FROM new_row->>'user_id' THEN
          RAISE EXCEPTION 'Pièce liée à un autre compte' USING ERRCODE='42501';
        END IF;
      END IF;
      IF NOT tkd23_private.object_scope('athlete-certificates',path,true) OR
         NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='athlete-certificates' AND o.name=path) THEN
        RAISE EXCEPTION 'Pièce indisponible ou hors périmètre' USING ERRCODE='42501';
      END IF;
    END LOOP;
    -- Validation is a review decision, never a consequence of choosing a date.
    FOREACH field IN ARRAY ARRAY['medical_cert_status','licence_status','payment_proof_status'] LOOP
      IF NOT new_row ? field THEN CONTINUE; END IF;
      kind := CASE field WHEN 'medical_cert_status' THEN 'medical_cert_url' WHEN 'licence_status' THEN 'licence_url' ELSE 'payment_proof_url' END;
      attachment_changed := (new_row->>kind IS DISTINCT FROM old_row->>kind) OR
        (field='medical_cert_status' AND new_row->>'medical_cert_expiry' IS DISTINCT FROM old_row->>'medical_cert_expiry');
      IF attachment_changed AND TG_TABLE_NAME <> 'event_registrations' THEN
        new_row := jsonb_set(new_row,ARRAY[field],to_jsonb(CASE WHEN new_row->>kind IS NULL THEN 'missing' ELSE 'pending' END));
      ELSIF NOT reviewer AND (attachment_changed OR new_row->>field IS DISTINCT FROM old_row->>field) AND
        new_row->>field IN ('valid','verified','approved') THEN
        -- Enrollment can inherit the identical validated, unexpired personal certificate.
        IF TG_TABLE_NAME<>'event_registrations' OR field<>'medical_cert_status' OR NOT EXISTS (
          SELECT 1 FROM public.public_registrations r WHERE r.user_id=auth.uid()
          AND r.medical_cert_url=new_row->>'medical_cert_url'
          AND r.medical_cert_expiry>=current_date
          AND r.medical_cert_expiry::text=new_row->>'medical_cert_expiry'
          AND r.medical_cert_status IN ('valid','verified','approved')
        ) THEN RAISE EXCEPTION 'Validation documentaire réservée aux agents habilités' USING ERRCODE='42501'; END IF;
      END IF;
      IF reviewer AND new_row->>field IS DISTINCT FROM old_row->>field AND new_row->>field IN ('valid','verified','approved') THEN
        value:=new_row->>kind;
        IF value IS NULL OR left(value,length('tkd-doc:athlete-certificates/')) <> 'tkd-doc:athlete-certificates/' OR
          NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='athlete-certificates' AND
            o.name=substring(value from length('tkd-doc:athlete-certificates/')+1)) THEN
          RAISE EXCEPTION 'Pièce privée vérifiable obligatoire' USING ERRCODE='42501';
        END IF;
        IF field='medical_cert_status' AND (
          (TG_TABLE_NAME='public_registrations' AND new_row->>'medical_cert_expiry' IS NULL) OR
          (new_row->>'medical_cert_expiry' IS NOT NULL AND (new_row->>'medical_cert_expiry')::date<current_date)
        ) THEN RAISE EXCEPTION 'Certificat expiré ou sans date de validité' USING ERRCODE='42501'; END IF;
      END IF;
    END LOOP;
    IF new_row ? 'medical_cert_valid' THEN
      IF new_row->>'medical_cert_status' NOT IN ('valid','verified','approved') OR new_row->>'medical_cert_status' IS NULL THEN
        new_row := jsonb_set(new_row,'{medical_cert_valid}','false'::jsonb);
      ELSIF new_row->>'medical_cert_expiry' IS NOT NULL AND (new_row->>'medical_cert_expiry')::date < current_date THEN
        new_row := jsonb_set(new_row,'{medical_cert_valid}','false'::jsonb);
      ELSIF reviewer AND new_row->>'medical_cert_status' IS DISTINCT FROM old_row->>'medical_cert_status' THEN
        new_row := jsonb_set(new_row,'{medical_cert_valid}','true'::jsonb);
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME='club_registration_documents' THEN
    IF NOT reviewer THEN
      IF (TG_OP='INSERT' AND coalesce((new_row->>'is_validated')::boolean,false))
        OR (TG_OP='UPDATE' AND (
          new_row->>'is_validated' IS DISTINCT FROM old_row->>'is_validated'
          OR new_row->>'dossier_id' IS DISTINCT FROM old_row->>'dossier_id'
          OR (coalesce((old_row->>'is_validated')::boolean,false) AND
            (new_row - 'is_latest' - 'updated_at') IS DISTINCT FROM (old_row - 'is_latest' - 'updated_at'))
        )) THEN
        RAISE EXCEPTION 'Validation documentaire réservée aux agents habilités' USING ERRCODE='42501';
      END IF;
    END IF;
    value:=new_row->>'file_path';
    IF value IS NOT NULL AND value IS DISTINCT FROM old_row->>'file_path' THEN
      IF split_part(value,'/',1) IS DISTINCT FROM new_row->>'dossier_id' OR
        NOT tkd23_private.object_scope('club-registration-docs',value,true) OR
        NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='club-registration-docs' AND o.name=value) THEN
        RAISE EXCEPTION 'Pièce étrangère au dossier' USING ERRCODE='42501';
      END IF;
    END IF;
    IF new_row->>'parent_doc_id' IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.club_registration_documents d WHERE d.id::text=new_row->>'parent_doc_id'
        AND d.dossier_id::text=new_row->>'dossier_id'
    ) THEN RAISE EXCEPTION 'Version étrangère au dossier' USING ERRCODE='42501'; END IF;
  ELSIF TG_TABLE_NAME='club_documents' THEN
    IF TG_OP='UPDATE' AND (new_row->>'club_id' IS DISTINCT FROM old_row->>'club_id' OR new_row->>'uploaded_by' IS DISTINCT FROM old_row->>'uploaded_by') THEN
      RAISE EXCEPTION 'Périmètre documentaire immuable' USING ERRCODE='42501';
    END IF;
    value:=new_row->>'file_url';
    IF value IS NOT NULL AND value IS DISTINCT FROM old_row->>'file_url' THEN
      IF new_row->>'club_id' IS NULL OR NOT (value LIKE 'tkd-doc:club-registration-docs/club/'||(new_row->>'club_id')||'/%') THEN
        RAISE EXCEPTION 'Pièce étrangère au club' USING ERRCODE='42501';
      END IF;
      path:=substring(value from length('tkd-doc:club-registration-docs/')+1);
      IF NOT tkd23_private.object_scope('club-registration-docs',path,true) OR
        NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='club-registration-docs' AND o.name=path) THEN
        RAISE EXCEPTION 'Pièce indisponible ou hors club' USING ERRCODE='42501';
      END IF;
    END IF;
  END IF;
  NEW := jsonb_populate_record(NEW,new_row);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION tkd23_private.guard_references() FROM PUBLIC,anon,authenticated;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['athlete_competition_entries','public_registrations','event_registrations','club_documents','club_registration_documents'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS phase23_guard_references ON public.%I',t);
    EXECUTE format('CREATE TRIGGER phase23_guard_references BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION tkd23_private.guard_references()',t);
  END LOOP;
END $$;

-- Public athlete profiles: unknown ages and minors stay in the private
-- directory. Existing public sports results are not changed by this fix.
CREATE OR REPLACE VIEW public.public_athlete_profiles WITH (security_barrier=true) AS
SELECT id,name,club,ligue,belt,age,gender,weight,category,coach,national_ranking,bio,profile_photo_url,join_date
FROM public.athletes WHERE is_public IS TRUE AND status='actif' AND
  date_of_birth IS NOT NULL AND date_of_birth <= current_date - interval '18 years';
REVOKE ALL ON public.public_athlete_profiles FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.public_athlete_profiles TO anon,authenticated,service_role;

-- Actual metadata changes (no content, name, diagnosis or URL in audit).
CREATE OR REPLACE FUNCTION tkd23_private.record_metadata_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE row_id text;
BEGIN
  IF TG_OP='UPDATE' AND to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NEW; END IF;
  row_id := CASE WHEN TG_OP='DELETE' THEN OLD.id::text ELSE NEW.id::text END;
  INSERT INTO tkd23_private.document_audit(actor_id,operation,source_table,source_id)
  VALUES (auth.uid(),lower(TG_OP),TG_TABLE_NAME,row_id);
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['athlete_competition_entries','public_registrations','event_registrations','club_documents','club_registration_documents'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS phase23_metadata_audit ON public.%I',t);
    EXECUTE format('CREATE TRIGGER phase23_metadata_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION tkd23_private.record_metadata_change()',t);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION tkd23_private.record_metadata_change() FROM PUBLIC,anon,authenticated;

-- Audit access is deliberately restricted to the super administrator.
CREATE OR REPLACE FUNCTION public.phase23_document_audit(p_limit integer DEFAULT 100)
RETURNS SETOF tkd23_private.document_audit LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.* FROM tkd23_private.document_audit a
  WHERE EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE AND p.is_super_admin IS TRUE)
  ORDER BY a.occurred_at DESC,a.id DESC LIMIT greatest(1,least(coalesce(p_limit,100),500));
$$;
REVOKE ALL ON FUNCTION public.phase23_document_audit(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.phase23_document_audit(integer) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
