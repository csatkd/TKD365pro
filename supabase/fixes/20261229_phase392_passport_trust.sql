-- Candidate only: Phase 39.2, no production execution.
BEGIN;
-- Historical structures only, from 20260408044500_athlete_history.sql.
CREATE TABLE IF NOT EXISTS public.athlete_club_transfers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
 from_club text, to_club text NOT NULL, transfer_date date NOT NULL, reason text, created_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS public.athlete_milestones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
 title text NOT NULL, description text, milestone_date date NOT NULL, category text DEFAULT 'general', created_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
-- No inherited blanket historical policies.
ALTER TABLE public.athlete_club_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_milestones ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.phase392_subject(p_athlete uuid,p_actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase391_active(p_actor) AND EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=p_athlete AND
 (a.user_id=p_actor OR EXISTS(SELECT 1 FROM public.phase391_guardians h WHERE h.athlete_id=a.id AND h.representative=p_actor AND public.phase391_guard_valid(h))))
$$;
CREATE FUNCTION public.phase392_legacy_scope(p_athlete uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase383_federal() OR (public.phase391_active(auth.uid()) AND EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=p_athlete AND a.user_id=auth.uid()))
$$;
REVOKE ALL ON FUNCTION public.phase392_subject(uuid,uuid),public.phase392_legacy_scope(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase392_legacy_scope(uuid) TO authenticated;
DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['athlete_club_transfers','athlete_milestones'] LOOP
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',n);
 EXECUTE format('GRANT SELECT,INSERT ON public.%I TO authenticated',n);
 EXECUTE format('CREATE POLICY phase392_history_read ON public.%I FOR SELECT TO authenticated USING(public.phase392_legacy_scope(athlete_id))',n);
 EXECUTE format('CREATE POLICY phase392_history_cap ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase392_legacy_scope(athlete_id))',n);
 EXECUTE format('CREATE POLICY phase392_history_write ON public.%I FOR INSERT TO authenticated WITH CHECK(public.phase39_staff())',n);
 EXECUTE format('CREATE POLICY phase392_history_write_cap ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.phase39_staff())',n);
 END LOOP;
END $$;

-- Additional actual gaps confirmed against the Phase391 contract ledger.
-- Exact historical shapes from 20260607180000 and 20260419200000, no sample data or historical RLS.
DO $$ BEGIN
 IF to_regtype('public.exam_session_status') IS NULL THEN CREATE TYPE public.exam_session_status AS ENUM ('planifié','en_cours','terminé','annulé'); END IF;
 IF to_regtype('public.exam_candidate_status') IS NULL THEN CREATE TYPE public.exam_candidate_status AS ENUM ('invité','confirmé','absent','reçu','ajourné'); END IF;
END $$;
CREATE TABLE public.belt_exam_sessions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, exam_date date NOT NULL, exam_time time, location text,
 target_belt_id text NOT NULL, belt_category text NOT NULL DEFAULT 'couleur', age_category text NOT NULL DEFAULT 'tous',
 min_age integer,max_age integer,max_candidates integer DEFAULT 30,status public.exam_session_status DEFAULT 'planifié',notes text,
 created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,created_at timestamptz DEFAULT CURRENT_TIMESTAMP,updated_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE public.belt_exam_candidates(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid NOT NULL REFERENCES public.belt_exam_sessions(id) ON DELETE CASCADE,
 athlete_id uuid REFERENCES public.athletes(id) ON DELETE SET NULL,full_name text NOT NULL,email text,license_no text,club_name text,current_belt text,age integer,
 invitation_sent boolean DEFAULT false,invitation_sent_at timestamptz,candidate_status public.exam_candidate_status DEFAULT 'invité',result_notes text,created_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
-- Exact result metadata (20260607190000); never a source of certified promotions.
ALTER TABLE public.belt_exam_candidates ADD COLUMN IF NOT EXISTS exam_score numeric(5,2),ADD COLUMN IF NOT EXISTS exam_grade text,ADD COLUMN IF NOT EXISTS exam_decision text CHECK(exam_decision IN ('reçu','ajourné','absent')),ADD COLUMN IF NOT EXISTS result_published boolean DEFAULT false,ADD COLUMN IF NOT EXISTS belt_promoted boolean DEFAULT false;
ALTER TABLE public.belt_exam_sessions ADD COLUMN IF NOT EXISTS results_published boolean DEFAULT false,ADD COLUMN IF NOT EXISTS results_published_at timestamptz;
CREATE TABLE public.belt_grading_rules(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),from_belt_id text NOT NULL,to_belt_id text NOT NULL,min_months integer NOT NULL DEFAULT 3,
 min_years integer NOT NULL DEFAULT 0,min_age integer,max_age integer,requires_coach_approval boolean NOT NULL DEFAULT true,
 requires_federation_approval boolean NOT NULL DEFAULT false,min_competitions integer,notes text DEFAULT '',is_active boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
 created_at timestamptz DEFAULT CURRENT_TIMESTAMP,updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,UNIQUE(from_belt_id,to_belt_id)
);
-- Source 20260812020000. The existing eligibility RPCs must qualify this metadata; never accept a direct fabricated timestamp.
ALTER TABLE public.exam_session_candidates ADD COLUMN IF NOT EXISTS validated_at timestamptz;
CREATE FUNCTION public.phase392_validation_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') AND ((TG_OP='INSERT' AND NEW.validated_at IS NOT NULL) OR (TG_OP='UPDATE' AND NEW.validated_at IS DISTINCT FROM OLD.validated_at)) THEN RAISE EXCEPTION 'Use eligibility workflow' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase392_validation_guard BEFORE INSERT OR UPDATE ON public.exam_session_candidates FOR EACH ROW EXECUTE FUNCTION public.phase392_validation_guard();
CREATE FUNCTION public.phase392_active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT public.phase391_active(auth.uid()) $$;
CREATE FUNCTION public.phase392_exam_manager(p_creator uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase383_federal() OR EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.id=p_creator AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.role::text IN ('ligue','maitre'))
$$;
REVOKE ALL ON FUNCTION public.phase392_validation_guard(),public.phase392_active_user(),public.phase392_exam_manager(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase392_active_user(),public.phase392_exam_manager(uuid) TO authenticated;
ALTER TABLE public.belt_exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.belt_exam_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.belt_grading_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.belt_exam_sessions,public.belt_exam_candidates,public.belt_grading_rules FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.belt_exam_sessions,public.belt_exam_candidates,public.belt_grading_rules TO authenticated;
CREATE POLICY phase392_schedule_scope ON public.belt_exam_sessions FOR ALL TO authenticated USING(public.phase392_exam_manager(created_by)) WITH CHECK(public.phase392_exam_manager(created_by) AND created_by=auth.uid());
CREATE POLICY phase392_candidate_scope ON public.belt_exam_candidates FOR ALL TO authenticated USING(EXISTS(SELECT 1 FROM public.belt_exam_sessions s WHERE s.id=session_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.belt_exam_sessions s WHERE s.id=session_id));
CREATE POLICY phase392_rules_read ON public.belt_grading_rules FOR SELECT TO authenticated USING(public.phase392_active_user());
CREATE POLICY phase392_rules_manage ON public.belt_grading_rules FOR ALL TO authenticated USING(public.phase39_staff()) WITH CHECK(public.phase39_staff());
-- Protect historical publication flags and prevent edits after declared publication.
CREATE FUNCTION public.phase392_legacy_exam_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') THEN
 IF TG_TABLE_NAME='belt_exam_sessions' THEN
  IF TG_OP='DELETE' THEN IF OLD.results_published IS TRUE THEN RAISE EXCEPTION 'Published legacy session' USING ERRCODE='42501';END IF;
  ELSIF TG_OP='INSERT' THEN IF NEW.results_published IS TRUE OR NEW.results_published_at IS NOT NULL THEN RAISE EXCEPTION 'Use declared publication' USING ERRCODE='42501';END IF;
  ELSIF OLD.results_published IS TRUE OR NEW.results_published IS DISTINCT FROM OLD.results_published OR NEW.results_published_at IS DISTINCT FROM OLD.results_published_at THEN RAISE EXCEPTION 'Use declared publication' USING ERRCODE='42501';END IF;
 ELSE
  IF TG_OP='INSERT' THEN PERFORM 1 FROM public.belt_exam_sessions WHERE id=NEW.session_id FOR SHARE; ELSE PERFORM 1 FROM public.belt_exam_sessions WHERE id=OLD.session_id FOR SHARE; END IF;
  IF TG_OP='DELETE' THEN IF OLD.result_published IS TRUE OR EXISTS(SELECT 1 FROM public.belt_exam_sessions WHERE id=OLD.session_id AND results_published IS TRUE) THEN RAISE EXCEPTION 'Published legacy candidate' USING ERRCODE='42501';END IF;
  ELSIF TG_OP='INSERT' THEN IF NEW.result_published IS TRUE OR NEW.belt_promoted IS TRUE OR NEW.invitation_sent IS TRUE OR NEW.invitation_sent_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.belt_exam_sessions WHERE id=NEW.session_id AND results_published IS TRUE) THEN RAISE EXCEPTION 'Invalid legacy candidate' USING ERRCODE='42501';END IF;
  ELSIF OLD.result_published IS TRUE OR NEW.session_id IS DISTINCT FROM OLD.session_id OR NEW.result_published IS DISTINCT FROM OLD.result_published OR NEW.belt_promoted IS DISTINCT FROM OLD.belt_promoted OR NEW.invitation_sent IS DISTINCT FROM OLD.invitation_sent OR NEW.invitation_sent_at IS DISTINCT FROM OLD.invitation_sent_at OR EXISTS(SELECT 1 FROM public.belt_exam_sessions WHERE id=OLD.session_id AND results_published IS TRUE) THEN RAISE EXCEPTION 'Use scoped legacy workflow' USING ERRCODE='42501';END IF;
 END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $$;
CREATE TRIGGER phase392_legacy_exam_guard BEFORE INSERT OR UPDATE OR DELETE ON public.belt_exam_sessions FOR EACH ROW EXECUTE FUNCTION public.phase392_legacy_exam_guard();
CREATE TRIGGER phase392_legacy_exam_guard BEFORE INSERT OR UPDATE OR DELETE ON public.belt_exam_candidates FOR EACH ROW EXECUTE FUNCTION public.phase392_legacy_exam_guard();
REVOKE ALL ON FUNCTION public.phase392_legacy_exam_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase392_legacy_action(p_session uuid,p_action text,p_candidates uuid[] DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.belt_exam_sessions; n integer; expected integer; me uuid:=auth.uid();
BEGIN
 SELECT * INTO s FROM public.belt_exam_sessions WHERE id=p_session FOR UPDATE;
 IF s.id IS NULL OR NOT public.phase392_exam_manager(s.created_by) THEN RAISE EXCEPTION 'Legacy session scope denied' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(365,63);
 IF p_action='invite' THEN
 IF s.status::text NOT IN ('planifié','en_cours') OR s.results_published IS TRUE OR coalesce(cardinality(p_candidates),0) NOT BETWEEN 1 AND 100 OR (SELECT count(DISTINCT x) FROM unnest(p_candidates) x)<>cardinality(p_candidates) OR (SELECT count(*) FROM public.belt_exam_candidates WHERE session_id=s.id AND id=ANY(p_candidates))<>cardinality(p_candidates) THEN RAISE EXCEPTION 'Invalid invitation scope' USING ERRCODE='22023';END IF;
 ELSIF p_action='publish' THEN
 IF NOT public.phase383_federal() OR p_candidates IS NOT NULL THEN RAISE EXCEPTION 'Federal declared publication required' USING ERRCODE='42501';END IF;
 IF s.results_published IS TRUE THEN RETURN jsonb_build_object('success',true,'sent',0,'failed',0,'declared',true);END IF;
 IF s.status::text='annulé' OR NOT EXISTS(SELECT 1 FROM public.belt_exam_candidates WHERE session_id=s.id) OR EXISTS(SELECT 1 FROM public.belt_exam_candidates WHERE session_id=s.id AND exam_decision IS NULL) THEN RAISE EXCEPTION 'All results required' USING ERRCODE='22023';END IF;
 ELSE RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';END IF;
 -- Select DB-bound identities only. Never use a caller-supplied email or name.
 WITH eligible AS(
 SELECT c.id AS candidate,a.user_id AS recipient FROM public.belt_exam_candidates c JOIN public.athletes a ON a.id=c.athlete_id
 WHERE c.session_id=s.id AND (p_action='publish' OR (c.id=ANY(p_candidates) AND c.invitation_sent IS NOT TRUE)) AND public.phase391_active(a.user_id) AND a.date_of_birth+interval '18 years'<=CURRENT_DATE
 UNION
 SELECT c.id,h.representative FROM public.belt_exam_candidates c JOIN public.phase391_guardians h ON h.athlete_id=c.athlete_id WHERE c.session_id=s.id AND (p_action='publish' OR (c.id=ANY(p_candidates) AND c.invitation_sent IS NOT TRUE)) AND public.phase391_guard_valid(h)
 ), notified AS (
 INSERT INTO public.notifications(user_id,type,title,message) SELECT recipient,'system',CASE WHEN p_action='invite' THEN 'Convocation sportive disponible' ELSE 'Résultat déclaré disponible' END,'Consultez votre espace privé TKD365.' FROM eligible RETURNING user_id
 ), marked AS (
 UPDATE public.belt_exam_candidates c SET invitation_sent=true,invitation_sent_at=clock_timestamp() WHERE p_action='invite' AND c.id IN (SELECT candidate FROM eligible) RETURNING c.id
 )
 SELECT count(*) INTO n FROM notified;
 IF p_action='publish' THEN
 UPDATE public.belt_exam_candidates SET result_published=true,belt_promoted=false,candidate_status=exam_decision::public.exam_candidate_status WHERE session_id=s.id;
 UPDATE public.belt_exam_sessions SET results_published=true,results_published_at=clock_timestamp(),status='terminé' WHERE id=s.id;
 RETURN jsonb_build_object('success',true,'sent',n,'failed',0,'declared',true);
 END IF;
 SELECT count(*) INTO expected FROM public.belt_exam_candidates WHERE session_id=s.id AND id=ANY(p_candidates) AND invitation_sent IS NOT TRUE;
 RETURN jsonb_build_object('success',true,'sent',n,'failed',expected,'channel','private_in_app');
END $$;
REVOKE ALL ON FUNCTION public.phase392_legacy_action(uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase392_legacy_action(uuid,text,uuid[]) TO authenticated;
-- Legacy schedules are explicitly NOT a certified grade source (phase391_source uses exam_sessions).
-- Exact version and current file existence, never a name/address match.
CREATE OR REPLACE FUNCTION public.phase391_guard_valid(g public.phase391_guardians) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT g.valid_until>=CURRENT_DATE AND public.phase391_active(g.representative)
 AND EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=g.athlete_id AND a.date_of_birth<=CURRENT_DATE AND a.date_of_birth+interval '18 years'>CURRENT_DATE AND a.user_id IS DISTINCT FROM g.representative)
 AND EXISTS(SELECT 1 FROM public.federation_documents d JOIN storage.objects o ON o.bucket_id='federation-documents' AND o.name=d.file_path
 WHERE d.id=g.proof_id AND d.related_id=g.athlete_id AND d.related_entity='guardian_authority' AND d.doc_status::text='actif' AND d.is_latest IS TRUE AND (d.expiry_date IS NULL OR d.expiry_date>=CURRENT_DATE))
 AND EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.guardian_id=g.id AND e.action='approved')
 AND NOT EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.guardian_id=g.id AND e.action='revoked')
$$;
CREATE OR REPLACE FUNCTION public.phase391_can_read(g public.phase391_grades,p_actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase392_subject(g.athlete_id,p_actor) AND EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=g.athlete_id AND a.user_id=g.recipient)
 AND EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.grade_id=g.id AND e.action='approved')
$$;
CREATE FUNCTION public.phase392_consent(g public.phase391_grades,p_actor uuid,p_mandate uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase391_can_read(g,p_actor) AND (
 (p_mandate IS NULL AND p_actor=g.recipient AND EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=g.athlete_id AND a.date_of_birth+interval '18 years'<=CURRENT_DATE))
 OR EXISTS(SELECT 1 FROM public.phase391_guardians h WHERE h.id=p_mandate AND h.athlete_id=g.athlete_id AND h.representative=p_actor AND public.phase391_guard_valid(h)))
$$;

CREATE TABLE public.phase392_keys(
 key_id text PRIMARY KEY CHECK(key_id ~ '^[0-9a-f]{64}$'), spki text NOT NULL,
 proposer uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.phase392_cases(
 id uuid PRIMARY KEY, grade_id uuid NOT NULL REFERENCES public.phase391_grades(id), kind text NOT NULL CHECK(kind IN ('correction','transfer')),
 actor uuid NOT NULL REFERENCES auth.users(id), target uuid REFERENCES auth.users(id), organization uuid REFERENCES public.ligues(id),
 mandate uuid REFERENCES public.phase391_guardians(id), purpose text NOT NULL CHECK(length(btrim(purpose)) BETWEEN 1 AND 500),
 expires_at timestamptz, fingerprint text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((kind='transfer' AND target IS NOT NULL AND organization IS NOT NULL AND expires_at IS NOT NULL) OR
 (kind='correction' AND target IS NULL AND organization IS NULL AND expires_at IS NULL AND mandate IS NULL))
);
CREATE TABLE public.phase392_events(
 id uuid PRIMARY KEY, case_id uuid REFERENCES public.phase392_cases(id), key_id text REFERENCES public.phase392_keys(key_id),
 action text NOT NULL CHECK(action IN ('approve','retire','revoke','accept','withdraw','replace')),
 actor uuid NOT NULL REFERENCES auth.users(id), reason text, replacement uuid REFERENCES public.phase391_grades(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), CHECK((case_id IS NULL)<>(key_id IS NULL)), CHECK((action='replace')=(replacement IS NOT NULL)),
 UNIQUE(case_id,action),UNIQUE(key_id,action)
);
CREATE TABLE public.phase392_anchors(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), grade_id uuid NOT NULL REFERENCES public.phase391_grades(id),
 key_id text NOT NULL REFERENCES public.phase392_keys(key_id), receipt jsonb NOT NULL, digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 created_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(grade_id,key_id)
);
CREATE TABLE public.phase392_access(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid NOT NULL REFERENCES auth.users(id),
 object_id uuid NOT NULL, action text NOT NULL CHECK(action IN ('history','transfer','archive')), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['phase392_keys','phase392_cases','phase392_events','phase392_anchors','phase392_access'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',n);
 EXECUTE format('CREATE TRIGGER phase392_immutable BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase39_no_rewrite()',n);
 END LOOP;
END $$;
CREATE FUNCTION public.phase392_key_state(p_key text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM public.phase392_keys WHERE key_id=p_key) THEN 'not_found'
 WHEN EXISTS(SELECT 1 FROM public.phase392_events WHERE key_id=p_key AND action='revoke') THEN 'revoked'
 WHEN EXISTS(SELECT 1 FROM public.phase392_events WHERE key_id=p_key AND action='retire') THEN 'retired'
 WHEN EXISTS(SELECT 1 FROM public.phase392_events WHERE key_id=p_key AND action='approve') THEN 'active' ELSE 'pending' END
$$;
CREATE FUNCTION public.phase392_key_check(p_key text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN public.phase392_key_state(p_key) IN ('active','retired','revoked') THEN
 jsonb_build_object('status',public.phase392_key_state(p_key),'key_id',p_key,'spki',(SELECT spki FROM public.phase392_keys WHERE key_id=p_key))
 ELSE jsonb_build_object('status','not_found') END
$$;
CREATE FUNCTION public.phase392_target(p_actor uuid,p_org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_profiles u JOIN public.ligues l ON l.id=p_org WHERE u.id=p_actor AND l.status::text='actif' AND u.is_active IS TRUE AND u.role::text='ligue' AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id=p_org::text)
$$;
CREATE FUNCTION public.phase392_federal_actor(p_actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=p_actor AND u.is_active IS TRUE AND (u.is_super_admin IS TRUE OR (u.role::text='federation' AND u.is_independent_organizer IS NOT TRUE)))
$$;
CREATE FUNCTION public.phase392_case_state(c public.phase392_cases) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM public.phase392_events e WHERE e.case_id=c.id AND e.action='withdraw') THEN 'withdrawn'
 WHEN c.kind='correction' THEN CASE WHEN EXISTS(SELECT 1 FROM public.phase392_events e WHERE e.case_id=c.id AND e.action='replace') THEN 'replaced'
 WHEN EXISTS(SELECT 1 FROM public.phase392_events e WHERE e.case_id=c.id AND e.action='approve') THEN 'corrected' ELSE 'pending' END
 WHEN c.expires_at<=clock_timestamp() OR NOT public.phase392_target(c.target,c.organization) OR NOT EXISTS(SELECT 1 FROM public.phase391_grades g WHERE g.id=c.grade_id AND public.phase391_grade_status(g)='current' AND public.phase392_consent(g,c.actor,c.mandate)) THEN 'inactive'
 WHEN EXISTS(SELECT 1 FROM public.phase392_events e WHERE e.case_id=c.id AND e.action='accept') THEN 'accepted' ELSE 'pending' END
$$;
CREATE FUNCTION public.phase392_history(p_athlete uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); a public.athletes; result jsonb;
BEGIN
 IF NOT public.phase391_active(me) THEN RAISE EXCEPTION 'Active account required' USING ERRCODE='42501'; END IF;
 IF p_athlete IS NULL THEN RETURN jsonb_build_object('subjects',coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'name',q.name)) FROM (SELECT n.id,n.name FROM public.athletes n WHERE public.phase392_subject(n.id,me) ORDER BY n.id LIMIT 100) q),'[]'::jsonb)); END IF;
 IF NOT public.phase392_subject(p_athlete,me) THEN RAISE EXCEPTION 'Subject unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.athletes WHERE id=p_athlete;
 INSERT INTO public.phase392_access(actor,object_id,action) VALUES(me,a.id,'history');
 SELECT jsonb_build_object('athlete',jsonb_build_object('name',a.name,'belt',a.belt,'status',a.status,'license',a.license_no),
 'grades',coalesce((SELECT jsonb_agg(q.v) FROM (SELECT jsonb_build_object('id',g.id,'version',g.version,'status',public.phase391_grade_status(g),'grade',g.payload->'target_belt','date',g.payload->'exam_date') v FROM public.phase391_grades g WHERE g.athlete_id=a.id AND public.phase391_can_read(g,me) ORDER BY g.created_at DESC LIMIT 100) q),'[]'::jsonb),
 'declared_grades',coalesce((SELECT jsonb_agg(q.v) FROM (SELECT jsonb_build_object('belt',b.belt,'date',b.exam_date) v FROM public.athlete_belt_history b WHERE b.athlete_id=a.id ORDER BY b.exam_date DESC NULLS LAST LIMIT 100) q),'[]'::jsonb),
 'legacy_exams',coalesce((SELECT jsonb_agg(q.v) FROM (SELECT jsonb_build_object('title',s.title,'date',s.exam_date,'grade',s.target_belt_id,'decision',c.exam_decision) v FROM public.belt_exam_candidates c JOIN public.belt_exam_sessions s ON s.id=c.session_id WHERE c.athlete_id=a.id AND c.result_published IS TRUE AND s.results_published IS TRUE ORDER BY s.exam_date DESC LIMIT 100) q),'[]'::jsonb),
 'transfers',coalesce((SELECT jsonb_agg(q.v) FROM (SELECT jsonb_build_object('from',t.from_club,'to',t.to_club,'date',t.transfer_date) v FROM public.athlete_club_transfers t WHERE t.athlete_id=a.id ORDER BY t.transfer_date DESC LIMIT 100) q),'[]'::jsonb),
 'milestones',coalesce((SELECT jsonb_agg(q.v) FROM (SELECT jsonb_build_object('title',m.title,'date',m.milestone_date,'category',m.category) v FROM public.athlete_milestones m WHERE m.athlete_id=a.id ORDER BY m.milestone_date DESC LIMIT 100) q),'[]'::jsonb),
 'competitions',coalesce((SELECT jsonb_agg(q.v) FROM (SELECT jsonb_build_object('id',r.id,'kind',r.kind,'status',public.phase39_status(r),'competition',r.payload->'competition','date',r.payload->'date') v FROM public.phase39_records r WHERE r.recipient=a.user_id AND (SELECT count(*) FROM public.athletes n WHERE n.user_id=a.user_id)=1 AND EXISTS(SELECT 1 FROM public.phase39_events e WHERE e.record_id=r.id AND e.action='issued') ORDER BY r.created_at DESC LIMIT 100) q),'[]'::jsonb)) INTO result;
 RETURN result;
END $$;

-- One serial order with the prior grade/mandate registry. No user-supplied payload is archived.
CREATE FUNCTION public.phase392_registry(p_operation text,p_id uuid DEFAULT NULL,p_request uuid DEFAULT NULL,p_grade uuid DEFAULT NULL,p_key text DEFAULT NULL,p_spki text DEFAULT NULL,p_target uuid DEFAULT NULL,p_org uuid DEFAULT NULL,p_mandate uuid DEFAULT NULL,p_purpose text DEFAULT NULL,p_expires timestamptz DEFAULT NULL,p_replacement uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=auth.uid(); staff boolean; g public.phase391_grades; c public.phase392_cases; k public.phase392_keys; prior public.phase392_events; anchor public.phase392_anchors; replacement public.phase391_grades; act text; receipt jsonb; state text;
BEGIN
 IF NOT public.phase391_active(me) THEN RAISE EXCEPTION 'Active account required' USING ERRCODE='42501'; END IF;
 staff:=public.phase383_federal();
 PERFORM pg_advisory_xact_lock(365,63);
 IF p_operation='my_mandates' THEN
 RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(jsonb_build_object('id',h.id,'athlete',h.athlete_id,'until',h.valid_until)) FROM public.phase391_guardians h WHERE h.representative=me AND public.phase391_guard_valid(h)),'[]'::jsonb));
 ELSIF p_operation='keys' THEN
 IF NOT staff THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(jsonb_build_object('key',n.key_id,'status',public.phase392_key_state(n.key_id),'spki',n.spki)) FROM public.phase392_keys n),'[]'::jsonb));
 ELSIF p_operation='cases' THEN
 RETURN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(q.v) FROM (SELECT jsonb_build_object('id',n.id,'kind',n.kind,'grade',n.grade_id,'status',public.phase392_case_state(n),'purpose',n.purpose,'target',n.target,'org',n.organization,'expires',n.expires_at,'actor',n.actor) v FROM public.phase392_cases n WHERE staff OR n.actor=me OR (n.target=me AND public.phase392_target(me,n.organization) AND public.phase392_case_state(n) IN ('pending','accepted')) ORDER BY n.created_at DESC LIMIT 100) q),'[]'::jsonb));
 ELSIF p_operation='key_propose' THEN
 IF NOT staff OR p_key IS NULL OR p_spki IS NULL OR length(p_spki)<>60 OR p_spki !~ '^[A-Za-z0-9+/]{59}=$' THEN RAISE EXCEPTION 'Invalid key proposal' USING ERRCODE='22023'; END IF;
 IF length(decode(p_spki,'base64'))<>44 OR substring(decode(p_spki,'base64') for 12)<>decode('302a300506032b6570032100','hex') OR encode(sha256(decode(p_spki,'base64')),'hex') IS DISTINCT FROM p_key OR encode(decode(p_spki,'base64'),'base64') IS DISTINCT FROM p_spki THEN RAISE EXCEPTION 'Invalid Ed25519 SPKI' USING ERRCODE='22023'; END IF;
 INSERT INTO public.phase392_keys(key_id,spki,proposer) VALUES(p_key,p_spki,me) ON CONFLICT DO NOTHING;
 SELECT * INTO k FROM public.phase392_keys WHERE key_id=p_key;
 IF k.proposer IS DISTINCT FROM me OR k.spki IS DISTINCT FROM p_spki THEN RAISE EXCEPTION 'Key conflict' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('key',p_key,'status',public.phase392_key_state(p_key));
 ELSIF p_operation IN ('key_approve','key_retire','key_revoke') THEN
 IF NOT staff OR p_request IS NULL THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 SELECT * INTO k FROM public.phase392_keys WHERE key_id=p_key;
 IF k.key_id IS NULL THEN RAISE EXCEPTION 'Unknown key' USING ERRCODE='22023'; END IF;
 act:=substring(p_operation from 5);
 SELECT * INTO prior FROM public.phase392_events WHERE id=p_request;
 IF prior.id IS NOT NULL THEN IF ROW(prior.key_id,prior.action,prior.actor,prior.reason) IS DISTINCT FROM ROW(p_key,act,me,p_purpose) THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
 ELSE
 IF act='approve' AND (public.phase392_key_state(p_key)<>'pending' OR k.proposer=me OR NOT public.phase392_federal_actor(k.proposer)) THEN RAISE EXCEPTION 'Independent key approval required' USING ERRCODE='42501'; END IF;
 IF act='retire' AND public.phase392_key_state(p_key)<>'active' OR act='revoke' AND public.phase392_key_state(p_key) NOT IN ('active','retired','pending') THEN RAISE EXCEPTION 'Invalid key state' USING ERRCODE='22023'; END IF;
 IF (act='approve' AND p_purpose IS NOT NULL) OR (act<>'approve' AND coalesce(length(btrim(p_purpose)),0) NOT BETWEEN 1 AND 500) THEN RAISE EXCEPTION 'Reason required' USING ERRCODE='22023'; END IF;
 INSERT INTO public.phase392_events(id,key_id,action,actor,reason) VALUES(p_request,p_key,act,me,p_purpose);
 END IF;
 RETURN jsonb_build_object('key',p_key,'status',public.phase392_key_state(p_key));
 ELSIF p_operation='archive_prepare' THEN
 SELECT * INTO g FROM public.phase391_grades WHERE id=p_grade;
 IF g.id IS NULL OR NOT (staff OR public.phase391_can_read(g,me)) OR public.phase391_grade_status(g)<>'current' OR public.phase392_key_state(p_key)<>'active' THEN RAISE EXCEPTION 'Archive unavailable' USING ERRCODE='42501'; END IF;
 receipt:=jsonb_build_object('id',g.id,'kind','diplome_grade','version',g.version,'status','current','fingerprint',public.phase391_fingerprint(g),'token',g.token,'payload',g.payload,'issued_at',(SELECT e.created_at FROM public.phase391_events e WHERE e.grade_id=g.id AND e.action='approved'));
 INSERT INTO public.phase392_anchors(grade_id,key_id,receipt,digest,created_by) VALUES(g.id,p_key,receipt,public.phase391_digest(receipt),me) ON CONFLICT(grade_id,key_id) DO NOTHING;
 SELECT * INTO anchor FROM public.phase392_anchors WHERE grade_id=g.id AND key_id=p_key;
 IF anchor.digest IS DISTINCT FROM public.phase391_digest(receipt) THEN RAISE EXCEPTION 'Archive conflict' USING ERRCODE='40001'; END IF;
 INSERT INTO public.phase392_access(actor,object_id,action) VALUES(me,anchor.id,'archive');
 RETURN receipt||jsonb_build_object('anchor',anchor.id,'anchor_digest',anchor.digest,'anchor_content',replace(encode(convert_to(anchor.receipt::text,'UTF8'),'base64'),chr(10),''));
 ELSIF p_operation='mandate_withdraw' THEN
 IF p_request IS NULL OR coalesce(length(btrim(p_purpose)),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Reason required' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase391_guardians h WHERE h.id=p_id AND h.representative=me) THEN RAISE EXCEPTION 'Mandate unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO public.phase391_events(id,guardian_id,action,actor,reason) VALUES(p_request,p_id,'revoked',me,p_purpose) ON CONFLICT DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM public.phase391_events e WHERE e.guardian_id=p_id AND e.action='revoked') THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('id',p_id,'status','withdrawn');
 ELSIF p_operation IN ('transfer_propose','correction_propose') THEN
 SELECT * INTO g FROM public.phase391_grades WHERE id=p_grade;
 IF g.id IS NULL OR p_request IS NULL OR coalesce(length(btrim(p_purpose)),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid case' USING ERRCODE='22023'; END IF;
 IF p_operation='transfer_propose' THEN
 IF NOT public.phase392_consent(g,me,p_mandate) OR public.phase391_grade_status(g)<>'current' OR NOT public.phase392_target(p_target,p_org) OR p_target=me OR p_expires IS NULL OR p_expires<=clock_timestamp() OR p_expires>clock_timestamp()+interval '7 days' THEN RAISE EXCEPTION 'Scoped consent required' USING ERRCODE='42501'; END IF;
 ELSE
 IF NOT staff OR public.phase391_grade_status(g) NOT IN ('current','superseded') OR p_target IS NOT NULL OR p_org IS NOT NULL OR p_mandate IS NOT NULL OR p_expires IS NOT NULL THEN RAISE EXCEPTION 'Federal correction required' USING ERRCODE='42501'; END IF;
 END IF;
 INSERT INTO public.phase392_cases(id,grade_id,kind,actor,target,organization,mandate,purpose,expires_at,fingerprint) VALUES(p_request,g.id,split_part(p_operation,'_',1),me,p_target,p_org,p_mandate,p_purpose,p_expires,public.phase391_fingerprint(g)) ON CONFLICT DO NOTHING;
 SELECT * INTO c FROM public.phase392_cases WHERE id=p_request;
 IF ROW(c.grade_id,c.kind,c.actor,c.target,c.organization,c.mandate,c.purpose,c.expires_at) IS DISTINCT FROM ROW(g.id,split_part(p_operation,'_',1),me,p_target,p_org,p_mandate,p_purpose,p_expires) THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('id',c.id,'status',public.phase392_case_state(c));
 ELSE
 SELECT * INTO c FROM public.phase392_cases WHERE id=p_id;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO g FROM public.phase391_grades WHERE id=c.grade_id;
 state:=public.phase392_case_state(c);
 IF p_operation='transfer_read' THEN
 IF c.kind<>'transfer' OR c.target IS DISTINCT FROM me OR state<>'accepted' THEN RAISE EXCEPTION 'Transfer unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO public.phase392_access(actor,object_id,action) VALUES(me,c.id,'transfer');
 RETURN jsonb_build_object('id',c.id,'status',state,'kind','diplome_grade','version',g.version,'fingerprint',c.fingerprint,'token',g.token,'payload',g.payload);
 END IF;
 IF p_request IS NULL THEN RAISE EXCEPTION 'Request required' USING ERRCODE='22023'; END IF;
 act:=CASE p_operation WHEN 'transfer_accept' THEN 'accept' WHEN 'case_withdraw' THEN 'withdraw' WHEN 'correction_approve' THEN 'approve' WHEN 'correction_replace' THEN 'replace' ELSE NULL END;
 IF act IS NULL THEN RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023'; END IF;
 IF act='accept' AND (c.kind<>'transfer' OR c.target IS DISTINCT FROM me OR state NOT IN ('pending','accepted')) OR act='withdraw' AND NOT (staff OR c.actor=me) OR act IN ('approve','replace') AND (c.kind<>'correction' OR NOT staff OR c.actor=me OR NOT public.phase392_federal_actor(c.actor)) THEN RAISE EXCEPTION 'Case authority denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM public.phase392_events WHERE id=p_request;
 IF prior.id IS NOT NULL THEN IF ROW(prior.case_id,prior.action,prior.actor,prior.replacement) IS DISTINCT FROM ROW(c.id,act,me,p_replacement) THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='40001'; END IF;
 ELSE
 IF act='approve' THEN
 IF state<>'pending' OR public.phase391_grade_status(g) NOT IN ('current','superseded') OR c.fingerprint IS DISTINCT FROM public.phase391_fingerprint(g) THEN RAISE EXCEPTION 'Correction conflict' USING ERRCODE='40001'; END IF;
 PERFORM public.phase391_registry('revoke',p_id=>g.id,p_request=>gen_random_uuid(),p_digest=>c.fingerprint,p_reason=>c.purpose);
 ELSIF act='replace' THEN
 SELECT * INTO replacement FROM public.phase391_grades WHERE id=p_replacement;
 IF state<>'corrected' OR replacement.id IS NULL OR replacement.candidate_id IS DISTINCT FROM g.candidate_id OR replacement.athlete_id IS DISTINCT FROM g.athlete_id OR replacement.version<=g.version OR replacement.source_hash=g.source_hash OR public.phase391_grade_status(replacement)<>'current' THEN RAISE EXCEPTION 'Verified replacement required' USING ERRCODE='40001'; END IF;
 ELSIF act='withdraw' AND state IN ('corrected','replaced') THEN RAISE EXCEPTION 'Correction is immutable' USING ERRCODE='40001';
 END IF;
 INSERT INTO public.phase392_events(id,case_id,action,actor,replacement) VALUES(p_request,c.id,act,me,p_replacement);
 END IF;
 RETURN jsonb_build_object('id',c.id,'status',public.phase392_case_state(c));
 END IF;
END $$;
CREATE FUNCTION public.phase392_reissue_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.phase392_cases c JOIN public.phase391_grades old_grade ON old_grade.id=c.grade_id
 JOIN public.phase392_events e ON e.case_id=c.id AND e.action='approve' WHERE c.kind='correction' AND old_grade.candidate_id=NEW.candidate_id AND old_grade.source_hash=NEW.source_hash)
 THEN RAISE EXCEPTION 'Corrected source required before reissue' USING ERRCODE='40001'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase392_reissue_guard BEFORE INSERT ON public.phase391_grades FOR EACH ROW EXECUTE FUNCTION public.phase392_reissue_guard();
REVOKE ALL ON FUNCTION public.phase392_reissue_guard() FROM PUBLIC,anon,authenticated,service_role;
-- Public proof only, never the archived payload. Retired keys remain historical, revoked keys do not.
CREATE FUNCTION public.phase392_anchor_check(p_anchor uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT jsonb_build_object('status',public.phase391_grade_status(g),'key_status',public.phase392_key_state(a.key_id),'key_id',a.key_id,'digest',a.digest,'fingerprint',public.phase391_fingerprint(g)) FROM public.phase392_anchors a JOIN public.phase391_grades g ON g.id=a.grade_id WHERE a.id=p_anchor),'{"status":"not_found"}'::jsonb)
$$;
REVOKE ALL ON FUNCTION public.phase392_consent(public.phase391_grades,uuid,uuid),public.phase392_key_state(text),public.phase392_key_check(text),public.phase392_target(uuid,uuid),public.phase392_federal_actor(uuid),public.phase392_case_state(public.phase392_cases),public.phase392_history(uuid),public.phase392_registry(text,uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,timestamptz,uuid),public.phase392_anchor_check(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase392_history(uuid),public.phase392_registry(text,uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,timestamptz,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.phase392_key_check(text),public.phase392_anchor_check(uuid) TO anon,authenticated;
COMMIT;
