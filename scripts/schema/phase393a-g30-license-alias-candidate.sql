-- G30: candidate only. No import/backfill from live data.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects) THEN
  RAISE EXCEPTION 'G30 candidate requires separately reviewed alias reconciliation for existing G29 effects';
 END IF;
END $$;

-- One sealed observation per exact former value/source. Do NOT impose a unique
-- owner on a normalized historical value: ambiguous history must remain visible.
CREATE TABLE public.phase393a_license_aliases (
 case_id uuid NOT NULL REFERENCES public.phase393a_license_correction_effects(case_id) ON DELETE RESTRICT,
 source_kind text NOT NULL CHECK(source_kind IN ('athlete','registry')),
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 alias_number text NOT NULL CHECK(btrim(alias_number)<>''),
 alias_key text NOT NULL CHECK(alias_key=lower(btrim(alias_number))),
 successor_number text NOT NULL CHECK(alias_number<>successor_number),
 effect_sha256 text NOT NULL CHECK(effect_sha256 ~ '^[0-9a-f]{64}$'),
 recorded_at timestamptz NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(case_id,source_kind)
);
ALTER TABLE public.phase393a_license_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_aliases FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_alias_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_aliases FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE INDEX phase393a_alias_key_idx ON public.phase393a_license_aliases(alias_key);
CREATE INDEX phase393a_alias_subject_idx ON public.phase393a_license_aliases(athlete_id,recorded_at DESC);

CREATE FUNCTION public.phase393a_alias_digest(a public.phase393a_license_aliases) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
 'license_alias_v1',a.case_id,a.source_kind,a.athlete_id,a.federation_id,a.alias_number,a.alias_key,a.successor_number,a.effect_sha256,a.recorded_at)::text,'UTF8')),'hex')
$$;
REVOKE ALL ON FUNCTION public.phase393a_alias_digest(public.phase393a_license_aliases) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_alias_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e public.phase393a_license_correction_effects; v text;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO e FROM public.phase393a_license_correction_effects WHERE case_id=NEW.case_id;
 IF NOT FOUND OR e.applied_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_license_federal_actor(e.federation_id) OR e.payload_sha256 IS DISTINCT FROM public.phase393a_correction_digest(e) THEN
  RAISE EXCEPTION 'Authentic correction effect required' USING ERRCODE='42501';
 END IF;
 v:=CASE NEW.source_kind WHEN 'athlete' THEN e.previous_number WHEN 'registry' THEN e.previous_registry_number END;
 IF v IS NULL OR btrim(v)='' OR v=e.new_number THEN RAISE EXCEPTION 'No distinct historical alias' USING ERRCODE='23514'; END IF;
 NEW.athlete_id:=e.athlete_id; NEW.federation_id:=e.federation_id; NEW.alias_number:=v; NEW.alias_key:=lower(btrim(v));
 NEW.successor_number:=e.new_number; NEW.effect_sha256:=e.payload_sha256; NEW.recorded_at:=e.applied_at;
 NEW.payload_sha256:=public.phase393a_alias_digest(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_alias_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_alias_guard BEFORE INSERT ON public.phase393a_license_aliases FOR EACH ROW EXECUTE FUNCTION public.phase393a_alias_guard();

CREATE FUNCTION public.phase393a_record_aliases() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.previous_number IS NOT NULL AND btrim(NEW.previous_number)<>'' AND NEW.previous_number<>NEW.new_number THEN
  INSERT INTO public.phase393a_license_aliases(case_id,source_kind) VALUES(NEW.case_id,'athlete');
 END IF;
 IF NEW.previous_registry_number IS NOT NULL AND btrim(NEW.previous_registry_number)<>'' AND NEW.previous_registry_number<>NEW.new_number THEN
  INSERT INTO public.phase393a_license_aliases(case_id,source_kind) VALUES(NEW.case_id,'registry');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_record_aliases() FROM PUBLIC,anon,authenticated,service_role;
-- Alphabetically after G29 apply_effect: failure of either trigger rolls back both.
CREATE TRIGGER phase393a_g30_record_aliases AFTER INSERT ON public.phase393a_license_correction_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_record_aliases();

CREATE VIEW public.phase393a_verified_license_aliases WITH (security_invoker=true) AS
 SELECT a.* FROM public.phase393a_license_aliases a
 JOIN public.phase393a_license_correction_effects e ON e.case_id=a.case_id
 WHERE a.athlete_id=e.athlete_id AND a.federation_id=e.federation_id AND a.effect_sha256=e.payload_sha256
 AND a.successor_number=e.new_number AND a.recorded_at=e.applied_at
 AND a.alias_number=CASE a.source_kind WHEN 'athlete' THEN e.previous_number WHEN 'registry' THEN e.previous_registry_number END
 AND e.payload_sha256=public.phase393a_correction_digest(e) AND a.payload_sha256=public.phase393a_alias_digest(a);
REVOKE ALL ON public.phase393a_verified_license_aliases FROM PUBLIC,anon,authenticated,service_role;

-- Include all plausible historical owners in collision checks, even unsealed observations.
-- There is no automatic promotion of G28 evidence to a verified alias.
CREATE VIEW public.phase393a_license_identity_candidates WITH (security_invoker=true) AS
 SELECT a.id AS athlete_id,lower(btrim(a.license_no)) AS number_key,'observed_current'::text AS source_kind FROM public.athletes a WHERE btrim(a.license_no)<>''
 UNION ALL SELECT n.athlete_id,lower(btrim(n.license_no)),'registry' FROM public.phase393a_national_license_numbers n
 UNION ALL SELECT h.athlete_id,lower(btrim(h.previous_license)),'history' FROM public.phase393a_license_history h WHERE btrim(h.previous_license)<>''
 UNION ALL SELECT h.athlete_id,lower(btrim(h.observed_license)),'history' FROM public.phase393a_license_history h WHERE btrim(h.observed_license)<>''
 UNION ALL SELECT s.athlete_id,lower(btrim(s.license_no)),'season' FROM public.phase393a_season_licenses s
 UNION ALL SELECT a.athlete_id,a.alias_key,'alias' FROM public.phase393a_license_aliases a
 UNION ALL SELECT e.athlete_id,lower(btrim(e.previous_number)),'effect' FROM public.phase393a_license_correction_effects e WHERE btrim(e.previous_number)<>''
 UNION ALL SELECT e.athlete_id,lower(btrim(e.previous_registry_number)),'effect' FROM public.phase393a_license_correction_effects e WHERE btrim(e.previous_registry_number)<>'';
REVOKE ALL ON public.phase393a_license_identity_candidates FROM PUBLIC,anon,authenticated,service_role;

-- Minimal audit of internal federal resolution/verification. A SHA-256 of a number
-- is not anonymization: all audit rows remain closed.
CREATE TABLE public.phase393a_license_lookup_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 operation text NOT NULL CHECK(operation IN ('resolve','verify')),
 query_sha256 text NOT NULL CHECK(query_sha256 ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK(outcome IN ('resolved','verified','unavailable')),
 athlete_id uuid REFERENCES public.athletes(id) ON DELETE RESTRICT,
 recorded_at timestamptz NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK((outcome='resolved')=(athlete_id IS NOT NULL)),
 CHECK((operation='resolve' AND outcome IN ('resolved','unavailable')) OR (operation='verify' AND outcome IN ('verified','unavailable')))
);
ALTER TABLE public.phase393a_license_lookup_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_lookup_audit FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_lookup_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_lookup_audit FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_lookup_digest(a public.phase393a_license_lookup_audit) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_lookup_v1',a.id,a.federation_id,a.actor_id,a.operation,a.query_sha256,a.outcome,a.athlete_id,a.recorded_at)::text,'UTF8')),'hex')
$$;
REVOKE ALL ON FUNCTION public.phase393a_lookup_digest(public.phase393a_license_lookup_audit) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_lookup_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
BEGIN
 IF NOT public.phase393a_license_federal_actor(NEW.federation_id) THEN RAISE EXCEPTION 'Federal lookup scope denied' USING ERRCODE='42501'; END IF;
 NEW.actor_id:=auth.uid(); NEW.recorded_at:=clock_timestamp();
 NEW.payload_sha256:=public.phase393a_lookup_digest(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_lookup_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_lookup_guard BEFORE INSERT ON public.phase393a_license_lookup_audit FOR EACH ROW EXECUTE FUNCTION public.phase393a_lookup_guard();

-- Check and lock active federal scope for the duration of each internal operation.
CREATE FUNCTION public.phase393a_g30_federal_scope(p_federation uuid) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.phase393a_federal_authority fa JOIN public.user_profiles u ON u.id=fa.actor_id JOIN public.federations f ON f.id=fa.federation_id
 WHERE fa.actor_id=auth.uid() AND fa.federation_id=p_federation AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND f.is_active IS TRUE
 FOR SHARE OF fa,u,f;
 IF NOT FOUND THEN RAISE EXCEPTION 'Federal license scope denied' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g30_federal_scope(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.phase393a_resolve_license_identity(p_federation uuid,p_number text) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE k text:=lower(btrim(p_number)); owner uuid; n integer; result jsonb:=jsonb_build_object('status','unavailable'); current_no text; registry_no text; registry_fed uuid; outcome text:='unavailable'; proven boolean;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 PERFORM public.phase393a_g30_federal_scope(p_federation);
 IF k IS NULL OR length(k) NOT BETWEEN 1 AND 512 THEN RAISE EXCEPTION 'Invalid lookup input' USING ERRCODE='22023'; END IF;
 SELECT count(*),min(x.athlete_id::text)::uuid INTO n,owner FROM (SELECT DISTINCT c.athlete_id FROM public.phase393a_license_identity_candidates c WHERE c.number_key=k)x;
 IF n=1 THEN
  -- A historically scoped number must not disclose a subject who has moved outside the current federation.
  SELECT a.license_no INTO current_no FROM public.athletes a JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id
  WHERE a.id=owner AND l.federation_id=p_federation AND b.status::text='actif' AND l.status::text='actif' FOR SHARE OF a,b,l;
  IF FOUND THEN
   SELECT g.license_no,g.federation_id INTO registry_no,registry_fed FROM public.phase393a_national_license_numbers g WHERE g.athlete_id=owner;
   proven:=(registry_no IS NOT NULL AND registry_fed=p_federation AND lower(btrim(registry_no))=k AND registry_no=current_no)
    OR EXISTS(SELECT 1 FROM public.phase393a_verified_license_aliases v WHERE v.athlete_id=owner AND v.federation_id=p_federation AND v.alias_key=k)
    OR EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.athlete_id=owner AND e.federation_id=p_federation AND e.new_number=current_no AND lower(btrim(e.new_number))=k AND e.payload_sha256=public.phase393a_correction_digest(e));
   -- A sealed legacy correction may identify the subject, but is not itself an issuance.
   IF proven AND btrim(current_no)<>'' AND (registry_no IS NULL OR (registry_no=current_no AND registry_fed=p_federation))
     AND (SELECT count(DISTINCT c.athlete_id) FROM public.phase393a_license_identity_candidates c WHERE c.number_key=lower(btrim(current_no)))=1
   THEN
    outcome:='resolved';
    result:=jsonb_build_object('status',outcome,'athlete_id',owner,'current_number',current_no,'registered',registry_no IS NOT NULL,'lookup_kind',CASE WHEN lower(btrim(current_no))=k THEN 'current' ELSE 'historical_alias' END);
   END IF;
  END IF;
 END IF;
 INSERT INTO public.phase393a_license_lookup_audit(federation_id,operation,query_sha256,outcome,athlete_id)
 VALUES(p_federation,'resolve',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('resolve_v1',p_federation,k)::text,'UTF8')),'hex'),outcome,CASE WHEN outcome='resolved' THEN owner END);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_resolve_license_identity(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Direct privileged issuance inserts also participate in the common number lock.
CREATE TRIGGER phase393a_g30_season_number_lock BEFORE INSERT ON public.phase393a_season_licenses FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();

-- Reproduce the original issuance calculation, never rewrite an issued snapshot.
CREATE FUNCTION public.phase393a_issuance_digest(s public.phase393a_season_licenses) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_issuance_v1',s.id,s.authorized_request_id,s.athlete_id,s.season_id,s.club_id,s.ligue_id,s.federation_id,s.license_no,s.valid_from,s.valid_until,s.issued_by,s.issued_at,r.decisions_sha256)::text,'UTF8')),'hex')
 FROM public.phase393a_license_authorized_registry r
 WHERE r.request_id=s.authorized_request_id AND r.athlete_id=s.athlete_id AND r.season_id=s.season_id AND r.club_id=s.club_id AND r.ligue_id=s.ligue_id AND r.federation_id=s.federation_id
$$;
REVOKE ALL ON FUNCTION public.phase393a_issuance_digest(public.phase393a_season_licenses) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_verify_historical_license(p_federation uuid,p_license uuid,p_number text,p_receipt_sha256 text) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s public.phase393a_season_licenses; result jsonb:=jsonb_build_object('status','unavailable'); outcome text:='unavailable';
BEGIN
 PERFORM public.phase393a_g30_federal_scope(p_federation);
 IF p_license IS NULL OR p_number IS NULL OR length(p_number) NOT BETWEEN 1 AND 512 OR p_receipt_sha256 IS NULL OR p_receipt_sha256 !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid verification input' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM public.phase393a_season_licenses WHERE id=p_license AND federation_id=p_federation AND license_no=p_number;
 IF FOUND AND EXISTS(SELECT 1 FROM public.phase393a_license_issuance_receipts z WHERE z.license_id=s.id AND z.request_id=s.authorized_request_id AND z.issued_by=s.issued_by AND z.payload_sha256=p_receipt_sha256 AND z.payload_sha256=public.phase393a_issuance_digest(s)) THEN
  outcome:='verified';
  result:=jsonb_build_object('status',outcome,'license_id',s.id,'issued_number',s.license_no,'valid_from',s.valid_from,'valid_until',s.valid_until,'period',CASE WHEN CURRENT_DATE<s.valid_from THEN 'not_started' WHEN CURRENT_DATE>s.valid_until THEN 'elapsed' ELSE 'within_dates' END,'current_entitlement_verified',false);
 END IF;
 INSERT INTO public.phase393a_license_lookup_audit(federation_id,operation,query_sha256,outcome)
 VALUES(p_federation,'verify',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('verify_v1',p_federation,p_license,p_number,p_receipt_sha256)::text,'UTF8')),'hex'),outcome);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_verify_historical_license(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- Passport projection is keyed exclusively by UUID, with the existing active
-- subject/guardian authorization. Never resolve a passport by an untrusted number.
CREATE FUNCTION public.phase393a_passport_license_lineage(p_athlete uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.phase392_subject(p_athlete,auth.uid()) THEN RAISE EXCEPTION 'Subject unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('athlete_id',a.id,'current_number',a.license_no,
 'aliases',coalesce((SELECT jsonb_agg(q.v ORDER BY q.recorded_at DESC,q.source_kind,q.case_id) FROM (SELECT v.recorded_at,v.source_kind,v.case_id,jsonb_build_object('case_id',v.case_id,'source',v.source_kind,'number',v.alias_number,'successor_at_correction',v.successor_number,'recorded_at',v.recorded_at,'seal',v.payload_sha256) v FROM public.phase393a_verified_license_aliases v WHERE v.athlete_id=a.id ORDER BY v.recorded_at DESC,v.source_kind,v.case_id LIMIT 100)q),'[]'::jsonb),
 'season_licenses',coalesce((SELECT jsonb_agg(q.v ORDER BY q.issued_at DESC,q.id) FROM (SELECT s.issued_at,s.id,jsonb_build_object('id',s.id,'number',s.license_no,'from',s.valid_from,'until',s.valid_until,'seal',z.payload_sha256) v FROM public.phase393a_season_licenses s JOIN public.phase393a_license_issuance_receipts z ON z.license_id=s.id AND z.request_id=s.authorized_request_id AND z.issued_by=s.issued_by AND z.payload_sha256=public.phase393a_issuance_digest(s) WHERE s.athlete_id=a.id ORDER BY s.issued_at DESC,s.id LIMIT 100)q),'[]'::jsonb),
 'alias_limit',100,'license_limit',100) INTO result FROM public.athletes a WHERE a.id=p_athlete;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_passport_license_lineage(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Administrative cancellation requires a documented real blocker and a second,
-- distinct active federal actor. Neither G28 approvals nor G29 effects are altered.
CREATE TABLE public.phase393a_license_cancellation_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_id uuid NOT NULL REFERENCES public.phase393a_license_correction_cases(id) ON DELETE RESTRICT,
 blocker text NOT NULL CHECK(blocker IN ('context_changed','registry_mismatch','number_unavailable')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 requested_at timestamptz NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE public.phase393a_license_cancellation_decisions (
 cancellation_id uuid PRIMARY KEY REFERENCES public.phase393a_license_cancellation_requests(id) ON DELETE RESTRICT,
 decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 decided_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 decided_at timestamptz NOT NULL,
 blocker_at_decision text CHECK(blocker_at_decision IN ('context_changed','registry_mismatch','number_unavailable')),
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.phase393a_license_cancellation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_license_cancellation_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_cancellation_requests,public.phase393a_license_cancellation_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_cancel_request_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_cancellation_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_cancel_decision_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_cancellation_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_cancel_request_lock BEFORE INSERT ON public.phase393a_license_cancellation_requests FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE TRIGGER phase393a_cancel_decision_lock BEFORE INSERT ON public.phase393a_license_cancellation_decisions FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE INDEX phase393a_cancel_case_idx ON public.phase393a_license_cancellation_requests(case_id);

-- The same blocker predicates as G29, with current identity/territory locked.
-- Scope is checked by the calling guards before this private diagnostic runs.
CREATE FUNCTION public.phase393a_g30_correction_blocker(c public.phase393a_license_correction_cases) RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE subject_row public.athletes; club_row public.clubs; league_row public.ligues; fed_row public.federations; n public.phase393a_national_license_numbers;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO subject_row FROM public.athletes WHERE id=c.athlete_id FOR SHARE;
 SELECT * INTO club_row FROM public.clubs WHERE id=subject_row.club_id FOR SHARE;
 SELECT * INTO league_row FROM public.ligues WHERE id=club_row.ligue_id FOR SHARE;
 SELECT * INTO fed_row FROM public.federations WHERE id=league_row.federation_id FOR SHARE;
 IF subject_row.id IS NULL OR club_row.id IS DISTINCT FROM c.club_id OR league_row.id IS DISTINCT FROM c.ligue_id OR fed_row.id IS DISTINCT FROM c.federation_id OR subject_row.license_no IS DISTINCT FROM c.observed_number OR club_row.status::text IS DISTINCT FROM 'actif' OR league_row.status::text IS DISTINCT FROM 'actif' OR fed_row.is_active IS NOT TRUE THEN RETURN 'context_changed'; END IF;
 SELECT * INTO n FROM public.phase393a_national_license_numbers WHERE athlete_id=c.athlete_id FOR SHARE;
 IF FOUND AND n.federation_id<>c.federation_id THEN RETURN 'registry_mismatch'; END IF;
 IF public.phase393a_number_retired(c.proposed_number)
 OR EXISTS(SELECT 1 FROM public.athletes a WHERE a.id<>c.athlete_id AND lower(btrim(a.license_no))=lower(c.proposed_number))
 OR EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers x WHERE x.athlete_id<>c.athlete_id AND lower(x.license_no)=lower(c.proposed_number))
 OR EXISTS(SELECT 1 FROM public.phase393a_license_history h WHERE h.athlete_id<>c.athlete_id AND (lower(btrim(h.previous_license))=lower(c.proposed_number) OR lower(btrim(h.observed_license))=lower(c.proposed_number)))
 OR EXISTS(SELECT 1 FROM public.phase393a_season_licenses s WHERE s.athlete_id<>c.athlete_id AND lower(btrim(s.license_no))=lower(c.proposed_number))
 OR EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.athlete_id=c.athlete_id AND (e.previous_number=c.proposed_number OR e.previous_registry_number=c.proposed_number))
 THEN RETURN 'number_unavailable'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g30_correction_blocker(public.phase393a_license_correction_cases) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.phase393a_g30_cancellation_state(p_case uuid) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE
 WHEN EXISTS(SELECT 1 FROM public.phase393a_license_cancellation_requests r JOIN public.phase393a_license_cancellation_decisions d ON d.cancellation_id=r.id WHERE r.case_id=p_case AND d.decision='approved') THEN 'cancelled'
 WHEN EXISTS(SELECT 1 FROM public.phase393a_license_cancellation_requests r WHERE r.case_id=p_case AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_cancellation_decisions d WHERE d.cancellation_id=r.id)) THEN 'cancellation_pending'
 ELSE NULL END
$$;
REVOKE ALL ON FUNCTION public.phase393a_g30_cancellation_state(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_g30_cancellation_request_digest(r public.phase393a_license_cancellation_requests) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('license_cancellation_request_v1',r.id,r.case_id,r.blocker,r.reason,r.evidence_sha256,r.requested_by,r.requested_at,
 c.athlete_id,c.federation_id,c.club_id,c.ligue_id,c.observed_number,c.proposed_number,c.reason,c.evidence_sha256,c.requested_by,c.requested_at,
 (SELECT jsonb_agg(jsonb_build_array(d.step,d.actor_id,d.decision,d.reason,d.decided_at) ORDER BY d.step) FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id))::text,'UTF8')),'hex')
 FROM public.phase393a_license_correction_cases c WHERE c.id=r.case_id
$$;
REVOKE ALL ON FUNCTION public.phase393a_g30_cancellation_request_digest(public.phase393a_license_cancellation_requests) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_g30_cancel_request_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_license_correction_cases; blocker_now text;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO c FROM public.phase393a_license_correction_cases WHERE id=NEW.case_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction unavailable' USING ERRCODE='42501'; END IF;
 PERFORM public.phase393a_g30_federal_scope(c.federation_id);
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects WHERE case_id=c.id) OR public.phase393a_g30_cancellation_state(c.id) IS NOT NULL OR (SELECT count(*) FROM public.phase393a_license_correction_decisions WHERE case_id=c.id AND decision='approved')<>3 THEN RAISE EXCEPTION 'Cancellation requires unexecuted approved case' USING ERRCODE='23514'; END IF;
 blocker_now:=public.phase393a_g30_correction_blocker(c);
 IF blocker_now IS NULL THEN RAISE EXCEPTION 'Correction is executable' USING ERRCODE='23514'; END IF;
 NEW.blocker:=blocker_now; NEW.requested_by:=auth.uid(); NEW.requested_at:=clock_timestamp(); NEW.payload_sha256:=public.phase393a_g30_cancellation_request_digest(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g30_cancel_request_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g30_cancel_request_guard BEFORE INSERT ON public.phase393a_license_cancellation_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_g30_cancel_request_guard();
CREATE FUNCTION public.phase393a_g30_cancellation_decision_digest(d public.phase393a_license_cancellation_decisions) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('license_cancellation_decision_v1',r.id,r.payload_sha256,d.decision,d.reason,d.decided_by,d.decided_at,d.blocker_at_decision)::text,'UTF8')),'hex')
 FROM public.phase393a_license_cancellation_requests r WHERE r.id=d.cancellation_id
$$;
REVOKE ALL ON FUNCTION public.phase393a_g30_cancellation_decision_digest(public.phase393a_license_cancellation_decisions) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_g30_cancel_decision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE r public.phase393a_license_cancellation_requests; c public.phase393a_license_correction_cases; blocker_now text;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO r FROM public.phase393a_license_cancellation_requests WHERE id=NEW.cancellation_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cancellation unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM public.phase393a_license_correction_cases WHERE id=r.case_id FOR UPDATE;
 PERFORM public.phase393a_g30_federal_scope(c.federation_id);
 IF r.requested_by=auth.uid() THEN RAISE EXCEPTION 'Independent cancellation decision required' USING ERRCODE='42501'; END IF;
 IF r.payload_sha256 IS DISTINCT FROM public.phase393a_g30_cancellation_request_digest(r) OR EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects WHERE case_id=c.id)
 OR public.phase393a_g30_cancellation_state(c.id) IS DISTINCT FROM 'cancellation_pending' OR EXISTS(SELECT 1 FROM public.phase393a_license_cancellation_decisions WHERE cancellation_id=r.id) THEN RAISE EXCEPTION 'Cancellation no longer open' USING ERRCODE='23514'; END IF;
 blocker_now:=public.phase393a_g30_correction_blocker(c);
 IF NEW.decision='approved' AND blocker_now IS DISTINCT FROM r.blocker THEN RAISE EXCEPTION 'Cancellation blocker changed or resolved' USING ERRCODE='23514'; END IF;
 NEW.decided_by:=auth.uid(); NEW.decided_at:=clock_timestamp(); NEW.blocker_at_decision:=blocker_now;
 NEW.payload_sha256:=public.phase393a_g30_cancellation_decision_digest(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g30_cancel_decision_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g30_cancel_decision_guard BEFORE INSERT ON public.phase393a_license_cancellation_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_g30_cancel_decision_guard();

-- Freeze execution during a cancellation review; final cancellation is terminal.
CREATE FUNCTION public.phase393a_g30_effect_cancellation_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF public.phase393a_g30_cancellation_state(NEW.case_id) IS NOT NULL THEN RAISE EXCEPTION 'Correction blocked by cancellation circuit' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g30_effect_cancellation_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_a00_effect_cancellation_guard BEFORE INSERT ON public.phase393a_license_correction_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_g30_effect_cancellation_guard();

-- No fresh authorization is inherited; the new club can submit a new G28 case.
CREATE OR REPLACE FUNCTION public.phase393a_license_correction_case_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.requested_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_club_territorial_clearance(NEW.club_id,NEW.ligue_id) OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.role::text='club') THEN RAISE EXCEPTION 'Correction request authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id WHERE a.id=NEW.athlete_id AND c.id=NEW.club_id AND l.id=NEW.ligue_id AND f.id=NEW.federation_id AND a.license_no IS NOT DISTINCT FROM NEW.observed_number AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE FOR UPDATE OF a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction identity mismatch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_cases q WHERE q.athlete_id=NEW.athlete_id
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=q.id AND d.decision='rejected')
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.case_id=q.id)
 AND public.phase393a_g30_cancellation_state(q.id) IS DISTINCT FROM 'cancelled') THEN RAISE EXCEPTION 'Existing correction case' USING ERRCODE='23505'; END IF;
 NEW.requested_at:=clock_timestamp(); RETURN NEW;
END $$;
CREATE OR REPLACE VIEW public.phase393a_license_correction_status WITH (security_invoker=true) AS
 SELECT c.id AS case_id,c.athlete_id,c.federation_id,
 CASE WHEN e.case_id IS NOT NULL THEN 'applied'
 WHEN public.phase393a_g30_cancellation_state(c.id) IS NOT NULL THEN public.phase393a_g30_cancellation_state(c.id)
 WHEN EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id AND d.decision='rejected') THEN 'rejected'
 WHEN (SELECT count(*) FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id AND d.decision='approved')=3 THEN 'authorized'
 ELSE 'pending' END AS status,e.applied_at,e.payload_sha256
 FROM public.phase393a_license_correction_cases c LEFT JOIN public.phase393a_license_correction_effects e ON e.case_id=c.id;

-- Extend the already authorized subject history, preserving its entire prior payload/grants.
CREATE OR REPLACE FUNCTION public.phase392_history(p_athlete uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
 RETURN result||jsonb_build_object('license_lineage',public.phase393a_passport_license_lineage(a.id));
END $$;
COMMIT;
