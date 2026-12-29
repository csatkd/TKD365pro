-- G36: candidate for disposable rehearsal only. Never run automatically in production.
BEGIN;
CREATE ROLE tkd365_g36_monitor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE tkd365_g36_recovery NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO tkd365_g36_monitor,tkd365_g36_recovery;
CREATE TABLE public.phase393a_g36_inventories(
 id uuid PRIMARY KEY,from_utc timestamptz NOT NULL,until_utc timestamptz NOT NULL,captured_at timestamptz NOT NULL,
 ledger_head text NOT NULL CHECK(ledger_head ~ '^[a-f0-9]{64}$'),package_count integer NOT NULL CHECK(package_count BETWEEN 0 AND 200),
 missing_eligible_hours integer NOT NULL CHECK(missing_eligible_hours BETWEEN 0 AND 24),
 inventory_text text NOT NULL CHECK(octet_length(inventory_text)<=262144),inventory_sha256 text NOT NULL CHECK(inventory_sha256 ~ '^[a-f0-9]{64}$'),
 CHECK(until_utc>from_utc AND until_utc<=from_utc+interval '24 hours')
);
CREATE TABLE public.phase393a_g36_exercises(
 id uuid PRIMARY KEY,inventory_id uuid NOT NULL REFERENCES public.phase393a_g36_inventories(id),backup_sha256 text NOT NULL CHECK(backup_sha256 ~ '^[a-f0-9]{64}$'),
 ledger_head text NOT NULL CHECK(ledger_head ~ '^[a-f0-9]{64}$'),qualified boolean NOT NULL,
 verified_count integer NOT NULL CHECK(verified_count>=0),quarantined_count integer NOT NULL CHECK(quarantined_count>=0),failed_count integer NOT NULL CHECK(failed_count>=0),
 duration_ms integer NOT NULL CHECK(duration_ms BETWEEN 0 AND 86400000),report_text text NOT NULL CHECK(octet_length(report_text)<=65536),
 report_sha256 text NOT NULL CHECK(report_sha256 ~ '^[a-f0-9]{64}$'),recorded_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g36_observations(
 id uuid PRIMARY KEY,sequence bigint NOT NULL UNIQUE CHECK(sequence>0),observed_at timestamptz NOT NULL,bucket timestamptz NOT NULL UNIQUE,
 public_probe text NOT NULL CHECK(public_probe IN ('responsive','limited','unavailable','unexpected','not_tested')),
 probe_ms integer CHECK(probe_ms BETWEEN 0 AND 30000),
 metrics jsonb NOT NULL,alerts text[] NOT NULL,previous_sha256 text NOT NULL CHECK(previous_sha256 ~ '^[a-f0-9]{64}$'),seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[a-f0-9]{64}$'),
 CHECK((public_probe='not_tested')=(probe_ms IS NULL))
);
CREATE TABLE public.phase393a_g36_incidents(
 id uuid PRIMARY KEY,kind text NOT NULL CHECK(kind IN ('public_probe','public_saturation','archive_backlog','blocked_jobs','expired_leases','quarantined_packages','integrity_mirror','integrity_archive','integrity_queue','exercise_stale')),
 severity text NOT NULL CHECK(severity IN ('warning','critical')),opened_at timestamptz NOT NULL,observation_id uuid NOT NULL REFERENCES public.phase393a_g36_observations(id)
);
CREATE TABLE public.phase393a_g36_incident_events(
 incident_id uuid NOT NULL REFERENCES public.phase393a_g36_incidents(id),sequence integer NOT NULL CHECK(sequence>0),
 state text NOT NULL CHECK(state IN ('opened','acknowledged','resolution_requested','closed')),
 reason text NOT NULL CHECK(reason IN ('detected','acknowledged','remediated','approved','recurrence')),
 actor uuid REFERENCES auth.users(id),observation_id uuid NOT NULL REFERENCES public.phase393a_g36_observations(id),
 recorded_at timestamptz NOT NULL,previous_sha256 text NOT NULL CHECK(previous_sha256 ~ '^[a-f0-9]{64}$'),seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[a-f0-9]{64}$'),
 PRIMARY KEY(incident_id,sequence)
);
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['phase393a_g36_inventories','phase393a_g36_exercises','phase393a_g36_observations','phase393a_g36_incidents','phase393a_g36_incident_events'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker,tkd365_g36_monitor,tkd365_g36_recovery',n);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable()',n||'_immutable',n);
 END LOOP;
END $$;
CREATE INDEX phase393a_g36_incident_kind ON public.phase393a_g36_incidents(kind,opened_at);
CREATE INDEX phase393a_g36_exercise_time ON public.phase393a_g36_exercises(recorded_at);
CREATE INDEX phase393a_g36_queue_recent ON public.phase393a_g35_job_events(recorded_at DESC,job_id,sequence DESC);
CREATE INDEX phase393a_g36_exercise_inventory ON public.phase393a_g36_exercises(inventory_id);

-- Immutable exact inventory; all anchors in a bounded closed window, even revoked evidence.
CREATE FUNCTION public.phase393a_g36_inventory(p_id uuid,p_from timestamptz,p_until timestamptz) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE old public.phase393a_g36_inventories;n bigint;missing bigint;t timestamptz;h text;rows jsonb;body text;sha text;
BEGIN
 IF p_id IS NULL OR p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until) OR p_from<>date_trunc('hour',p_from)
 OR p_until<>date_trunc('hour',p_until) OR p_until<=p_from OR p_until>p_from+interval '24 hours' OR p_until>date_trunc('hour',clock_timestamp())
 THEN RAISE EXCEPTION 'Closed inventory window required' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO old FROM public.phase393a_g36_inventories WHERE id=p_id;
 IF FOUND THEN
  IF ROW(old.from_utc,old.until_utc) IS DISTINCT FROM ROW(p_from,p_until) OR old.inventory_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(old.inventory_text) THEN RAISE EXCEPTION 'Inventory replay conflict' USING ERRCODE='23514';END IF;
  RETURN jsonb_build_object('inventory',old.inventory_text,'sha256',old.inventory_sha256);
 END IF;
 t:=date_trunc('second',clock_timestamp());h:=public.phase393a_g34_tip();
 SELECT count(*) INTO n FROM public.phase393a_g34_archive_anchors WHERE hour_utc>=p_from AND hour_utc<p_until;
 IF n>200 THEN RAISE EXCEPTION 'Inventory window too large' USING ERRCODE='23514';END IF;
 SELECT count(DISTINCT date_trunc('hour',r.checked_at)) INTO missing FROM public.phase393a_public_verification_receipts r WHERE r.checked_at>=p_from AND r.checked_at<p_until
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g34_archive_anchors a WHERE a.hour_utc=date_trunc('hour',r.checked_at) AND public.phase393a_g34_key_state(a.key_id) IN ('active','retired'));
 SELECT coalesce(jsonb_agg(jsonb_build_object('hour',to_char(a.hour_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'package_sha256',a.package_sha256,'manifest_sha256',a.manifest_sha256,'key_id',a.key_id,'receipt_count',a.receipt_count,
  'eligibility',CASE WHEN public.phase393a_g34_key_state(a.key_id) IN ('active','retired') THEN 'eligible' ELSE 'quarantined' END) ORDER BY a.hour_utc,a.package_sha256),'[]'::jsonb)
 INTO rows FROM public.phase393a_g34_archive_anchors a WHERE a.hour_utc>=p_from AND a.hour_utc<p_until;
 body:=jsonb_build_object('schema','tkd365.g36.inventory.v1','id',p_id,'from',to_char(p_from,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'until',to_char(p_until,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'captured_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'ledger_head',h,
  'expected_count',n,'missing_eligible_hours',missing,'packages',rows)::text;
 sha:=public.phase393a_g33_mdigest(body);
 INSERT INTO public.phase393a_g36_inventories VALUES(p_id,p_from,p_until,t,h,n,missing,body,sha);
 RETURN jsonb_build_object('inventory',body,'sha256',sha);
END $$;

-- Independent recovery role registers externally verified report bytes, not secret or archive contents.
CREATE FUNCTION public.phase393a_g36_record_exercise(p_inventory uuid,p_report text) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE i public.phase393a_g36_inventories;old public.phase393a_g36_exercises;r jsonb;rid uuid;sha text;v integer;q integer;f integer;ms integer;ok boolean;current_quarantine bigint;
BEGIN
 IF p_inventory IS NULL OR p_report IS NULL OR octet_length(p_report)>65536 THEN RAISE EXCEPTION 'Invalid recovery report' USING ERRCODE='22023';END IF;
 r:=p_report::jsonb;
 IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(r))<>12
 OR NOT(r ?& ARRAY['schema','run_id','inventory_sha256','backup_sha256','ledger_head','policy_sha256','expected_count','verified_count','quarantined_count','failed_count','duration_ms','qualified'])
 OR r->>'schema' IS DISTINCT FROM 'tkd365.g36.recovery-report.v1'
 OR coalesce(r->>'run_id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' OR coalesce(r->>'inventory_sha256','') !~ '^[a-f0-9]{64}$'
 OR coalesce(r->>'backup_sha256','') !~ '^[a-f0-9]{64}$' OR coalesce(r->>'ledger_head','') !~ '^[a-f0-9]{64}$' OR coalesce(r->>'policy_sha256','') !~ '^[a-f0-9]{64}$'
 OR jsonb_typeof(r->'qualified') IS DISTINCT FROM 'boolean'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['expected_count','verified_count','quarantined_count','failed_count','duration_ms']) AS keys(k) WHERE jsonb_typeof(r->k) IS DISTINCT FROM 'number' OR coalesce(r->>k,'') !~ '^[0-9]{1,8}$')
 THEN RAISE EXCEPTION 'Invalid recovery report shape' USING ERRCODE='22023';END IF;
 rid:=(r->>'run_id')::uuid;v:=(r->>'verified_count')::int;q:=(r->>'quarantined_count')::int;f:=(r->>'failed_count')::int;ms:=(r->>'duration_ms')::int;sha:=public.phase393a_g33_mdigest(p_report);
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,360);
 SELECT * INTO i FROM public.phase393a_g36_inventories WHERE id=p_inventory;
 IF NOT FOUND OR i.inventory_sha256 IS DISTINCT FROM r->>'inventory_sha256' OR i.inventory_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(i.inventory_text)
 OR (r->>'expected_count')::int<>i.package_count OR v+q+f<>i.package_count OR ms>86400000 THEN RAISE EXCEPTION 'Inventory binding failed' USING ERRCODE='23514';END IF;
 SELECT * INTO old FROM public.phase393a_g36_exercises WHERE id=rid;
 IF FOUND THEN
  IF old.inventory_id IS DISTINCT FROM p_inventory OR old.report_sha256 IS DISTINCT FROM sha THEN RAISE EXCEPTION 'Exercise replay conflict' USING ERRCODE='23514';END IF;
  RETURN old.report_sha256;
 END IF;
 IF r->>'ledger_head' IS DISTINCT FROM public.phase393a_g34_tip() THEN RAISE EXCEPTION 'Current ledger required' USING ERRCODE='23514';END IF;
 SELECT count(*) INTO current_quarantine FROM jsonb_array_elements(i.inventory_text::jsonb->'packages') AS items(x)
 WHERE public.phase393a_g34_key_state(x->>'key_id') NOT IN ('active','retired') OR x->>'eligibility'='quarantined';
 -- Report may fail to recover quarantined bytes, but cannot mark a currently quarantined package as verified.
 IF v>i.package_count-current_quarantine THEN RAISE EXCEPTION 'Quarantine cannot be eligible' USING ERRCODE='23514';END IF;
 ok:=i.package_count>0 AND i.missing_eligible_hours=0 AND i.until_utc-i.from_utc=interval '24 hours' AND q=0 AND f=0 AND ms<=120000;
 IF (r->>'qualified')::boolean IS DISTINCT FROM ok THEN RAISE EXCEPTION 'Exercise verdict mismatch' USING ERRCODE='23514';END IF;
 INSERT INTO public.phase393a_g36_exercises VALUES(rid,p_inventory,r->>'backup_sha256',r->>'ledger_head',ok,v,q,f,ms,p_report,sha,date_trunc('second',clock_timestamp()));
 RETURN sha;
END $$;

CREATE FUNCTION public.phase393a_g36_observation_digest(o public.phase393a_g36_observations) RETURNS text
 LANGUAGE sql IMMUTABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g36.observation.v1',o.id,o.sequence,o.observed_at,o.bucket,o.public_probe,o.probe_ms,o.metrics,o.alerts,o.previous_sha256)::text)
$$;
CREATE FUNCTION public.phase393a_g36_event_digest(e public.phase393a_g36_incident_events) RETURNS text
 LANGUAGE sql IMMUTABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g36.incident-event.v1',e.incident_id,e.sequence,e.state,e.reason,e.actor,e.observation_id,e.recorded_at,e.previous_sha256)::text)
$$;
CREATE FUNCTION public.phase393a_g36_latest(p_id uuid) RETURNS public.phase393a_g36_incident_events
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT e FROM public.phase393a_g36_incident_events e WHERE incident_id=p_id ORDER BY sequence DESC LIMIT 1
$$;
CREATE FUNCTION public.phase393a_g36_append(p_id uuid,p_state text,p_reason text,p_actor uuid,p_observation uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE prev public.phase393a_g36_incident_events;e public.phase393a_g36_incident_events;
BEGIN
 prev:=public.phase393a_g36_latest(p_id);
 e.incident_id:=p_id;e.sequence:=coalesce(prev.sequence,0)+1;e.state:=p_state;e.reason:=p_reason;e.actor:=p_actor;e.observation_id:=p_observation;
 e.recorded_at:=date_trunc('second',clock_timestamp());e.previous_sha256:=coalesce(prev.seal_sha256,repeat('0',64));e.seal_sha256:=public.phase393a_g36_event_digest(e);
 INSERT INTO public.phase393a_g36_incident_events SELECT(e).*;RETURN e.seal_sha256;
END $$;

-- Independent probe outcome is strictly typed; all other signals are derived, not supplied.
-- Observation and incident locks are isolated from the live public-verification path.
CREATE FUNCTION public.phase393a_g36_scan(p_probe text,p_ms integer DEFAULT NULL) RETURNS jsonb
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
 IF archive_errors>0 OR 'integrity_archive'=ANY(coalesce(prev.alerts,ARRAY[]::text[])) THEN alerts:=array_append(alerts,'integrity_archive');END IF;
 IF queue_errors>0 OR 'integrity_queue'=ANY(coalesce(prev.alerts,ARRAY[]::text[])) THEN alerts:=array_append(alerts,'integrity_queue');END IF;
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

CREATE FUNCTION public.phase393a_g36_decide(p_incident uuid,p_action text) RETURNS text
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
 fresh:=o.observed_at BETWEEN clock_timestamp()-interval '5 minutes' AND clock_timestamp() AND o.seal_sha256=public.phase393a_g36_observation_digest(o) AND NOT(i.kind=ANY(o.alerts));
 IF p_action='acknowledge' AND e.state='opened' THEN RETURN public.phase393a_g36_append(i.id,'acknowledged','acknowledged',me,o.id);END IF;
 IF p_action='request_resolution' AND e.state='acknowledged' AND fresh THEN RETURN public.phase393a_g36_append(i.id,'resolution_requested','remediated',me,o.id);END IF;
 IF p_action='close' AND e.state='resolution_requested' AND fresh AND e.actor IS DISTINCT FROM me AND public.phase393a_g34_is_admin(e.actor)
 THEN RETURN public.phase393a_g36_append(i.id,'closed','approved',me,o.id);END IF;
 RAISE EXCEPTION 'Fresh clear observation and independent active approval required' USING ERRCODE='42501';
END $$;

CREATE FUNCTION public.phase393a_g36_dashboard() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE o public.phase393a_g36_observations;rows jsonb;open_count bigint;critical bigint;closed_count bigint;fresh boolean;last_report timestamptz;
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Continuity governance denied' USING ERRCODE='42501';END IF;
 SELECT * INTO o FROM public.phase393a_g36_observations ORDER BY sequence DESC LIMIT 1;
 fresh:=coalesce(o.observed_at BETWEEN statement_timestamp()-interval '5 minutes' AND statement_timestamp() AND o.seal_sha256=public.phase393a_g36_observation_digest(o),false);
 SELECT count(*) FILTER(WHERE e.state<>'closed'),count(*) FILTER(WHERE e.state<>'closed' AND i.severity='critical'),count(*) FILTER(WHERE e.state='closed') INTO open_count,critical,closed_count
 FROM public.phase393a_g36_incidents i CROSS JOIN LATERAL public.phase393a_g36_latest(i.id)e;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'kind',q.kind,'severity',q.severity,'state',q.state,'opened_at',to_char(q.opened_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'signal_active',q.kind=ANY(coalesce(o.alerts,ARRAY[]::text[])),'can_acknowledge',q.state='opened','can_request',q.state='acknowledged' AND fresh AND NOT(q.kind=ANY(coalesce(o.alerts,ARRAY[]::text[]))),
 'can_close',q.state='resolution_requested' AND fresh AND NOT(q.kind=ANY(coalesce(o.alerts,ARRAY[]::text[]))) AND q.actor IS DISTINCT FROM auth.uid() AND public.phase393a_g34_is_admin(q.actor)) ORDER BY q.opened_at DESC,q.id),'[]'::jsonb)
 INTO rows FROM (SELECT i.*,e.state,e.actor FROM public.phase393a_g36_incidents i CROSS JOIN LATERAL public.phase393a_g36_latest(i.id)e WHERE e.state<>'closed' ORDER BY i.opened_at DESC,i.id LIMIT 50)q;
 SELECT max(recorded_at) INTO last_report FROM public.phase393a_g36_exercises;
 RETURN jsonb_build_object('scope','g36-private-continuity','as_of',to_char(statement_timestamp(),'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'fresh',fresh,
 'last_observation',to_char(o.observed_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'public_probe',coalesce(o.public_probe,'not_tested'),'metrics',coalesce(o.metrics,'{}'::jsonb),
 'open',open_count,'critical',critical,'closed',closed_count,'incidents',rows,'last_exercise_report',to_char(last_report,'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
END $$;

REVOKE ALL ON FUNCTION public.phase393a_g36_inventory(uuid,timestamptz,timestamptz),public.phase393a_g36_record_exercise(uuid,text),
 public.phase393a_g36_observation_digest(public.phase393a_g36_observations),public.phase393a_g36_event_digest(public.phase393a_g36_incident_events),
 public.phase393a_g36_latest(uuid),public.phase393a_g36_append(uuid,text,text,uuid,uuid),public.phase393a_g36_scan(text,integer),public.phase393a_g36_decide(uuid,text),public.phase393a_g36_dashboard()
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker,tkd365_g36_monitor,tkd365_g36_recovery;
GRANT EXECUTE ON FUNCTION public.phase393a_g36_scan(text,integer) TO tkd365_g36_monitor;
GRANT EXECUTE ON FUNCTION public.phase393a_g36_inventory(uuid,timestamptz,timestamptz),public.phase393a_g36_record_exercise(uuid,text) TO tkd365_g36_recovery;
GRANT EXECUTE ON FUNCTION public.phase393a_g36_decide(uuid,text),public.phase393a_g36_dashboard() TO authenticated;
COMMIT;
