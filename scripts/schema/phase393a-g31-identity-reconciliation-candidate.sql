-- G31: verified logical reconciliation and anonymous minimal historical verification.
-- Candidate for the disposable PostgreSQL rehearsal only, not a live migration.
BEGIN;
CREATE TABLE public.phase393a_identity_reconciliation_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 source_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 canonical_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK(action IN ('same_person','distinct_persons')),
 alias_key text CHECK(alias_key=lower(btrim(alias_key)) AND length(alias_key) BETWEEN 1 AND 512),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 source_number text NOT NULL,
 canonical_number text NOT NULL,
 snapshot_sha256 text NOT NULL CHECK(snapshot_sha256 ~ '^[0-9a-f]{64}$'),
 requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 requested_at timestamptz NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK(source_id<>canonical_id),
 CHECK(action<>'distinct_persons' OR alias_key IS NOT NULL)
);
CREATE TABLE public.phase393a_identity_reconciliation_decisions (
 case_id uuid NOT NULL REFERENCES public.phase393a_identity_reconciliation_cases(id) ON DELETE RESTRICT,
 step text NOT NULL CHECK(step IN ('review','final')),
 decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 decided_at timestamptz NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(case_id,step), UNIQUE(case_id,actor_id)
);
CREATE TABLE public.phase393a_identity_reconciliation_effects (
 case_id uuid PRIMARY KEY REFERENCES public.phase393a_identity_reconciliation_cases(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 source_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 canonical_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK(action IN ('same_person','distinct_persons')),
 alias_key text CHECK(alias_key=lower(btrim(alias_key)) AND length(alias_key) BETWEEN 1 AND 512),
 source_number text NOT NULL,
 canonical_number text NOT NULL,
 applied_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 applied_at timestamptz NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK(source_id<>canonical_id)
);
CREATE UNIQUE INDEX phase393a_identity_one_canonical ON public.phase393a_identity_reconciliation_effects(source_id) WHERE action='same_person';
CREATE INDEX phase393a_identity_canonical_idx ON public.phase393a_identity_reconciliation_effects(canonical_id) WHERE action='same_person';
CREATE UNIQUE INDEX phase393a_identity_distinct_pair ON public.phase393a_identity_reconciliation_effects(least(source_id,canonical_id),greatest(source_id,canonical_id),alias_key) WHERE action='distinct_persons';
CREATE INDEX phase393a_identity_case_source_idx ON public.phase393a_identity_reconciliation_cases(source_id);
CREATE INDEX phase393a_identity_case_target_idx ON public.phase393a_identity_reconciliation_cases(canonical_id);
ALTER TABLE public.phase393a_identity_reconciliation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_identity_reconciliation_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_identity_reconciliation_effects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_identity_reconciliation_cases,public.phase393a_identity_reconciliation_decisions,public.phase393a_identity_reconciliation_effects FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_case_immutable BEFORE UPDATE OR DELETE ON public.phase393a_identity_reconciliation_cases FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_g31_decision_immutable BEFORE UPDATE OR DELETE ON public.phase393a_identity_reconciliation_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_g31_effect_immutable BEFORE UPDATE OR DELETE ON public.phase393a_identity_reconciliation_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_g31_case_lock BEFORE INSERT ON public.phase393a_identity_reconciliation_cases FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE TRIGGER phase393a_g31_decision_lock BEFORE INSERT ON public.phase393a_identity_reconciliation_decisions FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE TRIGGER phase393a_g31_effect_lock BEFORE INSERT ON public.phase393a_identity_reconciliation_effects FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();

CREATE FUNCTION public.phase393a_g31_case_digest(c public.phase393a_identity_reconciliation_cases) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('identity_reconciliation_case_v1',c.id,c.federation_id,c.source_id,c.canonical_id,c.action,c.alias_key,c.reason,c.evidence_sha256,c.source_number,c.canonical_number,c.snapshot_sha256,c.requested_by,c.requested_at)::text,'UTF8')),'hex')
$$;
REVOKE ALL ON FUNCTION public.phase393a_g31_case_digest(public.phase393a_identity_reconciliation_cases) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_g31_decision_digest(d public.phase393a_identity_reconciliation_decisions) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('identity_reconciliation_decision_v1',c.payload_sha256,d.case_id,d.step,d.decision,d.reason,d.actor_id,d.decided_at)::text,'UTF8')),'hex')
 FROM public.phase393a_identity_reconciliation_cases c WHERE c.id=d.case_id
$$;
REVOKE ALL ON FUNCTION public.phase393a_g31_decision_digest(public.phase393a_identity_reconciliation_decisions) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_g31_effect_digest(e public.phase393a_identity_reconciliation_effects) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('identity_reconciliation_effect_v1',c.payload_sha256,e.case_id,e.federation_id,e.source_id,e.canonical_id,e.action,e.alias_key,e.source_number,e.canonical_number,e.applied_by,e.applied_at,
 (SELECT jsonb_agg(jsonb_build_array(d.step,d.payload_sha256) ORDER BY d.step) FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=e.case_id))::text,'UTF8')),'hex')
 FROM public.phase393a_identity_reconciliation_cases c WHERE c.id=e.case_id
$$;
REVOKE ALL ON FUNCTION public.phase393a_g31_effect_digest(public.phase393a_identity_reconciliation_effects) FROM PUBLIC,anon,authenticated,service_role;
CREATE VIEW public.phase393a_verified_identity_reconciliations WITH (security_invoker=true) AS
 SELECT e.* FROM public.phase393a_identity_reconciliation_effects e JOIN public.phase393a_identity_reconciliation_cases c ON c.id=e.case_id
 WHERE e.payload_sha256=public.phase393a_g31_effect_digest(e) AND c.payload_sha256=public.phase393a_g31_case_digest(c)
 AND ROW(e.federation_id,e.source_id,e.canonical_id,e.action,e.alias_key,e.source_number,e.canonical_number) IS NOT DISTINCT FROM ROW(c.federation_id,c.source_id,c.canonical_id,c.action,c.alias_key,c.source_number,c.canonical_number)
 AND (SELECT count(*) FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND d.decision='approved' AND d.payload_sha256=public.phase393a_g31_decision_digest(d) AND (d.step<>'final' OR d.actor_id=e.applied_by))=2;
REVOKE ALL ON public.phase393a_verified_identity_reconciliations FROM PUBLIC,anon,authenticated,service_role;

-- A topology of stars, never chains or cycles. No silent fallback if a seal fails.
CREATE FUNCTION public.phase393a_g31_root(p_athlete uuid) RETURNS uuid LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE root_id uuid;
BEGIN
 IF EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.source_id=p_athlete AND e.action='same_person') THEN
  SELECT canonical_id INTO root_id FROM public.phase393a_verified_identity_reconciliations WHERE source_id=p_athlete AND action='same_person';
  RETURN root_id;
 END IF;
 RETURN p_athlete;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_root(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_g31_group(p_root uuid) RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT p_root WHERE public.phase393a_g31_root(p_root)=p_root
 UNION ALL SELECT e.source_id FROM public.phase393a_verified_identity_reconciliations e WHERE e.canonical_id=p_root AND e.action='same_person'
$$;
REVOKE ALL ON FUNCTION public.phase393a_g31_group(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Lock both identities, their affiliations and current number registrations.
CREATE FUNCTION public.phase393a_g31_snapshot(p_fed uuid,p_source uuid,p_target uuid) RETURNS text LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE n integer; digest text;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 PERFORM 1 FROM public.athletes a WHERE a.id IN(p_source,p_target) ORDER BY a.id FOR UPDATE;
 PERFORM 1 FROM public.athletes a JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id JOIN public.federations f ON f.id=l.federation_id
 WHERE a.id IN(p_source,p_target) AND l.federation_id=p_fed AND b.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE FOR SHARE OF b,l,f;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>2 THEN RAISE EXCEPTION 'Reconciliation identity scope changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.phase393a_national_license_numbers z WHERE z.athlete_id IN(p_source,p_target) ORDER BY z.athlete_id FOR SHARE;
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('identity_snapshot_v1',p_fed,p_source,p_target,jsonb_agg(jsonb_build_array(a.id,a.club_id,a.license_no,a.user_id,a.name,a.date_of_birth,a.status, l.id,to_jsonb(z)) ORDER BY a.id))::text,'UTF8')),'hex') INTO digest
 FROM public.athletes a JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id LEFT JOIN public.phase393a_national_license_numbers z ON z.athlete_id=a.id WHERE a.id IN(p_source,p_target);
 RETURN digest;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_snapshot(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.phase393a_g31_validate_case(c public.phase393a_identity_reconciliation_cases) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF c.snapshot_sha256 IS DISTINCT FROM public.phase393a_g31_snapshot(c.federation_id,c.source_id,c.canonical_id) THEN RAISE EXCEPTION 'Reconciliation snapshot changed' USING ERRCODE='23514'; END IF;
 IF c.alias_key IS NOT NULL AND (SELECT count(DISTINCT x.athlete_id) FROM public.phase393a_license_identity_candidates x WHERE x.number_key=c.alias_key AND x.athlete_id IN(c.source_id,c.canonical_id))<>2 THEN RAISE EXCEPTION 'Alias not observed on both identities' USING ERRCODE='23514'; END IF;
 IF c.action='same_person' THEN
  IF public.phase393a_g31_root(c.source_id) IS DISTINCT FROM c.source_id OR public.phase393a_g31_root(c.canonical_id) IS DISTINCT FROM c.canonical_id
  OR EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.action='same_person' AND e.canonical_id=c.source_id)
  OR EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.action='distinct_persons' AND ((e.source_id=c.source_id AND e.canonical_id IN(SELECT public.phase393a_g31_group(c.canonical_id))) OR (e.canonical_id=c.source_id AND e.source_id IN(SELECT public.phase393a_g31_group(c.canonical_id)))))
  THEN RAISE EXCEPTION 'Reconciliation topology or distinct-person conflict' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects x WHERE x.action='same_person' AND x.canonical_id=c.canonical_id AND (x.federation_id<>c.federation_id OR NOT EXISTS(SELECT 1 FROM public.phase393a_verified_identity_reconciliations v WHERE v.case_id=x.case_id))) THEN RAISE EXCEPTION 'Canonical group scope or seal conflict' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers n JOIN public.athletes a ON a.id=n.athlete_id WHERE n.athlete_id=c.canonical_id AND n.federation_id=c.federation_id AND n.license_no=a.license_no AND a.status::text='actif') THEN RAISE EXCEPTION 'Canonical identity requires consistent active national registration' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_cases q WHERE q.athlete_id=c.source_id AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.case_id=q.id) AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=q.id AND d.decision='rejected') AND public.phase393a_g30_cancellation_state(q.id) IS DISTINCT FROM 'cancelled') THEN RAISE EXCEPTION 'Source has unresolved correction' USING ERRCODE='23514'; END IF;
 ELSE
  IF public.phase393a_g31_root(c.source_id) IS NULL OR public.phase393a_g31_root(c.canonical_id) IS NULL OR public.phase393a_g31_root(c.source_id)=public.phase393a_g31_root(c.canonical_id)
  OR EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.action='distinct_persons' AND e.alias_key=c.alias_key AND least(e.source_id,e.canonical_id)=least(c.source_id,c.canonical_id) AND greatest(e.source_id,e.canonical_id)=greatest(c.source_id,c.canonical_id)) THEN RAISE EXCEPTION 'Distinct identity conflict or already adjudicated' USING ERRCODE='23514'; END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_validate_case(public.phase393a_identity_reconciliation_cases) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.phase393a_g31_case_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 PERFORM public.phase393a_g30_federal_scope(NEW.federation_id);
 NEW.alias_key:=lower(btrim(NEW.alias_key));
 IF NEW.source_id=NEW.canonical_id THEN RAISE EXCEPTION 'Different original identities required' USING ERRCODE='23514'; END IF;
 NEW.snapshot_sha256:=public.phase393a_g31_snapshot(NEW.federation_id,NEW.source_id,NEW.canonical_id);
 IF EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_cases c WHERE (c.source_id IN(NEW.source_id,NEW.canonical_id) OR c.canonical_id IN(NEW.source_id,NEW.canonical_id)) AND NOT EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND (d.decision='rejected' OR d.step='final'))) THEN RAISE EXCEPTION 'Overlapping reconciliation case already open' USING ERRCODE='23505'; END IF;
 SELECT license_no INTO NEW.source_number FROM public.athletes WHERE id=NEW.source_id;
 SELECT license_no INTO NEW.canonical_number FROM public.athletes WHERE id=NEW.canonical_id;
 NEW.requested_by:=auth.uid(); NEW.requested_at:=clock_timestamp(); NEW.payload_sha256:=public.phase393a_g31_case_digest(NEW);
 PERFORM public.phase393a_g31_validate_case(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_case_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_case_guard BEFORE INSERT ON public.phase393a_identity_reconciliation_cases FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_case_guard();

CREATE FUNCTION public.phase393a_g31_decision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_identity_reconciliation_cases;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO c FROM public.phase393a_identity_reconciliation_cases WHERE id=NEW.case_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reconciliation unavailable' USING ERRCODE='42501'; END IF;
 PERFORM public.phase393a_g30_federal_scope(c.federation_id);
 IF auth.uid()=c.requested_by OR EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND d.actor_id=auth.uid()) THEN RAISE EXCEPTION 'Independent reconciliation actor required' USING ERRCODE='42501'; END IF;
 IF c.payload_sha256 IS DISTINCT FROM public.phase393a_g31_case_digest(c) OR EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND (d.decision='rejected' OR d.step='final')) OR NEW.step IS DISTINCT FROM (CASE WHEN EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND d.step='review' AND d.decision='approved') THEN 'final' ELSE 'review' END) THEN RAISE EXCEPTION 'Reconciliation decision order or seal invalid' USING ERRCODE='23514'; END IF;
 IF NEW.decision='approved' THEN PERFORM public.phase393a_g31_validate_case(c); END IF;
 NEW.actor_id:=auth.uid(); NEW.decided_at:=clock_timestamp(); NEW.payload_sha256:=public.phase393a_g31_decision_digest(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_decision_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_decision_guard BEFORE INSERT ON public.phase393a_identity_reconciliation_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_decision_guard();
CREATE FUNCTION public.phase393a_g31_effect_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_identity_reconciliation_cases;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO c FROM public.phase393a_identity_reconciliation_cases WHERE id=NEW.case_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reconciliation unavailable' USING ERRCODE='42501'; END IF;
 PERFORM public.phase393a_g30_federal_scope(c.federation_id);
 IF c.payload_sha256 IS DISTINCT FROM public.phase393a_g31_case_digest(c) OR (SELECT count(*) FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND d.decision='approved' AND d.payload_sha256=public.phase393a_g31_decision_digest(d) AND (d.step<>'final' OR d.actor_id=auth.uid()))<>2 THEN RAISE EXCEPTION 'Final independent authorization required' USING ERRCODE='23514'; END IF;
 PERFORM public.phase393a_g31_validate_case(c);
 NEW.federation_id:=c.federation_id; NEW.source_id:=c.source_id; NEW.canonical_id:=c.canonical_id; NEW.action:=c.action; NEW.alias_key:=c.alias_key;
 NEW.source_number:=c.source_number; NEW.canonical_number:=c.canonical_number; NEW.applied_by:=auth.uid(); NEW.applied_at:=clock_timestamp(); NEW.payload_sha256:=public.phase393a_g31_effect_digest(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_effect_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_effect_guard BEFORE INSERT ON public.phase393a_identity_reconciliation_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_effect_guard();
CREATE FUNCTION public.phase393a_g31_apply_final() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.step='final' AND NEW.decision='approved' THEN INSERT INTO public.phase393a_identity_reconciliation_effects(case_id) VALUES(NEW.case_id); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_apply_final() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_apply_final AFTER INSERT ON public.phase393a_identity_reconciliation_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_apply_final();

CREATE VIEW public.phase393a_identity_reconciliation_status WITH (security_invoker=true) AS
 SELECT c.id,c.federation_id,c.source_id,c.canonical_id,c.action,
 CASE WHEN e.case_id IS NOT NULL THEN 'applied' WHEN EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND d.decision='rejected') THEN 'rejected' WHEN EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_decisions d WHERE d.case_id=c.id AND d.step='review' AND d.decision='approved') THEN 'reviewed' ELSE 'pending' END AS status,e.payload_sha256
 FROM public.phase393a_identity_reconciliation_cases c LEFT JOIN public.phase393a_identity_reconciliation_effects e ON e.case_id=c.id;
REVOKE ALL ON public.phase393a_identity_reconciliation_status FROM PUBLIC,anon,authenticated,service_role;

-- Frozen source rows remain present, searchable by UUID and linked to all historic records.
CREATE FUNCTION public.phase393a_g31_no_secondary_write() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.action='same_person' AND e.source_id=NEW.athlete_id) THEN RAISE EXCEPTION 'Consolidated source cannot create new license operation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_no_secondary_write() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_registry_source_guard BEFORE INSERT ON public.phase393a_national_license_numbers FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_no_secondary_write();
CREATE TRIGGER phase393a_g31_correction_source_guard BEFORE INSERT ON public.phase393a_license_correction_cases FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_no_secondary_write();
CREATE TRIGGER phase393a_g31_correction_effect_source_guard BEFORE INSERT ON public.phase393a_license_correction_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_no_secondary_write();
CREATE TRIGGER phase393a_g31_transfer_source_guard BEFORE INSERT ON public.phase393a_transfer_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_no_secondary_write();
CREATE TRIGGER phase393a_g31_request_lock BEFORE INSERT ON public.phase393a_license_requests FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE TRIGGER phase393a_g31_correction_case_lock BEFORE INSERT ON public.phase393a_license_correction_cases FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE TRIGGER phase393a_g31_transfer_case_lock BEFORE INSERT ON public.phase393a_transfer_requests FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE FUNCTION public.phase393a_g31_source_freeze() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF ROW(NEW.club_id,NEW.license_no,NEW.user_id) IS DISTINCT FROM ROW(OLD.club_id,OLD.license_no,OLD.user_id)
 AND EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.source_id=OLD.id AND e.action='same_person') THEN RAISE EXCEPTION 'Consolidated source identity is frozen' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_source_freeze() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_source_freeze BEFORE UPDATE OF club_id,license_no,user_id ON public.athletes FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_source_freeze();
CREATE TRIGGER phase393a_g31_source_freeze_lock BEFORE UPDATE OF club_id,user_id ON public.athletes FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();

CREATE FUNCTION public.phase393a_g31_season_group_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF public.phase393a_g31_root(NEW.athlete_id) IS DISTINCT FROM NEW.athlete_id OR EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.action='same_person' AND e.canonical_id=NEW.athlete_id AND NOT EXISTS(SELECT 1 FROM public.phase393a_verified_identity_reconciliations v WHERE v.case_id=e.case_id)) OR EXISTS(SELECT 1 FROM public.phase393a_season_licenses s WHERE s.season_id=NEW.season_id AND s.athlete_id IN(SELECT public.phase393a_g31_group(NEW.athlete_id))) THEN RAISE EXCEPTION 'Consolidated identity already has seasonal evidence or is secondary' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_season_group_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g31_season_group_guard BEFORE INSERT ON public.phase393a_season_licenses FOR EACH ROW EXECUTE FUNCTION public.phase393a_g31_season_group_guard();

-- Scoped group projection. Never move FKs or ownership of historic sporting records.
CREATE FUNCTION public.phase393a_g31_group_scope(p_fed uuid,p_root uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT public.phase393a_g31_root(p_root)=p_root
 AND EXISTS(SELECT 1 FROM public.athletes a JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id WHERE a.id=p_root AND l.federation_id=p_fed AND b.status::text='actif' AND l.status::text='actif')
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects e WHERE e.action='same_person' AND e.canonical_id=p_root
 AND (e.federation_id<>p_fed OR NOT EXISTS(SELECT 1 FROM public.phase393a_verified_identity_reconciliations v WHERE v.case_id=e.case_id)
 OR NOT EXISTS(SELECT 1 FROM public.athletes a JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id WHERE a.id=e.source_id AND l.federation_id=p_fed AND b.status::text='actif' AND l.status::text='actif')))
$$;
REVOKE ALL ON FUNCTION public.phase393a_g31_group_scope(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.phase393a_g31_member_manifest(p_member uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object('athlete_id',p_member,
 'season_licenses',coalesce((SELECT jsonb_agg(q.id) FROM (SELECT id FROM public.phase393a_season_licenses WHERE athlete_id=p_member ORDER BY id LIMIT 100)q),'[]'::jsonb),
 'grades',coalesce((SELECT jsonb_agg(q.id) FROM (SELECT id FROM public.phase391_grades WHERE athlete_id=p_member ORDER BY id LIMIT 100)q),'[]'::jsonb),
 'grade_passages',coalesce((SELECT jsonb_agg(q.id) FROM (SELECT id FROM public.grade_passages WHERE athlete_id=p_member ORDER BY id LIMIT 100)q),'[]'::jsonb),
 'declared_grades',coalesce((SELECT jsonb_agg(q.id) FROM (SELECT id FROM public.athlete_belt_history WHERE athlete_id=p_member ORDER BY id LIMIT 100)q),'[]'::jsonb),
 'transfers',coalesce((SELECT jsonb_agg(q.id) FROM (SELECT id FROM public.athlete_club_transfers WHERE athlete_id=p_member ORDER BY id LIMIT 100)q),'[]'::jsonb),
 'milestones',coalesce((SELECT jsonb_agg(q.id) FROM (SELECT id FROM public.athlete_milestones WHERE athlete_id=p_member ORDER BY id LIMIT 100)q),'[]'::jsonb),
 'legacy_exams',coalesce((SELECT jsonb_agg(q.id) FROM (SELECT id FROM public.belt_exam_candidates WHERE athlete_id=p_member AND result_published IS TRUE ORDER BY id LIMIT 100)q),'[]'::jsonb),
 'aliases_count',(SELECT count(*) FROM public.phase393a_verified_license_aliases WHERE athlete_id=p_member),
 'list_limit',100)
$$;
REVOKE ALL ON FUNCTION public.phase393a_g31_member_manifest(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_g31_federal_patrimony(p_fed uuid,p_athlete uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE root_id uuid;
BEGIN
 PERFORM public.phase393a_number_transaction_lock(); PERFORM public.phase393a_g30_federal_scope(p_fed);
 root_id:=public.phase393a_g31_root(p_athlete);
 IF root_id IS NULL OR NOT coalesce(public.phase393a_g31_group_scope(p_fed,root_id),false) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 RETURN jsonb_build_object('status','resolved','canonical_id',root_id,'members',coalesce((SELECT jsonb_agg(public.phase393a_g31_member_manifest(q.id) ORDER BY q.id) FROM public.phase393a_g31_group(root_id) q(id)),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_federal_patrimony(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Subjects/guardians keep their existing access; a reconciliation cannot grant access to another account.
-- Project references only for independently authorized subjects, with sensitive grade records
-- remaining under their existing individual read controls.
CREATE FUNCTION public.phase393a_g31_passport_consolidation(p_athlete uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE root_id uuid;
BEGIN
 IF NOT public.phase392_subject(p_athlete,auth.uid()) THEN RAISE EXCEPTION 'Subject unavailable' USING ERRCODE='42501'; END IF;
 root_id:=public.phase393a_g31_root(p_athlete);
 IF root_id IS NULL THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 RETURN jsonb_build_object('members',coalesce((SELECT jsonb_agg(jsonb_build_object('athlete_id',q.id,'license_lineage',public.phase393a_passport_license_lineage(q.id)) ORDER BY q.id) FROM public.phase393a_g31_group(root_id) q(id) WHERE public.phase392_subject(q.id,auth.uid())),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_passport_consolidation(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Keep G30 behavior when no reconciliation is involved, otherwise resolve the
-- verified canonical root of every candidate, never an ambiguous distinct pair.
ALTER FUNCTION public.phase393a_resolve_license_identity(uuid,text) RENAME TO phase393a_resolve_license_identity_g30;
CREATE FUNCTION public.phase393a_resolve_license_identity(p_federation uuid,p_number text) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE k text:=lower(btrim(p_number)); root_id uuid; n integer; intact boolean; current_no text; result jsonb:=jsonb_build_object('status','unavailable'); outcome text:='unavailable';
BEGIN
 PERFORM public.phase393a_number_transaction_lock(); PERFORM public.phase393a_g30_federal_scope(p_federation);
 IF k IS NULL OR length(k) NOT BETWEEN 1 AND 512 THEN RAISE EXCEPTION 'Invalid lookup input' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_identity_candidates c JOIN public.phase393a_identity_reconciliation_effects e ON c.athlete_id IN(e.source_id,e.canonical_id) WHERE c.number_key=k AND e.action='same_person') THEN RETURN public.phase393a_resolve_license_identity_g30(p_federation,p_number); END IF;
 SELECT count(DISTINCT x.root),min(x.root::text)::uuid,coalesce(bool_and(x.root IS NOT NULL),false) INTO n,root_id,intact FROM (SELECT public.phase393a_g31_root(c.athlete_id) AS root FROM public.phase393a_license_identity_candidates c WHERE c.number_key=k)x;
 IF n=1 AND intact AND coalesce(public.phase393a_g31_group_scope(p_federation,root_id),false) THEN
  SELECT a.license_no INTO current_no FROM public.athletes a JOIN public.phase393a_national_license_numbers r ON r.athlete_id=a.id AND r.license_no=a.license_no AND r.federation_id=p_federation WHERE a.id=root_id;
  IF FOUND AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_identity_candidates c WHERE c.number_key=lower(btrim(current_no)) AND public.phase393a_g31_root(c.athlete_id) IS DISTINCT FROM root_id)
  AND (lower(btrim(current_no))=k OR EXISTS(SELECT 1 FROM public.phase393a_verified_identity_reconciliations v WHERE v.action='same_person' AND v.canonical_id=root_id AND v.federation_id=p_federation AND lower(btrim(v.source_number))=k)
  OR EXISTS(SELECT 1 FROM public.phase393a_verified_license_aliases v WHERE v.athlete_id IN(SELECT public.phase393a_g31_group(root_id)) AND v.federation_id=p_federation AND v.alias_key=k)
  OR EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers r WHERE r.athlete_id IN(SELECT public.phase393a_g31_group(root_id)) AND r.federation_id=p_federation AND lower(btrim(r.license_no))=k))
  THEN outcome:='resolved'; result:=jsonb_build_object('status',outcome,'athlete_id',root_id,'current_number',current_no,'registered',true,'lookup_kind',CASE WHEN k=lower(btrim(current_no)) THEN 'current' ELSE 'reconciled_alias' END); END IF;
 END IF;
 INSERT INTO public.phase393a_license_lookup_audit(federation_id,operation,query_sha256,outcome,athlete_id) VALUES(p_federation,'resolve',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('resolve_g31_v1',p_federation,k)::text,'UTF8')),'hex'),outcome,CASE WHEN outcome='resolved' THEN root_id END);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_resolve_license_identity(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Document-specific proof can distinguish an ambiguous historical number, but
-- only for authorized institutional operators. Not a public identity lookup.
CREATE FUNCTION public.phase393a_g31_resolve_by_document(p_fed uuid,p_license uuid,p_number text,p_sha256 text) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v jsonb; root_id uuid;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 v:=public.phase393a_verify_historical_license(p_fed,p_license,p_number,p_sha256);
 IF v->>'status'<>'verified' THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 SELECT public.phase393a_g31_root(athlete_id) INTO root_id FROM public.phase393a_season_licenses WHERE id=p_license;
 IF root_id IS NULL OR NOT coalesce(public.phase393a_g31_group_scope(p_fed,root_id),false) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 INSERT INTO public.phase393a_license_lookup_audit(federation_id,operation,query_sha256,outcome,athlete_id) VALUES(p_fed,'resolve',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array('document_resolution_g31_v1',p_fed,p_license,p_sha256)::text,'UTF8')),'hex'),'resolved',root_id);
 RETURN jsonb_build_object('status','resolved','athlete_id',root_id,'lookup_kind','verified_document');
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g31_resolve_by_document(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- PUBLIC, only a minimal read-only verifier. No authentication required; caller
-- must hold an exact document UUID, printed number and complete issuance receipt.
-- Never expose person, alias, institution, canonical ID, history or date of birth.
CREATE FUNCTION public.phase393a_public_license_check(p_license uuid,p_number text,p_receipt_sha256 text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE s public.phase393a_season_licenses;
BEGIN
 IF p_license IS NULL OR p_number IS NULL OR length(p_number) NOT BETWEEN 1 AND 120 OR p_receipt_sha256 IS NULL OR p_receipt_sha256 !~ '^[0-9a-f]{64}$' THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 SELECT * INTO s FROM public.phase393a_season_licenses WHERE id=p_license AND license_no=p_number;
 IF FOUND AND EXISTS(SELECT 1 FROM public.phase393a_license_issuance_receipts z WHERE z.license_id=s.id AND z.request_id=s.authorized_request_id AND z.issued_by=s.issued_by AND z.payload_sha256=p_receipt_sha256 AND z.payload_sha256=public.phase393a_issuance_digest(s)) THEN
  RETURN jsonb_build_object('status','verified','period',CASE WHEN CURRENT_DATE<s.valid_from THEN 'not_started' WHEN CURRENT_DATE>s.valid_until THEN 'elapsed' ELSE 'within_dates' END,'current_entitlement_verified',false);
 END IF;
 RETURN jsonb_build_object('status','unavailable');
END $$;
REVOKE ALL ON FUNCTION public.phase393a_public_license_check(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase393a_public_license_check(uuid,text,text) TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.phase393a_license_request_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.clubs WHERE id=NEW.club_id FOR UPDATE;
 IF NEW.requested_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_club_territorial_clearance(NEW.club_id,NEW.ligue_id) OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.role::text='club') THEN RAISE EXCEPTION 'License request authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id JOIN public.phase393a_license_seasons s ON s.federation_id=f.id
 WHERE a.id=NEW.athlete_id AND c.id=NEW.club_id AND l.id=NEW.ligue_id AND f.id=NEW.federation_id AND s.id=NEW.season_id AND a.status::text='actif' AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE AND CURRENT_DATE<=s.ends_on FOR SHARE OF a,l,f,s;
 IF NOT FOUND THEN RAISE EXCEPTION 'License request territory or season mismatch' USING ERRCODE='23514'; END IF;
 IF public.phase393a_g31_root(NEW.athlete_id) IS DISTINCT FROM NEW.athlete_id THEN RAISE EXCEPTION 'Consolidated source cannot request new license' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id IN(SELECT public.phase393a_g31_group(NEW.athlete_id)) AND x.season_id=NEW.season_id) THEN RAISE EXCEPTION 'License already issued' USING ERRCODE='23514'; END IF;
 IF NEW.request_kind='renewal' AND NOT EXISTS(SELECT 1 FROM public.phase393a_season_licenses x JOIN public.phase393a_license_seasons p ON p.id=x.season_id JOIN public.phase393a_license_seasons n ON n.id=NEW.season_id WHERE x.id=NEW.prior_license_id AND x.athlete_id IN(SELECT public.phase393a_g31_group(NEW.athlete_id)) AND x.federation_id=NEW.federation_id AND p.ends_on<n.starts_on) THEN RAISE EXCEPTION 'Invalid prior license' USING ERRCODE='23514'; END IF;
 IF NEW.request_kind='initial' AND EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id IN(SELECT public.phase393a_g31_group(NEW.athlete_id)) AND x.federation_id=NEW.federation_id) THEN RAISE EXCEPTION 'Existing license requires renewal' USING ERRCODE='23514'; END IF;
 NEW.requested_at:=clock_timestamp();
 RETURN NEW;
END $$;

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
 RETURN result||jsonb_build_object('license_lineage',public.phase393a_passport_license_lineage(a.id),'identity_consolidation',public.phase393a_g31_passport_consolidation(a.id));
END $$;
COMMIT;
