-- Phase 27: synthetic financial integrity / segregation-of-duties fixture.
-- Run only inside run-rls-fixture.mjs's disposable PostgreSQL cluster.
CREATE SCHEMA phase27;
REVOKE ALL ON SCHEMA phase27 FROM PUBLIC;
GRANT USAGE ON SCHEMA phase27 TO fixture_authenticated;

CREATE TABLE phase27.memberships (
  actor text NOT NULL,
  org_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('finance_clerk','finance_approver')),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY(actor,org_id,role)
);
INSERT INTO phase27.memberships VALUES
 ('clerk-a','club-a','finance_clerk',true),
 ('clerk-b','club-b','finance_clerk',true),
 ('approver-a','club-a','finance_approver',true),
 ('dual-a','club-a','finance_clerk',true),
 ('dual-a','club-a','finance_approver',true),
 ('suspended-a','club-a','finance_clerk',false);

CREATE FUNCTION phase27.has_role(p_org text,p_role text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM phase27.memberships m
   WHERE m.actor=nullif(current_setting('phase27.actor',true),'')
     AND m.org_id=p_org AND m.role=p_role AND m.active IS TRUE
 );
$$;
REVOKE ALL ON FUNCTION phase27.has_role(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION phase27.has_role(text,text) TO fixture_authenticated;

CREATE TABLE phase27.payments (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 org_id text NOT NULL,
 amount bigint NOT NULL CHECK(amount>0),
 idempotency_key text NOT NULL UNIQUE,
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE phase27.refund_requests (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 payment_id bigint NOT NULL UNIQUE REFERENCES phase27.payments(id),
 org_id text NOT NULL,
 amount bigint NOT NULL CHECK(amount>0),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 5 AND 500),
 requested_by text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved')),
 approved_by text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE phase27.ledger (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 org_id text NOT NULL,
 payment_id bigint NOT NULL REFERENCES phase27.payments(id),
 refund_id bigint UNIQUE REFERENCES phase27.refund_requests(id),
 entry_type text NOT NULL CHECK(entry_type IN ('payment','refund')),
 amount bigint NOT NULL CHECK(amount>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION phase27.reject_ledger_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$ BEGIN RAISE EXCEPTION 'FINANCIAL_LEDGER_IMMUTABLE' USING ERRCODE='42501'; END $$;
CREATE TRIGGER ledger_no_update BEFORE UPDATE OR DELETE ON phase27.ledger
FOR EACH ROW EXECUTE FUNCTION phase27.reject_ledger_mutation();

ALTER TABLE phase27.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase27.refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase27.ledger ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON phase27.payments,phase27.refund_requests,phase27.ledger TO fixture_authenticated;
CREATE POLICY payment_org_read ON phase27.payments FOR SELECT TO fixture_authenticated
 USING (phase27.has_role(org_id,'finance_clerk') OR phase27.has_role(org_id,'finance_approver'));
CREATE POLICY refund_org_read ON phase27.refund_requests FOR SELECT TO fixture_authenticated
 USING (phase27.has_role(org_id,'finance_clerk') OR phase27.has_role(org_id,'finance_approver'));
CREATE POLICY ledger_org_read ON phase27.ledger FOR SELECT TO fixture_authenticated
 USING (phase27.has_role(org_id,'finance_clerk') OR phase27.has_role(org_id,'finance_approver'));

CREATE FUNCTION phase27.post_payment(p_org text,p_amount bigint,p_key text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor text:=nullif(current_setting('phase27.actor',true),''); v_existing phase27.payments%ROWTYPE; v_id bigint;
BEGIN
 IF p_amount IS NULL OR p_amount<=0 OR p_key IS NULL OR length(trim(p_key)) NOT BETWEEN 8 AND 120 THEN RETURN 'invalid'; END IF;
 IF NOT phase27.has_role(p_org,'finance_clerk') THEN RETURN 'denied'; END IF;
 SELECT * INTO v_existing FROM phase27.payments WHERE idempotency_key=p_key;
 IF FOUND THEN
   IF v_existing.org_id=p_org AND v_existing.amount=p_amount AND v_existing.created_by=v_actor THEN RETURN 'replayed'; END IF;
   RETURN 'conflict';
 END IF;
 INSERT INTO phase27.payments(org_id,amount,idempotency_key,created_by)
 VALUES(p_org,p_amount,p_key,v_actor) RETURNING id INTO v_id;
 INSERT INTO phase27.ledger(org_id,payment_id,entry_type,amount) VALUES(p_org,v_id,'payment',p_amount);
 RETURN 'applied';
END $$;

CREATE FUNCTION phase27.request_refund(p_payment bigint,p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_payment phase27.payments%ROWTYPE; v_actor text:=nullif(current_setting('phase27.actor',true),'');
BEGIN
 SELECT * INTO v_payment FROM phase27.payments WHERE id=p_payment;
 IF NOT FOUND THEN RETURN 'not_found'; END IF;
 IF NOT phase27.has_role(v_payment.org_id,'finance_clerk') THEN RETURN 'denied'; END IF;
 IF p_reason IS NULL OR length(trim(p_reason)) NOT BETWEEN 5 AND 500 THEN RETURN 'invalid'; END IF;
 INSERT INTO phase27.refund_requests(payment_id,org_id,amount,reason,requested_by)
 VALUES(v_payment.id,v_payment.org_id,v_payment.amount,trim(p_reason),v_actor)
 ON CONFLICT(payment_id) DO NOTHING;
 IF NOT FOUND THEN RETURN 'conflict'; END IF;
 RETURN 'pending';
END $$;

CREATE FUNCTION phase27.approve_refund(p_refund bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_refund phase27.refund_requests%ROWTYPE; v_actor text:=nullif(current_setting('phase27.actor',true),'');
BEGIN
 SELECT * INTO v_refund FROM phase27.refund_requests WHERE id=p_refund FOR UPDATE;
 IF NOT FOUND THEN RETURN 'not_found'; END IF;
 IF NOT phase27.has_role(v_refund.org_id,'finance_approver') THEN RETURN 'denied'; END IF;
 IF v_refund.requested_by=v_actor THEN RETURN 'segregation_violation'; END IF;
 IF v_refund.status='approved' THEN RETURN 'replayed'; END IF;
 UPDATE phase27.refund_requests SET status='approved',approved_by=v_actor WHERE id=p_refund;
 INSERT INTO phase27.ledger(org_id,payment_id,refund_id,entry_type,amount)
 VALUES(v_refund.org_id,v_refund.payment_id,v_refund.id,'refund',v_refund.amount);
 RETURN 'approved';
END $$;

REVOKE ALL ON FUNCTION phase27.post_payment(text,bigint,text),phase27.request_refund(bigint,text),phase27.approve_refund(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION phase27.post_payment(text,bigint,text),phase27.request_refund(bigint,text),phase27.approve_refund(bigint) TO fixture_authenticated;

SET ROLE fixture_authenticated;
DO $$
DECLARE v_payment bigint; v_refund bigint; v_count integer;
BEGIN
 PERFORM set_config('phase27.actor','clerk-a',true);
 IF phase27.post_payment('club-a',5000,'phase27-payment-0001')<>'applied' THEN RAISE EXCEPTION 'First payment not applied'; END IF;
 IF phase27.post_payment('club-a',5000,'phase27-payment-0001')<>'replayed' THEN RAISE EXCEPTION 'Idempotent replay failed'; END IF;
 IF phase27.post_payment('club-a',6000,'phase27-payment-0001')<>'conflict' THEN RAISE EXCEPTION 'Changed idempotency payload accepted'; END IF;
 IF phase27.post_payment('club-a',0,'phase27-payment-0002')<>'invalid' THEN RAISE EXCEPTION 'Invalid amount accepted'; END IF;
 SELECT id INTO v_payment FROM phase27.payments WHERE idempotency_key='phase27-payment-0001';
 PERFORM set_config('phase27.actor','dual-a',true);
 IF phase27.request_refund(v_payment,'Duplicate payment refund')<>'pending' THEN RAISE EXCEPTION 'Refund request not created'; END IF;
 SELECT id INTO v_refund FROM phase27.refund_requests WHERE payment_id=v_payment;
 IF phase27.request_refund(v_payment,'Duplicate refund attempt')<>'conflict' THEN RAISE EXCEPTION 'Duplicate refund request accepted'; END IF;
 PERFORM set_config('phase27.actor','dual-a',true);
 IF phase27.approve_refund(v_refund)<>'segregation_violation' THEN RAISE EXCEPTION 'Self-approval accepted'; END IF;
 PERFORM set_config('phase27.actor','approver-a',true);
 IF phase27.approve_refund(v_refund)<>'approved' THEN RAISE EXCEPTION 'Independent approval failed'; END IF;
 IF phase27.approve_refund(v_refund)<>'replayed' THEN RAISE EXCEPTION 'Duplicate approval not idempotent'; END IF;
 SELECT count(*) INTO v_count FROM phase27.ledger WHERE payment_id=v_payment;
 IF v_count<>2 THEN RAISE EXCEPTION 'Payment/refund ledger entries inconsistent'; END IF;
 BEGIN
   UPDATE phase27.ledger SET amount=1 WHERE payment_id=v_payment;
   RAISE EXCEPTION 'Ledger mutation unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN
   IF SQLERRM<>'FINANCIAL_LEDGER_IMMUTABLE' THEN RAISE; END IF;
 END;
END $;
RESET ROLE;

DO $
BEGIN
 BEGIN
   UPDATE phase27.ledger SET amount=1 WHERE payment_id=1;
   RAISE EXCEPTION 'Ledger mutation unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN
   IF SQLERRM<>'FINANCIAL_LEDGER_IMMUTABLE' THEN RAISE; END IF;
 END;
END $;

DO $
BEGIN
 IF (SELECT count(*) FROM phase27.payments)<>1 OR
    (SELECT count(*) FROM phase27.refund_requests WHERE status='approved')<>1 OR
    (SELECT count(*) FROM phase27.ledger)<>2 THEN
   RAISE EXCEPTION 'Financial invariants failed after fixture execution';
 END IF;
END $$;
SET ROLE fixture_authenticated;
DO $$
BEGIN
 PERFORM set_config('phase27.actor','clerk-b',true);
 IF (SELECT count(*) FROM phase27.payments)<>0 OR (SELECT count(*) FROM phase27.ledger)<>0 THEN
   RAISE EXCEPTION 'Cross-club financial read leak';
 END IF;
 IF phase27.post_payment('club-a',7000,'phase27-cross-club-001')<>'denied' THEN
   RAISE EXCEPTION 'Cross-club payment write allowed';
 END IF;
 PERFORM set_config('phase27.actor','suspended-a',true);
 IF phase27.post_payment('club-a',7000,'phase27-suspended-001')<>'denied' THEN
   RAISE EXCEPTION 'Suspended finance user accepted';
 END IF;
 PERFORM set_config('phase27.actor','approver-a',true);
 IF phase27.post_payment('club-a',7000,'phase27-approver-001')<>'denied' THEN
   RAISE EXCEPTION 'Approver may not create payments';
 END IF;
END $$;
RESET ROLE;
SELECT 'PHASE27_FINANCIAL_INTEGRITY_PASSED: idempotency, duplicate refund, independent approval, immutable ledger and cross-club isolation' AS verdict;  SELECT count(*) INTO v_count FROM phase27.ledger WHERE payment_id=v_payment;
  IF v_count<>2 THEN RAISE EXCEPTION 'Payment/refund ledger entries inconsistent'; END IF;
END $$;
RESET ROLE;

DO $$
BEGIN
 IF (SELECT count(*) FROM phase27.payments)<>1 OR
    (SELECT count(*) FROM phase27.refund_requests WHERE status='approved')<>1 OR
    (SELECT count(*) FROM phase27.ledger)<>2 THEN
   RAISE EXCEPTION 'Financial invariants failed after fixture execution';
 END IF;
END $$;
SET ROLE fixture_authenticated;
DO $$
BEGIN
 PERFORM set_config('phase27.actor','clerk-b',true);
 IF (SELECT count(*) FROM phase27.payments)<>0 OR (SELECT count(*) FROM phase27.ledger)<>0 THEN
   RAISE EXCEPTION 'Cross-club financial read leak';
 END IF;
 IF phase27.post_payment('club-a',7000,'phase27-cross-club-001')<>'denied' THEN
   RAISE EXCEPTION 'Cross-club payment write allowed';
 END IF;
 PERFORM set_config('phase27.actor','suspended-a',true);
 IF phase27.post_payment('club-a',7000,'phase27-suspended-001')<>'denied' THEN
   RAISE EXCEPTION 'Suspended finance user accepted';
 END IF;
 PERFORM set_config('phase27.actor','approver-a',true);
 IF phase27.post_payment('club-a',7000,'phase27-approver-001')<>'denied' THEN
   RAISE EXCEPTION 'Approver may not create payments';
 END IF;
END $$;
RESET ROLE;
SELECT 'PHASE27_FINANCIAL_INTEGRITY_PASSED: idempotency, duplicate refund, independent approval, immutable ledger and cross-club isolation' AS verdict;
