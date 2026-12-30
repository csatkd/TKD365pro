-- Candidate only: synthetic PostgreSQL rehearsal, no production execution.
BEGIN;
-- Historical 20260408190000: never infer adulthood from a mutable approximate age.
ALTER TABLE public.athletes ADD COLUMN IF NOT EXISTS date_of_birth date;
CREATE TABLE public.phase391_grades(
 id uuid PRIMARY KEY, candidate_id uuid NOT NULL REFERENCES public.exam_session_candidates(id),
 session_id uuid NOT NULL REFERENCES public.exam_sessions(id), athlete_id uuid NOT NULL REFERENCES public.athletes(id),
 recipient uuid NOT NULL REFERENCES auth.users(id), version integer NOT NULL CHECK(version>0),
 payload jsonb NOT NULL, source_hash text NOT NULL CHECK(source_hash ~ '^[0-9a-f]{64}$'),
 nonce uuid NOT NULL DEFAULT gen_random_uuid(), token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 proposed_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(candidate_id,version)
);
CREATE TABLE public.phase391_guardians(
 id uuid PRIMARY KEY, athlete_id uuid NOT NULL REFERENCES public.athletes(id),
 representative uuid NOT NULL REFERENCES auth.users(id), proof_id uuid NOT NULL REFERENCES public.federation_documents(id),
 proof_digest text NOT NULL CHECK(proof_digest ~ '^[0-9a-f]{64}$'), valid_until date NOT NULL,
 proposed_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.phase391_events(
 id uuid PRIMARY KEY, grade_id uuid REFERENCES public.phase391_grades(id), guardian_id uuid REFERENCES public.phase391_guardians(id),
 action text NOT NULL CHECK(action IN ('approved','revoked','notified')),
 actor uuid NOT NULL REFERENCES auth.users(id), target uuid REFERENCES auth.users(id),
 reason text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((grade_id IS NULL)<>(guardian_id IS NULL)),
 CHECK((action='notified')=(target IS NOT NULL)),
 CHECK((action='revoked' AND length(btrim(coalesce(reason,''))) BETWEEN 1 AND 1000) OR (action<>'revoked' AND reason IS NULL))
);
CREATE UNIQUE INDEX phase391_grade_transition ON public.phase391_events(grade_id,action) WHERE grade_id IS NOT NULL AND action<>'notified';
CREATE UNIQUE INDEX phase391_guard_transition ON public.phase391_events(guardian_id,action) WHERE guardian_id IS NOT NULL;
CREATE UNIQUE INDEX phase391_notice_once ON public.phase391_events(grade_id,target) WHERE action='notified';
CREATE TABLE public.phase391_access(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), grade_id uuid NOT NULL REFERENCES public.phase391_grades(id),
 actor uuid NOT NULL REFERENCES auth.users(id), accessed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['phase391_grades','phase391_guardians','phase391_events','phase391_access'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
 EXECUTE format('CREATE TRIGGER phase391_immutable BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase39_no_rewrite()',t);
 END LOOP;
END $$;

-- The source must be the actual completed, published exam, with its publication audit.
CREATE FUNCTION public.phase391_source(p_candidate uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('candidate',c.id,'session',s.id,'athlete',a.id,'recipient',a.user_id,
 'name',a.name,'session_title',s.title,'exam_date',s.exam_date,'target_belt',s.target_belt_id,
 'decision',r.decision::text,'published_at',r.published_at,'decision_by',r.decision_by,'ranking',r.id)
 FROM public.exam_session_candidates c JOIN public.exam_sessions s ON s.id=c.session_id
 JOIN public.exam_final_rankings r ON r.session_id=s.id AND r.candidate_id=c.id
 JOIN public.athletes a ON a.id=c.athlete_id JOIN public.user_profiles u ON u.id=a.user_id
 WHERE c.id=p_candidate AND u.is_active IS TRUE AND s.workflow_status::text='terminée' AND s.scoring_open IS FALSE
 AND c.eligibility_status::text='éligible' AND r.published IS TRUE AND r.published_at IS NOT NULL
 AND r.decision::text='réussi' AND r.decision_by IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.exam_score_audit_trail z WHERE z.session_id=s.id AND z.candidate_id=c.id AND z.action_type='results_published'
 AND z.action_detail->>'decision'='réussi' AND z.performed_by IS NOT NULL)
$$;
CREATE FUNCTION public.phase391_digest(p_value jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT encode(sha256(convert_to(p_value::text,'UTF8')),'hex')
$$;
CREATE FUNCTION public.phase391_fingerprint(g public.phase391_grades) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT public.phase391_digest(jsonb_build_object('id',g.id,'version',g.version,'payload',g.payload,'source_hash',g.source_hash,'nonce',g.nonce,'recipient',g.recipient,'token',g.token,'proposer',g.proposed_by))
$$;
CREATE FUNCTION public.phase391_grade_status(g public.phase391_grades) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.grade_id=g.id AND e.action='revoked') THEN 'revoked'
 WHEN NOT EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.grade_id=g.id AND e.action='approved') THEN 'pending'
 WHEN public.phase391_digest(public.phase391_source(g.candidate_id)) IS DISTINCT FROM g.source_hash
 OR EXISTS(SELECT 1 FROM public.phase391_grades n JOIN public.phase391_events e ON e.grade_id=n.id AND e.action='approved' WHERE n.candidate_id=g.candidate_id AND n.version>g.version)
 THEN 'superseded' ELSE 'current' END
$$;
CREATE FUNCTION public.phase391_active(p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=p_user AND u.is_active IS TRUE)
$$;
-- The evidence is independently inspected by staff. No automatic inference from names, emails or kinship.
CREATE FUNCTION public.phase391_guard_valid(g public.phase391_guardians) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT g.valid_until>=CURRENT_DATE AND public.phase391_active(g.representative)
 AND EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=g.athlete_id AND a.date_of_birth<=CURRENT_DATE AND a.date_of_birth+interval '18 years'>CURRENT_DATE
 AND a.user_id IS DISTINCT FROM g.representative)
 AND EXISTS(SELECT 1 FROM public.federation_documents d WHERE d.id=g.proof_id AND d.related_id=g.athlete_id AND d.related_entity='guardian_authority' AND d.doc_status::text='actif' AND d.is_latest IS TRUE AND d.file_path IS NOT NULL AND (d.expiry_date IS NULL OR d.expiry_date>=CURRENT_DATE))
 AND EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.guardian_id=g.id AND e.action='approved')
 AND NOT EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.guardian_id=g.id AND e.action='revoked')
$$;
CREATE FUNCTION public.phase391_can_read(g public.phase391_grades,p_actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase391_active(p_actor) AND (g.recipient=p_actor OR EXISTS(SELECT 1 FROM public.phase391_guardians h WHERE h.athlete_id=g.athlete_id AND h.representative=p_actor AND public.phase391_guard_valid(h)))
 AND EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.grade_id=g.id AND e.action='approved')
$$;
CREATE FUNCTION public.phase391_registry(p_operation text,p_id uuid DEFAULT NULL,p_request uuid DEFAULT NULL,p_candidate uuid DEFAULT NULL,p_athlete uuid DEFAULT NULL,p_representative uuid DEFAULT NULL,p_proof uuid DEFAULT NULL,p_digest text DEFAULT NULL,p_until date DEFAULT NULL,p_target uuid DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); staff boolean; g public.phase391_grades; h public.phase391_guardians; src jsonb; prior_event public.phase391_events; state text; act text; v integer;
BEGIN
 IF NOT public.phase391_active(me) THEN RAISE EXCEPTION 'Active account required' USING ERRCODE='42501'; END IF;
 staff:=public.phase383_federal();
 -- One transaction lock orders review, revocation and disclosure. No offline mutation.
 PERFORM pg_advisory_xact_lock(365,63);
 IF p_operation='list' THEN
 RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(q.row ORDER BY q.created_at DESC) FROM (SELECT jsonb_build_object('id',n.id,'candidate_id',CASE WHEN staff THEN n.candidate_id ELSE NULL END,'version',n.version,'status',public.phase391_grade_status(n),'fingerprint',public.phase391_fingerprint(n)) AS row,n.created_at FROM public.phase391_grades n WHERE staff OR public.phase391_can_read(n,me) ORDER BY n.created_at DESC LIMIT 100) q),'[]'::jsonb));
 ELSIF p_operation='read' THEN
 SELECT * INTO g FROM public.phase391_grades WHERE id=p_id;
 IF g.id IS NULL OR NOT (staff OR public.phase391_can_read(g,me)) THEN RAISE EXCEPTION 'Document unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO public.phase391_access(grade_id,actor) VALUES(g.id,me);
 ELSIF p_operation='guardian_list' THEN
 IF NOT staff THEN RAISE EXCEPTION 'Staff required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(q.row ORDER BY q.created_at DESC) FROM (SELECT jsonb_build_object('id',n.id,'athlete',n.athlete_id,'representative',n.representative,'proof',n.proof_id,'digest',n.proof_digest,'until',n.valid_until,'status',CASE WHEN public.phase391_guard_valid(n) THEN 'current' WHEN EXISTS(SELECT 1 FROM public.phase391_events x WHERE x.guardian_id=n.id AND x.action='revoked') THEN 'revoked' WHEN EXISTS(SELECT 1 FROM public.phase391_events x WHERE x.guardian_id=n.id AND x.action='approved') THEN 'inactive' ELSE 'pending' END) AS row,n.created_at FROM public.phase391_guardians n ORDER BY n.created_at DESC LIMIT 100) q),'[]'::jsonb));
 ELSE
 IF NOT staff OR p_request IS NULL THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 IF p_operation='propose' THEN
 SELECT * INTO g FROM public.phase391_grades WHERE id=p_request;
 IF g.id IS NOT NULL THEN
 IF g.candidate_id IS DISTINCT FROM p_candidate OR g.proposed_by IS DISTINCT FROM me THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
 ELSE
 src:=public.phase391_source(p_candidate);
 IF src IS NULL THEN RAISE EXCEPTION 'Published eligible result required' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase391_grades n WHERE n.candidate_id=p_candidate AND public.phase391_grade_status(n) IN ('pending','current')) THEN RAISE EXCEPTION 'Existing record' USING ERRCODE='40001'; END IF;
 SELECT coalesce(max(version),0)+1 INTO v FROM public.phase391_grades WHERE candidate_id=p_candidate;
 INSERT INTO public.phase391_grades(id,candidate_id,session_id,athlete_id,recipient,version,payload,source_hash,proposed_by)
 VALUES(p_request,p_candidate,(src->>'session')::uuid,(src->>'athlete')::uuid,(src->>'recipient')::uuid,v,src-ARRAY['candidate','session','athlete','recipient','ranking','decision_by'],public.phase391_digest(src),me) RETURNING * INTO g;
 END IF;
 ELSIF p_operation='guardian_propose' THEN
 SELECT * INTO h FROM public.phase391_guardians WHERE id=p_request;
 IF h.id IS NOT NULL THEN
 IF ROW(h.athlete_id,h.representative,h.proof_id,h.proof_digest,h.valid_until,h.proposed_by) IS DISTINCT FROM ROW(p_athlete,p_representative,p_proof,p_digest,p_until,me) THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
 ELSE
 IF p_representative=me OR NOT public.phase391_active(p_representative) OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$'
 OR p_until IS NULL OR p_until<CURRENT_DATE OR p_until>CURRENT_DATE+365
 OR NOT EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=p_athlete AND a.date_of_birth<=CURRENT_DATE AND a.date_of_birth+interval '18 years'>CURRENT_DATE AND a.user_id IS DISTINCT FROM p_representative AND p_until<a.date_of_birth+interval '18 years')
 OR NOT EXISTS(SELECT 1 FROM public.federation_documents d WHERE d.id=p_proof AND d.related_id=p_athlete AND d.related_entity='guardian_authority' AND d.doc_status::text='actif' AND d.is_latest IS TRUE AND d.file_path IS NOT NULL AND (d.expiry_date IS NULL OR d.expiry_date>=p_until))
 THEN RAISE EXCEPTION 'Verified minor and scoped evidence required' USING ERRCODE='22023'; END IF;
 INSERT INTO public.phase391_guardians(id,athlete_id,representative,proof_id,proof_digest,valid_until,proposed_by) VALUES(p_request,p_athlete,p_representative,p_proof,p_digest,p_until,me) RETURNING * INTO h;
 END IF;
 RETURN jsonb_build_object('id',h.id,'status','pending_review');
 ELSIF p_operation IN ('guardian_approve','guardian_revoke','approve','revoke','notify') THEN
 IF (p_operation='notify') IS DISTINCT FROM (p_target IS NOT NULL) OR (p_operation IN ('revoke','guardian_revoke')) IS DISTINCT FROM (p_reason IS NOT NULL) THEN RAISE EXCEPTION 'Invalid action arguments' USING ERRCODE='22023'; END IF;
 act:=CASE WHEN p_operation IN ('approve','guardian_approve') THEN 'approved' WHEN p_operation='notify' THEN 'notified' ELSE 'revoked' END;
 IF p_operation LIKE 'guardian_%' THEN SELECT * INTO h FROM public.phase391_guardians WHERE id=p_id; ELSE SELECT * INTO g FROM public.phase391_grades WHERE id=p_id; END IF;
 IF g.id IS NULL AND h.id IS NULL THEN RAISE EXCEPTION 'Unknown record' USING ERRCODE='22023'; END IF;
 IF (g.id IS NOT NULL AND p_digest IS DISTINCT FROM public.phase391_fingerprint(g)) OR (h.id IS NOT NULL AND p_digest IS DISTINCT FROM h.proof_digest) THEN RAISE EXCEPTION 'Digest mismatch' USING ERRCODE='40001'; END IF;
 SELECT * INTO prior_event FROM public.phase391_events WHERE id=p_request;
 IF prior_event.id IS NOT NULL THEN
 IF ROW(prior_event.grade_id,prior_event.guardian_id,prior_event.action,prior_event.actor,prior_event.target,prior_event.reason) IS DISTINCT FROM ROW(g.id,h.id,act,me,p_target,p_reason) THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
 ELSE
 IF act='approved' THEN
 IF me=coalesce(g.proposed_by,h.proposed_by) OR me=h.representative OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=coalesce(g.proposed_by,h.proposed_by) AND u.is_active IS TRUE AND (u.is_super_admin IS TRUE OR (u.role::text='federation' AND u.is_independent_organizer IS NOT TRUE)))
 OR EXISTS(SELECT 1 FROM public.phase391_events x WHERE (x.grade_id=g.id OR x.guardian_id=h.id) AND x.action IN ('approved','revoked'))
 OR (g.id IS NOT NULL AND public.phase391_digest(public.phase391_source(g.candidate_id)) IS DISTINCT FROM g.source_hash)
 THEN RAISE EXCEPTION 'Independent current approval required' USING ERRCODE='42501'; END IF;
 -- Approval first, then verify current validity in the same transaction.
 INSERT INTO public.phase391_events(id,grade_id,guardian_id,action,actor) VALUES(p_request,g.id,h.id,act,me);
 IF h.id IS NOT NULL AND NOT public.phase391_guard_valid(h) THEN RAISE EXCEPTION 'Invalid or expired evidence' USING ERRCODE='22023'; END IF;
 ELSIF act='revoked' THEN
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Reason required' USING ERRCODE='22023'; END IF;
 INSERT INTO public.phase391_events(id,grade_id,guardian_id,action,actor,reason) VALUES(p_request,g.id,h.id,act,me,p_reason);
 ELSE
 IF public.phase391_grade_status(g)<>'current' OR NOT public.phase391_can_read(g,p_target)
 OR (p_target=g.recipient AND NOT EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=g.athlete_id AND a.date_of_birth+interval '18 years'<=CURRENT_DATE))
 THEN RAISE EXCEPTION 'Recipient not eligible for transmission' USING ERRCODE='42501'; END IF;
 INSERT INTO public.phase391_events(id,grade_id,action,actor,target) VALUES(p_request,g.id,act,me,p_target);
 INSERT INTO public.notifications(user_id,type,title,message) VALUES(p_target,'system','Document sportif disponible','Consultez votre espace privé TKD365.');
 END IF;
 END IF;
 IF h.id IS NOT NULL THEN RETURN jsonb_build_object('id',h.id,'status',CASE WHEN public.phase391_guard_valid(h) THEN 'current' ELSE 'inactive' END); END IF;
 ELSE RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';
 END IF;
 END IF;
 state:=public.phase391_grade_status(g);
 RETURN jsonb_build_object('id',g.id,'kind','diplome_grade','version',g.version,'status',state,'fingerprint',public.phase391_fingerprint(g),'token',CASE WHEN state IN ('current','revoked','superseded') AND EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.grade_id=g.id AND e.action='approved') THEN g.token ELSE NULL END,'payload',g.payload,'issued_at',(SELECT x.created_at FROM public.phase391_events x WHERE x.grade_id=g.id AND x.action='approved'));
END $$;
CREATE FUNCTION public.phase391_check(p_token uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE g public.phase391_grades; s text;
BEGIN
 SELECT * INTO g FROM public.phase391_grades WHERE token=p_token;
 IF g.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.phase391_events x WHERE x.grade_id=g.id AND x.action='approved') THEN RETURN jsonb_build_object('status','not_found'); END IF;
 s:=public.phase391_grade_status(g);
 RETURN jsonb_build_object('status',s,'kind','diplome_grade','version',g.version,'fingerprint',public.phase391_fingerprint(g));
END $$;
-- Historical email log reconciled from 20260812060000; never match entitlements by email.
CREATE TABLE IF NOT EXISTS public.exam_certificate_emails(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
 candidate_id uuid NOT NULL,email text NOT NULL,full_name text NOT NULL,target_belt text NOT NULL,licence_no text,
 sent_at timestamptz NOT NULL DEFAULT now(),resend_email_id text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(session_id,candidate_id)
);
ALTER TABLE public.exam_certificate_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exam_certificate_emails FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.exam_certificate_emails TO authenticated;
CREATE POLICY phase391_mail_read ON public.exam_certificate_emails FOR SELECT TO authenticated USING(public.phase39_staff());
CREATE POLICY phase391_mail_cap ON public.exam_certificate_emails AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase39_staff());

-- Legacy notification endpoint now delivers a generic in-app notice only, to the exact
-- adult profile or a currently reviewed representative; no names/emails accepted.
CREATE TABLE public.phase391_result_notices(
 candidate_id uuid NOT NULL REFERENCES public.exam_session_candidates(id),
 recipient uuid NOT NULL REFERENCES auth.users(id), actor uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(candidate_id,recipient)
);
ALTER TABLE public.phase391_result_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase391_result_notices FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase391_immutable BEFORE UPDATE OR DELETE ON public.phase391_result_notices FOR EACH ROW EXECUTE FUNCTION public.phase39_no_rewrite();
CREATE FUNCTION public.phase391_result_notice(p_session uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer; me uuid:=auth.uid();
BEGIN
 IF NOT (public.phase383_federal() OR EXISTS(SELECT 1 FROM public.exam_sessions s JOIN public.user_profiles u ON u.id=me WHERE s.id=p_session AND s.created_by=me AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.role::text IN ('ligue','maitre'))) THEN RAISE EXCEPTION 'Scope denied' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(365,63);
 IF NOT EXISTS(SELECT 1 FROM public.exam_sessions WHERE id=p_session AND workflow_status::text='terminée' AND scoring_open IS FALSE) THEN RAISE EXCEPTION 'Publication required' USING ERRCODE='22023'; END IF;
 WITH eligible AS (
 SELECT DISTINCT c.id AS candidate, a.user_id AS recipient FROM public.exam_session_candidates c JOIN public.athletes a ON a.id=c.athlete_id JOIN public.exam_final_rankings r ON r.session_id=c.session_id AND r.candidate_id=c.id
 WHERE c.session_id=p_session AND r.published IS TRUE AND r.published_at IS NOT NULL AND r.decision::text IN ('réussi','échoué','absent')
 AND a.date_of_birth+interval '18 years'<=CURRENT_DATE AND public.phase391_active(a.user_id)
 AND EXISTS(SELECT 1 FROM public.exam_score_audit_trail z WHERE z.session_id=c.session_id AND z.candidate_id=c.id AND z.action_type='results_published' AND z.action_detail->>'decision'=r.decision::text AND z.performed_by IS NOT NULL)
 UNION
 SELECT c.id,h.representative FROM public.exam_session_candidates c JOIN public.phase391_guardians h ON h.athlete_id=c.athlete_id JOIN public.exam_final_rankings r ON r.session_id=c.session_id AND r.candidate_id=c.id
 WHERE c.session_id=p_session AND r.published IS TRUE AND r.published_at IS NOT NULL AND r.decision::text IN ('réussi','échoué','absent') AND public.phase391_guard_valid(h)
 AND EXISTS(SELECT 1 FROM public.exam_score_audit_trail z WHERE z.session_id=c.session_id AND z.candidate_id=c.id AND z.action_type='results_published' AND z.action_detail->>'decision'=r.decision::text AND z.performed_by IS NOT NULL)
 ), inserted AS (
 INSERT INTO public.phase391_result_notices(candidate_id,recipient,actor) SELECT candidate,recipient,me FROM eligible ON CONFLICT DO NOTHING RETURNING recipient
 )
 INSERT INTO public.notifications(user_id,type,title,message) SELECT recipient,'system','Résultat sportif disponible','Consultez votre espace privé TKD365.' FROM inserted;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN jsonb_build_object('success',true,'sent',n,'failed',0,'channel','private_in_app');
END $$;
REVOKE ALL ON FUNCTION public.phase391_result_notice(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase391_result_notice(uuid) TO authenticated;

-- Direct writes cannot manufacture exam publication evidence; existing scoped RPCs remain responsible.
REVOKE INSERT,UPDATE,DELETE ON public.exam_score_audit_trail,public.exam_final_rankings FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.phase391_exam_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') THEN
 IF TG_OP='INSERT' AND (NEW.workflow_status::text IS DISTINCT FROM 'brouillon' OR NEW.scoring_open IS TRUE) THEN RAISE EXCEPTION 'Use exam workflow' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND (OLD.workflow_status::text='terminée' OR NEW.workflow_status IS DISTINCT FROM OLD.workflow_status OR NEW.scoring_open IS DISTINCT FROM OLD.scoring_open) THEN RAISE EXCEPTION 'Use exam workflow' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase391_exam_guard BEFORE INSERT OR UPDATE ON public.exam_sessions FOR EACH ROW EXECUTE FUNCTION public.phase391_exam_guard();
CREATE FUNCTION public.phase391_candidate_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE sid uuid;
BEGIN
 IF current_user IN ('authenticated','anon') THEN
 sid:=CASE WHEN TG_OP='INSERT' THEN NEW.session_id ELSE OLD.session_id END;
 IF EXISTS(SELECT 1 FROM public.exam_sessions s WHERE s.id=sid AND s.workflow_status::text='terminée') OR (TG_OP='UPDATE' AND NEW.session_id IS DISTINCT FROM OLD.session_id) THEN RAISE EXCEPTION 'Published exam or candidate relocation denied' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase391_candidate_guard BEFORE INSERT OR UPDATE OR DELETE ON public.exam_session_candidates FOR EACH ROW EXECUTE FUNCTION public.phase391_candidate_guard();
REVOKE ALL ON FUNCTION public.phase391_candidate_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.phase391_source(uuid),public.phase391_digest(jsonb),public.phase391_fingerprint(public.phase391_grades),public.phase391_grade_status(public.phase391_grades),public.phase391_active(uuid),public.phase391_guard_valid(public.phase391_guardians),public.phase391_can_read(public.phase391_grades,uuid),public.phase391_registry(text,uuid,uuid,uuid,uuid,uuid,uuid,text,date,uuid,text),public.phase391_check(uuid),public.phase391_exam_guard() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase391_registry(text,uuid,uuid,uuid,uuid,uuid,uuid,text,date,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.phase391_check(uuid) TO anon,authenticated;
COMMIT;
