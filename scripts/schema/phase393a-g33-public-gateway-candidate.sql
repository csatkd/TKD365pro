-- G33: disposable rehearsal candidate only; no connection or migration to production.
BEGIN;
-- Deliberately separate transport and archival identities, neither a service-role credential.
CREATE ROLE tkd365_g33_gateway NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE tkd365_g33_archiver NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO tkd365_g33_gateway,tkd365_g33_archiver;
-- Production PostgREST role membership/JWT issuance is separately authorized, never automatic.

CREATE TABLE public.phase393a_g33_service_windows (
 bucket timestamptz PRIMARY KEY,
 admitted integer NOT NULL DEFAULT 0 CHECK(admitted BETWEEN 0 AND 180),
 verified integer NOT NULL DEFAULT 0 CHECK(verified>=0),
 unmatched integer NOT NULL DEFAULT 0 CHECK(unmatched>=0),
 upstream_busy integer NOT NULL DEFAULT 0 CHECK(upstream_busy>=0),
 limited_sources integer NOT NULL DEFAULT 0 CHECK(limited_sources BETWEEN 0 AND 180),
 CHECK(verified+unmatched+upstream_busy<=admitted)
);
CREATE TABLE public.phase393a_g33_source_windows (
 bucket timestamptz NOT NULL REFERENCES public.phase393a_g33_service_windows(bucket) ON DELETE RESTRICT,
 source_key text NOT NULL CHECK(source_key ~ '^[0-9a-f]{64}$'),
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 20),
 misses integer NOT NULL DEFAULT 0 CHECK(misses BETWEEN 0 AND 8 AND misses<=attempts),
 limited boolean NOT NULL DEFAULT false,
 PRIMARY KEY(bucket,source_key)
);
CREATE TABLE public.phase393a_g33_archives (
 hour_utc timestamptz PRIMARY KEY,
 sealed_at timestamptz NOT NULL,
 receipt_count integer NOT NULL CHECK(receipt_count BETWEEN 1 AND 10000),
 manifest_text text NOT NULL CHECK(octet_length(manifest_text)<=8388608),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK(hour_utc<sealed_at)
);
ALTER TABLE public.phase393a_g33_service_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_g33_source_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_g33_archives ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_g33_service_windows,public.phase393a_g33_source_windows,public.phase393a_g33_archives
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver;
CREATE INDEX phase393a_g33_receipt_time ON public.phase393a_public_verification_receipts(checked_at,id);
CREATE TRIGGER phase393a_g33_archive_immutable BEFORE UPDATE OR DELETE ON public.phase393a_g33_archives
 FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();

-- Public HTTP is anonymous; only the separately provisioned transport role can call this RPC.
-- Source key is a UTC-day HMAC over a server-observed address/network, not a raw IP or client header.
CREATE FUNCTION public.phase393a_g33_verify(p_source_key text,p_category text,p_reference uuid,p_fingerprint text,p_number text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE b timestamptz:=date_trunc('minute',clock_timestamp()); w public.phase393a_g33_service_windows; s public.phase393a_g33_source_windows; a jsonb;
 unavailable CONSTANT jsonb:='{"status":"unavailable"}'::jsonb; busy CONSTANT jsonb:='{"status":"busy"}'::jsonb;
BEGIN
 IF p_source_key IS NULL OR octet_length(p_source_key)<>64 OR p_source_key !~ '^[0-9a-f]{64}$'
  OR p_category IS NULL OR p_category NOT IN ('license','document') OR p_reference IS NULL
  OR p_fingerprint IS NULL OR octet_length(p_fingerprint)<>64 OR p_fingerprint !~ '^[0-9a-f]{64}$'
  OR (p_category='license' AND (p_number IS NULL OR length(p_number) NOT BETWEEN 1 AND 120 OR octet_length(p_number)>480))
  OR (p_category='document' AND p_number IS NOT NULL) THEN RETURN unavailable; END IF;
 -- One ordered lock per minute across all API instances; blocked sources do not consume global budget.
 INSERT INTO public.phase393a_g33_service_windows(bucket) VALUES(b) ON CONFLICT(bucket) DO NOTHING;
 SELECT * INTO STRICT w FROM public.phase393a_g33_service_windows WHERE bucket=b FOR UPDATE;
 SELECT * INTO s FROM public.phase393a_g33_source_windows WHERE bucket=b AND source_key=p_source_key;
 IF FOUND AND (s.attempts>=20 OR s.misses>=8 OR s.limited) THEN
  IF NOT s.limited THEN
   UPDATE public.phase393a_g33_source_windows SET limited=true WHERE bucket=b AND source_key=p_source_key;
   UPDATE public.phase393a_g33_service_windows SET limited_sources=limited_sources+1 WHERE bucket=b;
  END IF;
  RETURN busy;
 END IF;
 -- No new source row when the global budget is exhausted. G32 remains the independent 120/minute backstop.
 IF w.admitted>=180 THEN RETURN busy; END IF;
 INSERT INTO public.phase393a_g33_source_windows AS sw(bucket,source_key,attempts) VALUES(b,p_source_key,1)
 ON CONFLICT(bucket,source_key) DO UPDATE SET attempts=sw.attempts+1;
 UPDATE public.phase393a_g33_service_windows SET admitted=admitted+1 WHERE bucket=b;
 a:=public.phase393a_g32_verify_document(p_category,p_reference,p_fingerprint,p_number);
 IF a->>'status'='verified' THEN
  UPDATE public.phase393a_g33_service_windows SET verified=verified+1 WHERE bucket=b;
 ELSIF a->>'status'='unavailable' THEN
  UPDATE public.phase393a_g33_source_windows SET misses=misses+1 WHERE bucket=b AND source_key=p_source_key;
  UPDATE public.phase393a_g33_service_windows SET unmatched=unmatched+1 WHERE bucket=b;
 ELSIF a->>'status'='busy' THEN
  UPDATE public.phase393a_g33_service_windows SET upstream_busy=upstream_busy+1 WHERE bucket=b;
 ELSE RAISE EXCEPTION 'Unexpected verification response' USING ERRCODE='23514'; END IF;
 RETURN a;
END $$;

-- Closed-hour archival and live receipts share a lock. A late historical insert cannot alter
-- a sealed manifest, even by a privileged application role. This is not physical WORM.
CREATE FUNCTION public.phase393a_g33_receipt_hour_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
BEGIN
 PERFORM pg_advisory_xact_lock_shared(365,330);
 IF EXISTS(SELECT 1 FROM public.phase393a_g33_archives WHERE hour_utc=date_trunc('hour',NEW.checked_at)) THEN
  RAISE EXCEPTION 'Verification archive hour already closed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase393a_g33_receipt_hour_guard BEFORE INSERT ON public.phase393a_public_verification_receipts
 FOR EACH ROW EXECUTE FUNCTION public.phase393a_g33_receipt_hour_guard();

CREATE FUNCTION public.phase393a_g33_mdigest(p_manifest text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_manifest,'UTF8')),'hex')
$$;
CREATE FUNCTION public.phase393a_g33_archive_hour(p_hour timestamptz) RETURNS jsonb
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE row_archive public.phase393a_g33_archives; n bigint; t timestamptz; rows jsonb;
BEGIN
 IF p_hour IS NULL OR NOT isfinite(p_hour) OR p_hour<>date_trunc('hour',p_hour)
  OR p_hour>=date_trunc('hour',clock_timestamp()) THEN RAISE EXCEPTION 'Closed UTC hour required' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(365,330);
 SELECT * INTO row_archive FROM public.phase393a_g33_archives WHERE hour_utc=p_hour;
 IF NOT FOUND THEN
  SELECT count(*) INTO n FROM public.phase393a_public_verification_receipts WHERE checked_at>=p_hour AND checked_at<p_hour+interval '1 hour';
  IF n=0 THEN RETURN '{"status":"no_receipts"}'::jsonb; END IF;
  IF n>10000 THEN RAISE EXCEPTION 'Archive hour exceeds configured bound' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.phase393a_public_verification_receipts r WHERE r.checked_at>=p_hour AND r.checked_at<p_hour+interval '1 hour'
   AND r.seal_sha256 IS DISTINCT FROM public.phase393a_g32_receipt_digest(r)) THEN RAISE EXCEPTION 'Receipt integrity failed' USING ERRCODE='23514'; END IF;
  SELECT jsonb_agg(jsonb_build_object('id',r.id,'checked_at',to_char(r.checked_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
   'kind',r.kind,'document_state',r.document_state,'period',r.period,'version',r.version,'proof_commitment',r.proof_commitment,'seal_sha256',r.seal_sha256)
   ORDER BY r.checked_at,r.id) INTO rows FROM public.phase393a_public_verification_receipts r
   WHERE r.checked_at>=p_hour AND r.checked_at<p_hour+interval '1 hour';
  t:=date_trunc('second',clock_timestamp());
  row_archive.hour_utc:=p_hour;row_archive.sealed_at:=t;row_archive.receipt_count:=n::int;
  row_archive.manifest_text:=jsonb_build_object('schema','tkd365.g33.receipt-archive.v1','hour',to_char(p_hour,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
   'sealed_at',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'count',n,'receipts',rows)::text;
  row_archive.manifest_sha256:=public.phase393a_g33_mdigest(row_archive.manifest_text);
  INSERT INTO public.phase393a_g33_archives SELECT (row_archive).*;
 END IF;
 IF row_archive.manifest_sha256 IS DISTINCT FROM public.phase393a_g33_mdigest(row_archive.manifest_text) THEN RAISE EXCEPTION 'Archive seal mismatch' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('status','sealed','manifest',row_archive.manifest_text,'sha256',row_archive.manifest_sha256,
  'receipt_count',row_archive.receipt_count,'hour',to_char(row_archive.hour_utc,'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
END $$;

-- Maintenance never deletes source receipts or archives. Pseudonymous rate keys are
-- retained briefly; bounded operator calls remove expired buckets. The public cannot call it.
CREATE FUNCTION public.phase393a_g33_prune_sources(p_limit integer DEFAULT 10000) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE n integer;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Invalid prune limit' USING ERRCODE='22023'; END IF;
 WITH doomed AS (SELECT bucket,source_key FROM public.phase393a_g33_source_windows WHERE bucket<date_trunc('minute',clock_timestamp())-interval '48 hours'
  ORDER BY bucket,source_key LIMIT p_limit FOR UPDATE SKIP LOCKED)
 DELETE FROM public.phase393a_g33_source_windows s USING doomed d WHERE s.bucket=d.bucket AND s.source_key=d.source_key;
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n;
END $$;

-- National read-only aggregate supervision, not a public search or individual-source audit.
CREATE FUNCTION public.phase393a_g33_supervision() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE t timestamptz:=date_trunc('minute',statement_timestamp()); result jsonb; pending bigint; last_hour timestamptz; expired bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.is_active IS TRUE AND u.is_super_admin IS TRUE)
 THEN RAISE EXCEPTION 'National supervision denied' USING ERRCODE='42501'; END IF;
 SELECT count(DISTINCT date_trunc('hour',r.checked_at)) INTO pending FROM public.phase393a_public_verification_receipts r
 WHERE r.checked_at>=date_trunc('hour',t)-interval '24 hours' AND r.checked_at<date_trunc('hour',t)
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_g33_archives a WHERE a.hour_utc=date_trunc('hour',r.checked_at));
 SELECT max(hour_utc) INTO last_hour FROM public.phase393a_g33_archives;
 SELECT count(*) INTO expired FROM (SELECT 1 FROM public.phase393a_g33_source_windows WHERE bucket<t-interval '48 hours' LIMIT 10001)x;
 SELECT jsonb_build_object('scope','national-aggregate','window_minutes',1440,'as_of',to_char(t,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'admitted',coalesce(sum(admitted),0),'verified',coalesce(sum(verified),0),'unmatched',coalesce(sum(unmatched),0),
 'upstream_busy',coalesce(sum(upstream_busy),0),'limited_source_windows',coalesce(sum(limited_sources),0),
 'saturated_minutes',count(*) FILTER(WHERE admitted>=180),'pending_archive_hours_24h',pending,
 'latest_archive_hour',to_char(last_hour,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),'expired_source_rows_capped',expired)
 INTO result FROM public.phase393a_g33_service_windows WHERE bucket>t-interval '24 hours' AND bucket<=t;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.phase393a_g33_verify(text,text,uuid,text,text),public.phase393a_g33_receipt_hour_guard(),
 public.phase393a_g33_mdigest(text),public.phase393a_g33_archive_hour(timestamptz),public.phase393a_g33_prune_sources(integer),
 public.phase393a_g33_supervision() FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver;
REVOKE ALL ON FUNCTION public.phase393a_g32_verify_document(text,uuid,text,text)
 FROM PUBLIC,anon,authenticated,service_role,tkd365_g33_gateway,tkd365_g33_archiver;
GRANT EXECUTE ON FUNCTION public.phase393a_g33_verify(text,text,uuid,text,text) TO tkd365_g33_gateway;
GRANT EXECUTE ON FUNCTION public.phase393a_g33_archive_hour(timestamptz),public.phase393a_g33_prune_sources(integer) TO tkd365_g33_archiver;
GRANT EXECUTE ON FUNCTION public.phase393a_g33_supervision() TO authenticated;
COMMIT;
