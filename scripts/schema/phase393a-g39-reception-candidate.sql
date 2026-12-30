-- G39: candidate only; apply in the disposable PostgreSQL rehearsal, never in production.
BEGIN;
-- Structural binding of stored witness evidence; independent signature/TSA verification
-- and an externally pinned head remain obligatory outside PostgreSQL.
CREATE FUNCTION public.phase393a_g39_witness_mirror_valid() RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE x record; n integer:=0; head text:=repeat('0',64); last_at timestamptz; b jsonb; e jsonb;
BEGIN
 FOR x IN SELECT w.*,r.id AS rid,r.body_text,r.body_sha256,r.proposer,r.proposed_at,a.approver,a.approved_at,a.seal_sha256
  FROM public.phase393a_g38_witness_events w
  LEFT JOIN public.phase393a_g38_witness_requests r ON r.id=w.request_id
  LEFT JOIN public.phase393a_g38_witness_approvals a ON a.request_id=w.request_id
  ORDER BY w.sequence LIMIT 513
 LOOP
  n:=n+1; b:=x.body_text::jsonb; e:=x.envelope_text::jsonb;
  IF n>512 OR x.sequence<>n OR x.previous_sha256 IS DISTINCT FROM head
   OR x.rid IS NULL OR x.approver IS NULL OR x.approver=x.proposer
   OR x.body_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(x.body_text)
   OR x.envelope_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(x.envelope_text)
   OR jsonb_typeof(e) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(e))<>4
   OR e->>'schema' IS DISTINCT FROM 'tkd365.g38.witness-event.v1'
   OR jsonb_typeof(e->'signatures') IS DISTINCT FROM 'array' OR jsonb_array_length(e->'signatures')<>2
   OR jsonb_typeof(e->'timestamp') IS DISTINCT FROM 'object'
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(e->'signatures') AS items(v)
    WHERE jsonb_typeof(v) IS DISTINCT FROM 'object' OR coalesce(v->>'key_id','') !~ '^[a-f0-9]{64}$'
    OR coalesce(v->>'signature','') !~ '^[A-Za-z0-9+/]{86}==$')
   OR (e->'signatures'->0->>'key_id') COLLATE "C">=(e->'signatures'->1->>'key_id') COLLATE "C"
   OR coalesce(e->'timestamp'->>'tsa_id','') !~ '^[a-f0-9]{64}$'
   OR coalesce(e->'timestamp'->>'query','') !~ '^[A-Za-z0-9+/]+={0,2}$'
   OR coalesce(e->'timestamp'->>'response','') !~ '^[A-Za-z0-9+/]+={0,2}$'
   OR e->>'body' IS DISTINCT FROM x.body_text
   OR jsonb_typeof(b) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(b))<>7
   OR b->>'schema' IS DISTINCT FROM 'tkd365.g38.witness-event-body.v1'
   OR coalesce(b->>'action','') NOT IN ('initialize','rotate','revoke')
   OR jsonb_typeof(b->'roster') IS DISTINCT FROM 'array'
   OR (b->>'action' IN ('initialize','rotate') AND (jsonb_array_length(b->'roster')<>3 OR b->'target_id' IS DISTINCT FROM 'null'::jsonb))
   OR (b->>'action'='revoke' AND (jsonb_array_length(b->'roster')<>0 OR coalesce(b->>'target_id','') !~ '^[a-f0-9]{64}$'))
   OR b->'sequence' IS DISTINCT FROM to_jsonb(n)
   OR b->>'request_id' IS DISTINCT FROM x.request_id::text
   OR b->>'previous_sha256' IS DISTINCT FROM head
   OR x.seal_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g38.witness-approval.v1',x.rid,x.body_sha256,x.approver,x.approved_at)::text)
   OR NOT isfinite(x.trusted_at) OR x.approved_at<x.proposed_at OR x.trusted_at<x.approved_at
   OR (last_at IS NOT NULL AND x.trusted_at<last_at)
  THEN RETURN false; END IF;
  head:=x.envelope_sha256;last_at:=x.trusted_at;
 END LOOP;
 RETURN true;
EXCEPTION WHEN data_exception THEN RETURN false;
END $$;
-- Exact row / sealed-body comparison, including identifiers and time boundaries.
CREATE FUNCTION public.phase393a_g39_segment_valid(s public.phase393a_g38_segments) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
BEGIN
 RETURN coalesce(s.id IS NOT NULL AND s.body_sha256=public.phase393a_g33_mdigest(s.body_text)
 AND s.body_text::jsonb=jsonb_build_object('schema','tkd365.g38.segment.v1','id',s.id,'campaign_id',s.campaign_id,'sequence',s.sequence,
 'from',to_char(s.from_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'until',to_char(s.until_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'previous_sha256',s.previous_sha256,'snapshot',s.snapshot,'captured_at',to_char(s.created_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),false);
EXCEPTION WHEN data_exception THEN RETURN false;
END $$;
CREATE FUNCTION public.phase393a_g39_recheck_valid(r public.phase393a_g38_rechecks,s public.phase393a_g38_segments) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
BEGIN
 RETURN coalesce(r.id IS NOT NULL AND r.segment_id=s.id AND r.matches AND r.snapshot=s.snapshot
 AND r.checked_at>=s.created_at AND r.body_sha256=public.phase393a_g33_mdigest(r.body_text)
 AND r.body_text::jsonb=jsonb_build_object('schema','tkd365.g38.recheck.v1','id',r.id,'segment_id',s.id,
 'segment_sha256',s.body_sha256,'snapshot',r.snapshot,'matches',r.matches,'checked_at',to_char(r.checked_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),false);
EXCEPTION WHEN data_exception THEN RETURN false;
END $$;
CREATE FUNCTION public.phase393a_g39_campaign_valid(p_campaign uuid) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_g38_campaign_seals; n bigint;
BEGIN
 SELECT * INTO c FROM public.phase393a_g38_campaign_seals WHERE campaign_id=p_campaign;
 IF c.campaign_id IS NULL OR c.body_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(c.body_text) THEN RETURN false;END IF;
 SELECT count(*) INTO n FROM public.phase393a_g38_segments WHERE campaign_id=p_campaign;
 RETURN coalesce(n BETWEEN 1 AND 5000 AND c.body_text::jsonb->'segment_count'=to_jsonb(n)
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g38_segments z
  LEFT JOIN LATERAL (SELECT r.* FROM public.phase393a_g38_rechecks r WHERE r.segment_id=z.id ORDER BY r.checked_at DESC,r.id DESC LIMIT 1) last_check ON true
  WHERE z.campaign_id=p_campaign AND (NOT public.phase393a_g39_segment_valid(z) OR NOT public.phase393a_g39_recheck_valid(ROW(last_check.*)::public.phase393a_g38_rechecks,z))),false);
EXCEPTION WHEN data_exception THEN RETURN false;
END $$;


CREATE OR REPLACE FUNCTION public.phase393a_g38_propose_witness(p_id uuid,p_action text,p_roster jsonb,p_target text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();r public.phase393a_g38_witness_requests;b text;n bigint;roster jsonb;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) OR p_id IS NULL THEN RAISE EXCEPTION 'Witness governance denied' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_roster) IS DISTINCT FROM 'array' OR jsonb_array_length(p_roster)>3 OR p_action IS NULL OR p_action NOT IN ('initialize','rotate','revoke') THEN RAISE EXCEPTION 'Witness request shape' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(x ORDER BY (x->>'id') COLLATE "C"),'[]'::jsonb) INTO roster FROM jsonb_array_elements(p_roster) AS items(x);
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);PERFORM pg_advisory_xact_lock(365,380);
 IF NOT public.phase393a_g39_witness_mirror_valid() THEN RAISE EXCEPTION 'Witness mirror invalid' USING ERRCODE='23514';END IF;
 SELECT * INTO r FROM public.phase393a_g38_witness_requests WHERE id=p_id;
 IF FOUND THEN
  IF r.proposer<>me OR r.body_text::jsonb->>'action' IS DISTINCT FROM p_action OR r.body_text::jsonb->'roster' IS DISTINCT FROM roster OR r.body_text::jsonb->>'target_id' IS DISTINCT FROM p_target OR r.body_sha256<>public.phase393a_g33_mdigest(r.body_text) THEN RAISE EXCEPTION 'Witness request replay conflict' USING ERRCODE='23514';END IF;
  RETURN jsonb_build_object('body',r.body_text,'sha256',r.body_sha256);
 END IF;
 IF NOT coalesce(public.phase393a_g38_transition(p_action,roster,p_target),false) THEN RAISE EXCEPTION 'Witness transition denied' USING ERRCODE='23514';END IF;
 SELECT coalesce(max(sequence),0)+1 INTO n FROM public.phase393a_g38_witness_events;
 IF n>512 THEN RAISE EXCEPTION 'Witness history bound exceeded' USING ERRCODE='23514';END IF;
 b:=jsonb_build_object('schema','tkd365.g38.witness-event-body.v1','sequence',n,'previous_sha256',public.phase393a_g38_witness_tip(),'request_id',p_id,'action',p_action,'roster',roster,'target_id',p_target)::text;
 INSERT INTO public.phase393a_g38_witness_requests VALUES(p_id,b,public.phase393a_g33_mdigest(b),me,date_trunc('second',clock_timestamp()));
 RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;

CREATE OR REPLACE FUNCTION public.phase393a_g38_approve_witness(p_id uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();r public.phase393a_g38_witness_requests;a public.phase393a_g38_witness_approvals;b jsonb;t timestamptz;s text;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) THEN RAISE EXCEPTION 'Witness governance denied' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);PERFORM pg_advisory_xact_lock(365,380);
 IF NOT public.phase393a_g39_witness_mirror_valid() THEN RAISE EXCEPTION 'Witness mirror invalid' USING ERRCODE='23514';END IF;
 SELECT * INTO r FROM public.phase393a_g38_witness_requests WHERE id=p_id;b:=r.body_text::jsonb;
 IF r.id IS NULL OR r.proposer=me OR NOT public.phase393a_g34_is_admin(r.proposer) OR b->>'previous_sha256' IS DISTINCT FROM public.phase393a_g38_witness_tip()
 OR r.body_sha256<>public.phase393a_g33_mdigest(r.body_text) OR NOT coalesce(public.phase393a_g38_transition(b->>'action',b->'roster',b->>'target_id'),false) THEN RAISE EXCEPTION 'Independent active approver and current transition required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM public.phase393a_g38_witness_approvals WHERE request_id=p_id;
 IF FOUND THEN IF a.approver<>me THEN RAISE EXCEPTION 'Witness approval already recorded' USING ERRCODE='42501';END IF;RETURN a.seal_sha256;END IF;
 t:=date_trunc('second',clock_timestamp());s:=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g38.witness-approval.v1',r.id,r.body_sha256,me,t)::text);
 INSERT INTO public.phase393a_g38_witness_approvals VALUES(r.id,me,t,s);RETURN s;
END $$;

CREATE OR REPLACE FUNCTION public.phase393a_g38_record_witness(p_envelope text,p_trusted_at timestamptz) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e jsonb;b jsonb;r public.phase393a_g38_witness_requests;a public.phase393a_g38_witness_approvals;old public.phase393a_g38_witness_events;n bigint;s text;rid uuid;
BEGIN
 IF p_envelope IS NULL OR octet_length(p_envelope)>262144 OR p_trusted_at IS NULL OR NOT isfinite(p_trusted_at) THEN RAISE EXCEPTION 'Invalid witness evidence' USING ERRCODE='22023';END IF;
 e:=p_envelope::jsonb;
 IF jsonb_typeof(e) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(e))<>4 OR jsonb_typeof(e) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(e))<>4
   OR e->>'schema' IS DISTINCT FROM 'tkd365.g38.witness-event.v1'
   OR jsonb_typeof(e->'signatures') IS DISTINCT FROM 'array' OR jsonb_array_length(e->'signatures')<>2
   OR jsonb_typeof(e->'timestamp') IS DISTINCT FROM 'object'
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(e->'signatures') AS items(v)
    WHERE jsonb_typeof(v) IS DISTINCT FROM 'object' OR coalesce(v->>'key_id','') !~ '^[a-f0-9]{64}$'
    OR coalesce(v->>'signature','') !~ '^[A-Za-z0-9+/]{86}==$')
   OR (e->'signatures'->0->>'key_id') COLLATE "C">=(e->'signatures'->1->>'key_id') COLLATE "C"
   OR coalesce(e->'timestamp'->>'tsa_id','') !~ '^[a-f0-9]{64}$'
   OR coalesce(e->'timestamp'->>'query','') !~ '^[A-Za-z0-9+/]+={0,2}$'
   OR coalesce(e->'timestamp'->>'response','') !~ '^[A-Za-z0-9+/]+={0,2}$' OR jsonb_typeof(e->'body') IS DISTINCT FROM 'string'
 OR jsonb_typeof(e->'signatures') IS DISTINCT FROM 'array' OR jsonb_array_length(e->'signatures')<>2 OR jsonb_typeof(e->'timestamp') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Witness event shape' USING ERRCODE='22023';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(e->'signatures') AS items(x) WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(x))<>2 OR coalesce(x->>'key_id','') !~ '^[a-f0-9]{64}$' OR coalesce(x->>'signature','') !~ '^[A-Za-z0-9+/]{86}==$')
 OR (e->'signatures'->0->>'key_id') COLLATE "C" >= (e->'signatures'->1->>'key_id') COLLATE "C"
 OR (SELECT count(*) FROM jsonb_object_keys(e->'timestamp'))<>3 OR coalesce(e->'timestamp'->>'tsa_id','') !~ '^[a-f0-9]{64}$'
 OR coalesce(e->'timestamp'->>'query','') !~ '^[A-Za-z0-9+/]+={0,2}$' OR coalesce(e->'timestamp'->>'response','') !~ '^[A-Za-z0-9+/]+={0,2}$' THEN RAISE EXCEPTION 'Witness proof shape' USING ERRCODE='22023';END IF;
 b:=(e->>'body')::jsonb;rid:=(b->>'request_id')::uuid;s:=public.phase393a_g33_mdigest(p_envelope);
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);PERFORM pg_advisory_xact_lock(365,380);
 IF NOT public.phase393a_g39_witness_mirror_valid() THEN RAISE EXCEPTION 'Witness mirror invalid' USING ERRCODE='23514';END IF;
 SELECT * INTO old FROM public.phase393a_g38_witness_events WHERE request_id=rid;
 IF FOUND THEN IF old.envelope_sha256<>s OR old.trusted_at<>p_trusted_at OR old.envelope_sha256<>public.phase393a_g33_mdigest(old.envelope_text) THEN RAISE EXCEPTION 'Witness event replay conflict' USING ERRCODE='23514';END IF;RETURN s;END IF;
 SELECT * INTO r FROM public.phase393a_g38_witness_requests WHERE id=rid;SELECT * INTO a FROM public.phase393a_g38_witness_approvals WHERE request_id=rid;
 SELECT coalesce(max(sequence),0)+1 INTO n FROM public.phase393a_g38_witness_events;
 IF n>512 THEN RAISE EXCEPTION 'Witness history bound exceeded' USING ERRCODE='23514';END IF;
 IF r.id IS NULL OR a.request_id IS NULL OR a.approver=r.proposer OR NOT public.phase393a_g34_is_admin(r.proposer) OR NOT public.phase393a_g34_is_admin(a.approver)
 OR r.body_sha256<>public.phase393a_g33_mdigest(r.body_text) OR a.seal_sha256<>public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g38.witness-approval.v1',r.id,r.body_sha256,a.approver,a.approved_at)::text)
 OR e->>'body' IS DISTINCT FROM r.body_text OR (b->>'sequence')::bigint<>n OR b->>'previous_sha256' IS DISTINCT FROM public.phase393a_g38_witness_tip()
 OR p_trusted_at<a.approved_at OR p_trusted_at<clock_timestamp()-interval '10 minutes' OR p_trusted_at>clock_timestamp() OR EXISTS(SELECT 1 FROM public.phase393a_g38_witness_events x WHERE x.trusted_at>p_trusted_at)
 OR NOT coalesce(public.phase393a_g38_transition(b->>'action',b->'roster',b->>'target_id'),false) THEN RAISE EXCEPTION 'Unapproved, stale or conflicting witness event' USING ERRCODE='23514';END IF;
 INSERT INTO public.phase393a_g38_witness_events VALUES(n,r.id,b->>'previous_sha256',p_envelope,s,p_trusted_at,date_trunc('second',clock_timestamp()));RETURN s;
END $$;

CREATE OR REPLACE FUNCTION public.phase393a_g38_anchor_status(p_envelope text,p_at timestamptz,p_current boolean DEFAULT false) RETURNS text
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE e jsonb;roster jsonb;k text;state text;seen text[]:=ARRAY[]::text[];
BEGIN
 IF NOT public.phase393a_g39_witness_mirror_valid() THEN RETURN 'unqualified';END IF;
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

CREATE OR REPLACE FUNCTION public.phase393a_g38_seal_campaign(p_campaign uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_g38_campaigns;old public.phase393a_g38_campaign_seals;n bigint;bad bigint;na bigint;ne bigint;nj bigint;root text;last_at timestamptz;ending timestamptz;tip text;t timestamptz;b text;
BEGIN
 PERFORM pg_advisory_xact_lock(365,380);
 SELECT * INTO old FROM public.phase393a_g38_campaign_seals WHERE campaign_id=p_campaign;
 IF FOUND THEN IF NOT public.phase393a_g39_campaign_valid(p_campaign) THEN RAISE EXCEPTION 'Campaign evidence no longer valid' USING ERRCODE='23514';END IF;RETURN jsonb_build_object('body',old.body_text,'sha256',old.body_sha256);END IF;
 SELECT * INTO c FROM public.phase393a_g38_campaigns WHERE id=p_campaign;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign absent' USING ERRCODE='23514';END IF;
 SELECT max(created_at),max(until_utc) INTO last_at,ending FROM public.phase393a_g38_segments WHERE campaign_id=p_campaign;
 SELECT body_sha256 INTO tip FROM public.phase393a_g38_segments WHERE campaign_id=p_campaign ORDER BY sequence DESC LIMIT 1;
 IF ending IS DISTINCT FROM c.until_utc THEN RAISE EXCEPTION 'Campaign coverage incomplete' USING ERRCODE='23514';END IF;
 SELECT count(*),count(*) FILTER(WHERE x.sequence<>x.expected OR x.from_utc<>coalesce(x.prior_until,c.from_utc) OR x.previous_sha256<>coalesce(x.prior_sha,repeat('0',64))
 OR NOT public.phase393a_g39_segment_valid(z) OR (x.snapshot->>'errors')::int<>0
 OR NOT public.phase393a_g39_recheck_valid(ROW(r.*)::public.phase393a_g38_rechecks,z)
 OR r.checked_at<last_at OR r.checked_at<clock_timestamp()-interval '24 hours' OR r.checked_at>clock_timestamp()),
 coalesce(sum((x.snapshot->>'archives')::bigint),0),coalesce(sum((x.snapshot->>'events')::bigint),0),coalesce(sum((x.snapshot->>'jobs')::bigint),0),
 public.phase393a_g33_mdigest(string_agg(x.body_sha256||r.body_sha256,'' ORDER BY x.sequence)) INTO n,bad,na,ne,nj,root
 FROM (SELECT s.*,lag(s.until_utc) OVER(ORDER BY s.sequence) prior_until,lag(s.body_sha256) OVER(ORDER BY s.sequence) prior_sha,row_number() OVER(ORDER BY s.sequence) expected FROM public.phase393a_g38_segments s WHERE s.campaign_id=p_campaign)x
 JOIN public.phase393a_g38_segments z ON z.id=x.id
 LEFT JOIN LATERAL (SELECT r.* FROM public.phase393a_g38_rechecks r WHERE r.segment_id=x.id ORDER BY r.checked_at DESC,r.id DESC LIMIT 1)r ON true;
 IF n=0 OR n>5000 OR bad<>0 OR na+ne+nj=0 THEN RAISE EXCEPTION 'Contiguous zero-error campaign with current matching rechecks required' USING ERRCODE='23514';END IF;
 t:=clock_timestamp();b:=jsonb_build_object('schema','tkd365.g38.campaign-seal.v1','campaign_id',p_campaign,'from',to_char(c.from_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'until',to_char(c.until_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'segment_count',n,'archives',na,'events',ne,'jobs',nj,'segment_tip',tip,'segment_root',root,'sealed_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'scope','stored-digests-recording-time','publication','blocked')::text;
 INSERT INTO public.phase393a_g38_campaign_seals VALUES(p_campaign,b,public.phase393a_g33_mdigest(b),t);RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;

CREATE OR REPLACE FUNCTION public.phase393a_g38_dossier(p_id uuid,p_revision text,p_campaign uuid DEFAULT NULL,p_pair uuid DEFAULT NULL) RETURNS jsonb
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
 AND public.phase393a_g39_campaign_valid(c.campaign_id) AND public.phase393a_g39_witness_mirror_valid()
 AND c.sealed_at>=clock_timestamp()-interval '30 days' AND p.recorded_at>=clock_timestamp()-interval '24 hours' AND p.body_text::jsonb->>'ledger_head'=public.phase393a_g34_tip()
 AND ca.subject_sha256=c.body_sha256 AND pa.subject_sha256=p.body_sha256 AND ca.envelope_sha256=public.phase393a_g33_mdigest(ca.envelope_text) AND pa.envelope_sha256=public.phase393a_g33_mdigest(pa.envelope_text)
 AND public.phase393a_g38_anchor_status(ca.envelope_text,ca.trusted_at)='eligible' AND public.phase393a_g38_anchor_status(pa.envelope_text,pa.trusted_at)='eligible',false);
 t:=date_trunc('second',clock_timestamp());b:=jsonb_build_object('schema','tkd365.g38.institutional-dossier.v1','id',p_id,'revision',p_revision,'campaign_id',p_campaign,'pair_id',p_pair,'campaign_sha256',c.body_sha256,'pair_sha256',p.body_sha256,
 'campaign_anchor_sha256',ca.envelope_sha256,'pair_anchor_sha256',pa.envelope_sha256,'witness_head',public.phase393a_g38_witness_tip(),'ledger_head',public.phase393a_g34_tip(),'evidence',evidence,'missing_or_unqualified',to_jsonb(missing),
 'review_state',CASE WHEN candidate THEN 'ready_for_independent_review' ELSE 'incomplete' END,'publication','blocked','physical_claims','subject_to_independent_validation','captured_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;
 INSERT INTO public.phase393a_g38_dossiers VALUES(p_id,p_revision,p_campaign,p_pair,b,public.phase393a_g33_mdigest(b),t);RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;

REVOKE ALL ON FUNCTION public.phase393a_g39_witness_mirror_valid(),
 public.phase393a_g39_segment_valid(public.phase393a_g38_segments),
 public.phase393a_g39_recheck_valid(public.phase393a_g38_rechecks,public.phase393a_g38_segments),
 public.phase393a_g39_campaign_valid(uuid)
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker,tkd365_g36_monitor,tkd365_g36_recovery,tkd365_g37_auditor,tkd365_g37_witness,tkd365_g38_auditor,tkd365_g38_attestor,tkd365_g38_qualifier;
COMMIT;
