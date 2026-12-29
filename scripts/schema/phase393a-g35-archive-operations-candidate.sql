-- Disposable rehearsal candidate only. No scheduler activation or production migration.
BEGIN;
CREATE ROLE tkd365_g35_worker NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO tkd365_g35_worker;
CREATE TABLE public.phase393a_g35_archive_jobs(
 id uuid PRIMARY KEY, hour_utc timestamptz NOT NULL UNIQUE, discovered_at timestamptz NOT NULL
);
CREATE TABLE public.phase393a_g35_job_events(
 job_id uuid NOT NULL REFERENCES public.phase393a_g35_archive_jobs(id), sequence integer NOT NULL CHECK(sequence>0),
 state text NOT NULL CHECK(state IN ('queued','claimed','deferred','blocked','completed')),
 phase text NOT NULL CHECK(phase IN ('prepare','attest')),
 attempt integer NOT NULL CHECK(attempt BETWEEN 0 AND 6),
 lease_id uuid,lease_until timestamptz,retry_at timestamptz,
 manifest_sha256 text CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),spool_sha256 text CHECK(spool_sha256 ~ '^[0-9a-f]{64}$'),
 package_sha256 text REFERENCES public.phase393a_g34_archive_anchors(package_sha256),
 reason text NOT NULL CHECK(reason IN ('discovered','claimed','awaiting_timestamp','awaiting_anchor','transient','trust_review','custody_review','attempts_exhausted','incident_resolved','anchored')),
 actor uuid REFERENCES auth.users(id), recorded_at timestamptz NOT NULL,
 previous_sha256 text NOT NULL CHECK(previous_sha256 ~ '^[0-9a-f]{64}$'), seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(job_id,sequence),
 CHECK((state='claimed')=(lease_id IS NOT NULL)), CHECK((state='claimed')=(lease_until IS NOT NULL)),
 CHECK((state IN ('queued','deferred'))=(retry_at IS NOT NULL)),
 CHECK((state='completed')=(package_sha256 IS NOT NULL)),
 CHECK((phase='attest')=(manifest_sha256 IS NOT NULL)),CHECK((phase='attest')=(spool_sha256 IS NOT NULL))
);
ALTER TABLE public.phase393a_g35_archive_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_g35_job_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_g35_archive_jobs,public.phase393a_g35_job_events FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker;
CREATE TRIGGER phase393a_g35_jobs_immutable BEFORE UPDATE OR DELETE ON public.phase393a_g35_archive_jobs FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_g35_events_immutable BEFORE UPDATE OR DELETE ON public.phase393a_g35_job_events FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_g35_latest(p_job uuid) RETURNS public.phase393a_g35_job_events
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT e FROM public.phase393a_g35_job_events e WHERE e.job_id=p_job ORDER BY e.sequence DESC LIMIT 1
$$;
CREATE FUNCTION public.phase393a_g35_event_digest(e public.phase393a_g35_job_events) RETURNS text
 LANGUAGE sql IMMUTABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g35.job-event.v1',e.job_id,e.sequence,e.state,e.phase,e.attempt,e.lease_id,e.lease_until,e.retry_at,e.manifest_sha256,e.spool_sha256,e.package_sha256,e.reason,e.actor,e.recorded_at,e.previous_sha256)::text)
$$;
-- Only owner-side wrappers append; queue mutations serialize. Ledger never stores PII from receipts.
CREATE FUNCTION public.phase393a_g35_append(p_job uuid,p_state text,p_phase text,p_attempt integer,p_lease uuid,p_until timestamptz,p_retry timestamptz,p_manifest text,p_spool text,p_package text,p_reason text,p_actor uuid)
 RETURNS public.phase393a_g35_job_events LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE prev public.phase393a_g35_job_events;e public.phase393a_g35_job_events;
BEGIN
 prev:=public.phase393a_g35_latest(p_job);
 e.job_id:=p_job;e.sequence:=coalesce(prev.sequence,0)+1;e.state:=p_state;e.phase:=p_phase;e.attempt:=p_attempt;
 e.lease_id:=p_lease;e.lease_until:=p_until;e.retry_at:=p_retry;e.manifest_sha256:=p_manifest;e.spool_sha256:=p_spool;e.package_sha256:=p_package;
 e.reason:=p_reason;e.actor:=p_actor;e.recorded_at:=date_trunc('second',clock_timestamp());e.previous_sha256:=coalesce(prev.seal_sha256,repeat('0',64));
 e.seal_sha256:=public.phase393a_g35_event_digest(e);
 INSERT INTO public.phase393a_g35_job_events SELECT(e).*;RETURN e;
END $$;
CREATE FUNCTION public.phase393a_g35_discover(p_limit integer DEFAULT 20,p_from timestamptz DEFAULT NULL) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE h timestamptz;id uuid;n integer:=0;t timestamptz;start_hour timestamptz;end_hour timestamptz;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid discovery limit' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(365,350);t:=date_trunc('second',clock_timestamp());
 start_hour:=coalesce(p_from,date_trunc('hour',t)-interval '24 hours');
 IF NOT isfinite(start_hour) OR start_hour<>date_trunc('hour',start_hour) OR start_hour>=date_trunc('hour',t) THEN RAISE EXCEPTION 'Closed UTC discovery window required' USING ERRCODE='22023';END IF;
 end_hour:=least(start_hour+interval '24 hours',date_trunc('hour',t));
 FOR h IN SELECT DISTINCT date_trunc('hour',r.checked_at) FROM public.phase393a_public_verification_receipts r
 WHERE r.checked_at>=start_hour AND r.checked_at<end_hour
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g35_archive_jobs j WHERE j.hour_utc=date_trunc('hour',r.checked_at))
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g34_archive_anchors a WHERE a.hour_utc=date_trunc('hour',r.checked_at))
 ORDER BY 1 LIMIT p_limit LOOP
  id:=gen_random_uuid();INSERT INTO public.phase393a_g35_archive_jobs VALUES(id,h,t);
  PERFORM public.phase393a_g35_append(id,'queued','prepare',0,NULL,NULL,t,NULL,NULL,NULL,'discovered',NULL);n:=n+1;
 END LOOP;RETURN n;
END $$;
CREATE FUNCTION public.phase393a_g35_claim() RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE j public.phase393a_g35_archive_jobs;e public.phase393a_g35_job_events;a public.phase393a_g35_job_events;t timestamptz;l uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(365,350);t:=date_trunc('second',clock_timestamp());
 -- Process one job per call. Expired leases consume an attempt; six failures block rather than loop.
 SELECT q.* INTO j FROM public.phase393a_g35_archive_jobs q CROSS JOIN LATERAL public.phase393a_g35_latest(q.id) x
 WHERE (x.state IN ('queued','deferred') AND x.retry_at<=t) OR (x.state='claimed' AND x.lease_until<=t)
 ORDER BY q.hour_utc LIMIT 1;
 IF NOT FOUND THEN RETURN '{"status":"idle"}'::jsonb;END IF;
 e:=public.phase393a_g35_latest(j.id);
 IF e.attempt>=6 THEN
  PERFORM public.phase393a_g35_append(j.id,'blocked',e.phase,e.attempt,NULL,NULL,NULL,e.manifest_sha256,e.spool_sha256,NULL,'attempts_exhausted',NULL);
  RETURN '{"status":"blocked"}'::jsonb;
 END IF;
 l:=gen_random_uuid();a:=public.phase393a_g35_append(j.id,'claimed',e.phase,e.attempt+1,l,t+interval '5 minutes',NULL,e.manifest_sha256,e.spool_sha256,NULL,'claimed',NULL);
 RETURN jsonb_build_object('status','claimed','job_id',j.id,'hour',to_char(j.hour_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'phase',a.phase,'lease_id',l,
  'lease_until',to_char(a.lease_until,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'attempt',a.attempt,'manifest_sha256',a.manifest_sha256,'spool_sha256',a.spool_sha256);
END $$;
CREATE FUNCTION public.phase393a_g35_require_lease(p_job uuid,p_lease uuid) RETURNS public.phase393a_g35_job_events
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.phase393a_g35_job_events;
BEGIN
 e:=public.phase393a_g35_latest(p_job);
 IF e.job_id IS NULL OR e.state<>'claimed' OR p_lease IS NULL OR e.lease_id IS DISTINCT FROM p_lease OR e.lease_until<=clock_timestamp()
 THEN RAISE EXCEPTION 'Missing or expired job lease' USING ERRCODE='42501';END IF;RETURN e;
END $$;
CREATE FUNCTION public.phase393a_g35_prepare(p_job uuid,p_lease uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e public.phase393a_g35_job_events;h timestamptz;
BEGIN
 -- No queue-wide lock while G33 seals one closed hour. The sealing RPC is idempotent;
 -- state advancement rechecks the lease.
 e:=public.phase393a_g35_require_lease(p_job,p_lease);
 IF e.phase<>'prepare' THEN RAISE EXCEPTION 'Wrong job phase' USING ERRCODE='23514';END IF;
 SELECT hour_utc INTO STRICT h FROM public.phase393a_g35_archive_jobs WHERE id=p_job;
 RETURN public.phase393a_g33_archive_hour(h);
END $$;
CREATE FUNCTION public.phase393a_g35_defer(p_job uuid,p_lease uuid,p_outcome text,p_manifest text DEFAULT NULL,p_spool text DEFAULT NULL) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e public.phase393a_g35_job_events;g public.phase393a_g33_archives;h timestamptz;t timestamptz:=date_trunc('second',clock_timestamp());a public.phase393a_g35_job_events;wait_s integer;
BEGIN
 PERFORM pg_advisory_xact_lock(365,350);e:=public.phase393a_g35_require_lease(p_job,p_lease);
 IF p_outcome='awaiting_timestamp' AND e.phase='prepare' THEN
  SELECT hour_utc INTO STRICT h FROM public.phase393a_g35_archive_jobs WHERE id=p_job;
  SELECT * INTO g FROM public.phase393a_g33_archives WHERE hour_utc=h;
  IF NOT FOUND OR p_manifest IS DISTINCT FROM g.manifest_sha256 OR p_spool IS NULL OR p_spool !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Prepared evidence mismatch' USING ERRCODE='23514';END IF;
  a:=public.phase393a_g35_append(p_job,'deferred','attest',0,NULL,NULL,t+interval '1 minute',p_manifest,p_spool,NULL,'awaiting_timestamp',NULL);
 ELSIF p_outcome IN ('transient','trust_review','custody_review') OR (p_outcome IN ('awaiting_timestamp','awaiting_anchor') AND e.phase='attest') THEN
  IF p_manifest IS NOT NULL OR p_spool IS NOT NULL THEN RAISE EXCEPTION 'Cannot replace spool evidence' USING ERRCODE='23514';END IF;
  IF e.attempt>=6 OR p_outcome IN ('trust_review','custody_review') THEN
   a:=public.phase393a_g35_append(p_job,'blocked',e.phase,e.attempt,NULL,NULL,NULL,e.manifest_sha256,e.spool_sha256,NULL,CASE WHEN e.attempt>=6 THEN 'attempts_exhausted' ELSE p_outcome END,NULL);
  ELSE
   wait_s:=least(3600,60*(2^e.attempt)::integer);
   a:=public.phase393a_g35_append(p_job,'deferred',e.phase,e.attempt,NULL,NULL,t+make_interval(secs=>wait_s),e.manifest_sha256,e.spool_sha256,NULL,p_outcome,NULL);
  END IF;
 ELSE RAISE EXCEPTION 'Invalid deferral' USING ERRCODE='22023';END IF;RETURN a.seal_sha256;
END $$;
CREATE FUNCTION public.phase393a_g35_anchor_status(p_job uuid,p_lease uuid,p_package text) RETURNS text
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.phase393a_g35_job_events;a public.phase393a_g34_archive_anchors;h timestamptz;
BEGIN
 e:=public.phase393a_g35_require_lease(p_job,p_lease);
 IF e.phase<>'attest' OR p_package IS NULL OR p_package !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid anchor status request' USING ERRCODE='22023';END IF;
 SELECT hour_utc INTO STRICT h FROM public.phase393a_g35_archive_jobs WHERE id=p_job;
 SELECT * INTO a FROM public.phase393a_g34_archive_anchors WHERE package_sha256=p_package;
 IF NOT FOUND THEN RETURN 'pending';END IF;
 IF a.hour_utc IS DISTINCT FROM h OR a.manifest_sha256 IS DISTINCT FROM e.manifest_sha256 OR public.phase393a_g34_key_state(a.key_id) NOT IN ('active','retired') THEN RETURN 'blocked';END IF;
 RETURN 'eligible';
END $$;
CREATE FUNCTION public.phase393a_g35_complete(p_job uuid,p_lease uuid,p_package text) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e public.phase393a_g35_job_events;a public.phase393a_g34_archive_anchors;h timestamptz;r public.phase393a_g35_job_events;
BEGIN
 -- Same order everywhere: trust lock before queue lock; no public gateway lock.
 PERFORM pg_advisory_xact_lock(365,340);PERFORM pg_advisory_xact_lock(365,350);
 e:=public.phase393a_g35_require_lease(p_job,p_lease);
 SELECT hour_utc INTO STRICT h FROM public.phase393a_g35_archive_jobs WHERE id=p_job;
 SELECT * INTO a FROM public.phase393a_g34_archive_anchors WHERE package_sha256=p_package;
 IF e.phase<>'attest' OR NOT FOUND OR a.hour_utc IS DISTINCT FROM h OR a.manifest_sha256 IS DISTINCT FROM e.manifest_sha256 OR public.phase393a_g34_key_state(a.key_id) NOT IN ('active','retired')
 THEN RAISE EXCEPTION 'Independent eligible anchor required' USING ERRCODE='23514';END IF;
 r:=public.phase393a_g35_append(p_job,'completed','attest',e.attempt,NULL,NULL,NULL,e.manifest_sha256,e.spool_sha256,p_package,'anchored',NULL);RETURN r.seal_sha256;
END $$;
CREATE FUNCTION public.phase393a_g35_resume(p_job uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE e public.phase393a_g35_job_events;r public.phase393a_g35_job_events;
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Operations supervision denied' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(365,350);e:=public.phase393a_g35_latest(p_job);
 IF e.job_id IS NULL OR e.state<>'blocked' THEN RAISE EXCEPTION 'Only blocked jobs may resume' USING ERRCODE='23514';END IF;
 r:=public.phase393a_g35_append(p_job,'deferred',e.phase,0,NULL,NULL,date_trunc('second',clock_timestamp()),e.manifest_sha256,e.spool_sha256,NULL,'incident_resolved',auth.uid());RETURN r.seal_sha256;
END $$;
CREATE FUNCTION public.phase393a_g35_supervision() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE v jsonb;t timestamptz:=statement_timestamp();
BEGIN
 IF NOT public.phase393a_g34_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Operations supervision denied' USING ERRCODE='42501';END IF;
 SELECT jsonb_build_object('scope','g35-private-archive-operations','as_of',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'queued',count(*) FILTER(WHERE e.state='queued'),'claimed',count(*) FILTER(WHERE e.state='claimed' AND e.lease_until>t),
  'expired_leases',count(*) FILTER(WHERE e.state='claimed' AND e.lease_until<=t),'deferred',count(*) FILTER(WHERE e.state='deferred'),
  'blocked',count(*) FILTER(WHERE e.state='blocked'),'completed',count(*) FILTER(WHERE e.state='completed'),
  'awaiting_timestamp',count(*) FILTER(WHERE e.phase='attest' AND e.state='deferred' AND e.reason='awaiting_timestamp'),'awaiting_anchor',count(*) FILTER(WHERE e.phase='attest' AND e.state='deferred' AND e.reason='awaiting_anchor'),'quarantined_completed',count(*) FILTER(WHERE e.state='completed' AND public.phase393a_g34_key_state(a.key_id)='revoked'),
  'oldest_open_hour',to_char(min(j.hour_utc) FILTER(WHERE e.state<>'completed'),'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
 INTO v FROM public.phase393a_g35_archive_jobs j CROSS JOIN LATERAL public.phase393a_g35_latest(j.id) e LEFT JOIN public.phase393a_g34_archive_anchors a ON a.package_sha256=e.package_sha256;
 RETURN v||jsonb_build_object('blocked_jobs',coalesce((SELECT jsonb_agg(jsonb_build_object('id',q.id,'hour',to_char(q.hour_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'phase',q.phase,'attempt',q.attempt,'reason',q.reason) ORDER BY q.hour_utc)
 FROM (SELECT j.id,j.hour_utc,e.phase,e.attempt,e.reason FROM public.phase393a_g35_archive_jobs j CROSS JOIN LATERAL public.phase393a_g35_latest(j.id) e WHERE e.state='blocked' ORDER BY j.hour_utc LIMIT 50)q),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g35_latest(uuid),public.phase393a_g35_event_digest(public.phase393a_g35_job_events),public.phase393a_g35_append(uuid,text,text,integer,uuid,timestamptz,timestamptz,text,text,text,text,uuid),public.phase393a_g35_require_lease(uuid,uuid),
 public.phase393a_g35_discover(integer,timestamptz),public.phase393a_g35_claim(),public.phase393a_g35_prepare(uuid,uuid),public.phase393a_g35_defer(uuid,uuid,text,text,text),public.phase393a_g35_anchor_status(uuid,uuid,text),public.phase393a_g35_complete(uuid,uuid,text),public.phase393a_g35_resume(uuid),public.phase393a_g35_supervision()
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver,tkd365_g34_attestor,tkd365_g35_worker;
GRANT EXECUTE ON FUNCTION public.phase393a_g35_discover(integer,timestamptz),public.phase393a_g35_claim(),public.phase393a_g35_prepare(uuid,uuid),public.phase393a_g35_defer(uuid,uuid,text,text,text),public.phase393a_g35_anchor_status(uuid,uuid,text),public.phase393a_g35_complete(uuid,uuid,text) TO tkd365_g35_worker;
GRANT EXECUTE ON FUNCTION public.phase393a_g35_resume(uuid),public.phase393a_g35_supervision() TO authenticated;
COMMIT;
