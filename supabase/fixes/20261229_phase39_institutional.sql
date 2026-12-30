-- Candidate only. No production execution. Immutable structured records, not a legal e-signature.
BEGIN;
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'system';
CREATE TABLE public.phase39_records(
 id uuid PRIMARY KEY, competition_id uuid NOT NULL REFERENCES public.competitions(id),
 award_id uuid NOT NULL REFERENCES public.phase389_documents(id),
 kind text NOT NULL CHECK(kind IN ('diplome_medaille','attestation_participation','pv_resultats')),
 subject_id uuid NOT NULL, recipient uuid REFERENCES auth.users(id),
 version integer NOT NULL CHECK(version>0), payload jsonb NOT NULL,
 nonce uuid NOT NULL, fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
 token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 proposed_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(competition_id,kind,subject_id,version),
 CHECK((kind='pv_resultats')=(recipient IS NULL))
);
CREATE TABLE public.phase39_events(
 id uuid PRIMARY KEY, record_id uuid NOT NULL REFERENCES public.phase39_records(id),
 action text NOT NULL CHECK(action IN ('issued','revoked')), actor uuid NOT NULL REFERENCES auth.users(id),
 reason text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(record_id,action), CHECK((action='issued' AND reason IS NULL) OR (action='revoked' AND length(btrim(reason)) BETWEEN 1 AND 2000))
);
CREATE TABLE public.phase39_access (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_id uuid NOT NULL REFERENCES public.phase39_records(id),
 actor uuid NOT NULL REFERENCES auth.users(id), accessed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase39_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase39_access FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.phase39_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase39_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase39_records,public.phase39_events FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase39_no_rewrite() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'Immutable institutional ledger' USING ERRCODE='42501'; END $$;
CREATE TRIGGER phase39_record_immutable BEFORE UPDATE OR DELETE ON public.phase39_records FOR EACH ROW EXECUTE FUNCTION public.phase39_no_rewrite();
CREATE TRIGGER phase39_access_immutable BEFORE UPDATE OR DELETE ON public.phase39_access FOR EACH ROW EXECUTE FUNCTION public.phase39_no_rewrite();
CREATE TRIGGER phase39_event_immutable BEFORE UPDATE OR DELETE ON public.phase39_events FOR EACH ROW EXECUTE FUNCTION public.phase39_no_rewrite();
CREATE FUNCTION public.phase39_hash(r public.phase39_records) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object('id',r.id,'competition',r.competition_id,'award',r.award_id,'kind',r.kind,'subject',r.subject_id,'recipient',r.recipient,'version',r.version,'payload',r.payload,'nonce',r.nonce,'proposer',r.proposed_by,'token',r.token)::text,'UTF8')),'hex')
$$;
CREATE FUNCTION public.phase39_status(r public.phase39_records) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF r.id IS NULL OR r.fingerprint IS DISTINCT FROM public.phase39_hash(r) THEN RETURN 'unavailable'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase39_events WHERE record_id=r.id AND action='issued') THEN RETURN 'pending'; END IF;
 IF NOT public.phase384_public_competition(r.competition_id) THEN RETURN 'unavailable'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase39_events WHERE record_id=r.id AND action='revoked') THEN RETURN 'revoked'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase39_records n JOIN public.phase39_events e ON e.record_id=n.id AND e.action='issued' WHERE n.competition_id=r.competition_id AND n.kind=r.kind AND n.subject_id=r.subject_id AND n.version>r.version)
 OR public.phase389_award_internal(r.competition_id,'read',r.award_id)->>'status' IS DISTINCT FROM 'current' THEN RETURN 'superseded'; END IF;
 RETURN 'current';
END $$;
CREATE FUNCTION public.phase39_check(p_token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase39_records;s text;
BEGIN
 SELECT * INTO r FROM public.phase39_records WHERE token=p_token;
 IF r.id IS NULL THEN RETURN jsonb_build_object('status','not_found'); END IF;
 s:=public.phase39_status(r);
 IF s='pending' THEN RETURN jsonb_build_object('status','not_found'); END IF;
 IF s='unavailable' THEN RETURN jsonb_build_object('status',s); END IF;
 RETURN jsonb_build_object('status',s,'kind',r.kind,'version',r.version,'fingerprint',r.fingerprint);
END $$;
CREATE FUNCTION public.phase39_registry(p_operation text,p_competition uuid,p_request uuid DEFAULT NULL,p_kind text DEFAULT NULL,p_award uuid DEFAULT NULL,p_result uuid DEFAULT NULL,p_record uuid DEFAULT NULL,p_fingerprint text DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase39_records; a public.phase389_documents; v jsonb; e public.phase39_events; me uuid:=auth.uid(); staff boolean; receiver uuid; subject uuid; s text;
BEGIN
 IF me IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=me AND is_active IS TRUE) THEN RAISE EXCEPTION 'Active account required' USING ERRCODE='42501'; END IF;
 staff:=p_competition IS NOT NULL AND public.phase383_federal() AND public.phase374_official_manager(p_competition);
 IF p_operation='list' THEN
  RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'competition_id',q.competition_id,'kind',q.kind,'version',q.version,'status',public.phase39_status(q),'fingerprint',q.fingerprint) ORDER BY q.created_at DESC) FROM public.phase39_records q WHERE q.id IN (SELECT n.id FROM public.phase39_records n WHERE (p_competition IS NULL OR n.competition_id=p_competition) AND (staff OR (n.recipient=me AND EXISTS(SELECT 1 FROM public.phase39_events WHERE record_id=n.id AND action='issued'))) ORDER BY n.created_at DESC LIMIT 100)),'[]'::jsonb));
 END IF;
 IF p_operation='read' THEN
  SELECT * INTO r FROM public.phase39_records WHERE id=p_record AND competition_id=p_competition;
  IF r.id IS NULL OR (NOT staff AND (r.recipient IS DISTINCT FROM me OR NOT EXISTS(SELECT 1 FROM public.phase39_events WHERE record_id=r.id AND action='issued'))) THEN RAISE EXCEPTION 'Record unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO public.phase39_access(record_id,actor) VALUES(r.id,me);
 ELSE
  IF NOT staff THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
  IF p_operation IS NULL OR p_operation NOT IN ('propose','approve','revoke') OR p_request IS NULL THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(365,61);
  PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
  IF p_operation='propose' THEN
   IF p_kind IS NULL OR p_kind NOT IN ('diplome_medaille','attestation_participation','pv_resultats') OR (p_kind='pv_resultats') IS DISTINCT FROM (p_result IS NULL) THEN RAISE EXCEPTION 'Invalid kind or subject' USING ERRCODE='22023'; END IF;
   subject:=coalesce(p_result,p_competition);
   SELECT * INTO r FROM public.phase39_records WHERE id=p_request;
   IF r.id IS NOT NULL THEN
    IF r.competition_id IS DISTINCT FROM p_competition OR r.kind IS DISTINCT FROM p_kind OR r.award_id IS DISTINCT FROM p_award OR r.subject_id IS DISTINCT FROM subject OR r.proposed_by IS DISTINCT FROM me THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
   ELSE
    SELECT * INTO a FROM public.phase389_documents WHERE id=p_award AND competition_id=p_competition;
    IF a.id IS NULL OR NOT public.phase384_public_competition(p_competition) OR public.phase389_award_internal(p_competition,'read',p_award)->>'status' IS DISTINCT FROM 'current' THEN RAISE EXCEPTION 'Current certified source required' USING ERRCODE='40001'; END IF;
    IF p_result IS NULL THEN
     v:=jsonb_build_object('individual_count',jsonb_array_length(a.payload->'individual'),'collective_count',jsonb_array_length(a.payload->'collective'));
    ELSE
     SELECT x INTO v FROM jsonb_array_elements(a.payload->'individual') x WHERE x->>'result_id'=p_result::text;
     SELECT athlete_id INTO receiver FROM public.phase388_effective_history WHERE competition_id=p_competition AND source_result_id=p_result;
     IF v IS NULL OR receiver IS NULL OR (p_kind='diplome_medaille' AND coalesce((v->>'rank')::integer,0) NOT BETWEEN 1 AND 3) THEN RAISE EXCEPTION 'Ineligible result' USING ERRCODE='22023'; END IF;
     v:=v-ARRAY['result_id','points'];
    END IF;
    IF EXISTS(SELECT 1 FROM public.phase39_records n WHERE n.competition_id=p_competition AND n.kind=p_kind AND n.subject_id=subject AND n.award_id=p_award AND NOT EXISTS(SELECT 1 FROM public.phase39_events WHERE record_id=n.id AND action='revoked')) THEN RAISE EXCEPTION 'Existing version for source' USING ERRCODE='40001'; END IF;
    r.id:=p_request;r.competition_id:=p_competition;r.award_id:=p_award;r.kind:=p_kind;r.subject_id:=subject;r.recipient:=receiver;r.proposed_by:=me;r.nonce:=gen_random_uuid();r.token:=gen_random_uuid();
    SELECT coalesce(max(version),0)+1 INTO r.version FROM public.phase39_records WHERE competition_id=p_competition AND kind=p_kind AND subject_id=subject;
    r.payload:=jsonb_build_object('competition',a.payload->'competition','date',a.payload->'date','award_version',a.version,'award_digest',a.digest,'details',v);
    r.fingerprint:=public.phase39_hash(r);
    INSERT INTO public.phase39_records(id,competition_id,award_id,kind,subject_id,recipient,version,payload,nonce,fingerprint,token,proposed_by) VALUES(r.id,r.competition_id,r.award_id,r.kind,r.subject_id,r.recipient,r.version,r.payload,r.nonce,r.fingerprint,r.token,r.proposed_by) RETURNING * INTO r;
   END IF;
  ELSE
   SELECT * INTO r FROM public.phase39_records WHERE id=p_record AND competition_id=p_competition;
   IF r.id IS NULL OR r.fingerprint IS DISTINCT FROM p_fingerprint OR r.fingerprint IS DISTINCT FROM public.phase39_hash(r) THEN RAISE EXCEPTION 'Record conflict' USING ERRCODE='40001'; END IF;
   SELECT * INTO e FROM public.phase39_events WHERE id=p_request;
   IF e.id IS NOT NULL THEN
    IF e.record_id IS DISTINCT FROM r.id OR e.actor IS DISTINCT FROM me OR e.action IS DISTINCT FROM (CASE WHEN p_operation='approve' THEN 'issued' ELSE 'revoked' END) OR e.reason IS DISTINCT FROM p_reason THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
   ELSIF p_operation='approve' THEN
    IF p_reason IS NOT NULL OR r.proposed_by=me OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=r.proposed_by AND u.is_active IS TRUE AND (u.is_super_admin IS TRUE OR (u.role::text='federation' AND u.is_independent_organizer IS NOT TRUE))) THEN RAISE EXCEPTION 'Independent approval required' USING ERRCODE='42501'; END IF;
    IF NOT public.phase384_public_competition(p_competition) OR public.phase389_award_internal(p_competition,'read',r.award_id)->>'status' IS DISTINCT FROM 'current' OR public.phase39_status(r)<>'pending' THEN RAISE EXCEPTION 'Stale approval' USING ERRCODE='40001'; END IF;
    INSERT INTO public.phase39_events(id,record_id,action,actor) VALUES(p_request,r.id,'issued',me);
    IF r.recipient IS NOT NULL THEN INSERT INTO public.notifications(user_id,type,title,message) VALUES(r.recipient,'system'::public.notification_type,'Document disponible','Consultez votre registre institutionnel.'); END IF;
   ELSE
    IF coalesce(length(btrim(p_reason)),0) NOT BETWEEN 1 AND 2000 OR NOT EXISTS(SELECT 1 FROM public.phase39_events WHERE record_id=r.id AND action='issued') THEN RAISE EXCEPTION 'Issued record and reason required' USING ERRCODE='22023'; END IF;
    INSERT INTO public.phase39_events(id,record_id,action,actor,reason) VALUES(p_request,r.id,'revoked',me,p_reason);
   END IF;
  END IF;
 END IF;
 s:=public.phase39_status(r);
 RETURN jsonb_build_object('id',r.id,'competition_id',r.competition_id,'kind',r.kind,'version',r.version,'status',s,'fingerprint',r.fingerprint,'payload',r.payload,'token',CASE WHEN s IN ('current','revoked','superseded') THEN r.token ELSE NULL END);
END $$;
REVOKE ALL ON FUNCTION public.phase39_no_rewrite(),public.phase39_hash(public.phase39_records),public.phase39_status(public.phase39_records),public.phase39_check(uuid),public.phase39_registry(text,uuid,uuid,text,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase39_check(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phase39_registry(text,uuid,uuid,text,uuid,uuid,uuid,text,text) TO authenticated;
-- Reconcile historical 20260607140000 version history (structure only).
CREATE TABLE IF NOT EXISTS public.document_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), document_id uuid NOT NULL REFERENCES public.federation_documents(id) ON DELETE CASCADE,
 version_number integer NOT NULL, file_path text, file_name text, file_size bigint, file_type text,
 change_summary text, uploaded_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.federation_documents ADD COLUMN IF NOT EXISTS version_number integer NOT NULL DEFAULT 1,
 ADD COLUMN IF NOT EXISTS is_latest boolean NOT NULL DEFAULT true,
 ADD COLUMN IF NOT EXISTS parent_doc_id uuid REFERENCES public.federation_documents(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS change_summary text;
CREATE INDEX IF NOT EXISTS phase39_version_parent ON public.federation_documents(parent_doc_id);
-- Existing repository: staff only, no ownership by arbitrary authenticated accounts.
CREATE FUNCTION public.phase39_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT public.phase383_federal() $$;
REVOKE ALL ON FUNCTION public.phase39_staff() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase39_staff() TO authenticated;
REVOKE ALL ON public.federation_documents FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON public.federation_documents TO authenticated;
GRANT UPDATE(doc_status) ON public.federation_documents TO authenticated;
CREATE POLICY phase39_repo_scope ON public.federation_documents AS RESTRICTIVE FOR ALL TO authenticated USING(public.phase39_staff()) WITH CHECK(public.phase39_staff());
CREATE POLICY phase39_repo_anon ON public.federation_documents AS RESTRICTIVE FOR ALL TO anon USING(false) WITH CHECK(false);
CREATE POLICY phase39_repo_read ON public.federation_documents FOR SELECT TO authenticated USING(public.phase39_staff());
CREATE POLICY phase39_repo_insert ON public.federation_documents FOR INSERT TO authenticated WITH CHECK(public.phase39_staff() AND uploaded_by=auth.uid() AND (file_path IS NULL OR (split_part(file_path,'/',1)=auth.uid()::text AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='federation-documents' AND o.name=file_path))));
CREATE POLICY phase39_repo_owner ON public.federation_documents AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(uploaded_by=auth.uid() AND (file_path IS NULL OR (split_part(file_path,'/',1)=auth.uid()::text AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='federation-documents' AND o.name=file_path))));
CREATE POLICY phase39_repo_edit ON public.federation_documents FOR UPDATE TO authenticated USING(uploaded_by=auth.uid()) WITH CHECK(uploaded_by=auth.uid());
CREATE POLICY phase39_repo_remove ON public.federation_documents FOR DELETE TO authenticated USING(uploaded_by=auth.uid() AND doc_status::text='actif' AND parent_doc_id IS NULL AND is_latest IS TRUE);
CREATE POLICY phase39_repo_edit_bound ON public.federation_documents AS RESTRICTIVE FOR UPDATE TO authenticated USING(uploaded_by=auth.uid()) WITH CHECK(uploaded_by=auth.uid());
CREATE POLICY phase39_repo_remove_bound ON public.federation_documents AS RESTRICTIVE FOR DELETE TO authenticated USING(uploaded_by=auth.uid() AND doc_status::text='actif' AND parent_doc_id IS NULL AND is_latest IS TRUE);
REVOKE ALL ON public.document_versions FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.document_versions TO authenticated;
CREATE POLICY phase39_history_cap ON public.document_versions AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase39_staff());
CREATE POLICY phase39_history_read ON public.document_versions FOR SELECT TO authenticated USING(public.phase39_staff());
CREATE FUNCTION public.phase39_legacy_version() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE previous public.federation_documents;
BEGIN
 IF NOT public.phase383_federal() OR NEW.uploaded_by IS DISTINCT FROM auth.uid() OR NEW.is_latest IS DISTINCT FROM true THEN RAISE EXCEPTION 'Invalid uploader' USING ERRCODE='42501'; END IF;
 IF NEW.parent_doc_id IS NULL THEN
  IF NEW.version_number<>1 THEN RAISE EXCEPTION 'Initial version required' USING ERRCODE='22023'; END IF;
 ELSE
  PERFORM pg_advisory_xact_lock(365,62);
  SELECT * INTO previous FROM public.federation_documents WHERE (id=NEW.parent_doc_id OR parent_doc_id=NEW.parent_doc_id) AND id<>NEW.id AND is_latest IS TRUE FOR UPDATE;
  IF previous.id IS NULL OR previous.uploaded_by IS DISTINCT FROM auth.uid() OR NEW.version_number IS DISTINCT FROM previous.version_number+1 OR NEW.category IS DISTINCT FROM previous.category OR NEW.related_id IS DISTINCT FROM previous.related_id OR NEW.related_entity IS DISTINCT FROM previous.related_entity THEN RAISE EXCEPTION 'Invalid document lineage' USING ERRCODE='40001'; END IF;
  UPDATE public.federation_documents SET is_latest=false WHERE id=previous.id;
 END IF;
 INSERT INTO public.document_versions(document_id,version_number,file_path,file_name,file_size,file_type,change_summary,uploaded_by) VALUES(NEW.id,NEW.version_number,NEW.file_path,NEW.file_name,NEW.file_size,NEW.file_type,NEW.change_summary,NEW.uploaded_by);
 RETURN NEW;
END $$;
-- AFTER INSERT guarantees the version-history FK and rolls both changes back on failure.
CREATE TRIGGER phase39_legacy_version AFTER INSERT ON public.federation_documents FOR EACH ROW EXECUTE FUNCTION public.phase39_legacy_version();
REVOKE ALL ON FUNCTION public.phase39_legacy_version() FROM PUBLIC,anon,authenticated,service_role;
-- Historic mail logs do not carry a reliable recipient UUID. No name-based entitlement.
REVOKE ALL ON public.competition_certificate_delivery_log FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.competition_certificate_delivery_log TO authenticated;
CREATE POLICY phase39_delivery_read ON public.competition_certificate_delivery_log FOR SELECT TO authenticated USING(public.phase39_staff());
CREATE POLICY phase39_delivery_cap ON public.competition_certificate_delivery_log AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase39_staff());
-- Storage policies restrict even overlapping legacy permissive policies. No public bucket.
CREATE POLICY phase39_storage_scope ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING(bucket_id<>'federation-documents' OR public.phase39_staff()) WITH CHECK(bucket_id<>'federation-documents' OR public.phase39_staff());
CREATE POLICY phase39_storage_anon ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(bucket_id<>'federation-documents') WITH CHECK(bucket_id<>'federation-documents');
CREATE POLICY phase39_storage_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='federation-documents' AND public.phase39_staff() AND split_part(name,'/',1)=auth.uid()::text);
CREATE POLICY phase39_storage_insert_bound ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'federation-documents' OR (split_part(name,'/',1)=auth.uid()::text AND split_part(name,'/',2) ~ '^[0-9a-f-]{36}[.][a-z0-9]{1,8}$' AND split_part(name,'/',3)=''));
CREATE POLICY phase39_storage_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='federation-documents' AND public.phase39_staff());
CREATE POLICY phase39_storage_update_bound ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'federation-documents') WITH CHECK(bucket_id<>'federation-documents');
CREATE POLICY phase39_storage_delete_bound ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'federation-documents' OR (split_part(name,'/',1)=auth.uid()::text AND NOT EXISTS(SELECT 1 FROM public.federation_documents d WHERE d.file_path=name)));
CREATE POLICY phase39_storage_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='federation-documents' AND public.phase39_staff());
-- Reconcile training certificate metadata from historical source; no historical data or permissive policies.
DO $$ BEGIN IF to_regtype('public.certificate_status') IS NULL THEN CREATE TYPE public.certificate_status AS ENUM ('generated','sent','failed'); END IF; END $$;
CREATE TABLE IF NOT EXISTS public.stage_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id UUID NOT NULL REFERENCES public.technical_stages(id) ON DELETE CASCADE,
  registration_id UUID REFERENCES public.stage_registrations(id) ON DELETE SET NULL,
  participant_name TEXT NOT NULL DEFAULT '',
  participant_email TEXT DEFAULT '',
  club_name TEXT DEFAULT '',
  instructor TEXT NOT NULL DEFAULT '',
  stage_title TEXT NOT NULL DEFAULT '',
  stage_type TEXT NOT NULL DEFAULT '',
  stage_level TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  certification_level TEXT DEFAULT '',
  certificate_number TEXT UNIQUE NOT NULL DEFAULT '',
  status public.certificate_status NOT NULL DEFAULT 'generated'::public.certificate_status,
  generated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.stage_certificates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stage_certificates FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.stage_certificates TO authenticated;
GRANT UPDATE(status,sent_at) ON public.stage_certificates TO authenticated;
CREATE FUNCTION public.phase39_stage_access(p_registration uuid,p_stage uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase383_federal() OR EXISTS(SELECT 1 FROM public.stage_registrations r JOIN public.user_profiles u ON u.id=r.user_id WHERE r.id=p_registration AND r.stage_id=p_stage AND r.user_id=auth.uid() AND u.is_active IS TRUE)
$$;
REVOKE ALL ON FUNCTION public.phase39_stage_access(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase39_stage_access(uuid,uuid) TO authenticated;
CREATE POLICY phase39_stage_select ON public.stage_certificates FOR SELECT TO authenticated USING(public.phase39_stage_access(registration_id,stage_id));
CREATE POLICY phase39_stage_select_cap ON public.stage_certificates AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase39_stage_access(registration_id,stage_id));
CREATE POLICY phase39_stage_insert ON public.stage_certificates FOR INSERT TO authenticated WITH CHECK(public.phase39_staff() AND created_by=auth.uid());
CREATE POLICY phase39_stage_insert_cap ON public.stage_certificates AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.phase39_staff() AND created_by=auth.uid());
CREATE POLICY phase39_stage_update ON public.stage_certificates FOR UPDATE TO authenticated USING(public.phase39_staff()) WITH CHECK(public.phase39_staff());
CREATE POLICY phase39_stage_update_cap ON public.stage_certificates AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.phase39_staff()) WITH CHECK(public.phase39_staff());
CREATE FUNCTION public.phase39_stage_snapshot() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.stage_registrations; t public.technical_stages;
BEGIN
 IF NOT public.phase383_federal() OR NEW.created_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(365,63);
 SELECT * INTO r FROM public.stage_registrations WHERE id=NEW.registration_id AND stage_id=NEW.stage_id AND status::text='présent';
 SELECT * INTO t FROM public.technical_stages WHERE id=NEW.stage_id AND status::text='terminé';
 IF r.id IS NULL OR t.id IS NULL OR EXISTS(SELECT 1 FROM public.stage_certificates WHERE registration_id=r.id AND stage_id=t.id) THEN RAISE EXCEPTION 'Completed attendance required or already generated' USING ERRCODE='40001'; END IF;
 NEW.participant_name:=r.participant_name;NEW.participant_email:='';NEW.club_name:=r.club_name;
 NEW.instructor:=t.instructor;NEW.stage_title:=t.title;NEW.stage_type:=t.stage_type::text;NEW.stage_level:=t.level::text;NEW.start_date:=t.start_date;NEW.end_date:=t.end_date;NEW.location:=t.location;NEW.certification_level:=t.certification_level;
 -- Email only from an active linked adult account is not proven here: no automatic address copied.
 NEW.certificate_number:='TKD-STAGE-'||gen_random_uuid()::text;NEW.status:='generated';NEW.sent_at:=NULL;NEW.generated_at:=clock_timestamp();NEW.created_at:=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER phase39_stage_snapshot BEFORE INSERT ON public.stage_certificates FOR EACH ROW EXECUTE FUNCTION public.phase39_stage_snapshot();
REVOKE ALL ON FUNCTION public.phase39_stage_snapshot() FROM PUBLIC,anon,authenticated,service_role;

DO $$ BEGIN IF to_regclass('storage.buckets') IS NOT NULL THEN EXECUTE 'UPDATE storage.buckets SET public=false WHERE id=''federation-documents'''; END IF; END $$;
COMMIT;
