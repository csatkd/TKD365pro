-- Phase 26: hierarchical tenant isolation. Synthetic identities and rows only.
-- Executed only after the disposable PostgreSQL cluster is created by run-rls-fixture.mjs.
CREATE SCHEMA phase26;
REVOKE ALL ON SCHEMA phase26 FROM PUBLIC;
GRANT USAGE ON SCHEMA phase26 TO authenticated;

CREATE TABLE phase26.organisations (
  id text PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('federation','league','club')),
  parent_id text REFERENCES phase26.organisations(id)
);
INSERT INTO phase26.organisations VALUES
 ('fed-a','federation',NULL),('fed-b','federation',NULL),
 ('league-a1','league','fed-a'),('league-a2','league','fed-a'),('league-b1','league','fed-b'),
 ('club-a1','club','league-a1'),('club-a2','club','league-a2'),('club-b1','club','league-b1');

CREATE TABLE phase26.memberships (
  actor text NOT NULL, org_id text NOT NULL REFERENCES phase26.organisations(id),
  role text NOT NULL, active boolean NOT NULL DEFAULT true,
  PRIMARY KEY(actor,org_id)
);
INSERT INTO phase26.memberships VALUES
 ('federal-a','fed-a','federation_admin',true),
 ('federal-b','fed-b','federation_admin',true),
 ('league-a1-user','league-a1','league_admin',true),
 ('league-a2-user','league-a2','league_admin',true),
 ('club-a1-admin','club-a1','club_admin',true),
 ('club-a1-finance','club-a1','club_finance',true),
 ('club-a2-admin','club-a2','club_admin',true),
 ('club-b1-admin','club-b1','club_admin',true),
 ('suspended-a1','club-a1','club_admin',false);

CREATE FUNCTION phase26.is_within(p_target text, p_root text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH RECURSIVE descendants(id) AS (
    SELECT o.id FROM phase26.organisations o WHERE o.id = p_root
    UNION ALL
    SELECT child.id FROM phase26.organisations child JOIN descendants parent ON child.parent_id = parent.id
  )
  SELECT EXISTS (SELECT 1 FROM descendants WHERE id = p_target);
$$;

CREATE FUNCTION phase26.can_read_org(p_target text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM phase26.memberships m
    WHERE m.actor = nullif(current_setting('phase26.actor',true),'')
      AND m.active IS TRUE
      AND (
        (m.role IN ('federation_admin','league_admin') AND phase26.is_within(p_target,m.org_id))
        OR (m.role IN ('club_admin','club_finance') AND p_target = m.org_id)
      )
  );
$$;

CREATE FUNCTION phase26.can_read_finance_org(p_target text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $phase26$
  SELECT EXISTS (
    SELECT 1 FROM phase26.memberships m
    WHERE m.actor = nullif(current_setting('phase26.actor',true),'')
      AND m.active IS TRUE
      AND (
        (m.role = 'federation_admin' AND phase26.is_within(p_target,m.org_id))
        OR (m.role IN ('club_admin','club_finance') AND p_target = m.org_id)
      )
  );
$phase26$;

CREATE FUNCTION phase26.can_manage_org(p_target text, p_area text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM phase26.memberships m
    WHERE m.actor = nullif(current_setting('phase26.actor',true),'')
      AND m.active IS TRUE
      AND (
        (m.role = 'federation_admin' AND p_area = 'records' AND phase26.is_within(p_target,m.org_id))
        OR (m.role = 'league_admin' AND p_area = 'records' AND phase26.is_within(p_target,m.org_id))
        OR (m.role = 'club_admin' AND p_area IN ('records','finance') AND p_target = m.org_id)
        OR (m.role = 'club_finance' AND p_area = 'finance' AND p_target = m.org_id)
      )
  );
$$;
REVOKE ALL ON FUNCTION phase26.is_within(text,text), phase26.can_read_org(text), phase26.can_read_finance_org(text), phase26.can_manage_org(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION phase26.can_read_org(text), phase26.can_read_finance_org(text), phase26.can_manage_org(text,text) TO authenticated;

CREATE TABLE phase26.club_records (
  id integer PRIMARY KEY, org_id text NOT NULL REFERENCES phase26.organisations(id), payload text NOT NULL
);
INSERT INTO phase26.club_records VALUES
 (1,'club-a1','A1 record'),(2,'club-a2','A2 record'),(3,'club-b1','B1 record');
ALTER TABLE phase26.club_records ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON phase26.club_records TO authenticated;
-- Simulate a legacy permissive rule: the restrictive tenant fence must still win.
CREATE POLICY legacy_records_read ON phase26.club_records FOR SELECT TO authenticated USING (true);
CREATE POLICY tenant_records_read ON phase26.club_records AS RESTRICTIVE FOR SELECT TO authenticated
  USING (phase26.can_read_org(org_id));
CREATE POLICY tenant_records_insert ON phase26.club_records FOR INSERT TO authenticated
  WITH CHECK (phase26.can_manage_org(org_id,'records'));
CREATE POLICY tenant_records_update ON phase26.club_records FOR UPDATE TO authenticated
  USING (phase26.can_manage_org(org_id,'records'))
  WITH CHECK (phase26.can_manage_org(org_id,'records'));
CREATE POLICY tenant_records_delete ON phase26.club_records FOR DELETE TO authenticated
  USING (phase26.can_manage_org(org_id,'records'));

CREATE TABLE phase26.finance_records (
  id integer PRIMARY KEY, org_id text NOT NULL REFERENCES phase26.organisations(id), amount integer NOT NULL
);
INSERT INTO phase26.finance_records VALUES
 (1,'club-a1',100),(2,'club-a2',200),(3,'club-b1',300);
ALTER TABLE phase26.finance_records ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON phase26.finance_records TO authenticated;
CREATE POLICY legacy_finance_read ON phase26.finance_records FOR SELECT TO authenticated USING (true);
CREATE POLICY tenant_finance_read ON phase26.finance_records AS RESTRICTIVE FOR SELECT TO authenticated
  USING (phase26.can_read_finance_org(org_id));
CREATE POLICY tenant_finance_insert ON phase26.finance_records FOR INSERT TO authenticated
  WITH CHECK (phase26.can_manage_org(org_id,'finance'));
CREATE POLICY tenant_finance_update ON phase26.finance_records FOR UPDATE TO authenticated
  USING (phase26.can_manage_org(org_id,'finance'))
  WITH CHECK (phase26.can_manage_org(org_id,'finance'));
CREATE POLICY tenant_finance_delete ON phase26.finance_records FOR DELETE TO authenticated
  USING (phase26.can_manage_org(org_id,'finance'));

-- Seed one disposable DELETE target per identity. The owner inserts these before
-- SET ROLE; each authenticated actor can delete only when its RLS policy allows it.
INSERT INTO phase26.club_records
SELECT 300+v.n,'club-a1','delete-test-'||v.actor
FROM (VALUES
 (1,'federal-a'),(2,'federal-b'),(3,'league-a1-user'),(4,'league-a2-user'),
 (5,'club-a1-admin'),(6,'club-a1-finance'),(7,'club-a2-admin'),
 (8,'club-b1-admin'),(9,'suspended-a1'),(10,'unknown-actor')
) AS v(n,actor);
INSERT INTO phase26.finance_records
SELECT 400+v.n,'club-a1',1000+v.n
FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10)) AS v(n);

SET ROLE authenticated;
DO $$
DECLARE
  actor text;
  expected_records integer;
  expected_finance integer;
  expected_record_write boolean;
  expected_finance_write boolean;
  expected_record_delete boolean;
  expected_finance_delete boolean;
  expected_record_target_visible boolean;
  expected_finance_target_visible boolean;
  seen integer;
  changed integer;
  rejected boolean;
  actor_index integer := 0;
BEGIN
  FOR actor,expected_records,expected_finance,expected_record_write,expected_finance_write,
      expected_record_delete,expected_finance_delete,expected_record_target_visible,expected_finance_target_visible IN
    SELECT * FROM (VALUES
      ('federal-a',2,2,true,false,true,false,true,true),
      ('federal-b',1,1,false,false,false,false,false,false),
      ('league-a1-user',1,0,true,false,true,false,true,false),
      ('league-a2-user',1,0,false,false,false,false,false,false),
      ('club-a1-admin',1,1,true,true,true,true,true,true),
      ('club-a1-finance',1,1,false,true,false,true,true,true),
      ('club-a2-admin',1,1,false,false,false,false,false,false),
      ('club-b1-admin',1,1,false,false,false,false,false,false),
      ('suspended-a1',0,0,false,false,false,false,false,false),
      ('unknown-actor',0,0,false,false,false,false,false,false)
    ) AS matrix(actor,records,finance,record_write,finance_write,record_delete,finance_delete,record_target_visible,finance_target_visible)
  LOOP
    actor_index := actor_index + 1;
    PERFORM set_config('phase26.actor',actor,true);
    -- Count only the three baseline rows; DELETE fixtures are checked separately.
    SELECT count(*) INTO seen FROM phase26.club_records WHERE id BETWEEN 1 AND 3;
    IF seen <> expected_records THEN RAISE EXCEPTION 'Record tenant read leak for %: %',actor,seen; END IF;
    SELECT count(*) INTO seen FROM phase26.finance_records WHERE id BETWEEN 1 AND 3;
    IF seen <> expected_finance THEN RAISE EXCEPTION 'Finance tenant read leak for %: %',actor,seen; END IF;
    SELECT count(*) INTO seen FROM phase26.club_records WHERE id=300+actor_index;
    IF (seen=1) <> expected_record_target_visible THEN RAISE EXCEPTION 'Record DELETE fixture visibility leak for %',actor; END IF;
    SELECT count(*) INTO seen FROM phase26.finance_records WHERE id=400+actor_index;
    IF (seen=1) <> expected_finance_target_visible THEN RAISE EXCEPTION 'Finance DELETE fixture visibility leak for %',actor; END IF;

    UPDATE phase26.club_records SET payload='changed-by-'||actor WHERE id=1;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed <> (CASE WHEN expected_record_write THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Record cross-tenant update for %',actor; END IF;

    -- A permitted update must not be able to move a row into another tenant.
    rejected := false;
    BEGIN
      UPDATE phase26.club_records SET org_id='club-b1' WHERE id=1;
    EXCEPTION WHEN insufficient_privilege THEN rejected := true;
    END;
    IF rejected <> expected_record_write
      THEN RAISE EXCEPTION 'Record tenant reassignment guard mismatch for %',actor; END IF;

    UPDATE phase26.finance_records SET amount=amount+1 WHERE id=1;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed <> (CASE WHEN expected_finance_write THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Finance cross-tenant update for %',actor; END IF;

    -- Finance writers are likewise blocked from moving a record across clubs.
    rejected := false;
    BEGIN
      UPDATE phase26.finance_records SET org_id='club-b1' WHERE id=1;
    EXCEPTION WHEN insufficient_privilege THEN rejected := true;
    END;
    IF rejected <> expected_finance_write
      THEN RAISE EXCEPTION 'Finance tenant reassignment guard mismatch for %',actor; END IF;

    rejected := false;
    BEGIN
      INSERT INTO phase26.club_records VALUES (100+length(actor),'club-b1','forbidden');
    EXCEPTION WHEN insufficient_privilege THEN rejected := true;
    END;
    IF rejected <> (actor NOT IN ('federal-b','club-b1-admin')) THEN
      RAISE EXCEPTION 'Record cross-tenant insert expectation failed for %',actor;
    END IF;
    -- Each identity is an independent test case; do not leak successful
    -- fixture writes into the next identity's visibility assertions.
    DELETE FROM phase26.club_records WHERE id=100+length(actor);

    rejected := false;
    BEGIN
      INSERT INTO phase26.finance_records VALUES (200+length(actor),'club-b1',999);
    EXCEPTION WHEN insufficient_privilege THEN rejected := true;
    END;
    IF rejected <> (actor <> 'club-b1-admin') THEN
      RAISE EXCEPTION 'Finance cross-tenant insert expectation failed for %',actor;
    END IF;
    DELETE FROM phase26.finance_records WHERE id=200+length(actor);

    DELETE FROM phase26.club_records WHERE id=300+actor_index;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed <> (CASE WHEN expected_record_delete THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Record DELETE permission mismatch for %: %',actor,changed; END IF;

    DELETE FROM phase26.finance_records WHERE id=400+actor_index;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed <> (CASE WHEN expected_finance_delete THEN 1 ELSE 0 END)
      THEN RAISE EXCEPTION 'Finance DELETE permission mismatch for %: %',actor,changed; END IF;

  END LOOP;
END $$;
RESET ROLE;

-- Remove only the disposable DELETE fixtures left by actors without permission.
DELETE FROM phase26.club_records WHERE id BETWEEN 301 AND 310;
DELETE FROM phase26.finance_records WHERE id BETWEEN 401 AND 410;

DO $$
BEGIN
  IF (SELECT count(*) FROM phase26.club_records) <> 3
    OR (SELECT count(*) FROM phase26.finance_records) <> 3
    THEN RAISE EXCEPTION 'Fixture unexpectedly changed tenant row inventory'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='phase26'
    AND tablename='club_records' AND policyname='tenant_records_read' AND permissive='RESTRICTIVE')
    OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='phase26'
    AND tablename='finance_records' AND policyname='tenant_finance_read' AND permissive='RESTRICTIVE')
    THEN RAISE EXCEPTION 'Restrictive tenant fences missing'; END IF;
END $$;
SELECT 'PHASE26_TENANT_ISOLATION_PASSED: 10 identities; SELECT, INSERT, UPDATE and DELETE on records and finance; federation, league, club, suspended and unknown; restrictive legacy-policy fence' AS verdict;
