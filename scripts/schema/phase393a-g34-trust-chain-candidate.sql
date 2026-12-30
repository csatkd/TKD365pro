-- G34 disposable rehearsal candidate. No production grants, membership or migration.
BEGIN;
CREATE ROLE tkd365_g34_attestor NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO tkd365_g34_attestor;

-- Governance proposals and approvals are immutable. No private keys, secrets, or user-supplied free text.
CREATE TABLE public.phase393a_g34_key_requests (
 id uuid PRIMARY KEY, action text NOT NULL CHECK(action IN ('activate','rotate','retire','revoke')),
 key_id text NOT NULL CHECK(key_id ~ '^[0-9a-f]{64}$'),
 spki text, predecessor text CHECK(predecessor ~ '^[0-9a-f]{64}$'),
 reason text NOT NULL CHECK(reason IN ('initial','scheduled_rotation','end_of_use','compromise','administrative_revocation')),
 proposer uuid NOT NULL REFERENCES auth.users(id), proposed_at timestamptz NOT NULL,
 CHECK((action IN ('activate','rotate'))=(spki IS NOT NULL)),
 CHECK((action='rotate')=(predecessor IS NOT NULL)), CHECK(key_id IS DISTINCT FROM predecessor)
);
CREATE TABLE public.phase393a_g34_key_approvals (
 request_id uuid PRIMARY KEY REFERENCES public.phase393a_g34_key_requests(id),
 approver uuid NOT NULL REFERENCES auth.users(id), approved_at timestamptz NOT NULL
);
-- Only the technical attestor imports independently validated, quorum-signed and RFC3161-stamped events.
-- PostgreSQL verifies exact request binding, digest, order, actor separation and lifecycle.
-- PostgreSQL does NOT implement Ed25519 or RFC3161 validation; the offline G34 verifier does.
CREATE TABLE public.phase393a_g34_key_events (
 sequence integer PRIMARY KEY CHECK(sequence BETWEEN 1 AND 512),
 request_id uuid NOT NULL UNIQUE REFERENCES public.phase393a_g34_key_approvals(request_id),
 previous_sha256 text NOT NULL CHECK(previous_sha256 ~ '^[0-9a-f]{64}$'),
 event_sha256 text NOT NULL UNIQUE CHECK(event_sha256 ~ '^[0-9a-f]{64}$'),
 event_text text NOT NULL CHECK(octet_length(event_text)<=262144),
 trusted_at timestamptz NOT NULL, imported_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g34_archive_anchors (
 package_sha256 text PRIMARY KEY CHECK(package_sha256 ~ '^[0-9a-f]{64}$'),
 hour_utc timestamptz NOT NULL REFERENCES public.phase393a_g33_archives(hour_utc),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 receipt_count integer NOT NULL CHECK(receipt_count BETWEEN 1 AND 10000),
 key_id text NOT NULL CHECK(key_id ~ '^[0-9a-f]{64}$'),
 trusted_at timestamptz NOT NULL,
 timestamp_sha256 text NOT NULL CHECK(timestamp_sha256 ~ '^[0-9a-f]{64}$'),
 ledger_head text NOT NULL REFERENCES public.phase393a_g34_key_events(event_sha256),
 anchored_at timestamptz NOT NULL,
 seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[0-9a-f]{64}$'),
 UNIQUE(hour_utc,key_id)
);
CREATE TABLE public.phase393a_g34_restorations (
 id uuid PRIMARY KEY, package_sha256 text NOT NULL REFERENCES public.phase393a_g34_archive_anchors(package_sha256),
 ledger_head text NOT NULL REFERENCES public.phase393a_g34_key_events(event_sha256),
 outcome text NOT NULL CHECK(outcome IN ('verified','quarantined','unavailable')),
 source text CHECK(source IN ('primary','secondary')),
 recorded_at timestamptz NOT NULL,
 seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK((outcome='verified')=(source IS NOT NULL))
);
DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['phase393a_g34_key_requests','phase393a_g34_key_approvals','phase393a_g34_key_events','phase393a_g34_archive_anchors','phase393a_g34_restorations'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor',n);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable()',n||'_immutable',n);
 END LOOP;
END $$;
CREATE INDEX phase393a_g34_request_key ON public.phase393a_g34_key_requests(key_id);
CREATE INDEX phase393a_g34_anchor_hour ON public.phase393a_g34_archive_anchors(hour_utc);
CREATE INDEX phase393a_g34_restoration_anchor ON public.phase393a_g34_restorations(package_sha256);

CREATE FUNCTION public.phase393a_g34_is_admin(p_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=p_id AND u.is_active IS TRUE AND u.is_super_admin IS TRUE)
$$;
CREATE FUNCTION public.phase393a_g34_key_state(p_key text,p_at timestamptz DEFAULT NULL) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT CASE WHEN r.action='rotate' AND r.predecessor=p_key THEN 'retired'
  WHEN r.action='revoke' THEN 'revoked' WHEN r.action='retire' THEN 'retired' ELSE 'active' END
 FROM public.phase393a_g34_key_events e JOIN public.phase393a_g34_key_requests r ON r.id=e.request_id
 WHERE (r.key_id=p_key OR (r.action='rotate' AND r.predecessor=p_key)) AND (p_at IS NULL OR e.trusted_at<=p_at)
 ORDER BY e.sequence DESC LIMIT 1),'not_found')
$$;
CREATE FUNCTION public.phase393a_g34_tip() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT event_sha256 FROM public.phase393a_g34_key_events ORDER BY sequence DESC LIMIT 1),repeat('0',64))
$$;
CREATE FUNCTION public.phase393a_g34_transition(p_action text,p_key text,p_predecessor text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE p_action
 WHEN 'activate' THEN public.phase393a_g34_key_state(p_key)<>'revoked' AND public.phase393a_g34_key_state(p_key)='not_found'
  AND NOT EXISTS(SELECT 1 FROM public.phase393a_g34_key_requests r WHERE public.phase393a_g34_key_state(r.key_id)='active')
 WHEN 'rotate' THEN public.phase393a_g34_key_state(p_key)='not_found' AND public.phase393a_g34_key_state(p_predecessor)='active'
 WHEN 'retire' THEN public.phase393a_g34_key_state(p_key)='active'
 WHEN 'revoke' THEN public.phase393a_g34_key_state(p_key) IN ('active','retired')
 ELSE false END
$$;

CREATE FUNCTION public.phase393a_g34_request_key(p_id uuid,p_action text,p_key text,p_spki text,p_predecessor text,p_reason text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();old public.phase393a_g34_key_requests;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) THEN RAISE EXCEPTION 'National key governance denied' USING ERRCODE='42501';END IF;
 IF p_id IS NULL OR p_action IS NULL OR p_key IS NULL OR p_key !~ '^[0-9a-f]{64}$'
  OR p_reason IS NULL OR NOT ((p_action='activate' AND p_reason='initial') OR (p_action='rotate' AND p_reason='scheduled_rotation')
  OR (p_action='retire' AND p_reason='end_of_use') OR (p_action='revoke' AND p_reason IN ('compromise','administrative_revocation')))
  OR ((p_action='rotate')<>(p_predecessor IS NOT NULL)) OR (p_predecessor IS NOT NULL AND (p_predecessor !~ '^[0-9a-f]{64}$' OR p_predecessor=p_key))
  OR ((p_action IN ('activate','rotate'))<>(p_spki IS NOT NULL)) THEN RAISE EXCEPTION 'Invalid key request' USING ERRCODE='22023';END IF;
 IF p_spki IS NOT NULL THEN
  IF length(p_spki)<>60 OR p_spki !~ '^[A-Za-z0-9+/]{59}=$' THEN RAISE EXCEPTION 'Invalid public key encoding' USING ERRCODE='22023'; END IF;
  IF length(decode(p_spki,'base64'))<>44 OR substring(decode(p_spki,'base64') for 12)<>decode('302a300506032b6570032100','hex') OR encode(decode(p_spki,'base64'),'base64')<>p_spki
   OR encode(sha256(decode(p_spki,'base64')),'hex')<>p_key THEN RAISE EXCEPTION 'Invalid Ed25519 public key' USING ERRCODE='22023'; END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(365,340);
 SELECT * INTO old FROM public.phase393a_g34_key_requests WHERE id=p_id;
 IF FOUND THEN
  IF ROW(old.action,old.key_id,old.spki,old.predecessor,old.reason,old.proposer) IS DISTINCT FROM ROW(p_action,p_key,p_spki,p_predecessor,p_reason,me)
   THEN RAISE EXCEPTION 'Key request replay conflict' USING ERRCODE='23514'; END IF;
  RETURN old.id;
 END IF;
 IF NOT public.phase393a_g34_transition(p_action,p_key,p_predecessor) THEN RAISE EXCEPTION 'Invalid key lifecycle transition' USING ERRCODE='23514'; END IF;
 INSERT INTO public.phase393a_g34_key_requests VALUES(p_id,p_action,p_key,p_spki,p_predecessor,p_reason,me,date_trunc('second',clock_timestamp()));RETURN p_id;
END $$;

CREATE FUNCTION public.phase393a_g34_approve_key(p_id uuid) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();r public.phase393a_g34_key_requests;a public.phase393a_g34_key_approvals;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) THEN RAISE EXCEPTION 'National key governance denied' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(365,340);
 SELECT * INTO r FROM public.phase393a_g34_key_requests WHERE id=p_id;
 IF NOT FOUND OR r.proposer=me OR NOT public.phase393a_g34_is_admin(r.proposer) THEN RAISE EXCEPTION 'Independent active approver required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM public.phase393a_g34_key_approvals WHERE request_id=p_id;
 IF FOUND THEN
  IF a.approver<>me THEN RAISE EXCEPTION 'Approval already recorded' USING ERRCODE='23514';END IF;
  RETURN p_id;
 END IF;
 IF NOT public.phase393a_g34_transition(r.action,r.key_id,r.predecessor) THEN RAISE EXCEPTION 'Invalid key lifecycle transition' USING ERRCODE='23514';END IF;
 INSERT INTO public.phase393a_g34_key_approvals VALUES(p_id,me,date_trunc('second',clock_timestamp()));RETURN p_id;
END $$;

CREATE FUNCTION public.phase393a_g34_prepare_event(p_id uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase393a_g34_key_requests;a public.phase393a_g34_key_approvals;n integer;
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'National key governance denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.phase393a_g34_key_requests WHERE id=p_id;
 SELECT * INTO a FROM public.phase393a_g34_key_approvals WHERE request_id=p_id;
 IF r.id IS NULL OR a.request_id IS NULL OR r.proposer=a.approver OR NOT public.phase393a_g34_is_admin(r.proposer) OR NOT public.phase393a_g34_is_admin(a.approver)
 OR EXISTS(SELECT 1 FROM public.phase393a_g34_key_events WHERE request_id=p_id) OR NOT public.phase393a_g34_transition(r.action,r.key_id,r.predecessor)
 THEN RAISE EXCEPTION 'Approved executable request required' USING ERRCODE='42501';END IF;
 SELECT coalesce(max(sequence),0)+1 INTO n FROM public.phase393a_g34_key_events;
 IF n>512 THEN RAISE EXCEPTION 'Trust ceremony capacity reached' USING ERRCODE='23514';END IF;
 RETURN jsonb_build_object('seq',n,'previous',public.phase393a_g34_tip(),'request_id',r.id,'action',r.action,'key_id',r.key_id,'spki',r.spki,'predecessor',r.predecessor,'reason',r.reason);
END $$;

-- The attestor must have verified BOTH root signatures, pinned policy, actual TSA signature,
-- nonce, message imprint, time and checkpoint outside PostgreSQL before calling this function.
CREATE FUNCTION public.phase393a_g34_import_event(p_event_text text,p_trusted_at timestamptz) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e jsonb;b jsonb;s jsonb;t jsonb;h text;n integer;req uuid;r public.phase393a_g34_key_requests;a public.phase393a_g34_key_approvals;old public.phase393a_g34_key_events;last_at timestamptz;
BEGIN
 IF p_event_text IS NULL OR octet_length(p_event_text)>262144 OR p_trusted_at IS NULL OR NOT isfinite(p_trusted_at) OR p_trusted_at<>date_trunc('second',p_trusted_at) OR p_trusted_at>clock_timestamp()+interval '5 seconds'
 THEN RAISE EXCEPTION 'Invalid attested event' USING ERRCODE='22023';END IF;
 e:=p_event_text::jsonb;b:=e->'body';s:=e->'signatures';t:=e->'timestamp';
 IF jsonb_typeof(e) IS DISTINCT FROM 'object' OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR jsonb_typeof(s) IS DISTINCT FROM 'array' OR jsonb_typeof(t) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Invalid attested structure' USING ERRCODE='22023';END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(e))<>4 OR e->>'schema' IS DISTINCT FROM 'tkd365.g34.key-event.v1'
 OR (SELECT count(*) FROM jsonb_object_keys(b))<>8 OR NOT (b ?& ARRAY['seq','previous','request_id','action','key_id','spki','predecessor','reason'])
 OR jsonb_typeof(b->'seq') IS DISTINCT FROM 'number' OR coalesce(b->>'seq','') !~ '^[1-9][0-9]{0,2}$'
 OR coalesce(b->>'request_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR coalesce(b->>'previous','') !~ '^[0-9a-f]{64}$' OR jsonb_array_length(s)<>2
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(s) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR NOT (x ?& ARRAY['root_id','signature']) OR coalesce(x->>'root_id','') !~ '^[0-9a-f]{64}$' OR coalesce(x->>'signature','') !~ '^[A-Za-z0-9+/]{86}==$')
 OR s->0->>'root_id'=s->1->>'root_id' OR (SELECT count(*) FROM jsonb_object_keys(t))<>3 OR NOT(t ?& ARRAY['tsa_id','query','response'])
 OR coalesce(t->>'tsa_id','') !~ '^[0-9a-f]{64}$' OR coalesce(t->>'query','') !~ '^[A-Za-z0-9+/]+={0,2}$' OR coalesce(t->>'response','') !~ '^[A-Za-z0-9+/]+={0,2}$'
 OR length(t->>'query')>87384 OR length(t->>'response')>87384 THEN RAISE EXCEPTION 'Invalid attested structure' USING ERRCODE='22023';END IF;
 n:=(b->>'seq')::int;req:=(b->>'request_id')::uuid;h:=public.phase393a_g33_mdigest(p_event_text);
 PERFORM pg_advisory_xact_lock(365,340);
 SELECT * INTO old FROM public.phase393a_g34_key_events WHERE request_id=req;
 IF FOUND THEN
  IF ROW(old.event_sha256,old.trusted_at) IS DISTINCT FROM ROW(h,p_trusted_at) THEN RAISE EXCEPTION 'Event replay conflict' USING ERRCODE='23514';END IF;
  RETURN old.event_sha256;
 END IF;
 SELECT * INTO r FROM public.phase393a_g34_key_requests WHERE id=req;
 SELECT * INTO a FROM public.phase393a_g34_key_approvals WHERE request_id=req;
 IF r.id IS NULL OR a.request_id IS NULL OR r.proposer=a.approver OR NOT public.phase393a_g34_is_admin(r.proposer) OR NOT public.phase393a_g34_is_admin(a.approver)
  OR p_trusted_at<a.approved_at OR p_trusted_at<r.proposed_at
 THEN RAISE EXCEPTION 'Approved independent request required' USING ERRCODE='42501';END IF;
 IF b IS DISTINCT FROM jsonb_build_object('seq',n,'previous',b->>'previous','request_id',r.id,'action',r.action,'key_id',r.key_id,'spki',r.spki,'predecessor',r.predecessor,'reason',r.reason)
 THEN RAISE EXCEPTION 'Event differs from approved request' USING ERRCODE='23514';END IF;
 SELECT max(trusted_at) INTO last_at FROM public.phase393a_g34_key_events;
 IF n<>(SELECT coalesce(max(sequence),0)+1 FROM public.phase393a_g34_key_events) OR n>512 OR b->>'previous' IS DISTINCT FROM public.phase393a_g34_tip()
 OR (last_at IS NOT NULL AND p_trusted_at<last_at) OR NOT public.phase393a_g34_transition(r.action,r.key_id,r.predecessor)
 THEN RAISE EXCEPTION 'Stale or invalid key event' USING ERRCODE='23514';END IF;
 INSERT INTO public.phase393a_g34_key_events VALUES(n,req,b->>'previous',h,p_event_text,p_trusted_at,date_trunc('second',clock_timestamp()));
 RETURN h;
END $$;

-- Exact G33 manifest binding, no re-signing/replacement of an earlier anchor. An archive
-- with a retired key can be registered only if the trusted timestamp predates retirement.
CREATE FUNCTION public.phase393a_g34_anchor_archive(p_hour timestamptz,p_receipt_count integer,p_manifest_sha text,p_package_sha text,p_key text,p_trusted_at timestamptz,p_timestamp_sha text,p_ledger_head text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE g public.phase393a_g33_archives;old public.phase393a_g34_archive_anchors;t timestamptz;seal text;
BEGIN
 IF p_hour IS NULL OR p_receipt_count IS NULL OR p_key IS NULL OR p_key !~ '^[0-9a-f]{64}$' OR p_manifest_sha IS NULL OR p_manifest_sha !~ '^[0-9a-f]{64}$'
 OR p_package_sha IS NULL OR p_package_sha !~ '^[0-9a-f]{64}$' OR p_timestamp_sha IS NULL OR p_timestamp_sha !~ '^[0-9a-f]{64}$'
 OR p_ledger_head IS NULL OR p_ledger_head !~ '^[0-9a-f]{64}$' OR p_trusted_at IS NULL OR NOT isfinite(p_trusted_at) OR p_trusted_at<>date_trunc('second',p_trusted_at) OR p_trusted_at>clock_timestamp()+interval '5 seconds'
 THEN RAISE EXCEPTION 'Invalid archive anchor' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,340);
 SELECT * INTO g FROM public.phase393a_g33_archives WHERE hour_utc=p_hour;
 IF NOT FOUND OR g.manifest_sha256 IS DISTINCT FROM p_manifest_sha OR g.manifest_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(g.manifest_text) OR g.receipt_count IS DISTINCT FROM p_receipt_count
 OR p_trusted_at<g.sealed_at OR public.phase393a_g34_key_state(p_key,p_trusted_at)<>'active' OR public.phase393a_g34_key_state(p_key) NOT IN ('active','retired')
 THEN RAISE EXCEPTION 'Archive proof or key not eligible' USING ERRCODE='23514';END IF;
 SELECT * INTO old FROM public.phase393a_g34_archive_anchors WHERE package_sha256=p_package_sha;
 IF FOUND THEN
  IF ROW(old.hour_utc,old.receipt_count,old.manifest_sha256,old.key_id,old.trusted_at,old.timestamp_sha256,old.ledger_head)
  IS DISTINCT FROM ROW(p_hour,p_receipt_count,p_manifest_sha,p_key,p_trusted_at,p_timestamp_sha,p_ledger_head)
  THEN RAISE EXCEPTION 'Archive replay conflict' USING ERRCODE='23514';END IF;
  RETURN old.seal_sha256;
 END IF;
 IF p_ledger_head IS DISTINCT FROM public.phase393a_g34_tip() THEN RAISE EXCEPTION 'Current trust checkpoint required' USING ERRCODE='23514'; END IF;
 t:=date_trunc('second',clock_timestamp());
 seal:=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g34.archive-anchor.v1',p_package_sha,p_hour,p_manifest_sha,p_receipt_count,p_key,p_trusted_at,p_timestamp_sha,p_ledger_head,t)::text);
 INSERT INTO public.phase393a_g34_archive_anchors VALUES(p_package_sha,p_hour,p_manifest_sha,p_receipt_count,p_key,p_trusted_at,p_timestamp_sha,p_ledger_head,t,seal);
 RETURN seal;
END $$;

CREATE FUNCTION public.phase393a_g34_record_restoration(p_id uuid,p_package_sha text,p_ledger_head text,p_outcome text,p_source text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE a public.phase393a_g34_archive_anchors;old public.phase393a_g34_restorations;t timestamptz;seal text;
BEGIN
 IF p_id IS NULL OR p_package_sha IS NULL OR p_package_sha !~ '^[0-9a-f]{64}$' OR p_ledger_head IS NULL OR p_ledger_head !~ '^[0-9a-f]{64}$' OR p_outcome IS NULL OR p_outcome NOT IN ('verified','quarantined','unavailable')
 OR ((p_outcome='verified')<>(p_source IS NOT NULL)) OR (p_source IS NOT NULL AND p_source NOT IN ('primary','secondary'))
 THEN RAISE EXCEPTION 'Invalid restoration outcome' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,340);
 SELECT * INTO a FROM public.phase393a_g34_archive_anchors WHERE package_sha256=p_package_sha;
 IF NOT FOUND OR p_ledger_head IS DISTINCT FROM public.phase393a_g34_tip()
 OR (p_outcome='verified' AND public.phase393a_g34_key_state(a.key_id) NOT IN ('active','retired'))
 THEN RAISE EXCEPTION 'Restoration trust boundary' USING ERRCODE='23514';END IF;
 SELECT * INTO old FROM public.phase393a_g34_restorations WHERE id=p_id;
 IF FOUND THEN
  IF ROW(old.package_sha256,old.ledger_head,old.outcome,old.source) IS DISTINCT FROM ROW(p_package_sha,p_ledger_head,p_outcome,p_source) THEN RAISE EXCEPTION 'Restoration replay conflict' USING ERRCODE='23514';END IF;
  RETURN old.seal_sha256;
 END IF;
 t:=date_trunc('second',clock_timestamp());
 seal:=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g34.restoration.v1',p_id,p_package_sha,p_ledger_head,p_outcome,p_source,t)::text);
 INSERT INTO public.phase393a_g34_restorations VALUES(p_id,p_package_sha,p_ledger_head,p_outcome,p_source,t,seal);RETURN seal;
END $$;

CREATE FUNCTION public.phase393a_g34_dashboard() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE keys jsonb;requests jsonb;pending bigint;quarantined bigint;awaiting bigint;
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'National key governance denied' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('key_id',q.key_id,'state',public.phase393a_g34_key_state(q.key_id)) ORDER BY q.key_id),'[]'::jsonb) INTO keys
 FROM (SELECT DISTINCT r.key_id FROM public.phase393a_g34_key_requests r JOIN public.phase393a_g34_key_events e ON e.request_id=r.id WHERE r.action IN ('activate','rotate')) q;
 SELECT count(*) INTO pending FROM public.phase393a_g34_key_requests r WHERE NOT EXISTS(SELECT 1 FROM public.phase393a_g34_key_events e WHERE e.request_id=r.id);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'action',q.action,'key_id',q.key_id,'predecessor',q.predecessor,'reason',q.reason,'approved',q.approved,'can_approve',q.can_approve,'executable',q.executable) ORDER BY q.proposed_at DESC,q.id),'[]'::jsonb) INTO requests
 FROM (SELECT r.*,a.request_id IS NOT NULL AS approved,(a.request_id IS NULL AND r.proposer<>auth.uid() AND public.phase393a_g34_is_admin(r.proposer) AND public.phase393a_g34_transition(r.action,r.key_id,r.predecessor)) AS can_approve,
 (a.request_id IS NOT NULL AND public.phase393a_g34_is_admin(r.proposer) AND public.phase393a_g34_is_admin(a.approver) AND public.phase393a_g34_transition(r.action,r.key_id,r.predecessor)) AS executable
 FROM public.phase393a_g34_key_requests r LEFT JOIN public.phase393a_g34_key_approvals a ON a.request_id=r.id
 WHERE NOT EXISTS(SELECT 1 FROM public.phase393a_g34_key_events e WHERE e.request_id=r.id) ORDER BY r.proposed_at DESC,r.id LIMIT 50)q;
 SELECT count(*) INTO quarantined FROM public.phase393a_g34_archive_anchors a WHERE public.phase393a_g34_key_state(a.key_id)='revoked';
 SELECT count(*) INTO awaiting FROM public.phase393a_g33_archives a WHERE NOT EXISTS(SELECT 1 FROM public.phase393a_g34_archive_anchors x WHERE x.hour_utc=a.hour_utc AND public.phase393a_g34_key_state(x.key_id) IN ('active','retired'));
 RETURN jsonb_build_object('scope','g34-private-governance','as_of',to_char(statement_timestamp(),'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'ledger_head',public.phase393a_g34_tip(),'sequence',(SELECT coalesce(max(sequence),0) FROM public.phase393a_g34_key_events),
  'keys',keys,'requests',requests,'pending_requests',pending,'unanchored_hours',awaiting,'quarantined_packages',quarantined,
  'anchored_packages',(SELECT count(*) FROM public.phase393a_g34_archive_anchors),'restorations',(SELECT count(*) FROM public.phase393a_g34_restorations));
END $$;

REVOKE ALL ON FUNCTION public.phase393a_g34_is_admin(uuid),public.phase393a_g34_key_state(text,timestamptz),public.phase393a_g34_tip(),public.phase393a_g34_transition(text,text,text),
 public.phase393a_g34_request_key(uuid,text,text,text,text,text),public.phase393a_g34_approve_key(uuid),public.phase393a_g34_prepare_event(uuid),
 public.phase393a_g34_import_event(text,timestamptz),public.phase393a_g34_anchor_archive(timestamptz,integer,text,text,text,timestamptz,text,text),
 public.phase393a_g34_record_restoration(uuid,text,text,text,text),public.phase393a_g34_dashboard()
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor;
GRANT EXECUTE ON FUNCTION public.phase393a_g34_request_key(uuid,text,text,text,text,text),public.phase393a_g34_approve_key(uuid),public.phase393a_g34_prepare_event(uuid),public.phase393a_g34_dashboard() TO authenticated;
GRANT EXECUTE ON FUNCTION public.phase393a_g34_import_event(text,timestamptz),public.phase393a_g34_anchor_archive(timestamptz,integer,text,text,text,timestamptz,text,text),public.phase393a_g34_record_restoration(uuid,text,text,text,text) TO tkd365_g34_attestor;
COMMIT;
