BEGIN;
SET LOCAL TimeZone='UTC';
DO $$
DECLARE s public.phase393a_g38_segments;r public.phase393a_g38_rechecks;
 c uuid:=gen_random_uuid();q uuid:=gen_random_uuid();bad uuid:=gen_random_uuid();
 a1 uuid:=gen_random_uuid();a2 uuid:=gen_random_uuid();t timestamptz:=date_trunc('second',clock_timestamp());
 b text;e text;h text;rn text;roster jsonb;sig text:=repeat('A',86)||'==';
BEGIN
 FOREACH rn IN ARRAY ARRAY['anon','authenticated','service_role','tkd365_g38_auditor','tkd365_g38_attestor','tkd365_g38_qualifier'] LOOP
  IF has_function_privilege(rn,'public.phase393a_g39_witness_mirror_valid()','EXECUTE')
   OR has_function_privilege(rn,'public.phase393a_g39_campaign_valid(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Internal G39 privilege';END IF;
 END LOOP;
 IF NOT public.phase393a_g39_witness_mirror_valid() OR public.phase393a_g39_campaign_valid(c) THEN RAISE EXCEPTION 'Empty evidence boundary';END IF;
 INSERT INTO auth.users(id) VALUES(a1),(a2);
 SELECT jsonb_agg(jsonb_build_object('id',encode(sha256(der),'hex'),'spki',encode(der,'base64')) ORDER BY encode(sha256(der),'hex')) INTO roster FROM (SELECT decode('302a300506032b6570032100'||repeat(k,32),'hex') der FROM unnest(ARRAY['11','22','33']) AS keys(k))q;
 b:=jsonb_build_object('schema','tkd365.g38.witness-event-body.v1','sequence',1,'request_id',q,'previous_sha256',repeat('0',64),'action','initialize','roster',roster,'target_id',NULL)::text;
 h:=public.phase393a_g33_mdigest(b);
 INSERT INTO public.phase393a_g38_witness_requests VALUES(q,b,h,a1,t);
 INSERT INTO public.phase393a_g38_witness_approvals VALUES(q,a2,t,public.phase393a_g33_mdigest(jsonb_build_array('tkd365.g38.witness-approval.v1',q,h,a2,t)::text));
 e:=jsonb_build_object('schema','tkd365.g38.witness-event.v1','body',b,'signatures',jsonb_build_array(jsonb_build_object('key_id',repeat('1',64),'signature',sig),jsonb_build_object('key_id',repeat('2',64),'signature',sig)),'timestamp',jsonb_build_object('tsa_id',repeat('3',64),'query','YQ==','response','Yg=='))::text;
 INSERT INTO public.phase393a_g38_witness_events VALUES(1,q,repeat('0',64),e,public.phase393a_g33_mdigest(e),t,t);
 IF NOT public.phase393a_g39_witness_mirror_valid() THEN RAISE EXCEPTION 'Consistent structural mirror refused';END IF;
 INSERT INTO public.phase393a_g38_witness_requests VALUES(bad,b,h,a1,t);
 INSERT INTO public.phase393a_g38_witness_events VALUES(2,bad,repeat('1',64),e,repeat('2',64),t,t);
 IF public.phase393a_g39_witness_mirror_valid() OR public.phase393a_g38_anchor_status(e,t)<>'unqualified' THEN RAISE EXCEPTION 'Corrupt mirror accepted';END IF;
 -- Campaign with a valid sealed segment, but missing recheck.
 t:=date_trunc('minute',t)-interval '2 hours';
 INSERT INTO public.phase393a_g38_campaigns VALUES(c,t,t+interval '1 hour',clock_timestamp());
 s.id:=gen_random_uuid();s.campaign_id:=c;s.sequence:=1;s.from_utc:=t;s.until_utc:=t+interval '1 hour';s.previous_sha256:=repeat('0',64);
 s.snapshot:='{"archives":1,"events":0,"jobs":0,"errors":0}'::jsonb;s.created_at:=clock_timestamp();
 s.body_text:=jsonb_build_object('schema','tkd365.g38.segment.v1','id',s.id,'campaign_id',c,'sequence',1,
 'from',to_char(s.from_utc AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'until',to_char(s.until_utc AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'previous_sha256',s.previous_sha256,'snapshot',s.snapshot,'captured_at',to_char(s.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text;
 s.body_sha256:=public.phase393a_g33_mdigest(s.body_text);
 INSERT INTO public.phase393a_g38_segments SELECT(s).*;
 b:='{"segment_count":1}';INSERT INTO public.phase393a_g38_campaign_seals VALUES(c,b,public.phase393a_g33_mdigest(b),clock_timestamp());
 IF NOT public.phase393a_g39_segment_valid(s) OR public.phase393a_g39_campaign_valid(c) THEN RAISE EXCEPTION 'Missing recheck accepted';END IF;
 r.id:=gen_random_uuid();r.segment_id:=s.id;r.snapshot:=s.snapshot;r.matches:=true;r.checked_at:=clock_timestamp();
 r.body_text:=jsonb_build_object('schema','tkd365.g38.recheck.v1','id',r.id,'segment_id',s.id,'segment_sha256',s.body_sha256,
 'snapshot',r.snapshot,'matches',true,'checked_at',to_char(r.checked_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text;
 r.body_sha256:=public.phase393a_g33_mdigest(r.body_text);
 INSERT INTO public.phase393a_g38_rechecks SELECT(r).*;
 IF NOT public.phase393a_g39_campaign_valid(c) THEN RAISE EXCEPTION 'Matching recheck refused';END IF;
 r.id:=gen_random_uuid();r.checked_at:=r.checked_at+interval '1 second';
 INSERT INTO public.phase393a_g38_rechecks SELECT(r).*;
 IF public.phase393a_g39_campaign_valid(c) THEN RAISE EXCEPTION 'Mismatched recheck body accepted';END IF;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G39_PROBES_PASSED';
