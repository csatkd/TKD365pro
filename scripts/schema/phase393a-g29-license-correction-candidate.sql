-- G29: transactional rectification, not a production migration.
BEGIN;

CREATE TABLE public.phase393a_license_correction_effects (
 case_id uuid PRIMARY KEY REFERENCES public.phase393a_license_correction_cases(id) ON DELETE RESTRICT,
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 previous_number text,
 previous_registry_number text,
 new_number text NOT NULL CHECK(new_number=btrim(new_number) AND length(new_number) BETWEEN 1 AND 120),
 applied_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 applied_at timestamptz NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK(previous_number IS DISTINCT FROM new_number)
);
ALTER TABLE public.phase393a_license_correction_effects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_correction_effects FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_correction_effect_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_correction_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE INDEX phase393a_correction_effect_athlete ON public.phase393a_license_correction_effects(athlete_id);
CREATE INDEX phase393a_correction_old_number ON public.phase393a_license_correction_effects(lower(btrim(previous_number)));
CREATE INDEX phase393a_correction_old_registry_number ON public.phase393a_license_correction_effects(lower(btrim(previous_registry_number)));

-- All number-changing statements and correction execution use the same transaction lock.
-- READ COMMITTED is required so the post-lock checks see the winner's committed rows.
CREATE FUNCTION public.phase393a_number_transaction_lock() RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Number operation requires READ COMMITTED' USING ERRCODE='25001';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(39303,529);
END $$;
REVOKE ALL ON FUNCTION public.phase393a_number_transaction_lock() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_number_statement_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_number_statement_lock() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_number_statement_lock BEFORE INSERT OR UPDATE OF license_no ON public.athletes FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE TRIGGER phase393a_registry_statement_lock BEFORE INSERT OR UPDATE OR DELETE ON public.phase393a_national_license_numbers FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();
CREATE TRIGGER phase393a_correction_statement_lock BEFORE INSERT ON public.phase393a_license_correction_effects FOR EACH STATEMENT EXECUTE FUNCTION public.phase393a_number_statement_lock();

-- Preserve original spellings, reserve retired nonblank canonical values globally.
-- A spelling-only correction retains the active canonical value, not a second reservation.
CREATE FUNCTION public.phase393a_number_retired(p_number text) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e
 WHERE (lower(btrim(e.previous_number))=lower(btrim(p_number)) OR lower(btrim(e.previous_registry_number))=lower(btrim(p_number)))
 AND lower(btrim(e.new_number))<>lower(btrim(p_number)) AND btrim(p_number)<>'')
$$;
REVOKE ALL ON FUNCTION public.phase393a_number_retired(text) FROM PUBLIC,anon,authenticated,service_role;

-- The seal commits to exact prior values, case evidence, all decisions, the executor and UTC time.
CREATE FUNCTION public.phase393a_correction_digest(e public.phase393a_license_correction_effects) RETURNS text LANGUAGE sql STABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
 'license_correction_v1',e.case_id,e.athlete_id,e.federation_id,e.previous_number,e.previous_registry_number,e.new_number,e.applied_by,e.applied_at,
 c.club_id,c.ligue_id,c.observed_number,c.proposed_number,c.reason,c.evidence_sha256,c.requested_by,c.requested_at,
 (SELECT jsonb_agg(jsonb_build_array(d.step,d.actor_id,d.decision,d.reason,d.decided_at) ORDER BY CASE d.step WHEN 'league' THEN 1 WHEN 'federal_review' THEN 2 ELSE 3 END)
 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id))::text,'UTF8')),'hex')
 FROM public.phase393a_license_correction_cases c WHERE c.id=e.case_id
$$;
REVOKE ALL ON FUNCTION public.phase393a_correction_digest(public.phase393a_license_correction_effects) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.phase393a_correction_effect_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_license_correction_cases; n public.phase393a_national_license_numbers;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO c FROM public.phase393a_license_correction_cases WHERE id=NEW.case_id FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(c.federation_id) OR auth.uid()=c.requested_by THEN
  RAISE EXCEPTION 'Correction execution authority denied' USING ERRCODE='42501';
 END IF;
 -- Lock the active executor binding/profile against concurrent revocation.
 PERFORM 1 FROM public.phase393a_federal_authority fa JOIN public.user_profiles u ON u.id=fa.actor_id
 WHERE fa.actor_id=auth.uid() AND fa.federation_id=c.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE FOR SHARE OF fa,u;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id AND d.actor_id=auth.uid() AND d.step<>'federal_final') THEN
  RAISE EXCEPTION 'Correction executor separation denied' USING ERRCODE='42501';
 END IF;
 IF (SELECT count(*) FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id AND d.decision='approved')<>3 THEN
  RAISE EXCEPTION 'Three final approvals required' USING ERRCODE='23514';
 END IF;
 -- Revalidate and lock the current institutional chain + identity, never move the athlete.
 PERFORM 1 FROM public.athletes a JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id JOIN public.federations f ON f.id=l.federation_id
 WHERE a.id=c.athlete_id AND b.id=c.club_id AND l.id=c.ligue_id AND f.id=c.federation_id
 AND a.license_no IS NOT DISTINCT FROM c.observed_number AND b.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE
 FOR UPDATE OF a FOR SHARE OF b,l,f;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction context changed' USING ERRCODE='23514'; END IF;
 SELECT * INTO n FROM public.phase393a_national_license_numbers WHERE athlete_id=c.athlete_id FOR UPDATE;
 IF FOUND AND n.federation_id<>c.federation_id THEN RAISE EXCEPTION 'Registry federation mismatch' USING ERRCODE='23514'; END IF;
 IF public.phase393a_number_retired(c.proposed_number)
 OR EXISTS(SELECT 1 FROM public.athletes a WHERE a.id<>c.athlete_id AND lower(btrim(a.license_no))=lower(c.proposed_number))
 OR EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers x WHERE x.athlete_id<>c.athlete_id AND lower(x.license_no)=lower(c.proposed_number))
 OR EXISTS(SELECT 1 FROM public.phase393a_license_history h WHERE h.athlete_id<>c.athlete_id AND (lower(btrim(h.previous_license))=lower(c.proposed_number) OR lower(btrim(h.observed_license))=lower(c.proposed_number)))
 OR EXISTS(SELECT 1 FROM public.phase393a_season_licenses s WHERE s.athlete_id<>c.athlete_id AND lower(btrim(s.license_no))=lower(c.proposed_number))
 OR EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.athlete_id=c.athlete_id AND (e.previous_number=c.proposed_number OR e.previous_registry_number=c.proposed_number))
 THEN RAISE EXCEPTION 'Correction number collision or retired number' USING ERRCODE='23505'; END IF;
 NEW.athlete_id:=c.athlete_id; NEW.federation_id:=c.federation_id;
 NEW.previous_number:=c.observed_number; NEW.previous_registry_number:=n.license_no; NEW.new_number:=c.proposed_number;
 NEW.applied_by:=auth.uid(); NEW.applied_at:=clock_timestamp(); NEW.payload_sha256:=public.phase393a_correction_digest(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_correction_effect_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_correction_effect_guard BEFORE INSERT ON public.phase393a_license_correction_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_correction_effect_guard();

-- The original G27 assignment metadata stays immutable. Only the number may change,
-- and only when a just-recorded effect authorizes the exact old/new pair and actor.
CREATE FUNCTION public.phase393a_registry_update_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Permanent registry cannot be deleted' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(OLD)-'license_no') IS DISTINCT FROM (to_jsonb(NEW)-'license_no') OR NOT EXISTS(
 SELECT 1 FROM public.phase393a_license_correction_effects e JOIN public.athletes a ON a.id=e.athlete_id
 WHERE e.athlete_id=OLD.athlete_id AND e.federation_id=OLD.federation_id AND e.previous_registry_number=OLD.license_no
 AND e.new_number=NEW.license_no AND e.applied_by=auth.uid() AND a.license_no IS NOT DISTINCT FROM e.previous_number
 ) THEN RAISE EXCEPTION 'Registry change requires exact correction effect' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_registry_update_guard() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER phase393a_national_number_immutable ON public.phase393a_national_license_numbers;
CREATE TRIGGER phase393a_national_number_immutable BEFORE UPDATE OR DELETE ON public.phase393a_national_license_numbers FOR EACH ROW EXECUTE FUNCTION public.phase393a_registry_update_guard();

CREATE FUNCTION public.phase393a_registry_new_number_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF public.phase393a_number_retired(NEW.license_no)
 OR EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers n WHERE n.athlete_id<>NEW.athlete_id AND lower(n.license_no)=lower(NEW.license_no))
 OR EXISTS(SELECT 1 FROM public.athletes a WHERE a.id<>NEW.athlete_id AND lower(btrim(a.license_no))=lower(NEW.license_no))
 OR EXISTS(SELECT 1 FROM public.phase393a_license_history h WHERE h.athlete_id<>NEW.athlete_id AND (lower(btrim(h.previous_license))=lower(NEW.license_no) OR lower(btrim(h.observed_license))=lower(NEW.license_no)))
 OR EXISTS(SELECT 1 FROM public.phase393a_season_licenses s WHERE s.athlete_id<>NEW.athlete_id AND lower(s.license_no)=lower(NEW.license_no))
 THEN RAISE EXCEPTION 'National number unavailable' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_registry_new_number_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_registry_new_number_guard BEFORE INSERT ON public.phase393a_national_license_numbers FOR EACH ROW EXECUTE FUNCTION public.phase393a_registry_new_number_guard();

CREATE OR REPLACE FUNCTION public.phase393a_permanent_number_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.license_no IS NOT DISTINCT FROM OLD.license_no THEN RETURN NEW; END IF;
 IF public.phase393a_number_retired(NEW.license_no)
 OR (btrim(NEW.license_no)<>'' AND EXISTS(SELECT 1 FROM public.athletes a WHERE a.id<>NEW.id AND lower(btrim(a.license_no))=lower(btrim(NEW.license_no))))
 OR (btrim(NEW.license_no)<>'' AND EXISTS(SELECT 1 FROM public.phase393a_license_history h WHERE h.athlete_id<>NEW.id AND (lower(btrim(h.previous_license))=lower(btrim(NEW.license_no)) OR lower(btrim(h.observed_license))=lower(btrim(NEW.license_no)))))
 OR EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers n WHERE n.athlete_id=NEW.id AND n.license_no IS DISTINCT FROM NEW.license_no)
 OR EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers n WHERE n.athlete_id<>NEW.id AND lower(n.license_no)=lower(btrim(NEW.license_no)))
 THEN RAISE EXCEPTION 'Permanent or retired national number conflict' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' THEN
  IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.athlete_id=NEW.id) AND NOT EXISTS(
    SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.athlete_id=NEW.id AND e.previous_number IS NOT DISTINCT FROM OLD.license_no
      AND e.new_number=NEW.license_no AND e.applied_by=auth.uid()
  ) THEN RAISE EXCEPTION 'Corrected identity requires approved rectification' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.phase393a_correction_apply_effect() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.previous_registry_number IS NOT NULL AND NEW.previous_registry_number IS DISTINCT FROM NEW.new_number THEN
  UPDATE public.phase393a_national_license_numbers SET license_no=NEW.new_number WHERE athlete_id=NEW.athlete_id AND license_no=NEW.previous_registry_number;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registry correction not applied' USING ERRCODE='23514'; END IF;
 END IF;
 UPDATE public.athletes SET license_no=NEW.new_number WHERE id=NEW.athlete_id AND license_no IS NOT DISTINCT FROM NEW.previous_number;
 IF NOT FOUND THEN RAISE EXCEPTION 'Athlete correction not applied' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_correction_apply_effect() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_correction_apply_effect AFTER INSERT ON public.phase393a_license_correction_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_correction_apply_effect();

-- Closed invoker entry point; no API/role grants. A replay returns the existing case ID,
-- never writes a second effect, and is limited to a currently authorized executor.
CREATE FUNCTION public.phase393a_apply_license_correction(p_case uuid) RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE c public.phase393a_license_correction_cases;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO c FROM public.phase393a_license_correction_cases WHERE id=p_case FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(c.federation_id) OR auth.uid()=c.requested_by OR EXISTS(
 SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id AND d.actor_id=auth.uid() AND d.step<>'federal_final')
 THEN RAISE EXCEPTION 'Correction execution authority denied' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects WHERE case_id=p_case) THEN RETURN p_case; END IF;
 INSERT INTO public.phase393a_license_correction_effects(case_id) VALUES(p_case);
 RETURN p_case;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_apply_license_correction(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- The G28 open-case rule now excludes rejected and successfully applied cases.
CREATE OR REPLACE FUNCTION public.phase393a_license_correction_case_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.requested_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_club_territorial_clearance(NEW.club_id,NEW.ligue_id) OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.role::text='club') THEN RAISE EXCEPTION 'Correction request authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id WHERE a.id=NEW.athlete_id AND c.id=NEW.club_id AND l.id=NEW.ligue_id AND f.id=NEW.federation_id AND a.license_no IS NOT DISTINCT FROM NEW.observed_number AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE FOR UPDATE OF a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction identity mismatch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_cases q WHERE q.athlete_id=NEW.athlete_id
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=q.id AND d.decision='rejected')
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects e WHERE e.case_id=q.id)) THEN RAISE EXCEPTION 'Existing correction case' USING ERRCODE='23505'; END IF;
 NEW.requested_at:=clock_timestamp(); RETURN NEW;
END $$;

CREATE VIEW public.phase393a_license_correction_status WITH (security_invoker=true) AS
 SELECT c.id AS case_id,c.athlete_id,c.federation_id,
 CASE WHEN e.case_id IS NOT NULL THEN 'applied'
 WHEN EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id AND d.decision='rejected') THEN 'rejected'
 WHEN (SELECT count(*) FROM public.phase393a_license_correction_decisions d WHERE d.case_id=c.id AND d.decision='approved')=3 THEN 'authorized'
 ELSE 'pending' END AS status,e.applied_at,e.payload_sha256
 FROM public.phase393a_license_correction_cases c LEFT JOIN public.phase393a_license_correction_effects e ON e.case_id=c.id;
REVOKE ALL ON public.phase393a_license_correction_status FROM PUBLIC,anon,authenticated,service_role;

-- Acquire the same lock before issuance or batch routines lock business rows.
CREATE OR REPLACE FUNCTION public.phase393a_assign_national_number(p_request uuid) RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.phase393a_license_requests; a public.athletes; existing public.phase393a_national_license_numbers; num text; origin text;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO r FROM public.phase393a_license_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(r.federation_id) THEN RAISE EXCEPTION 'Number assignment authority denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_authorized_registry WHERE request_id=r.id) THEN RAISE EXCEPTION 'Closed authorization required' USING ERRCODE='23514'; END IF;
 SELECT * INTO a FROM public.athletes WHERE id=r.athlete_id AND club_id=r.club_id AND status::text='actif' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Athlete not eligible' USING ERRCODE='23514'; END IF;
 SELECT * INTO existing FROM public.phase393a_national_license_numbers WHERE athlete_id=a.id;
 IF FOUND THEN
 IF existing.federation_id<>r.federation_id OR a.license_no IS DISTINCT FROM existing.license_no THEN RAISE EXCEPTION 'Permanent number mismatch' USING ERRCODE='23514'; END IF;
 RETURN existing.license_no;
 END IF;
 num:=a.license_no; origin:='legacy';
 IF num IS NULL OR btrim(num)='' THEN
 IF r.request_kind<>'initial' THEN RAISE EXCEPTION 'Renewal requires existing number' USING ERRCODE='23514'; END IF;
 num:='TKD-'||upper(replace(a.id::text,'-','')); origin:='generated';
 END IF;
 IF EXISTS(SELECT 1 FROM public.athletes x WHERE x.id<>a.id AND lower(btrim(x.license_no))=lower(btrim(num))) OR EXISTS(SELECT 1 FROM public.phase393a_license_history h WHERE h.athlete_id<>a.id AND (lower(btrim(h.previous_license))=lower(btrim(num)) OR lower(btrim(h.observed_license))=lower(btrim(num)))) THEN RAISE EXCEPTION 'Historical number collision' USING ERRCODE='23505'; END IF;
 INSERT INTO public.phase393a_national_license_numbers(athlete_id,federation_id,license_no,authorized_request_id,assigned_by,source) VALUES(a.id,r.federation_id,num,r.id,auth.uid(),origin);
 IF a.license_no IS DISTINCT FROM num THEN UPDATE public.athletes SET license_no=num WHERE id=a.id; END IF;
 RETURN num;
END $$;

CREATE OR REPLACE FUNCTION public.phase393a_issue_season_license(p_request uuid) RETURNS uuid LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE r public.phase393a_license_requests; s public.phase393a_license_seasons; existing_id uuid; number text; result_id uuid;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 SELECT * INTO r FROM public.phase393a_license_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(r.federation_id) THEN RAISE EXCEPTION 'Issuance authority denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_authorized_registry v WHERE v.request_id=r.id) THEN RAISE EXCEPTION 'Closed federal authorization required' USING ERRCODE='23514'; END IF;
 SELECT id INTO existing_id FROM public.phase393a_season_licenses WHERE authorized_request_id=r.id;
 IF FOUND THEN
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_issuance_receipts WHERE license_id=existing_id AND request_id=r.id) THEN RAISE EXCEPTION 'Issuance receipt missing' USING ERRCODE='23514'; END IF;
 RETURN existing_id;
 END IF;
 SELECT * INTO STRICT s FROM public.phase393a_license_seasons WHERE id=r.season_id FOR SHARE;
 IF CURRENT_DATE>s.ends_on THEN RAISE EXCEPTION 'Season expired' USING ERRCODE='23514'; END IF;
 SELECT a.license_no INTO number FROM public.athletes a WHERE a.id=r.athlete_id AND a.club_id=r.club_id AND a.status::text='actif' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Athlete not eligible' USING ERRCODE='23514'; END IF;
 number:=public.phase393a_assign_national_number(r.id);
 INSERT INTO public.phase393a_season_licenses(athlete_id,season_id,club_id,ligue_id,federation_id,license_no,valid_from,valid_until,issued_by,authorized_request_id)
 VALUES(r.athlete_id,r.season_id,r.club_id,r.ligue_id,r.federation_id,number,GREATEST(CURRENT_DATE,s.starts_on),s.ends_on,auth.uid(),r.id) RETURNING id INTO result_id;
 RETURN result_id;
END $$;

CREATE OR REPLACE FUNCTION public.phase393a_issue_license_batch(p_id uuid,p_consolidation uuid,p_requests uuid[]) RETURNS uuid LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_license_consolidations; n integer; req uuid; lic uuid; ids uuid[]:=ARRAY[]::uuid[]; digest text; actor uuid:=auth.uid(); prior public.phase393a_license_issuance_batches;
BEGIN
 PERFORM public.phase393a_number_transaction_lock();
 n:=cardinality(p_requests);
 IF p_id IS NULL OR n IS NULL OR n NOT BETWEEN 1 AND 1000 OR (SELECT count(DISTINCT x) FROM unnest(p_requests) x)<>n THEN RAISE EXCEPTION 'Invalid issuance batch' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM public.phase393a_license_consolidations WHERE id=p_consolidation FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(c.federation_id) THEN RAISE EXCEPTION 'Batch issuance authority denied' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.phase393a_license_authorized_registry WHERE consolidation_id=c.id AND request_id=ANY(p_requests))<>n THEN RAISE EXCEPTION 'Batch authorization mismatch' USING ERRCODE='23514'; END IF;
 SELECT * INTO prior FROM public.phase393a_license_issuance_batches WHERE id=p_id;
 IF FOUND THEN
 IF prior.consolidation_id=c.id AND prior.issued_by=actor AND prior.license_count=n AND (SELECT count(*) FROM public.phase393a_license_issuance_batch_items i JOIN public.phase393a_license_issuance_receipts z ON z.license_id=i.license_id WHERE i.batch_id=p_id AND z.request_id=ANY(p_requests))=n THEN RETURN p_id; END IF;
 RAISE EXCEPTION 'Conflicting issuance batch replay' USING ERRCODE='23505';
 END IF;
 FOR req IN SELECT x FROM unnest(p_requests) x ORDER BY x LOOP
 PERFORM 1 FROM public.phase393a_license_requests WHERE id=req FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.phase393a_season_licenses WHERE authorized_request_id=req) THEN RAISE EXCEPTION 'Authorization already consumed' USING ERRCODE='23505'; END IF;
 lic:=public.phase393a_issue_season_license(req);
 ids:=array_append(ids,lic);
 END LOOP;
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_issuance_batch_v1',p_id,c.id,actor,jsonb_agg(jsonb_build_array(z.request_id,z.license_id,z.payload_sha256) ORDER BY z.request_id))::text,'UTF8')),'hex') INTO digest FROM public.phase393a_license_issuance_receipts z WHERE z.license_id=ANY(ids);
 INSERT INTO public.phase393a_license_issuance_batches(id,consolidation_id,issued_by,license_count,manifest_sha256) VALUES(p_id,c.id,actor,n,digest);
 INSERT INTO public.phase393a_license_issuance_batch_items(batch_id,license_id) SELECT p_id,x FROM unnest(ids) x;
 RETURN p_id;
END $$;
COMMIT;
