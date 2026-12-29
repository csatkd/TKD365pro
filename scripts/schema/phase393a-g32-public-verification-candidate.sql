-- G32 candidate, for disposable rehearsal only. Never apply automatically to production.
BEGIN;
CREATE TABLE public.phase393a_public_verification_quota (
 bucket timestamptz PRIMARY KEY,
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 120)
);
CREATE TABLE public.phase393a_public_verification_receipts (
 id uuid PRIMARY KEY,
 checked_at timestamptz NOT NULL,
 kind text NOT NULL CHECK(kind IN ('license','diplome_grade','diplome_medaille','attestation_participation','pv_resultats')),
 document_state text NOT NULL CHECK(document_state IN ('issued','current','superseded','revoked')),
 period text CHECK(period IN ('not_started','within_dates','elapsed')),
 version integer CHECK(version>0),
 proof_commitment text NOT NULL CHECK(proof_commitment ~ '^[0-9a-f]{64}$'),
 seal_sha256 text NOT NULL CHECK(seal_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK((kind='license' AND document_state='issued' AND period IS NOT NULL AND version IS NULL)
   OR (kind<>'license' AND document_state IN ('current','superseded','revoked') AND period IS NULL AND version IS NOT NULL))
);
ALTER TABLE public.phase393a_public_verification_quota ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_public_verification_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_public_verification_quota,public.phase393a_public_verification_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_g32_receipt_immutable BEFORE UPDATE OR DELETE ON public.phase393a_public_verification_receipts
 FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();

-- No raw input proof, user ID, IP, document ID, name or license number is retained.
-- An event-specific commitment binds the receipt to the exact proof without storing it.
-- It is pseudonymous (a holder of the exact proof can recompute it), not anonymization.
CREATE FUNCTION public.phase393a_g32_proof_commitment(p_receipt uuid,p_category text,p_reference uuid,p_fingerprint text,p_number text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
 'public_document_proof_v1',p_receipt,p_category,p_reference,p_fingerprint,p_number)::text,'UTF8')),'hex')
$$;
-- Hash is an integrity seal, not a trusted electronic signature or a proof of the person's identity.
CREATE FUNCTION public.phase393a_g32_receipt_digest(r public.phase393a_public_verification_receipts) RETURNS text
 LANGUAGE sql IMMUTABLE SET search_path='' SET TimeZone='UTC' AS $$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
 'public_document_check_v1',r.id,r.checked_at,r.kind,r.document_state,r.period,r.version,r.proof_commitment,false)::text,'UTF8')),'hex')
$$;
CREATE FUNCTION public.phase393a_g32_receipt_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.seal_sha256 IS DISTINCT FROM public.phase393a_g32_receipt_digest(NEW) THEN
  RAISE EXCEPTION 'Public receipt seal mismatch' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase393a_g32_receipt_integrity BEFORE INSERT ON public.phase393a_public_verification_receipts
 FOR EACH ROW EXECUTE FUNCTION public.phase393a_g32_receipt_guard();

-- Single anonymous/authenticated RPC. All matched documents come from the already
-- authorized, sealed G31 / Phase39 / Phase391 source registers; no publication by the visitor.
CREATE FUNCTION public.phase393a_g32_verify_document(p_category text,p_reference uuid,p_fingerprint text,p_number text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' SET TimeZone='UTC' AS $$
DECLARE q integer; a jsonb; b jsonb; r public.phase393a_public_verification_receipts;
 unavailable CONSTANT jsonb:=jsonb_build_object('status','unavailable');
BEGIN
 IF p_category IS NULL OR p_category NOT IN ('license','document') OR p_reference IS NULL
  OR p_fingerprint IS NULL OR octet_length(p_fingerprint)<>64 OR p_fingerprint !~ '^[0-9a-f]{64}$'
  OR (p_category='license' AND (p_number IS NULL OR length(p_number) NOT BETWEEN 1 AND 120 OR octet_length(p_number)>480))
  OR (p_category='document' AND p_number IS NOT NULL) THEN RETURN unavailable; END IF;

 -- Atomic shared ceiling across roles and across categories. This deliberately does
 -- not trust client-supplied IPs/headers. Per-source edge throttling remains required.
 INSERT INTO public.phase393a_public_verification_quota AS quota(bucket,attempts)
 VALUES(date_trunc('minute',clock_timestamp()),1)
 ON CONFLICT(bucket) DO UPDATE SET attempts=quota.attempts+1
 WHERE quota.attempts<120
 RETURNING attempts INTO q;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','busy'); END IF;

 IF p_category='license' THEN
  a:=public.phase393a_public_license_check(p_reference,p_number,p_fingerprint);
  IF a->>'status' IS DISTINCT FROM 'verified' OR NOT coalesce(a->>'period' IN ('not_started','within_dates','elapsed'),false)
   OR a->'current_entitlement_verified' IS DISTINCT FROM 'false'::jsonb THEN RETURN unavailable; END IF;
  r.kind:='license';r.document_state:='issued';r.period:=a->>'period';
 ELSE
  -- Detect even an unpublished token collision before consulting the status functions.
  IF EXISTS(SELECT 1 FROM public.phase39_records d WHERE d.token=p_reference)
   AND EXISTS(SELECT 1 FROM public.phase391_grades g WHERE g.token=p_reference) THEN RETURN unavailable; END IF;
  a:=public.phase39_check(p_reference);b:=public.phase391_check(p_reference);
  IF a->>'status'='not_found' THEN a:=b;
  ELSIF b->>'status' IS DISTINCT FROM 'not_found' THEN RETURN unavailable; END IF;
  IF NOT coalesce(a->>'status' IN ('current','superseded','revoked'),false)
   OR NOT coalesce(a->>'kind' IN ('diplome_grade','diplome_medaille','attestation_participation','pv_resultats'),false)
   OR a->>'fingerprint' IS DISTINCT FROM p_fingerprint
   OR NOT coalesce(a->>'version' ~ '^[1-9][0-9]{0,8}$',false) THEN RETURN unavailable; END IF;
  r.kind:=a->>'kind';r.document_state:=a->>'status';r.version:=(a->>'version')::integer;
 END IF;
 r.id:=gen_random_uuid();r.checked_at:=date_trunc('second',clock_timestamp());
 r.proof_commitment:=public.phase393a_g32_proof_commitment(r.id,p_category,p_reference,p_fingerprint,p_number);
 r.seal_sha256:=public.phase393a_g32_receipt_digest(r);
 INSERT INTO public.phase393a_public_verification_receipts SELECT (r).*;
 RETURN jsonb_build_object('status','verified','kind',r.kind,'document_state',r.document_state,
  'period',r.period,'version',r.version,'checked_at',to_char(r.checked_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'receipt_id',r.id,'seal',r.seal_sha256,'current_entitlement_verified',false);
END $$;
REVOKE ALL ON FUNCTION public.phase393a_g32_proof_commitment(uuid,text,uuid,text,text),public.phase393a_g32_receipt_digest(public.phase393a_public_verification_receipts),public.phase393a_g32_receipt_guard(),
 public.phase393a_g32_verify_document(text,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase393a_g32_verify_document(text,uuid,text,text) TO anon,authenticated;

-- Old links remain accessible in the SPA; only this unified, bounded RPC is public.
-- Old source checks are internal now; they cannot bypass the shared quota or return a fingerprint.
REVOKE ALL ON FUNCTION public.phase39_check(uuid),public.phase391_check(uuid),public.phase393a_public_license_check(uuid,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
