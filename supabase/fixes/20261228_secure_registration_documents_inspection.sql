-- Phase 25. Apply AFTER 20261228_secure_registration_documents.sql, with its
-- corresponding API/web release. No backfill, no delete, no privilege on files.
BEGIN;

CREATE TABLE IF NOT EXISTS tkd23_private.document_inspections (
  bucket text NOT NULL CHECK (bucket IN ('athlete-certificates','athlete-files','athlete-documents','club-registration-docs')),
  object_path text NOT NULL,
  object_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('clean','quarantined','unavailable')),
  reason text NOT NULL CHECK (reason IN ('clean','format','size','malware','scanner','storage')),
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  byte_size bigint CHECK (byte_size BETWEEN 1 AND 52428800),
  detected_mime text,
  first_checked timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_checked timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(bucket,object_path,object_id),
  CHECK ((status='clean' AND reason='clean' AND sha256 IS NOT NULL AND byte_size IS NOT NULL AND detected_mime IS NOT NULL)
         OR (status='quarantined' AND reason IN ('format','size','malware'))
         OR (status='unavailable' AND reason IN ('scanner','storage')))
);
ALTER TABLE tkd23_private.document_inspections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tkd23_private.document_inspections FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX IF NOT EXISTS phase25_inspection_digest ON tkd23_private.document_inspections(sha256) WHERE status='clean';

-- Record reservations by exact object identity. A failed removal remains
-- reserved for controlled retry rather than silently allowing approval.
CREATE TABLE IF NOT EXISTS tkd23_private.document_removals (
  bucket text NOT NULL, object_path text NOT NULL, object_id uuid NOT NULL,
  reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(bucket,object_path,object_id)
);
ALTER TABLE tkd23_private.document_removals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tkd23_private.document_removals FROM PUBLIC,anon,authenticated,service_role;

-- These service-only RPCs are called by the API AFTER the authenticated,
-- audited Phase 23 grant. No direct browser caller can fabricate a scan result.
CREATE OR REPLACE FUNCTION public.phase25_document_state(p_bucket text,p_path text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object('object_id',o.id,'quarantined',COALESCE(i.status='quarantined',false),
    'deletion_pending',EXISTS(SELECT 1 FROM tkd23_private.document_removals r WHERE (r.bucket,r.object_path,r.object_id)=(o.bucket_id,o.name,o.id)))
  FROM storage.objects o
  LEFT JOIN tkd23_private.document_inspections i ON (i.bucket,i.object_path,i.object_id)=(o.bucket_id,o.name,o.id)
  WHERE o.bucket_id=p_bucket AND o.name=p_path
    AND p_bucket IN ('athlete-certificates','athlete-files','athlete-documents','club-registration-docs');
$$;
REVOKE ALL ON FUNCTION public.phase25_document_state(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phase25_document_state(text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.phase25_record_inspection(
  p_bucket text,p_path text,p_object_id uuid,p_status text,p_reason text,
  p_sha256 text,p_size bigint,p_mime text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE written integer;
BEGIN
  IF p_bucket NOT IN ('athlete-certificates','athlete-files','athlete-documents','club-registration-docs')
    OR p_status IS NULL OR p_reason IS NULL THEN RETURN false; END IF;
  -- A delete/re-upload generates a separate object identity. Never mark a new
  -- object clean using a verdict obtained for an old one.
  PERFORM 1 FROM storage.objects o WHERE (o.bucket_id,o.name,o.id)=(p_bucket,p_path,p_object_id) FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM tkd23_private.document_removals r WHERE (r.bucket,r.object_path,r.object_id)=(p_bucket,p_path,p_object_id)) THEN RETURN false; END IF;
  INSERT INTO tkd23_private.document_inspections(bucket,object_path,object_id,status,reason,sha256,byte_size,detected_mime)
    VALUES(p_bucket,p_path,p_object_id,p_status,p_reason,p_sha256,p_size,p_mime)
  ON CONFLICT(bucket,object_path,object_id) DO UPDATE
    SET status=excluded.status,reason=excluded.reason,sha256=excluded.sha256,
        byte_size=excluded.byte_size,detected_mime=excluded.detected_mime,last_checked=clock_timestamp()
    WHERE tkd23_private.document_inspections.status<>'quarantined';
  GET DIAGNOSTICS written=ROW_COUNT;
  RETURN written=1;
END;
$$;
REVOKE ALL ON FUNCTION public.phase25_record_inspection(text,text,uuid,text,text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phase25_record_inspection(text,text,uuid,text,text,text,bigint,text) TO service_role;

-- Inspection is a technical prerequisite, NOT a medical/federal approval.
-- Look up the verdict for the current immutable Storage object identity.
-- A reservation and an approval serialize on the Storage object row.
CREATE OR REPLACE FUNCTION public.phase25_reserve_deletion(p_bucket text,p_path text,p_object_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_bucket NOT IN ('athlete-files','club-registration-docs') THEN RETURN false; END IF;
  PERFORM 1 FROM storage.objects o WHERE (o.bucket_id,o.name,o.id)=(p_bucket,p_path,p_object_id) FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM tkd23_private.document_inspections i WHERE (i.bucket,i.object_path,i.object_id)=(p_bucket,p_path,p_object_id) AND i.status='quarantined')
    OR (p_bucket='club-registration-docs' AND EXISTS(SELECT 1 FROM public.club_registration_documents d WHERE d.file_path=p_path AND d.is_validated IS TRUE))
    THEN RETURN false; END IF;
  INSERT INTO tkd23_private.document_removals(bucket,object_path,object_id)
    VALUES(p_bucket,p_path,p_object_id) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END; $$;
REVOKE ALL ON FUNCTION public.phase25_reserve_deletion(text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phase25_reserve_deletion(text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION tkd23_private.phase25_clean_reference(p_reference text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE chosen storage.objects%ROWTYPE;
BEGIN
  IF p_reference IS NULL OR p_reference NOT LIKE 'tkd-doc:%/%' THEN RETURN false; END IF;
  SELECT o.* INTO chosen FROM storage.objects o
    WHERE o.bucket_id=split_part(substring(p_reference from 9),'/',1)
    AND o.name=substring(p_reference from '^tkd-doc:[^/]+/(.*)$')
    AND o.bucket_id IN ('athlete-certificates','athlete-files','athlete-documents','club-registration-docs') FOR KEY SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  RETURN EXISTS(SELECT 1 FROM tkd23_private.document_inspections i
    WHERE (i.bucket,i.object_path,i.object_id)=(chosen.bucket_id,chosen.name,chosen.id) AND i.status='clean')
    AND NOT EXISTS(SELECT 1 FROM tkd23_private.document_removals r WHERE (r.bucket,r.object_path,r.object_id)=(chosen.bucket_id,chosen.name,chosen.id));
END;
$$;
REVOKE ALL ON FUNCTION tkd23_private.phase25_clean_reference(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION tkd23_private.phase25_guard_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_row jsonb:='{}'::jsonb; new_row jsonb:=to_jsonb(NEW); field text; ref_field text;
BEGIN
  IF TG_OP='UPDATE' THEN old_row:=to_jsonb(OLD); END IF;
  IF TG_TABLE_NAME='club_registration_documents' THEN
    IF new_row->>'file_path' IS NOT NULL AND new_row->>'file_path' IS DISTINCT FROM old_row->>'file_path'
      AND NOT tkd23_private.phase25_clean_reference('tkd-doc:club-registration-docs/'||(new_row->>'file_path'))
    THEN RAISE EXCEPTION 'Contrôle technique requis avant rattachement' USING ERRCODE='42501'; END IF;
    IF coalesce((new_row->>'is_validated')::boolean,false) AND
      (new_row->>'is_validated' IS DISTINCT FROM old_row->>'is_validated' OR new_row->>'file_path' IS DISTINCT FROM old_row->>'file_path')
      AND NOT tkd23_private.phase25_clean_reference('tkd-doc:club-registration-docs/'||(new_row->>'file_path'))
    THEN RAISE EXCEPTION 'Contrôle technique de la pièce requis avant validation' USING ERRCODE='42501'; END IF;
  ELSIF TG_TABLE_NAME='club_documents' THEN
    IF new_row->>'file_url' IS NOT NULL AND new_row->>'file_url' IS DISTINCT FROM old_row->>'file_url'
      AND NOT tkd23_private.phase25_clean_reference(new_row->>'file_url')
    THEN RAISE EXCEPTION 'Contrôle technique requis avant rattachement' USING ERRCODE='42501'; END IF;
  ELSE
    FOREACH field IN ARRAY ARRAY['medical_cert_status','licence_status','payment_proof_status'] LOOP
      ref_field:=CASE field WHEN 'medical_cert_status' THEN 'medical_cert_url' WHEN 'licence_status' THEN 'licence_url' ELSE 'payment_proof_url' END;
      IF new_row->>ref_field IS NOT NULL AND new_row->>ref_field IS DISTINCT FROM old_row->>ref_field
        AND NOT tkd23_private.phase25_clean_reference(new_row->>ref_field)
      THEN RAISE EXCEPTION 'Contrôle technique requis avant rattachement' USING ERRCODE='42501'; END IF;
      IF new_row->>field IN ('valid','verified','approved') AND (
        new_row->>field IS DISTINCT FROM old_row->>field OR new_row->>ref_field IS DISTINCT FROM old_row->>ref_field
      ) AND NOT tkd23_private.phase25_clean_reference(new_row->>ref_field) THEN
        RAISE EXCEPTION 'Contrôle technique de la pièce requis avant validation' USING ERRCODE='42501';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION tkd23_private.phase25_guard_approval() FROM PUBLIC,anon,authenticated,service_role;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['athlete_competition_entries','public_registrations','event_registrations','club_registration_documents','club_documents'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS phase25_guard_approval ON public.%I',t);
    -- Alphabetical BEFORE-trigger order: Phase 23 scope/status guard first.
    EXECUTE format('CREATE TRIGGER phase25_guard_approval BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION tkd23_private.phase25_guard_approval()',t);
  END LOOP;
END $$;

-- Quarantine is logical: existing object remains private, no ordinary deletion
-- of suspect evidence via the browser route, no automatic purge. Add a defense
-- on dossier metadata deletion in addition to the existing validated guard.
CREATE OR REPLACE FUNCTION tkd23_private.phase25_dossier_deletable(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_path IS NULL OR (tkd23_private.object_scope('club-registration-docs',p_path,true) AND NOT EXISTS (
   SELECT 1 FROM storage.objects o JOIN tkd23_private.document_inspections i
     ON (i.bucket,i.object_path,i.object_id)=(o.bucket_id,o.name,o.id)
   WHERE o.bucket_id='club-registration-docs' AND o.name=p_path AND i.status='quarantined'
 ));
$$;
REVOKE ALL ON FUNCTION tkd23_private.phase25_dossier_deletable(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION tkd23_private.phase25_dossier_deletable(text) TO authenticated,anon;
DROP POLICY IF EXISTS phase25_quarantine_delete ON public.club_registration_documents;
CREATE POLICY phase25_quarantine_delete ON public.club_registration_documents AS RESTRICTIVE FOR DELETE TO PUBLIC
  USING (tkd23_private.phase25_dossier_deletable(file_path));

-- Explicit Super Admin, aggregate counts only. No paths, hashes, names,
-- health content, cross-club duplicate match or personal records are returned.
CREATE OR REPLACE FUNCTION public.phase25_document_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE AND p.is_super_admin IS TRUE)
    THEN RETURN NULL; END IF;
  WITH current_objects AS (
    SELECT o.bucket_id,o.name,i.status,i.sha256,i.last_checked,
      EXISTS(SELECT 1 FROM tkd23_private.document_removals r WHERE (r.bucket,r.object_path,r.object_id)=(o.bucket_id,o.name,o.id)) AS deletion_pending
      FROM storage.objects o
    LEFT JOIN tkd23_private.document_inspections i ON (i.bucket,i.object_path,i.object_id)=(o.bucket_id,o.name,o.id)
    WHERE o.bucket_id IN ('athlete-certificates','athlete-files','athlete-documents','club-registration-docs')
  ), refs AS (
    SELECT medical_cert_url AS ref FROM public.athlete_competition_entries
    UNION ALL SELECT licence_url FROM public.athlete_competition_entries
    UNION ALL SELECT payment_proof_url FROM public.athlete_competition_entries
    UNION ALL SELECT medical_cert_url FROM public.public_registrations
    UNION ALL SELECT medical_cert_url FROM public.event_registrations
    UNION ALL SELECT file_url FROM public.club_documents
    UNION ALL SELECT 'tkd-doc:club-registration-docs/'||file_path FROM public.club_registration_documents
  ), reference_counts AS (
    SELECT count(*) FILTER(WHERE ref NOT LIKE 'tkd-doc:%') AS legacy,
    count(*) FILTER(WHERE ref LIKE 'tkd-doc:%' AND NOT EXISTS(
      SELECT 1 FROM current_objects o WHERE ref='tkd-doc:'||o.bucket_id||'/'||o.name
    )) AS missing FROM refs WHERE ref IS NOT NULL AND ref<>''
  ), duplicate_counts AS (
    SELECT count(*) AS groups FROM (SELECT sha256 FROM current_objects WHERE status='clean' AND sha256 IS NOT NULL GROUP BY sha256 HAVING count(*)>1) d
  )
  SELECT jsonb_build_object(
    'clean',count(*) FILTER(WHERE status='clean'),'quarantined',count(*) FILTER(WHERE status='quarantined'),
    'unavailable',count(*) FILTER(WHERE status='unavailable'),'uninspected',count(*) FILTER(WHERE status IS NULL),
    'deletion_pending',count(*) FILTER(WHERE deletion_pending),
    'retention_review',count(*) FILTER(WHERE status='quarantined' AND last_checked<now()-interval '30 days'),
    'duplicate_groups',(SELECT groups FROM duplicate_counts),'legacy_references',(SELECT legacy FROM reference_counts),
    'missing_references',(SELECT missing FROM reference_counts),
    'medical_expired',(SELECT count(*) FROM public.public_registrations WHERE medical_cert_expiry<current_date),
    'medical_due',(SELECT count(*) FROM public.public_registrations WHERE medical_cert_expiry BETWEEN current_date AND current_date+30),
    'license_expired',(SELECT count(*) FROM public.athletes WHERE status='actif' AND license_expiry_date<current_date),
    'license_due',(SELECT count(*) FROM public.athletes WHERE status='actif' AND license_expiry_date BETWEEN current_date AND current_date+30)
  ) INTO result FROM current_objects;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.phase25_document_overview() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.phase25_document_overview() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
