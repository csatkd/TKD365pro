-- G38: candidate for disposable rehearsal, no production deployment or migration.
BEGIN;
CREATE ROLE tkd365_g38_auditor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE tkd365_g38_attestor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE tkd365_g38_qualifier NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO tkd365_g38_auditor,tkd365_g38_attestor,tkd365_g38_qualifier;
CREATE TABLE public.phase393a_g38_campaigns(
 id uuid PRIMARY KEY,from_utc timestamptz NOT NULL,until_utc timestamptz NOT NULL,created_at timestamptz NOT NULL,
 CHECK(until_utc>from_utc AND until_utc<=from_utc+interval '31 days')
);
CREATE TABLE public.phase393a_g38_segments(
 id uuid PRIMARY KEY,campaign_id uuid NOT NULL REFERENCES public.phase393a_g38_campaigns(id),sequence integer NOT NULL CHECK(sequence BETWEEN 1 AND 5000),
 from_utc timestamptz NOT NULL,until_utc timestamptz NOT NULL,snapshot jsonb NOT NULL,body_text text NOT NULL CHECK(octet_length(body_text)<=65536),
 body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),previous_sha256 text NOT NULL CHECK(previous_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL,UNIQUE(campaign_id,sequence),UNIQUE(campaign_id,from_utc),CHECK(until_utc>from_utc AND until_utc<=from_utc+interval '24 hours')
);
CREATE TABLE public.phase393a_g38_rechecks(
 id uuid PRIMARY KEY,segment_id uuid NOT NULL REFERENCES public.phase393a_g38_segments(id),snapshot jsonb NOT NULL,
 matches boolean NOT NULL,body_text text NOT NULL CHECK(octet_length(body_text)<=65536),body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),checked_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g38_campaign_seals(
 campaign_id uuid PRIMARY KEY REFERENCES public.phase393a_g38_campaigns(id),body_text text NOT NULL CHECK(octet_length(body_text)<=65536),
 body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),sealed_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g38_witness_requests(
 id uuid PRIMARY KEY,body_text text NOT NULL CHECK(octet_length(body_text)<=8192),body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),
 proposer uuid NOT NULL REFERENCES auth.users(id),proposed_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g38_witness_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.phase393a_g38_witness_requests(id),approver uuid NOT NULL REFERENCES auth.users(id),
 approved_at timestamptz NOT NULL,seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[a-f0-9]{64}$')
);
CREATE TABLE public.phase393a_g38_witness_events(
 sequence integer PRIMARY KEY CHECK(sequence>0),request_id uuid NOT NULL UNIQUE REFERENCES public.phase393a_g38_witness_requests(id),
 previous_sha256 text NOT NULL CHECK(previous_sha256 ~ '^[a-f0-9]{64}$'),envelope_text text NOT NULL CHECK(octet_length(envelope_text)<=262144),
 envelope_sha256 text NOT NULL UNIQUE CHECK(envelope_sha256 ~ '^[a-f0-9]{64}$'),trusted_at timestamptz NOT NULL,recorded_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g38_evidence(
 id uuid PRIMARY KEY,revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),kind text NOT NULL CHECK(kind IN ('ci_sql','build_browser','load','physical_worm','physical_multisite','security_review','data_protection')),
 scope text NOT NULL CHECK(scope IN ('laboratory','external_attestation')),verdict text NOT NULL CHECK(verdict IN ('passed','failed')),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[a-f0-9]{64}$'),assessor_sha256 text NOT NULL CHECK(assessor_sha256 ~ '^[a-f0-9]{64}$'),
 body_text text NOT NULL CHECK(octet_length(body_text)<=65536),body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),recorded_at timestamptz NOT NULL,
 UNIQUE(revision,kind,evidence_sha256)
);
CREATE TABLE public.phase393a_g38_dossiers(
 id uuid PRIMARY KEY,revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),campaign_id uuid REFERENCES public.phase393a_g38_campaign_seals(campaign_id),pair_id uuid REFERENCES public.phase393a_g37_pairs(id),
 body_text text NOT NULL CHECK(octet_length(body_text)<=65536),body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),captured_at timestamptz NOT NULL
);
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['phase393a_g38_campaigns','phase393a_g38_segments','phase393a_g38_rechecks','phase393a_g38_campaign_seals','phase393a_g38_witness_requests','phase393a_g38_witness_approvals','phase393a_g38_witness_events','phase393a_g38_evidence','phase393a_g38_dossiers'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker,tkd365_g36_monitor,tkd365_g36_recovery,tkd365_g37_auditor,tkd365_g37_witness,tkd365_g38_auditor,tkd365_g38_attestor,tkd365_g38_qualifier',n);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable()',n||'_immutable',n);
 END LOOP;
END $$;
CREATE INDEX phase393a_g38_archive_time ON public.phase393a_g33_archives(sealed_at,hour_utc);
CREATE INDEX phase393a_g38_queue_time ON public.phase393a_g35_job_events(recorded_at,job_id,sequence);
CREATE INDEX phase393a_g38_job_time ON public.phase393a_g35_archive_jobs(discovered_at,id);
CREATE INDEX phase393a_g38_recheck_latest ON public.phase393a_g38_rechecks(segment_id,checked_at DESC,id DESC);
CREATE INDEX phase393a_g38_evidence_latest ON public.phase393a_g38_evidence(revision,kind,recorded_at DESC,id DESC);

-- Closed time-of-recording ranges, not archive hour (late historical archive creation is a new event).
-- Reject oversized ranges before hashing; never silently truncate. No access to citizen contents from RPC.
CREATE FUNCTION public.phase393a_g38_snapshot(p_from timestamptz,p_until timestamptz) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE na bigint;ne bigint;nj bigint;ba bigint;be bigint;bj bigint;total bigint;sa text;se text;sj text;
BEGIN
 IF p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until) OR p_until<=p_from OR p_until>p_from+interval '24 hours' THEN RAISE EXCEPTION 'Invalid segment range' USING ERRCODE='22023';END IF;
 SELECT count(*),coalesce(sum(q.n),0) INTO na,total FROM (SELECT octet_length(manifest_text) n FROM public.phase393a_g33_archives WHERE sealed_at>=p_from AND sealed_at<p_until LIMIT 121)q;
 SELECT count(*) INTO ne FROM (SELECT 1 FROM public.phase393a_g35_job_events WHERE recorded_at>=p_from AND recorded_at<p_until LIMIT 10001)q;
 SELECT count(*) INTO nj FROM (SELECT 1 FROM public.phase393a_g35_archive_jobs WHERE discovered_at>=p_from AND discovered_at<p_until LIMIT 5001)q;
 IF na>120 OR total>67108864 OR ne>10000 OR nj>5000 THEN RAISE EXCEPTION 'Segment bound exceeded; divide into smaller intervals' USING ERRCODE='23514';END IF;
 SELECT count(*) FILTER(WHERE a.manifest_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(a.manifest_text)),
 public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(a.hour_utc,a.sealed_at,a.receipt_count,a.manifest_sha256,public.phase393a_g33_mdigest(a.manifest_text)) ORDER BY a.sealed_at,a.hour_utc),'[]'::jsonb)::text) INTO ba,sa
 FROM public.phase393a_g33_archives a WHERE a.sealed_at>=p_from AND a.sealed_at<p_until;
 SELECT count(*) FILTER(WHERE e.seal_sha256 IS DISTINCT FROM public.phase393a_g35_event_digest(e)
 OR e.previous_sha256 IS DISTINCT FROM coalesce((SELECT p.seal_sha256 FROM public.phase393a_g35_job_events p WHERE p.job_id=e.job_id AND p.sequence=e.sequence-1),repeat('0',64))
 OR (e.sequence>1 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g35_job_events p WHERE p.job_id=e.job_id AND p.sequence=e.sequence-1))),
 public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(e.job_id,e.sequence,e.recorded_at,e.seal_sha256,public.phase393a_g35_event_digest(e)) ORDER BY e.recorded_at,e.job_id,e.sequence),'[]'::jsonb)::text) INTO be,se
 FROM public.phase393a_g35_job_events e WHERE e.recorded_at>=p_from AND e.recorded_at<p_until;
 SELECT count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM public.phase393a_g35_job_events e WHERE e.job_id=j.id AND e.sequence=1)),
 public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(j.id,j.hour_utc,j.discovered_at) ORDER BY j.discovered_at,j.id),'[]'::jsonb)::text) INTO bj,sj
 FROM public.phase393a_g35_archive_jobs j WHERE j.discovered_at>=p_from AND j.discovered_at<p_until;
 RETURN jsonb_build_object('archives',na,'events',ne,'jobs',nj,'errors',ba+be+bj,'archives_sha256',sa,'events_sha256',se,'jobs_sha256',sj);
END $$;
CREATE FUNCTION public.phase393a_g38_open(p_id uuid,p_from timestamptz,p_until timestamptz) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_g38_campaigns;
BEGIN
 IF p_id IS NULL OR p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until) OR p_from<>date_trunc('minute',p_from) OR p_until<>date_trunc('minute',p_until)
 OR p_until<=p_from OR p_until>p_from+interval '31 days' OR p_until>date_trunc('hour',clock_timestamp())-interval '1 hour' THEN RAISE EXCEPTION 'Closed campaign range required' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO c FROM public.phase393a_g38_campaigns WHERE id=p_id;
 IF FOUND THEN IF ROW(c.from_utc,c.until_utc) IS DISTINCT FROM ROW(p_from,p_until) THEN RAISE EXCEPTION 'Campaign replay conflict' USING ERRCODE='23514';END IF;RETURN c.id;END IF;
 INSERT INTO public.phase393a_g38_campaigns VALUES(p_id,p_from,p_until,date_trunc('second',clock_timestamp()));RETURN p_id;
END $$;
CREATE FUNCTION public.phase393a_g38_append_segment(p_campaign uuid,p_id uuid,p_until timestamptz) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_g38_campaigns;old public.phase393a_g38_segments;prior public.phase393a_g38_segments;f timestamptz;t timestamptz;n integer;prev text;s jsonb;b text;
BEGIN
 IF p_id IS NULL OR p_campaign IS NULL OR p_until IS NULL OR NOT isfinite(p_until) OR p_until<>date_trunc('minute',p_until) THEN RAISE EXCEPTION 'Segment parameters invalid' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO old FROM public.phase393a_g38_segments WHERE id=p_id;
 IF FOUND THEN IF old.campaign_id<>p_campaign OR old.until_utc<>p_until OR old.body_sha256<>public.phase393a_g33_mdigest(old.body_text) THEN RAISE EXCEPTION 'Segment replay conflict' USING ERRCODE='23514';END IF;RETURN jsonb_build_object('body',old.body_text,'sha256',old.body_sha256);END IF;
 SELECT * INTO c FROM public.phase393a_g38_campaigns WHERE id=p_campaign;
 IF c.id IS NULL OR EXISTS(SELECT 1 FROM public.phase393a_g38_campaign_seals WHERE campaign_id=p_campaign) THEN RAISE EXCEPTION 'Campaign absent or sealed' USING ERRCODE='23514';END IF;
 SELECT * INTO prior FROM public.phase393a_g38_segments WHERE campaign_id=p_campaign ORDER BY sequence DESC LIMIT 1;
 f:=coalesce(prior.until_utc,c.from_utc);n:=coalesce(prior.sequence,0)+1;prev:=coalesce(prior.body_sha256,repeat('0',64));
 IF p_until<=f OR p_until>c.until_utc OR p_until>f+interval '24 hours' OR n>5000 OR (prior.id IS NOT NULL AND prior.body_sha256<>public.phase393a_g33_mdigest(prior.body_text)) THEN RAISE EXCEPTION 'Segment continuity or bound failed' USING ERRCODE='23514';END IF;
 s:=public.phase393a_g38_snapshot(f,p_until);t:=clock_timestamp();
 b:=jsonb_build_object('schema','tkd365.g38.segment.v1','id',p_id,'campaign_id',p_campaign,'sequence',n,'from',to_char(f,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'until',to_char(p_until,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'previous_sha256',prev,'snapshot',s,'captured_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text;
 INSERT INTO public.phase393a_g38_segments VALUES(p_id,p_campaign,n,f,p_until,s,b,public.phase393a_g33_mdigest(b),prev,t);
 RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
CREATE FUNCTION public.phase393a_g38_recheck(p_segment uuid,p_id uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE seg public.phase393a_g38_segments;r public.phase393a_g38_rechecks;s jsonb;b text;t timestamptz;ok boolean;
BEGIN
 IF p_id IS NULL OR p_segment IS NULL THEN RAISE EXCEPTION 'Recheck identifiers required' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO r FROM public.phase393a_g38_rechecks WHERE id=p_id;
 IF FOUND THEN IF r.segment_id<>p_segment OR r.body_sha256<>public.phase393a_g33_mdigest(r.body_text) THEN RAISE EXCEPTION 'Recheck replay conflict' USING ERRCODE='23514';END IF;RETURN jsonb_build_object('body',r.body_text,'sha256',r.body_sha256);END IF;
 SELECT * INTO seg FROM public.phase393a_g38_segments WHERE id=p_segment;
 IF seg.id IS NULL OR seg.body_sha256<>public.phase393a_g33_mdigest(seg.body_text) OR seg.body_text::jsonb->'snapshot' IS DISTINCT FROM seg.snapshot THEN RAISE EXCEPTION 'Invalid segment' USING ERRCODE='23514';END IF;
 s:=public.phase393a_g38_snapshot(seg.from_utc,seg.until_utc);ok:=s=seg.snapshot;t:=clock_timestamp();
 b:=jsonb_build_object('schema','tkd365.g38.recheck.v1','id',p_id,'segment_id',p_segment,'segment_sha256',seg.body_sha256,'snapshot',s,'matches',ok,'checked_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text;
 INSERT INTO public.phase393a_g38_rechecks VALUES(p_id,p_segment,s,ok,b,public.phase393a_g33_mdigest(b),t);
 RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
CREATE FUNCTION public.phase393a_g38_seal_campaign(p_campaign uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_g38_campaigns;old public.phase393a_g38_campaign_seals;n bigint;bad bigint;na bigint;ne bigint;nj bigint;root text;last_at timestamptz;ending timestamptz;tip text;t timestamptz;b text;
BEGIN
 PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO old FROM public.phase393a_g38_campaign_seals WHERE campaign_id=p_campaign;
 IF FOUND THEN RETURN jsonb_build_object('body',old.body_text,'sha256',old.body_sha256);END IF;
 SELECT * INTO c FROM public.phase393a_g38_campaigns WHERE id=p_campaign;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign absent' USING ERRCODE='23514';END IF;
 SELECT max(created_at),max(until_utc) INTO last_at,ending FROM public.phase393a_g38_segments WHERE campaign_id=p_campaign;
 SELECT body_sha256 INTO tip FROM public.phase393a_g38_segments WHERE campaign_id=p_campaign ORDER BY sequence DESC LIMIT 1;
 IF ending IS DISTINCT FROM c.until_utc THEN RAISE EXCEPTION 'Campaign coverage incomplete' USING ERRCODE='23514';END IF;
 SELECT count(*),count(*) FILTER(WHERE x.sequence<>x.expected OR x.from_utc<>coalesce(x.prior_until,c.from_utc) OR x.previous_sha256<>coalesce(x.prior_sha,repeat('0',64))
 OR x.body_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(x.body_text) OR x.body_text::jsonb->'snapshot' IS DISTINCT FROM x.snapshot OR (x.snapshot->>'errors')::int<>0
 OR r.id IS NULL OR NOT r.matches OR r.snapshot IS DISTINCT FROM x.snapshot OR r.body_text::jsonb->'snapshot' IS DISTINCT FROM r.snapshot OR r.body_text::jsonb->>'segment_sha256' IS DISTINCT FROM x.body_sha256 OR r.body_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(r.body_text)
 OR r.checked_at<last_at OR r.checked_at<clock_timestamp()-interval '24 hours' OR r.checked_at>clock_timestamp()),
 coalesce(sum((x.snapshot->>'archives')::bigint),0),coalesce(sum((x.snapshot->>'events')::bigint),0),coalesce(sum((x.snapshot->>'jobs')::bigint),0),
 public.phase393a_g33_mdigest(string_agg(x.body_sha256||r.body_sha256,'' ORDER BY x.sequence)) INTO n,bad,na,ne,nj,root
 FROM (SELECT s.*,lag(s.until_utc) OVER(ORDER BY s.sequence) prior_until,lag(s.body_sha256) OVER(ORDER BY s.sequence) prior_sha,row_number() OVER(ORDER BY s.sequence) expected FROM public.phase393a_g38_segments s WHERE s.campaign_id=p_campaign)x
 LEFT JOIN LATERAL (SELECT r.* FROM public.phase393a_g38_rechecks r WHERE r.segment_id=x.id ORDER BY r.checked_at DESC,r.id DESC LIMIT 1)r ON true;
 IF n=0 OR n>5000 OR bad<>0 OR na+ne+nj=0 THEN RAISE EXCEPTION 'Contiguous zero-error campaign with current matching rechecks required' USING ERRCODE='23514';END IF;
 t:=clock_timestamp();b:=jsonb_build_object('schema','tkd365.g38.campaign-seal.v1','campaign_id',p_campaign,'from',to_char(c.from_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'until',to_char(c.until_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'segment_count',n,'archives',na,'events',ne,'jobs',nj,'segment_tip',tip,'segment_root',root,'sealed_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'scope','stored-digests-recording-time','publication','blocked')::text;
 INSERT INTO public.phase393a_g38_campaign_seals VALUES(p_campaign,b,public.phase393a_g33_mdigest(b),t);RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
-- Witness lifecycle: immutable institutional requests and independent approvals, plus externally
-- verified two-governance-root signatures and timestamp. No private key/secret stored in SQL.
CREATE FUNCTION public.phase393a_g38_witness_tip() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT envelope_sha256 FROM public.phase393a_g38_witness_events ORDER BY sequence DESC LIMIT 1),repeat('0',64))
$$;
CREATE FUNCTION public.phase393a_g38_roster_at(p_at timestamptz) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT r.body_text::jsonb->'roster' FROM public.phase393a_g38_witness_events e JOIN public.phase393a_g38_witness_requests r ON r.id=e.request_id
 WHERE r.body_text::jsonb->>'action' IN ('initialize','rotate') AND e.trusted_at<=p_at ORDER BY e.sequence DESC LIMIT 1),'[]'::jsonb)
$$;
CREATE FUNCTION public.phase393a_g38_witness_state(p_key text) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE
 WHEN EXISTS(SELECT 1 FROM public.phase393a_g38_witness_events e JOIN public.phase393a_g38_witness_requests r ON r.id=e.request_id WHERE r.body_text::jsonb->>'action'='revoke' AND r.body_text::jsonb->>'target_id'=p_key) THEN 'revoked'
 WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(public.phase393a_g38_roster_at('infinity'::timestamptz)) AS items(x) WHERE x->>'id'=p_key) THEN 'active'
 WHEN EXISTS(SELECT 1 FROM public.phase393a_g38_witness_events e JOIN public.phase393a_g38_witness_requests r ON r.id=e.request_id CROSS JOIN LATERAL jsonb_array_elements(r.body_text::jsonb->'roster') AS items(x) WHERE x->>'id'=p_key) THEN 'retired'
 ELSE 'unknown' END
$$;
CREATE FUNCTION public.phase393a_g38_transition(p_action text,p_roster jsonb,p_target text) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE x jsonb;seen text[]:=ARRAY[]::text[];der bytea;key_id text;
BEGIN
 IF p_action IN ('initialize','rotate') THEN
  IF p_target IS NOT NULL OR jsonb_typeof(p_roster) IS DISTINCT FROM 'array' OR jsonb_array_length(p_roster)<>3
  OR (p_action='initialize') IS DISTINCT FROM (NOT EXISTS(SELECT 1 FROM public.phase393a_g38_witness_events)) THEN RETURN false;END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(p_roster) LOOP
   IF jsonb_typeof(x) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(x))<>2 OR coalesce(x->>'id','') !~ '^[a-f0-9]{64}$' OR coalesce(x->>'spki','') !~ '^[A-Za-z0-9+/]{59}=$' THEN RETURN false;END IF;
   der:=decode(x->>'spki','base64');key_id:=x->>'id';
   IF octet_length(der)<>44 OR encode(der,'base64')<>x->>'spki' OR substring(der FROM 1 FOR 12)<>decode('302a300506032b6570032100','hex') OR encode(sha256(der),'hex')<>key_id
   OR key_id=ANY(seen) OR public.phase393a_g38_witness_state(key_id)<>'unknown' OR public.phase393a_g34_key_state(key_id)<>'not_found' THEN RETURN false;END IF;
   seen:=array_append(seen,key_id);
  END LOOP;RETURN true;
 ELSIF p_action='revoke' THEN
  RETURN p_roster='[]'::jsonb AND coalesce(p_target,'') ~ '^[a-f0-9]{64}$' AND public.phase393a_g38_witness_state(p_target) IN ('active','retired');
 END IF;RETURN false;
END $$;
CREATE FUNCTION public.phase393a_g38_propose_witness(p_id uuid,p_action text,p_roster jsonb,p_target text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();r public.phase393a_g38_witness_requests;b text;n bigint;roster jsonb;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) OR p_id IS NULL THEN RAISE EXCEPTION 'Witness governance denied' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_roster) IS DISTINCT FROM 'array' OR jsonb_array_length(p_roster)>3 OR p_action IS NULL OR p_action NOT IN ('initialize','rotate','revoke') THEN RAISE EXCEPTION 'Witness request shape' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(x ORDER BY (x->>'id') COLLATE "C"),'[]'::jsonb) INTO roster FROM jsonb_array_elements(p_roster) AS items(x);
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO r FROM public.phase393a_g38_witness_requests WHERE id=p_id;
 IF FOUND THEN
  IF r.proposer<>me OR r.body_text::jsonb->>'action' IS DISTINCT FROM p_action OR r.body_text::jsonb->'roster' IS DISTINCT FROM roster OR r.body_text::jsonb->>'target_id' IS DISTINCT FROM p_target OR r.body_sha256<>public.phase393a_g33_mdigest(r.body_text) THEN RAISE EXCEPTION 'Witness request replay conflict' USING ERRCODE='23514';END IF;
  RETURN jsonb_build_object('body',r.body_text,'sha256',r.body_sha256);
 END IF;
 IF NOT coalesce(public.phase393a_g38_transition(p_action,roster,p_target),false) THEN RAISE EXCEPTION 'Witness transition denied' USING ERRCODE='23514';END IF;
 SELECT coalesce(max(sequence),0)+1 INTO n FROM public.phase393a_g38_witness_events;
 b:=jsonb_build_object('schema','tkd365.g38.witness-event-body.v1','sequence',n,'previous_sha256',public.phase393a_g38_witness_tip(),'request_id',p_id,'action',p_action,'roster',roster,'target_id',p_target)::text;
 INSERT INTO public.phase393a_g38_witness_requests VALUES(p_id,b,public.phase393a_g33_mdigest(b),me,date_trunc('second',clock_timestamp()));
 RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
CREATE FUNCTION public.phase393a_g38_approve_witness(p_id uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();r public.phase393a_g38_witness_requests;a public.phase393a_g38_witness_approvals;b jsonb;t timestamptz;s text;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) THEN RAISE EXCEPTION 'Witness governance denied' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO r FROM public.phase393a_g38_witness_requests WHERE id=p_id;b:=r.body_text::jsonb;
 IF r.id IS NULL OR r.proposer=me OR NOT public.phase393a_g34_is_admin(r.proposer) OR b->>'previous_sha256' IS DISTINCT FROM public.phase393a_g38_witness_tip()
 OR r.body_sha256<>public.phase393a_g33_mdigest(r.body_text) OR NOT coalesce(public.phase393a_g38_transition(b->>'action',b->'roster',b->>'target_id'),false) THEN RAISE EXCEPTION 'Independent active approver and current transition required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM public.phase393a_g38_witness_approvals WHERE request_id=p_id;
 IF FOUND THEN IF a.approver<>me THEN RAISE EXCEPTION 'Witness approval already recorded' USING ERRCODE='42501';END IF;RETURN a.seal_sha256;END IF;
 t:=date_trunc('second',clock_timestamp());s:=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g38.witness-approval.v1',r.id,r.body_sha256,me,t)::text);
 INSERT INTO public.phase393a_g38_witness_approvals VALUES(r.id,me,t,s);RETURN s;
END $$;
CREATE FUNCTION public.phase393a_g38_record_witness(p_envelope text,p_trusted_at timestamptz) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e jsonb;b jsonb;r public.phase393a_g38_witness_requests;a public.phase393a_g38_witness_approvals;old public.phase393a_g38_witness_events;n bigint;s text;rid uuid;
BEGIN
 IF p_envelope IS NULL OR octet_length(p_envelope)>262144 OR p_trusted_at IS NULL OR NOT isfinite(p_trusted_at) THEN RAISE EXCEPTION 'Invalid witness evidence' USING ERRCODE='22023';END IF;
 e:=p_envelope::jsonb;
 IF jsonb_typeof(e) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(e))<>4 OR e->>'schema' IS DISTINCT FROM 'tkd365.g38.witness-event.v1' OR jsonb_typeof(e->'body') IS DISTINCT FROM 'string'
 OR jsonb_typeof(e->'signatures') IS DISTINCT FROM 'array' OR jsonb_array_length(e->'signatures')<>2 OR jsonb_typeof(e->'timestamp') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Witness event shape' USING ERRCODE='22023';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(e->'signatures') AS items(x) WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(x))<>2 OR coalesce(x->>'key_id','') !~ '^[a-f0-9]{64}$' OR coalesce(x->>'signature','') !~ '^[A-Za-z0-9+/]{86}==$')
 OR (e->'signatures'->0->>'key_id') COLLATE "C" >= (e->'signatures'->1->>'key_id') COLLATE "C"
 OR (SELECT count(*) FROM jsonb_object_keys(e->'timestamp'))<>3 OR coalesce(e->'timestamp'->>'tsa_id','') !~ '^[a-f0-9]{64}$'
 OR coalesce(e->'timestamp'->>'query','') !~ '^[A-Za-z0-9+/]+={0,2}$' OR coalesce(e->'timestamp'->>'response','') !~ '^[A-Za-z0-9+/]+={0,2}$' THEN RAISE EXCEPTION 'Witness proof shape' USING ERRCODE='22023';END IF;
 b:=(e->>'body')::jsonb;rid:=(b->>'request_id')::uuid;s:=public.phase393a_g33_mdigest(p_envelope);
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO old FROM public.phase393a_g38_witness_events WHERE request_id=rid;
 IF FOUND THEN IF old.envelope_sha256<>s OR old.trusted_at<>p_trusted_at OR old.envelope_sha256<>public.phase393a_g33_mdigest(old.envelope_text) THEN RAISE EXCEPTION 'Witness event replay conflict' USING ERRCODE='23514';END IF;RETURN s;END IF;
 SELECT * INTO r FROM public.phase393a_g38_witness_requests WHERE id=rid;SELECT * INTO a FROM public.phase393a_g38_witness_approvals WHERE request_id=rid;
 SELECT coalesce(max(sequence),0)+1 INTO n FROM public.phase393a_g38_witness_events;
 IF r.id IS NULL OR a.request_id IS NULL OR a.approver=r.proposer OR NOT public.phase393a_g34_is_admin(r.proposer) OR NOT public.phase393a_g34_is_admin(a.approver)
 OR r.body_sha256<>public.phase393a_g33_mdigest(r.body_text) OR a.seal_sha256<>public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g38.witness-approval.v1',r.id,r.body_sha256,a.approver,a.approved_at)::text)
 OR e->>'body' IS DISTINCT FROM r.body_text OR (b->>'sequence')::bigint<>n OR b->>'previous_sha256' IS DISTINCT FROM public.phase393a_g38_witness_tip()
 OR p_trusted_at<a.approved_at OR p_trusted_at<clock_timestamp()-interval '10 minutes' OR p_trusted_at>clock_timestamp() OR EXISTS(SELECT 1 FROM public.phase393a_g38_witness_events x WHERE x.trusted_at>p_trusted_at)
 OR NOT coalesce(public.phase393a_g38_transition(b->>'action',b->'roster',b->>'target_id'),false) THEN RAISE EXCEPTION 'Unapproved, stale or conflicting witness event' USING ERRCODE='23514';END IF;
 INSERT INTO public.phase393a_g38_witness_events VALUES(n,r.id,b->>'previous_sha256',p_envelope,s,p_trusted_at,date_trunc('second',clock_timestamp()));RETURN s;
END $$;
-- Conservative historical eligibility: preserve all bytes; any revoked signer quarantines the anchor.
CREATE FUNCTION public.phase393a_g38_anchor_status(p_envelope text,p_at timestamptz,p_current boolean DEFAULT false) RETURNS text
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE e jsonb;roster jsonb;k text;state text;seen text[]:=ARRAY[]::text[];
BEGIN
 e:=p_envelope::jsonb;roster:=public.phase393a_g38_roster_at(p_at);
 IF jsonb_typeof(e->'signatures') IS DISTINCT FROM 'array' OR jsonb_array_length(e->'signatures')<>2 OR jsonb_array_length(roster)<>3 THEN RETURN 'unqualified';END IF;
 FOR k IN SELECT x->>'key_id' FROM jsonb_array_elements(e->'signatures') AS items(x) LOOP
  IF k IS NULL OR k=ANY(seen) THEN RETURN 'unqualified';END IF;
  state:=public.phase393a_g38_witness_state(k);
  IF state='revoked' THEN RETURN 'quarantined';END IF;
  IF state='unknown' OR (p_current AND state<>'active') OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(roster) AS items(x) WHERE x->>'id'=k) THEN RETURN 'unqualified';END IF;
  seen:=array_append(seen,k);
 END LOOP;RETURN 'eligible';
END $$;
-- Evidence intake is an attestation, not proof that infrastructure was physically examined.
CREATE FUNCTION public.phase393a_g38_record_evidence(p_id uuid,p_revision text,p_kind text,p_scope text,p_verdict text,p_evidence_sha256 text,p_assessor_sha256 text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE old public.phase393a_g38_evidence;b text;t timestamptz;
BEGIN
 IF p_id IS NULL OR coalesce(p_revision,'') !~ '^[a-f0-9]{40}$' OR p_kind IS NULL OR p_kind NOT IN ('ci_sql','build_browser','load','physical_worm','physical_multisite','security_review','data_protection')
 OR p_scope IS NULL OR p_scope NOT IN ('laboratory','external_attestation') OR p_verdict IS NULL OR p_verdict NOT IN ('passed','failed')
 OR coalesce(p_evidence_sha256,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_assessor_sha256,'') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Qualification evidence shape' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO old FROM public.phase393a_g38_evidence WHERE id=p_id;
 IF FOUND THEN
  IF ROW(old.revision,old.kind,old.scope,old.verdict,old.evidence_sha256,old.assessor_sha256) IS DISTINCT FROM ROW(p_revision,p_kind,p_scope,p_verdict,p_evidence_sha256,p_assessor_sha256) THEN RAISE EXCEPTION 'Evidence replay conflict' USING ERRCODE='23514';END IF;RETURN jsonb_build_object('body',old.body_text,'sha256',old.body_sha256);
 END IF;
 t:=clock_timestamp();b:=jsonb_build_object('schema','tkd365.g38.qualification-evidence.v1','id',p_id,'revision',p_revision,'kind',p_kind,'scope',p_scope,'verdict',p_verdict,'evidence_sha256',p_evidence_sha256,'assessor_sha256',p_assessor_sha256,'recorded_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text;
 INSERT INTO public.phase393a_g38_evidence VALUES(p_id,p_revision,p_kind,p_scope,p_verdict,p_evidence_sha256,p_assessor_sha256,b,public.phase393a_g33_mdigest(b),t);
 RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
-- Dossier is a sealed snapshot for institutional review, not a release order.
CREATE FUNCTION public.phase393a_g38_dossier(p_id uuid,p_revision text,p_campaign uuid DEFAULT NULL,p_pair uuid DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE old public.phase393a_g38_dossiers;c public.phase393a_g38_campaign_seals;p public.phase393a_g37_pairs;ca public.phase393a_g37_anchors;pa public.phase393a_g37_anchors;
 evidence jsonb;missing text[];candidate boolean;t timestamptz;b text;
BEGIN
 IF p_id IS NULL OR coalesce(p_revision,'') !~ '^[a-f0-9]{40}$' THEN RAISE EXCEPTION 'Dossier id and candidate revision required' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO old FROM public.phase393a_g38_dossiers WHERE id=p_id;
 IF FOUND THEN IF ROW(old.revision,old.campaign_id,old.pair_id) IS DISTINCT FROM ROW(p_revision,p_campaign,p_pair) THEN RAISE EXCEPTION 'Dossier replay conflict' USING ERRCODE='23514';END IF;RETURN jsonb_build_object('body',old.body_text,'sha256',old.body_sha256);END IF;
 SELECT * INTO c FROM public.phase393a_g38_campaign_seals WHERE campaign_id=p_campaign;SELECT * INTO p FROM public.phase393a_g37_pairs WHERE id=p_pair;
 IF (p_campaign IS NOT NULL AND c.campaign_id IS NULL) OR (p_pair IS NOT NULL AND p.id IS NULL) THEN RAISE EXCEPTION 'Dossier references unknown' USING ERRCODE='23514';END IF;
 SELECT * INTO ca FROM public.phase393a_g37_anchors WHERE subject_kind='segmented_audit' AND subject_id=p_campaign;
 SELECT * INTO pa FROM public.phase393a_g37_anchors WHERE subject_kind='logical_recovery_pair' AND subject_id=p_pair;
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',k,'evidence_id',x.id,'scope',x.scope,'verdict',x.verdict,'sha256',x.body_sha256,'current',coalesce(x.recorded_at>=clock_timestamp()-interval '30 days' AND x.body_sha256=public.phase393a_g33_mdigest(x.body_text),false)) ORDER BY k),'[]'::jsonb),
 coalesce(array_agg(k ORDER BY k) FILTER(WHERE x.id IS NULL OR x.scope<>'external_attestation' OR x.verdict<>'passed' OR x.recorded_at<clock_timestamp()-interval '30 days' OR x.body_sha256<>public.phase393a_g33_mdigest(x.body_text)),ARRAY[]::text[])
 INTO evidence,missing FROM unnest(ARRAY['ci_sql','build_browser','load','physical_worm','physical_multisite','security_review','data_protection']) AS kinds(k)
 LEFT JOIN LATERAL (SELECT e.* FROM public.phase393a_g38_evidence e WHERE e.revision=p_revision AND e.kind=k ORDER BY e.recorded_at DESC,e.id DESC LIMIT 1)x ON true;
 candidate:=coalesce(cardinality(missing)=0 AND c.body_sha256=public.phase393a_g33_mdigest(c.body_text) AND p.body_sha256=public.phase393a_g33_mdigest(p.body_text)
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g38_segments z CROSS JOIN LATERAL (SELECT r.* FROM public.phase393a_g38_rechecks r WHERE r.segment_id=z.id ORDER BY r.checked_at DESC,r.id DESC LIMIT 1) last_check WHERE z.campaign_id=c.campaign_id AND (NOT last_check.matches OR last_check.snapshot IS DISTINCT FROM z.snapshot OR last_check.body_sha256<>public.phase393a_g33_mdigest(last_check.body_text)))
 AND c.sealed_at>=clock_timestamp()-interval '30 days' AND p.recorded_at>=clock_timestamp()-interval '24 hours' AND p.body_text::jsonb->>'ledger_head'=public.phase393a_g34_tip()
 AND ca.subject_sha256=c.body_sha256 AND pa.subject_sha256=p.body_sha256 AND ca.envelope_sha256=public.phase393a_g33_mdigest(ca.envelope_text) AND pa.envelope_sha256=public.phase393a_g33_mdigest(pa.envelope_text)
 AND public.phase393a_g38_anchor_status(ca.envelope_text,ca.trusted_at)='eligible' AND public.phase393a_g38_anchor_status(pa.envelope_text,pa.trusted_at)='eligible',false);
 t:=date_trunc('second',clock_timestamp());b:=jsonb_build_object('schema','tkd365.g38.institutional-dossier.v1','id',p_id,'revision',p_revision,'campaign_id',p_campaign,'pair_id',p_pair,'campaign_sha256',c.body_sha256,'pair_sha256',p.body_sha256,
 'campaign_anchor_sha256',ca.envelope_sha256,'pair_anchor_sha256',pa.envelope_sha256,'witness_head',public.phase393a_g38_witness_tip(),'ledger_head',public.phase393a_g34_tip(),'evidence',evidence,'missing_or_unqualified',to_jsonb(missing),
 'review_state',CASE WHEN candidate THEN 'ready_for_independent_review' ELSE 'incomplete' END,'publication','blocked','physical_claims','subject_to_independent_validation','captured_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;
 INSERT INTO public.phase393a_g38_dossiers VALUES(p_id,p_revision,p_campaign,p_pair,b,public.phase393a_g33_mdigest(b),t);RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
CREATE FUNCTION public.phase393a_g38_dashboard() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE latest jsonb;
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'G38 governance denied' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'revision',q.revision,'review_state',q.body_text::jsonb->>'review_state','missing',q.body_text::jsonb->'missing_or_unqualified','captured_at',to_char(q.captured_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"')) ORDER BY q.captured_at DESC,q.id),'[]'::jsonb) INTO latest
 FROM (SELECT d.* FROM public.phase393a_g38_dossiers d ORDER BY d.captured_at DESC,d.id LIMIT 30)q;
 RETURN jsonb_build_object('scope','g38-private-industrialization','publication','blocked','campaigns',(SELECT count(*) FROM public.phase393a_g38_campaigns),
 'segments',(SELECT count(*) FROM public.phase393a_g38_segments),'sealed_campaigns',(SELECT count(*) FROM public.phase393a_g38_campaign_seals),
 'witness_events',(SELECT count(*) FROM public.phase393a_g38_witness_events),'active_witnesses',(SELECT count(*) FROM jsonb_array_elements(public.phase393a_g38_roster_at('infinity'::timestamptz)) AS items(x) WHERE public.phase393a_g38_witness_state(x->>'id')='active'),
 'evidence',(SELECT count(*) FROM public.phase393a_g38_evidence),'dossiers',latest);
END $$;
-- Extend the private G37 subject registry without weakening its existing boundary.
ALTER TABLE public.phase393a_g37_anchors DROP CONSTRAINT phase393a_g37_anchors_subject_kind_check;
ALTER TABLE public.phase393a_g37_anchors ADD CONSTRAINT phase393a_g37_anchors_subject_kind_check CHECK(subject_kind IN ('integrity_audit','continuity_snapshot','logical_recovery_pair','segmented_audit','institutional_dossier'));

CREATE OR REPLACE FUNCTION public.phase393a_g37_prepare(p_kind text,p_id uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE s text;b text;n bigint;head text;prior public.phase393a_g37_anchors;
BEGIN
 IF p_kind='integrity_audit' THEN SELECT audit_sha256,audit_text INTO s,b FROM public.phase393a_g37_audits WHERE id=p_id;
 ELSIF p_kind='continuity_snapshot' THEN SELECT body_sha256,body_text INTO s,b FROM public.phase393a_g37_snapshots WHERE id=p_id;
 ELSIF p_kind='logical_recovery_pair' THEN SELECT body_sha256,body_text INTO s,b FROM public.phase393a_g37_pairs WHERE id=p_id;
 ELSIF p_kind='segmented_audit' THEN SELECT body_sha256,body_text INTO s,b FROM public.phase393a_g38_campaign_seals WHERE campaign_id=p_id;
 ELSIF p_kind='institutional_dossier' THEN SELECT body_sha256,body_text INTO s,b FROM public.phase393a_g38_dossiers WHERE id=p_id;
 ELSE RAISE EXCEPTION 'Unknown subject' USING ERRCODE='22023';END IF;
 IF s IS NULL OR s IS DISTINCT FROM public.phase393a_g33_mdigest(b) THEN RAISE EXCEPTION 'Subject unavailable or corrupt' USING ERRCODE='23514';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO prior FROM public.phase393a_g37_anchors ORDER BY sequence DESC LIMIT 1;
 IF prior.sequence IS NOT NULL AND prior.envelope_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(prior.envelope_text) THEN RAISE EXCEPTION 'Anchor head integrity failed' USING ERRCODE='23514';END IF;
 n:=coalesce(prior.sequence,0)+1;head:=coalesce(prior.envelope_sha256,repeat('0',64));
 RETURN jsonb_build_object('schema','tkd365.g37.anchor-body.v1','sequence',n,'previous_sha256',head,'subject_kind',p_kind,'subject_id',p_id,'subject_sha256',s,'ledger_head',public.phase393a_g34_tip())::text;
END $$;
CREATE OR REPLACE FUNCTION public.phase393a_g37_anchor(p_envelope text,p_trusted_at timestamptz) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e jsonb;b jsonb;kind text;id uuid;s text;old public.phase393a_g37_anchors;
BEGIN
 IF p_envelope IS NULL OR octet_length(p_envelope)>262144 OR p_trusted_at IS NULL OR NOT isfinite(p_trusted_at) THEN RAISE EXCEPTION 'Invalid anchor envelope' USING ERRCODE='22023';END IF;
 e:=p_envelope::jsonb;
 IF jsonb_typeof(e)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(e))<>4 OR NOT(e ?& ARRAY['schema','body','signatures','timestamp']) OR e->>'schema' IS DISTINCT FROM 'tkd365.g37.anchor.v1'
 OR jsonb_typeof(e->'body') IS DISTINCT FROM 'string' OR jsonb_typeof(e->'signatures') IS DISTINCT FROM 'array' OR jsonb_array_length(e->'signatures')<>2 OR jsonb_typeof(e->'timestamp') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Anchor envelope shape' USING ERRCODE='22023';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(e->'signatures') AS items(x) WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(x))<>2 OR coalesce(x->>'key_id','') !~ '^[a-f0-9]{64}$' OR coalesce(x->>'signature','') !~ '^[A-Za-z0-9+/]{86}==$')
 OR (e->'signatures'->0->>'key_id') COLLATE "C" >= (e->'signatures'->1->>'key_id') COLLATE "C"
 OR (SELECT count(*) FROM jsonb_object_keys(e->'timestamp'))<>3 OR coalesce(e->'timestamp'->>'tsa_id','') !~ '^[a-f0-9]{64}$'
 OR coalesce(e->'timestamp'->>'query','') !~ '^[A-Za-z0-9+/]+={0,2}$' OR coalesce(e->'timestamp'->>'response','') !~ '^[A-Za-z0-9+/]+={0,2}$'
 THEN RAISE EXCEPTION 'Anchor signature or timestamp shape' USING ERRCODE='22023';END IF;
 b:=(e->>'body')::jsonb;kind:=b->>'subject_kind';id:=(b->>'subject_id')::uuid;s:=public.phase393a_g33_mdigest(p_envelope);
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO old FROM public.phase393a_g37_anchors WHERE subject_kind=kind AND subject_id=id;
 IF FOUND THEN
  IF old.envelope_sha256<>s OR old.trusted_at<>p_trusted_at OR old.envelope_sha256<>public.phase393a_g33_mdigest(old.envelope_text) THEN RAISE EXCEPTION 'Anchor replay conflict' USING ERRCODE='23514';END IF;RETURN s;
 END IF;
 IF p_trusted_at<clock_timestamp()-interval '10 minutes' OR p_trusted_at>clock_timestamp()+interval '5 seconds'
 OR EXISTS(SELECT 1 FROM public.phase393a_g37_anchors a WHERE a.trusted_at>p_trusted_at)
 OR public.phase393a_g38_anchor_status(p_envelope,p_trusted_at,true)<>'eligible'
 OR e->>'body' IS DISTINCT FROM public.phase393a_g37_prepare(kind,id) THEN RAISE EXCEPTION 'Stale or unbound anchor' USING ERRCODE='23514';END IF;
 INSERT INTO public.phase393a_g37_anchors VALUES((b->>'sequence')::bigint,kind,id,b->>'subject_sha256',b->>'previous_sha256',p_envelope,s,p_trusted_at,date_trunc('second',clock_timestamp()));
 RETURN s;
END $$;
CREATE OR REPLACE FUNCTION public.phase393a_g37_approve(p_audit uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();a public.phase393a_g37_audits;e public.phase393a_g36_incident_events;c public.phase393a_g37_anchors;old public.phase393a_g37_approvals;t timestamptz;s text;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) THEN RAISE EXCEPTION 'Approval denied' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO a FROM public.phase393a_g37_audits WHERE id=p_audit;e:=public.phase393a_g36_latest(a.incident_id);
 SELECT * INTO c FROM public.phase393a_g37_anchors WHERE subject_kind='integrity_audit' AND subject_id=p_audit;
 IF a.id IS NULL OR e.state IS DISTINCT FROM 'acknowledged' OR e.actor IS NOT DISTINCT FROM me OR NOT public.phase393a_g34_is_admin(e.actor) OR e.seal_sha256 IS DISTINCT FROM a.acknowledged_sha256
 OR a.created_at<clock_timestamp()-interval '24 hours' OR a.audit_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(a.audit_text)
 OR a.audit_text::jsonb->'snapshot' IS DISTINCT FROM a.snapshot OR a.audit_text::jsonb->>'acknowledged_sha256' IS DISTINCT FROM a.acknowledged_sha256 OR a.audit_text::jsonb->>'incident_id' IS DISTINCT FROM a.incident_id::text
 OR public.phase393a_g38_anchor_status(c.envelope_text,c.trusted_at)<>'eligible' OR c.subject_sha256 IS DISTINCT FROM a.audit_sha256 OR c.envelope_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(c.envelope_text)
 OR a.snapshot->>'complete' IS DISTINCT FROM 'true' OR a.snapshot->>'errors' IS DISTINCT FROM '0'
 OR a.snapshot IS DISTINCT FROM public.phase393a_g37_full_check(a.snapshot->>'kind') THEN RAISE EXCEPTION 'Independent current zero-error anchored audit required' USING ERRCODE='42501';END IF;
 SELECT * INTO old FROM public.phase393a_g37_approvals WHERE audit_id=p_audit;
 IF FOUND THEN IF old.approver<>me THEN RAISE EXCEPTION 'Already independently approved' USING ERRCODE='42501';END IF;RETURN old.seal_sha256;END IF;
 t:=date_trunc('second',clock_timestamp());s:=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g37.approval.v1',a.id,a.audit_sha256,c.envelope_sha256,me,t)::text);
 INSERT INTO public.phase393a_g37_approvals VALUES(a.id,me,t,s);RETURN s;
END $$;
CREATE OR REPLACE FUNCTION public.phase393a_g37_clearable(p_kind text) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE i public.phase393a_g36_incidents;e public.phase393a_g36_incident_events;ack public.phase393a_g36_incident_events;a public.phase393a_g37_audits;ap public.phase393a_g37_approvals;c public.phase393a_g37_anchors;
BEGIN
 SELECT x.* INTO i FROM public.phase393a_g36_incidents x CROSS JOIN LATERAL public.phase393a_g36_latest(x.id) l WHERE x.kind=p_kind AND l.state<>'closed' ORDER BY x.opened_at DESC,x.id LIMIT 1;
 IF i.id IS NULL THEN RETURN false;END IF;
 e:=public.phase393a_g36_latest(i.id);
 IF e.state='acknowledged' THEN ack:=e;ELSIF e.state='resolution_requested' THEN SELECT * INTO ack FROM public.phase393a_g36_incident_events x WHERE x.incident_id=i.id AND x.sequence=e.sequence-1;ELSE RETURN false;END IF;
 IF ack.state IS DISTINCT FROM 'acknowledged' OR ack.seal_sha256 IS DISTINCT FROM public.phase393a_g36_event_digest(ack) OR NOT public.phase393a_g34_is_admin(ack.actor) THEN RETURN false;END IF;
 SELECT x.* INTO a FROM public.phase393a_g37_audits x JOIN public.phase393a_g37_approvals y ON y.audit_id=x.id WHERE x.incident_id=i.id AND x.acknowledged_sha256=ack.seal_sha256 ORDER BY y.approved_at DESC,x.id LIMIT 1;
 IF a.id IS NULL THEN RETURN false;END IF;
 SELECT * INTO ap FROM public.phase393a_g37_approvals WHERE audit_id=a.id;
 SELECT * INTO c FROM public.phase393a_g37_anchors WHERE subject_kind='integrity_audit' AND subject_id=a.id;
 RETURN coalesce(a.created_at>=statement_timestamp()-interval '24 hours' AND a.audit_sha256=public.phase393a_g33_mdigest(a.audit_text) AND a.audit_text::jsonb->'snapshot'=a.snapshot AND a.audit_text::jsonb->>'acknowledged_sha256'=a.acknowledged_sha256 AND a.audit_text::jsonb->>'incident_id'=a.incident_id::text AND public.phase393a_g38_anchor_status(c.envelope_text,c.trusted_at)='eligible' AND c.subject_sha256=a.audit_sha256 AND c.envelope_sha256=public.phase393a_g33_mdigest(c.envelope_text)
 AND ap.approver<>ack.actor AND public.phase393a_g34_is_admin(ap.approver)
 AND ap.seal_sha256=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g37.approval.v1',a.id,a.audit_sha256,c.envelope_sha256,ap.approver,ap.approved_at)::text)
 AND a.snapshot->>'complete'='true' AND a.snapshot->>'errors'='0' AND a.snapshot=public.phase393a_g37_full_check(p_kind),false);
END $$;

REVOKE ALL ON FUNCTION public.phase393a_g38_snapshot(timestamptz,timestamptz),public.phase393a_g38_open(uuid,timestamptz,timestamptz),public.phase393a_g38_append_segment(uuid,uuid,timestamptz),public.phase393a_g38_recheck(uuid,uuid),public.phase393a_g38_seal_campaign(uuid),
 public.phase393a_g38_witness_tip(),public.phase393a_g38_roster_at(timestamptz),public.phase393a_g38_witness_state(text),public.phase393a_g38_transition(text,jsonb,text),public.phase393a_g38_propose_witness(uuid,text,jsonb,text),public.phase393a_g38_approve_witness(uuid),public.phase393a_g38_record_witness(text,timestamptz),public.phase393a_g38_anchor_status(text,timestamptz,boolean),
 public.phase393a_g38_record_evidence(uuid,text,text,text,text,text,text),public.phase393a_g38_dossier(uuid,text,uuid,uuid),public.phase393a_g38_dashboard()
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker,tkd365_g36_monitor,tkd365_g36_recovery,tkd365_g37_auditor,tkd365_g37_witness,tkd365_g38_auditor,tkd365_g38_attestor,tkd365_g38_qualifier;
GRANT EXECUTE ON FUNCTION public.phase393a_g38_open(uuid,timestamptz,timestamptz),public.phase393a_g38_append_segment(uuid,uuid,timestamptz),public.phase393a_g38_recheck(uuid,uuid),public.phase393a_g38_seal_campaign(uuid) TO tkd365_g38_auditor;
GRANT EXECUTE ON FUNCTION public.phase393a_g38_record_witness(text,timestamptz) TO tkd365_g38_attestor;
GRANT EXECUTE ON FUNCTION public.phase393a_g38_record_evidence(uuid,text,text,text,text,text,text),public.phase393a_g38_dossier(uuid,text,uuid,uuid) TO tkd365_g38_qualifier;
GRANT EXECUTE ON FUNCTION public.phase393a_g38_propose_witness(uuid,text,jsonb,text),public.phase393a_g38_approve_witness(uuid),public.phase393a_g38_dashboard() TO authenticated;
COMMIT;
