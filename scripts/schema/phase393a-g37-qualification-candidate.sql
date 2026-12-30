-- G37, disposable candidate only: no activation, no production connection.
BEGIN;
CREATE ROLE tkd365_g37_auditor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE tkd365_g37_witness NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO tkd365_g37_auditor,tkd365_g37_witness;
CREATE TABLE public.phase393a_g37_audits(
 id uuid PRIMARY KEY,incident_id uuid NOT NULL REFERENCES public.phase393a_g36_incidents(id),
 acknowledged_sha256 text NOT NULL CHECK(acknowledged_sha256 ~ '^[a-f0-9]{64}$'),
 snapshot jsonb NOT NULL,evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[a-f0-9]{64}$'),
 audit_text text NOT NULL CHECK(octet_length(audit_text)<=65536),audit_sha256 text NOT NULL CHECK(audit_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g37_approvals(
 audit_id uuid PRIMARY KEY REFERENCES public.phase393a_g37_audits(id),approver uuid NOT NULL REFERENCES auth.users(id),
 approved_at timestamptz NOT NULL,seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[a-f0-9]{64}$')
);
CREATE TABLE public.phase393a_g37_snapshots(
 id uuid PRIMARY KEY,body_text text NOT NULL CHECK(octet_length(body_text)<=65536),
 body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),captured_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g37_pairs(
 id uuid PRIMARY KEY,run_a uuid NOT NULL REFERENCES public.phase393a_g36_exercises(id),
 run_b uuid NOT NULL REFERENCES public.phase393a_g36_exercises(id),body_text text NOT NULL CHECK(octet_length(body_text)<=65536),
 body_sha256 text NOT NULL CHECK(body_sha256 ~ '^[a-f0-9]{64}$'),recorded_at timestamptz NOT NULL,CHECK(run_a<>run_b)
);
CREATE TABLE public.phase393a_g37_anchors(
 sequence bigint PRIMARY KEY CHECK(sequence>0),subject_kind text NOT NULL CHECK(subject_kind IN ('integrity_audit','continuity_snapshot','logical_recovery_pair')),
 subject_id uuid NOT NULL,subject_sha256 text NOT NULL CHECK(subject_sha256 ~ '^[a-f0-9]{64}$'),
 previous_sha256 text NOT NULL CHECK(previous_sha256 ~ '^[a-f0-9]{64}$'),
 envelope_text text NOT NULL CHECK(octet_length(envelope_text)<=262144),
 envelope_sha256 text NOT NULL UNIQUE CHECK(envelope_sha256 ~ '^[a-f0-9]{64}$'),
 trusted_at timestamptz NOT NULL,recorded_at timestamptz NOT NULL,UNIQUE(subject_kind,subject_id)
);
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['phase393a_g37_audits','phase393a_g37_approvals','phase393a_g37_snapshots','phase393a_g37_pairs','phase393a_g37_anchors'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker,tkd365_g36_monitor,tkd365_g36_recovery,tkd365_g37_auditor,tkd365_g37_witness',n);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable()',n||'_immutable',n);
 END LOOP;
END $$;
CREATE UNIQUE INDEX phase393a_g37_pair_distinct ON public.phase393a_g37_pairs(least(run_a,run_b),greatest(run_a,run_b));
CREATE INDEX phase393a_g37_audit_incident ON public.phase393a_g37_audits(incident_id,created_at DESC);
-- Complete stored digest audit within explicit safety limits; no destructive repairs, no sample-based clearance.
CREATE FUNCTION public.phase393a_g37_full_check(p_kind text) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE n bigint;bad bigint;s text;total bigint;orphans bigint;
BEGIN
 IF p_kind='integrity_archive' THEN
  SELECT count(*),coalesce(sum(octet_length(manifest_text)),0) INTO n,total FROM public.phase393a_g33_archives;
  IF n=0 OR n>2000 OR total>268435456 THEN RETURN jsonb_build_object('kind',p_kind,'count',n,'errors',0,'complete',false,'sha256',NULL);END IF;
  SELECT count(*) FILTER(WHERE a.manifest_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(a.manifest_text)),public.phase393a_g33_mdigest(jsonb_agg(jsonb_build_array(a.hour_utc,a.receipt_count,a.sealed_at,a.manifest_sha256,public.phase393a_g33_mdigest(a.manifest_text)) ORDER BY a.hour_utc)::text)
  INTO bad,s FROM public.phase393a_g33_archives a;
 ELSIF p_kind='integrity_queue' THEN
  SELECT count(*) INTO n FROM public.phase393a_g35_job_events;
  SELECT count(*) INTO total FROM public.phase393a_g35_archive_jobs;
  IF n=0 OR n>20000 OR total>5000 THEN RETURN jsonb_build_object('kind',p_kind,'count',n,'errors',0,'complete',false,'sha256',NULL);END IF;
  SELECT count(*) FILTER(WHERE x.sequence<>x.expected_sequence OR x.previous_sha256 IS DISTINCT FROM coalesce(x.prior,repeat('0',64)) OR x.seal_sha256 IS DISTINCT FROM x.actual),
   public.phase393a_g33_mdigest(jsonb_agg(jsonb_build_array(x.job_id,x.sequence,x.seal_sha256,x.actual) ORDER BY x.job_id,x.sequence)::text) INTO bad,s
  FROM (SELECT e.job_id,e.sequence,e.previous_sha256,e.seal_sha256,lag(e.seal_sha256) OVER(PARTITION BY e.job_id ORDER BY e.sequence) prior,row_number() OVER(PARTITION BY e.job_id ORDER BY e.sequence) expected_sequence,public.phase393a_g35_event_digest(e) actual FROM public.phase393a_g35_job_events e)x;
  SELECT count(*) INTO orphans FROM public.phase393a_g35_archive_jobs j WHERE NOT EXISTS(SELECT 1 FROM public.phase393a_g35_job_events e WHERE e.job_id=j.id);
  bad:=bad+orphans;
  s:=public.phase393a_g33_mdigest(jsonb_build_array(s,(SELECT jsonb_agg(jsonb_build_array(j.id,j.hour_utc,j.discovered_at) ORDER BY j.id) FROM public.phase393a_g35_archive_jobs j))::text);
 ELSE RAISE EXCEPTION 'Invalid integrity scope' USING ERRCODE='22023';END IF;
 RETURN jsonb_build_object('kind',p_kind,'count',n,'errors',bad,'complete',true,'sha256',s);
END $$;
CREATE FUNCTION public.phase393a_g37_register_audit(p_id uuid,p_incident uuid,p_evidence_sha256 text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE i public.phase393a_g36_incidents;e public.phase393a_g36_incident_events;a public.phase393a_g37_audits;t timestamptz;s jsonb;b text;
BEGIN
 IF p_id IS NULL OR p_incident IS NULL OR coalesce(p_evidence_sha256,'') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Audit inputs invalid' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO a FROM public.phase393a_g37_audits WHERE id=p_id;
 IF FOUND THEN
  IF a.incident_id<>p_incident OR a.evidence_sha256<>p_evidence_sha256 OR a.audit_sha256<>public.phase393a_g33_mdigest(a.audit_text) THEN RAISE EXCEPTION 'Audit replay conflict' USING ERRCODE='23514';END IF;
  RETURN jsonb_build_object('body',a.audit_text,'sha256',a.audit_sha256);
 END IF;
 SELECT * INTO i FROM public.phase393a_g36_incidents WHERE id=p_incident;e:=public.phase393a_g36_latest(p_incident);
 IF i.id IS NULL OR i.kind NOT IN ('integrity_archive','integrity_queue') OR e.state IS DISTINCT FROM 'acknowledged' OR NOT public.phase393a_g34_is_admin(e.actor) OR e.seal_sha256 IS DISTINCT FROM public.phase393a_g36_event_digest(e) THEN RAISE EXCEPTION 'Acknowledged integrity incident required' USING ERRCODE='42501';END IF;
 t:=date_trunc('second',clock_timestamp());s:=public.phase393a_g37_full_check(i.kind);
 b:=jsonb_build_object('schema','tkd365.g37.audit.v1','id',p_id,'incident_id',i.id,'acknowledged_sha256',e.seal_sha256,'snapshot',s,'evidence_sha256',p_evidence_sha256,'created_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;
 INSERT INTO public.phase393a_g37_audits VALUES(p_id,i.id,e.seal_sha256,s,p_evidence_sha256,b,public.phase393a_g33_mdigest(b),t);
 RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
-- Bound all five G36 registers in a checkpoint, with exact text hashes and chain validation.
-- Only bounded complete snapshots are eligible. Failure is not represented as a successful root.
CREATE FUNCTION public.phase393a_g37_capture(p_id uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE old public.phase393a_g37_snapshots;t timestamptz;b text;parts jsonb;
BEGIN
 IF p_id IS NULL THEN RAISE EXCEPTION 'Snapshot id required' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO old FROM public.phase393a_g37_snapshots WHERE id=p_id;
 IF FOUND THEN RETURN jsonb_build_object('body',old.body_text,'sha256',old.body_sha256);END IF;
 IF (SELECT count(*) FROM public.phase393a_g36_inventories)>20000 OR (SELECT count(*) FROM public.phase393a_g36_exercises)>20000
 OR (SELECT coalesce(sum(octet_length(inventory_text)),0) FROM public.phase393a_g36_inventories)>268435456 OR (SELECT coalesce(sum(octet_length(report_text)),0) FROM public.phase393a_g36_exercises)>268435456
 OR (SELECT count(*) FROM public.phase393a_g36_observations)>20000 OR (SELECT count(*) FROM public.phase393a_g36_incidents)>20000 OR (SELECT count(*) FROM public.phase393a_g36_incident_events)>20000 THEN RAISE EXCEPTION 'Snapshot exceeds qualified bound' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_g36_inventories i WHERE i.inventory_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(i.inventory_text))
 OR EXISTS(SELECT 1 FROM public.phase393a_g36_exercises e WHERE e.report_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(e.report_text))
 OR EXISTS(SELECT 1 FROM (SELECT o.sequence,o.seal_sha256,o.previous_sha256,public.phase393a_g36_observation_digest(o) actual,row_number() OVER(ORDER BY o.sequence) expected,lag(o.seal_sha256) OVER(ORDER BY o.sequence) prior FROM public.phase393a_g36_observations o)x WHERE x.sequence<>x.expected OR x.previous_sha256 IS DISTINCT FROM coalesce(x.prior,repeat('0',64)) OR x.seal_sha256 IS DISTINCT FROM x.actual)
 OR EXISTS(SELECT 1 FROM (SELECT e.sequence,e.seal_sha256,e.previous_sha256,public.phase393a_g36_event_digest(e) actual,row_number() OVER(PARTITION BY e.incident_id ORDER BY e.sequence) expected,lag(e.seal_sha256) OVER(PARTITION BY e.incident_id ORDER BY e.sequence) prior FROM public.phase393a_g36_incident_events e)x WHERE x.sequence<>x.expected OR x.previous_sha256 IS DISTINCT FROM coalesce(x.prior,repeat('0',64)) OR x.seal_sha256 IS DISTINCT FROM x.actual)
 OR EXISTS(SELECT 1 FROM public.phase393a_g36_incidents i WHERE NOT EXISTS(SELECT 1 FROM public.phase393a_g36_incident_events e WHERE e.incident_id=i.id))
 THEN RAISE EXCEPTION 'Continuity snapshot integrity failure' USING ERRCODE='23514';END IF;
 SELECT jsonb_build_object(
 'inventories',(SELECT jsonb_build_object('count',count(*),'sha256',public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(i.id,i.from_utc,i.until_utc,i.captured_at,i.ledger_head,i.package_count,i.missing_eligible_hours,i.inventory_sha256) ORDER BY i.id),'[]'::jsonb)::text)) FROM public.phase393a_g36_inventories i),
 'exercises',(SELECT jsonb_build_object('count',count(*),'sha256',public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(e.id,e.inventory_id,e.backup_sha256,e.ledger_head,e.qualified,e.verified_count,e.quarantined_count,e.failed_count,e.duration_ms,e.report_sha256,e.recorded_at) ORDER BY e.id),'[]'::jsonb)::text)) FROM public.phase393a_g36_exercises e),
 'observations',(SELECT jsonb_build_object('count',count(*),'sha256',public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(o.sequence,o.seal_sha256) ORDER BY o.sequence),'[]'::jsonb)::text)) FROM public.phase393a_g36_observations o),
 'incidents',(SELECT jsonb_build_object('count',count(*),'sha256',public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(i.id,i.kind,i.severity,i.opened_at,i.observation_id) ORDER BY i.id),'[]'::jsonb)::text)) FROM public.phase393a_g36_incidents i),
 'events',(SELECT jsonb_build_object('count',count(*),'sha256',public.phase393a_g33_mdigest(coalesce(jsonb_agg(jsonb_build_array(e.incident_id,e.sequence,e.seal_sha256) ORDER BY e.incident_id,e.sequence),'[]'::jsonb)::text)) FROM public.phase393a_g36_incident_events e)) INTO parts;
 t:=date_trunc('second',clock_timestamp());b:=jsonb_build_object('schema','tkd365.g37.snapshot.v1','id',p_id,'captured_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'ledger_head',public.phase393a_g34_tip(),'registers',parts)::text;
 INSERT INTO public.phase393a_g37_snapshots VALUES(p_id,b,public.phase393a_g33_mdigest(b),t);
 RETURN jsonb_build_object('body',b,'sha256',public.phase393a_g33_mdigest(b));
END $$;
-- Two independently restored runs are logical evidence only. No physical site/WORM assertion accepted.
CREATE FUNCTION public.phase393a_g37_record_pair(p_id uuid,p_a uuid,p_b uuid,p_evidence_sha256 text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE a public.phase393a_g36_exercises;b public.phase393a_g36_exercises;old public.phase393a_g37_pairs;body text;t timestamptz;
BEGIN
 IF p_id IS NULL OR p_a IS NULL OR p_b IS NULL OR p_a=p_b OR coalesce(p_evidence_sha256,'') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Pair inputs invalid' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO old FROM public.phase393a_g37_pairs WHERE id=p_id;
 IF FOUND THEN
  IF old.run_a<>p_a OR old.run_b<>p_b OR old.body_text::jsonb->>'evidence_sha256'<>p_evidence_sha256 OR old.body_sha256<>public.phase393a_g33_mdigest(old.body_text) THEN RAISE EXCEPTION 'Pair replay conflict' USING ERRCODE='23514';END IF;
  RETURN jsonb_build_object('body',old.body_text,'sha256',old.body_sha256);
 END IF;
 SELECT * INTO a FROM public.phase393a_g36_exercises WHERE id=p_a;SELECT * INTO b FROM public.phase393a_g36_exercises WHERE id=p_b;
 IF a.id IS NULL OR b.id IS NULL OR NOT a.qualified OR NOT b.qualified OR a.inventory_id<>b.inventory_id OR a.ledger_head<>b.ledger_head OR a.ledger_head<>public.phase393a_g34_tip()
 OR a.report_text::jsonb->>'policy_sha256' IS DISTINCT FROM b.report_text::jsonb->>'policy_sha256' OR a.report_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(a.report_text) OR b.report_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(b.report_text)
 OR least(a.recorded_at,b.recorded_at)<clock_timestamp()-interval '24 hours' THEN RAISE EXCEPTION 'Two current qualified exercises of the same inventory required' USING ERRCODE='23514';END IF;
 t:=date_trunc('second',clock_timestamp());body:=jsonb_build_object('schema','tkd365.g37.logical-recovery-pair.v1','id',p_id,'run_a',a.id,'run_b',b.id,'report_a',a.report_sha256,'report_b',b.report_sha256,'inventory_id',a.inventory_id,'ledger_head',a.ledger_head,'evidence_sha256',p_evidence_sha256,'scope','logical-isolation-only','physical_worm','not-qualified','recorded_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;
 INSERT INTO public.phase393a_g37_pairs VALUES(p_id,p_a,p_b,body,public.phase393a_g33_mdigest(body),t);
 RETURN jsonb_build_object('body',body,'sha256',public.phase393a_g33_mdigest(body));
END $$;
-- External witness prepares the exact body; two independent signatures + RFC3161 enforced by the offline verifier.
CREATE FUNCTION public.phase393a_g37_prepare(p_kind text,p_id uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE s text;b text;n bigint;head text;prior public.phase393a_g37_anchors;
BEGIN
 IF p_kind='integrity_audit' THEN SELECT audit_sha256,audit_text INTO s,b FROM public.phase393a_g37_audits WHERE id=p_id;
 ELSIF p_kind='continuity_snapshot' THEN SELECT body_sha256,body_text INTO s,b FROM public.phase393a_g37_snapshots WHERE id=p_id;
 ELSIF p_kind='logical_recovery_pair' THEN SELECT body_sha256,body_text INTO s,b FROM public.phase393a_g37_pairs WHERE id=p_id;
 ELSE RAISE EXCEPTION 'Unknown subject' USING ERRCODE='22023';END IF;
 IF s IS NULL OR s IS DISTINCT FROM public.phase393a_g33_mdigest(b) THEN RAISE EXCEPTION 'Subject unavailable or corrupt' USING ERRCODE='23514';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO prior FROM public.phase393a_g37_anchors ORDER BY sequence DESC LIMIT 1;
 IF prior.sequence IS NOT NULL AND prior.envelope_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(prior.envelope_text) THEN RAISE EXCEPTION 'Anchor head integrity failed' USING ERRCODE='23514';END IF;
 n:=coalesce(prior.sequence,0)+1;head:=coalesce(prior.envelope_sha256,repeat('0',64));
 RETURN jsonb_build_object('schema','tkd365.g37.anchor-body.v1','sequence',n,'previous_sha256',head,'subject_kind',p_kind,'subject_id',p_id,'subject_sha256',s,'ledger_head',public.phase393a_g34_tip())::text;
END $$;
CREATE FUNCTION public.phase393a_g37_anchor(p_envelope text,p_trusted_at timestamptz) RETURNS text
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
 OR e->>'body' IS DISTINCT FROM public.phase393a_g37_prepare(kind,id) THEN RAISE EXCEPTION 'Stale or unbound anchor' USING ERRCODE='23514';END IF;
 INSERT INTO public.phase393a_g37_anchors VALUES((b->>'sequence')::bigint,kind,id,b->>'subject_sha256',b->>'previous_sha256',p_envelope,s,p_trusted_at,date_trunc('second',clock_timestamp()));
 RETURN s;
END $$;
CREATE FUNCTION public.phase393a_g37_approve(p_audit uuid) RETURNS text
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
 OR c.subject_sha256 IS DISTINCT FROM a.audit_sha256 OR c.envelope_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(c.envelope_text)
 OR a.snapshot->>'complete' IS DISTINCT FROM 'true' OR a.snapshot->>'errors' IS DISTINCT FROM '0'
 OR a.snapshot IS DISTINCT FROM public.phase393a_g37_full_check(a.snapshot->>'kind') THEN RAISE EXCEPTION 'Independent current zero-error anchored audit required' USING ERRCODE='42501';END IF;
 SELECT * INTO old FROM public.phase393a_g37_approvals WHERE audit_id=p_audit;
 IF FOUND THEN IF old.approver<>me THEN RAISE EXCEPTION 'Already independently approved' USING ERRCODE='42501';END IF;RETURN old.seal_sha256;END IF;
 t:=date_trunc('second',clock_timestamp());s:=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g37.approval.v1',a.id,a.audit_sha256,c.envelope_sha256,me,t)::text);
 INSERT INTO public.phase393a_g37_approvals VALUES(a.id,me,t,s);RETURN s;
END $$;
CREATE FUNCTION public.phase393a_g37_clearable(p_kind text) RETURNS boolean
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
 RETURN coalesce(a.created_at>=statement_timestamp()-interval '24 hours' AND a.audit_sha256=public.phase393a_g33_mdigest(a.audit_text) AND a.audit_text::jsonb->'snapshot'=a.snapshot AND a.audit_text::jsonb->>'acknowledged_sha256'=a.acknowledged_sha256 AND a.audit_text::jsonb->>'incident_id'=a.incident_id::text AND c.subject_sha256=a.audit_sha256 AND c.envelope_sha256=public.phase393a_g33_mdigest(c.envelope_text)
 AND ap.approver<>ack.actor AND public.phase393a_g34_is_admin(ap.approver)
 AND ap.seal_sha256=public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g37.approval.v1',a.id,a.audit_sha256,c.envelope_sha256,ap.approver,ap.approved_at)::text)
 AND a.snapshot->>'complete'='true' AND a.snapshot->>'errors'='0' AND a.snapshot=public.phase393a_g37_full_check(p_kind),false);
END $$;
-- Dashboard only aggregate state; no release command.
CREATE FUNCTION public.phase393a_g37_dashboard() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE rows jsonb;
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Qualification governance denied' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'incident_id',q.incident_id,'kind',q.snapshot->>'kind','count',(q.snapshot->>'count')::bigint,'errors',(q.snapshot->>'errors')::bigint,'complete',(q.snapshot->>'complete')::boolean,'anchored',q.anchored,'approved',q.approved,'created_at',to_char(q.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"')) ORDER BY q.created_at DESC,q.id),'[]'::jsonb) INTO rows
 FROM (SELECT a.*,EXISTS(SELECT 1 FROM public.phase393a_g37_anchors c WHERE c.subject_kind='integrity_audit' AND c.subject_id=a.id) anchored,EXISTS(SELECT 1 FROM public.phase393a_g37_approvals b WHERE b.audit_id=a.id) approved FROM public.phase393a_g37_audits a ORDER BY a.created_at DESC,a.id LIMIT 50)q;
 RETURN jsonb_build_object('scope','g37-private-qualification','publication','blocked','physical_worm','not-qualified','real_failover','not-qualified','audits',rows,'snapshots',(SELECT count(*) FROM public.phase393a_g37_snapshots),'anchors',(SELECT count(*) FROM public.phase393a_g37_anchors),'logical_pairs',(SELECT count(*) FROM public.phase393a_g37_pairs));
END $$;

-- Preserve the G36 public boundary; change only the private latch and decision.
CREATE OR REPLACE FUNCTION public.phase393a_g36_scan(p_probe text,p_ms integer DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE t timestamptz;b timestamptz;prev public.phase393a_g36_observations;o public.phase393a_g36_observations;
 blocked bigint;expired bigint;quarantine bigint;backlog bigint;saturated bigint;mirror_errors bigint;archive_errors bigint;queue_errors bigint;queue_checked bigint;archive_checked bigint;
 last_exercise timestamptz;exercise_current bigint;alerts text[]:=ARRAY[]::text[];v_kind text;inc uuid;state text;sev text;
BEGIN
 IF p_probe IS NULL OR p_probe NOT IN ('responsive','limited','unavailable','unexpected','not_tested') OR ((p_probe='not_tested')<>(p_ms IS NULL)) OR (p_ms IS NOT NULL AND p_ms NOT BETWEEN 0 AND 30000)
 THEN RAISE EXCEPTION 'Invalid probe metadata' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,360);t:=date_trunc('second',clock_timestamp());b:=date_trunc('minute',t);
 SELECT * INTO prev FROM public.phase393a_g36_observations ORDER BY sequence DESC LIMIT 1;
 IF FOUND AND (prev.seal_sha256 IS DISTINCT FROM public.phase393a_g36_observation_digest(prev)
 OR prev.previous_sha256 IS DISTINCT FROM coalesce((SELECT x.seal_sha256 FROM public.phase393a_g36_observations x WHERE x.sequence=prev.sequence-1),repeat('0',64))
 OR (prev.sequence>1 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g36_observations x WHERE x.sequence=prev.sequence-1))) THEN RAISE EXCEPTION 'Continuity observation integrity failure' USING ERRCODE='23514';END IF;
 IF FOUND AND prev.bucket>=b THEN RETURN jsonb_build_object('status','reused','observation_id',prev.id,'alerts',to_jsonb(prev.alerts),'seal',prev.seal_sha256);END IF;
 SELECT count(*) FILTER(WHERE e.state='blocked'),count(*) FILTER(WHERE e.state='claimed' AND e.lease_until<=t) INTO blocked,expired
 FROM public.phase393a_g35_archive_jobs j CROSS JOIN LATERAL public.phase393a_g35_latest(j.id)e;
 SELECT count(*) INTO quarantine FROM public.phase393a_g34_archive_anchors a WHERE public.phase393a_g34_key_state(a.key_id) NOT IN ('active','retired');
 SELECT count(DISTINCT date_trunc('hour',r.checked_at)) INTO backlog FROM public.phase393a_public_verification_receipts r WHERE r.checked_at>=date_trunc('hour',t)-interval '7 days'
 AND r.checked_at<date_trunc('hour',t)-interval '2 hours' AND NOT EXISTS(SELECT 1 FROM public.phase393a_g34_archive_anchors a WHERE a.hour_utc=date_trunc('hour',r.checked_at) AND public.phase393a_g34_key_state(a.key_id) IN ('active','retired'));
 SELECT count(*) INTO saturated FROM public.phase393a_g33_service_windows WHERE bucket>=date_trunc('minute',t)-interval '59 minutes' AND bucket<=b AND admitted>=180;
 SELECT count(*) INTO mirror_errors FROM (SELECT e.*,lag(event_sha256) OVER(ORDER BY sequence) prior,row_number() OVER(ORDER BY sequence) expected_sequence FROM public.phase393a_g34_key_events e)q
 WHERE q.event_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(q.event_text) OR q.previous_sha256 IS DISTINCT FROM coalesce(q.prior,repeat('0',64)) OR q.sequence<>q.expected_sequence;
 -- Bounded check: newest two G33 archives and newest 500 G35 events; do not claim full historical verification.
 SELECT count(*),count(*) FILTER(WHERE manifest_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(manifest_text)) INTO archive_checked,archive_errors
 FROM (SELECT manifest_sha256,manifest_text FROM public.phase393a_g33_archives ORDER BY hour_utc DESC LIMIT 2)a;
 SELECT count(*),count(*) FILTER(WHERE e.seal_sha256 IS DISTINCT FROM public.phase393a_g35_event_digest(ROW(e.*)::public.phase393a_g35_job_events) OR e.previous_sha256 IS DISTINCT FROM coalesce((SELECT p.seal_sha256 FROM public.phase393a_g35_job_events p WHERE p.job_id=e.job_id AND p.sequence=e.sequence-1),repeat('0',64)) OR (e.sequence>1 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g35_job_events p WHERE p.job_id=e.job_id AND p.sequence=e.sequence-1)))
 INTO queue_checked,queue_errors FROM (SELECT x.* FROM public.phase393a_g35_job_events x ORDER BY x.recorded_at DESC,x.job_id,x.sequence DESC LIMIT 500)e;
 SELECT max(e.recorded_at),count(*) FILTER(WHERE i.captured_at>=t-interval '24 hours' AND i.until_utc>=date_trunc('hour',t)-interval '24 hours' AND e.ledger_head=public.phase393a_g34_tip()
  AND e.report_sha256=public.phase393a_g33_mdigest(e.report_text) AND i.inventory_sha256=public.phase393a_g33_mdigest(i.inventory_text)
  AND NOT EXISTS(SELECT 1 FROM public.phase393a_g36_exercises later WHERE NOT later.qualified AND later.recorded_at>=e.recorded_at))
 INTO last_exercise,exercise_current FROM public.phase393a_g36_exercises e JOIN public.phase393a_g36_inventories i ON i.id=e.inventory_id WHERE e.qualified;
 IF p_probe<>'responsive' THEN alerts:=array_append(alerts,'public_probe');END IF;
 IF saturated>=3 THEN alerts:=array_append(alerts,'public_saturation');END IF;
 IF backlog>0 THEN alerts:=array_append(alerts,'archive_backlog');END IF;
 IF blocked>0 THEN alerts:=array_append(alerts,'blocked_jobs');END IF;
 IF expired>0 THEN alerts:=array_append(alerts,'expired_leases');END IF;
 IF quarantine>0 THEN alerts:=array_append(alerts,'quarantined_packages');END IF;
 IF mirror_errors>0 THEN alerts:=array_append(alerts,'integrity_mirror');END IF;
 IF archive_errors>0 OR (('integrity_archive'=ANY(coalesce(prev.alerts,ARRAY[]::text[])) OR EXISTS(SELECT 1 FROM public.phase393a_g36_incidents i CROSS JOIN LATERAL public.phase393a_g36_latest(i.id)e WHERE i.kind='integrity_archive' AND e.state<>'closed'))
 AND NOT public.phase393a_g37_clearable('integrity_archive')) THEN alerts:=array_append(alerts,'integrity_archive');END IF;
 IF queue_errors>0 OR (('integrity_queue'=ANY(coalesce(prev.alerts,ARRAY[]::text[])) OR EXISTS(SELECT 1 FROM public.phase393a_g36_incidents i CROSS JOIN LATERAL public.phase393a_g36_latest(i.id)e WHERE i.kind='integrity_queue' AND e.state<>'closed'))
 AND NOT public.phase393a_g37_clearable('integrity_queue')) THEN alerts:=array_append(alerts,'integrity_queue');END IF;
 IF exercise_current=0 THEN alerts:=array_append(alerts,'exercise_stale');END IF;
 o.id:=gen_random_uuid();o.sequence:=coalesce(prev.sequence,0)+1;o.observed_at:=t;o.bucket:=b;o.public_probe:=p_probe;o.probe_ms:=p_ms;
 o.metrics:=jsonb_build_object('blocked_jobs',blocked,'expired_leases',expired,'quarantined_packages',quarantine,'archive_backlog_hours_7d',backlog,'saturated_minutes_1h',saturated,
  'mirror_errors',mirror_errors,'archive_checked',archive_checked,'archive_errors',archive_errors,'queue_checked',queue_checked,'queue_errors',queue_errors,
  'last_qualified_exercise',to_char(last_exercise,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'current_exercises',exercise_current);
 o.alerts:=alerts;o.previous_sha256:=coalesce(prev.seal_sha256,repeat('0',64));o.seal_sha256:=public.phase393a_g36_observation_digest(o);
 INSERT INTO public.phase393a_g36_observations SELECT(o).*;
 FOREACH v_kind IN ARRAY alerts LOOP
  SELECT i.id,e.state INTO inc,state FROM public.phase393a_g36_incidents i CROSS JOIN LATERAL public.phase393a_g36_latest(i.id)e WHERE i.kind=v_kind AND e.state<>'closed' ORDER BY i.opened_at DESC LIMIT 1;
  IF NOT FOUND THEN
   inc:=gen_random_uuid();sev:=CASE WHEN v_kind IN ('public_probe','quarantined_packages','integrity_mirror','integrity_archive','integrity_queue') THEN 'critical' ELSE 'warning' END;
   INSERT INTO public.phase393a_g36_incidents VALUES(inc,v_kind,sev,t,o.id);
   PERFORM public.phase393a_g36_append(inc,'opened','detected',NULL,o.id);
  ELSIF state='resolution_requested' THEN PERFORM public.phase393a_g36_append(inc,'acknowledged','recurrence',NULL,o.id);END IF;
 END LOOP;
 RETURN jsonb_build_object('status','recorded','observation_id',o.id,'alerts',to_jsonb(o.alerts),'seal',o.seal_sha256);
END $$;

CREATE OR REPLACE FUNCTION public.phase393a_g36_decide(p_incident uuid,p_action text) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE me uuid:=auth.uid();i public.phase393a_g36_incidents;e public.phase393a_g36_incident_events;o public.phase393a_g36_observations;fresh boolean;
BEGIN
 IF NOT public.phase393a_g34_is_admin(me) THEN RAISE EXCEPTION 'Continuity governance denied' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO i FROM public.phase393a_g36_incidents WHERE id=p_incident;e:=public.phase393a_g36_latest(p_incident);
 SELECT * INTO o FROM public.phase393a_g36_observations ORDER BY sequence DESC LIMIT 1;
 IF i.id IS NULL OR e.incident_id IS NULL OR o.id IS NULL THEN RAISE EXCEPTION 'Incident unavailable' USING ERRCODE='22023';END IF;
 IF EXISTS(SELECT 1 FROM (SELECT x.*,lag(seal_sha256) OVER(ORDER BY sequence) prior,row_number() OVER(ORDER BY sequence) expected_sequence FROM public.phase393a_g36_incident_events x WHERE x.incident_id=p_incident) z
 WHERE z.seal_sha256 IS DISTINCT FROM public.phase393a_g36_event_digest(ROW(z.incident_id,z.sequence,z.state,z.reason,z.actor,z.observation_id,z.recorded_at,z.previous_sha256,z.seal_sha256)::public.phase393a_g36_incident_events)
 OR z.previous_sha256 IS DISTINCT FROM coalesce(z.prior,repeat('0',64)) OR z.sequence<>z.expected_sequence)
 THEN RAISE EXCEPTION 'Incident evidence integrity failure' USING ERRCODE='23514';END IF;
 fresh:=o.observed_at BETWEEN clock_timestamp()-interval '5 minutes' AND clock_timestamp() AND o.seal_sha256=public.phase393a_g36_observation_digest(o) AND NOT(i.kind=ANY(o.alerts)) AND (i.kind NOT IN ('integrity_archive','integrity_queue') OR public.phase393a_g37_clearable(i.kind));
 IF p_action='acknowledge' AND (e.state='opened' OR (e.state='acknowledged' AND e.actor IS NULL)) THEN RETURN public.phase393a_g36_append(i.id,'acknowledged','acknowledged',me,o.id);END IF;
 IF p_action='request_resolution' AND e.state='acknowledged' AND fresh THEN RETURN public.phase393a_g36_append(i.id,'resolution_requested','remediated',me,o.id);END IF;
 IF p_action='close' AND e.state='resolution_requested' AND fresh AND e.actor IS DISTINCT FROM me AND public.phase393a_g34_is_admin(e.actor)
 THEN RETURN public.phase393a_g36_append(i.id,'closed','approved',me,o.id);END IF;
 RAISE EXCEPTION 'Fresh clear observation and independent active approval required' USING ERRCODE='42501';
END $$;


CREATE OR REPLACE FUNCTION public.phase393a_g36_dashboard() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE o public.phase393a_g36_observations;rows jsonb;open_count bigint;critical bigint;closed_count bigint;fresh boolean;last_report timestamptz;
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Continuity governance denied' USING ERRCODE='42501';END IF;
 SELECT * INTO o FROM public.phase393a_g36_observations ORDER BY sequence DESC LIMIT 1;
 fresh:=coalesce(o.observed_at BETWEEN statement_timestamp()-interval '5 minutes' AND statement_timestamp() AND o.seal_sha256=public.phase393a_g36_observation_digest(o),false);
 SELECT count(*) FILTER(WHERE e.state<>'closed'),count(*) FILTER(WHERE e.state<>'closed' AND i.severity='critical'),count(*) FILTER(WHERE e.state='closed') INTO open_count,critical,closed_count
 FROM public.phase393a_g36_incidents i CROSS JOIN LATERAL public.phase393a_g36_latest(i.id)e;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'kind',q.kind,'severity',q.severity,'state',q.state,'opened_at',to_char(q.opened_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'signal_active',q.kind=ANY(coalesce(o.alerts,ARRAY[]::text[])),'can_acknowledge',(q.state='opened' OR (q.state='acknowledged' AND q.actor IS NULL)),'can_request',q.state='acknowledged' AND q.actor IS NOT NULL AND fresh AND NOT(q.kind=ANY(coalesce(o.alerts,ARRAY[]::text[]))),
 'can_close',q.state='resolution_requested' AND fresh AND NOT(q.kind=ANY(coalesce(o.alerts,ARRAY[]::text[]))) AND q.actor IS DISTINCT FROM auth.uid() AND public.phase393a_g34_is_admin(q.actor)) ORDER BY q.opened_at DESC,q.id),'[]'::jsonb)
 INTO rows FROM (SELECT i.*,e.state,e.actor FROM public.phase393a_g36_incidents i CROSS JOIN LATERAL public.phase393a_g36_latest(i.id)e WHERE e.state<>'closed' ORDER BY i.opened_at DESC,i.id LIMIT 50)q;
 SELECT max(recorded_at) INTO last_report FROM public.phase393a_g36_exercises;
 RETURN jsonb_build_object('scope','g36-private-continuity','as_of',to_char(statement_timestamp(),'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'fresh',fresh,
 'last_observation',to_char(o.observed_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'public_probe',coalesce(o.public_probe,'not_tested'),'metrics',coalesce(o.metrics,'{}'::jsonb),
 'open',open_count,'critical',critical,'closed',closed_count,'incidents',rows,'last_exercise_report',to_char(last_report,'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
END $$;


REVOKE ALL ON FUNCTION public.phase393a_g37_full_check(text),public.phase393a_g37_register_audit(uuid,uuid,text),public.phase393a_g37_capture(uuid),public.phase393a_g37_record_pair(uuid,uuid,uuid,text),public.phase393a_g37_prepare(text,uuid),public.phase393a_g37_anchor(text,timestamptz),public.phase393a_g37_approve(uuid),public.phase393a_g37_clearable(text),public.phase393a_g37_dashboard()
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker,tkd365_g36_monitor,tkd365_g36_recovery,tkd365_g37_auditor,tkd365_g37_witness;
GRANT EXECUTE ON FUNCTION public.phase393a_g37_register_audit(uuid,uuid,text),public.phase393a_g37_capture(uuid),public.phase393a_g37_record_pair(uuid,uuid,uuid,text) TO tkd365_g37_auditor;
GRANT EXECUTE ON FUNCTION public.phase393a_g37_prepare(text,uuid),public.phase393a_g37_anchor(text,timestamptz) TO tkd365_g37_witness;
GRANT EXECUTE ON FUNCTION public.phase393a_g37_approve(uuid),public.phase393a_g37_dashboard() TO authenticated;
COMMIT;
