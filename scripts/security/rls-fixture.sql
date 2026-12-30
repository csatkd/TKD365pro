-- Synthetic names and data only. Run exclusively in the runner-created cluster.
CREATE ROLE fixture_anon NOLOGIN;
CREATE ROLE fixture_authenticated NOLOGIN;
CREATE SCHEMA fixture;
REVOKE ALL ON SCHEMA fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA fixture TO fixture_anon, fixture_authenticated;
CREATE TABLE fixture.profiles (
  id text PRIMARY KEY, role text NOT NULL, is_active boolean, is_super_admin boolean,
  is_independent_organizer boolean
);
INSERT INTO fixture.profiles VALUES
 ('referee','arbitre',true,false,false), ('super','athlete',true,true,false),
 ('federation','federation',true,false,false), ('league','ligue',true,false,false),
 ('coach','coach',true,false,false), ('athlete','athlete',true,false,false),
 ('admin','athlete',true,false,false), ('suspended','arbitre',false,false,false),
 ('pending','arbitre',null,false,false), ('independent','arbitre',true,false,true),
 ('independent-super','athlete',true,true,true);
CREATE FUNCTION fixture.can_score() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM fixture.profiles p
    WHERE p.id = nullif(current_setting('fixture.identity',true),'')
      AND p.is_active IS TRUE
      AND (p.is_super_admin IS TRUE OR
           (p.role = 'arbitre' AND p.is_independent_organizer IS NOT TRUE))
  );
$$;
REVOKE ALL ON FUNCTION fixture.can_score() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fixture.can_score() TO fixture_anon, fixture_authenticated;

CREATE TABLE fixture.scores (id integer PRIMARY KEY, value integer NOT NULL);
INSERT INTO fixture.scores VALUES (1,4),(2,7);
ALTER TABLE fixture.scores ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON fixture.scores TO fixture_authenticated;
GRANT SELECT ON fixture.scores TO fixture_anon;
CREATE POLICY read_scores ON fixture.scores FOR SELECT TO PUBLIC USING (true);
-- Model of an existing permissive write rule. The restrictive rules must
-- constrain it, not broaden grants/permissions or rewrite existing scores.
CREATE POLICY old_write ON fixture.scores FOR ALL TO fixture_authenticated USING (true) WITH CHECK (true);
CREATE POLICY bounded_insert ON fixture.scores AS RESTRICTIVE FOR INSERT TO PUBLIC
  WITH CHECK ((select fixture.can_score()));
CREATE POLICY bounded_update ON fixture.scores AS RESTRICTIVE FOR UPDATE TO PUBLIC
  USING ((select fixture.can_score())) WITH CHECK ((select fixture.can_score()));
CREATE POLICY preserve_journal ON fixture.scores AS RESTRICTIVE FOR DELETE TO PUBLIC USING (false);
CREATE TABLE fixture.planning (id integer PRIMARY KEY, label text);
INSERT INTO fixture.planning VALUES (1,'planned');
ALTER TABLE fixture.planning ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON fixture.planning TO fixture_authenticated;
CREATE POLICY plan_read ON fixture.planning FOR SELECT TO fixture_authenticated USING (true);
CREATE POLICY schedule_update ON fixture.planning FOR UPDATE TO fixture_authenticated
  USING (current_setting('fixture.identity',true) IN ('federation','league'))
  WITH CHECK (current_setting('fixture.identity',true) IN ('federation','league'));
CREATE TABLE fixture.private_records (owner_name text, value integer);
INSERT INTO fixture.private_records VALUES ('referee',1),('super',2);
ALTER TABLE fixture.private_records ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON fixture.private_records TO fixture_anon,fixture_authenticated;
CREATE POLICY own_rows ON fixture.private_records FOR SELECT TO fixture_authenticated
  USING (owner_name = current_setting('fixture.identity',true));
CREATE VIEW fixture.safe_view WITH(security_invoker=true) AS SELECT * FROM fixture.private_records;
GRANT SELECT ON fixture.safe_view TO fixture_anon,fixture_authenticated;

SET ROLE fixture_authenticated;
DO $$
DECLARE identity text; allowed boolean; changed integer; inserted boolean; expected integer; iterations integer:=0;
BEGIN
  FOREACH identity IN ARRAY ARRAY['referee','super','federation','league','coach','athlete','admin','suspended','pending','independent','independent-super','missing',''] LOOP
    iterations := iterations + 1;
    PERFORM set_config('fixture.identity',identity,true);
    allowed := identity IN ('referee','super','independent-super');
    IF fixture.can_score() IS DISTINCT FROM allowed THEN RAISE EXCEPTION 'Wrong role gate'; END IF;
    IF (SELECT count(*) FROM fixture.scores WHERE id IN (1,2)) <> 2 THEN RAISE EXCEPTION 'Read regression'; END IF;
    inserted := true;
    BEGIN
      INSERT INTO fixture.scores VALUES (100+iterations,iterations);
    EXCEPTION WHEN insufficient_privilege THEN inserted := false;
    END;
    IF inserted IS DISTINCT FROM allowed THEN RAISE EXCEPTION 'Wrong INSERT gate'; END IF;
    UPDATE fixture.scores SET value=iterations WHERE id=1;
    GET DIAGNOSTICS changed=ROW_COUNT;
    expected:=CASE WHEN allowed THEN 1 ELSE 0 END;
    IF changed<>expected THEN RAISE EXCEPTION 'Wrong UPDATE gate'; END IF;
    DELETE FROM fixture.scores WHERE id=2;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>0 THEN RAISE EXCEPTION 'Journal deletion must be blocked'; END IF;
    UPDATE fixture.planning SET label='rescheduled' WHERE id=1;
    GET DIAGNOSTICS changed=ROW_COUNT;
    IF changed<>(CASE WHEN identity IN ('league','federation') THEN 1 ELSE 0 END) THEN
      RAISE EXCEPTION 'Unscored planning role regression';
    END IF;
    IF (SELECT count(*) FROM fixture.safe_view) <> (CASE WHEN identity IN ('referee','super') THEN 1 ELSE 0 END) THEN
      RAISE EXCEPTION 'View fails to enforce underlying row access';
    END IF;
  END LOOP;
  RAISE NOTICE '13 synthetic authenticated identities: role gate, insert, update, read, deletion, planning and invoker view verified';
END $$;
RESET ROLE;
SET ROLE fixture_anon;
DO $$
BEGIN
  PERFORM set_config('fixture.identity','',true);
  IF fixture.can_score() OR (SELECT count(*) FROM fixture.safe_view)<>0 THEN RAISE EXCEPTION 'Anonymous access failure'; END IF;
  BEGIN
    INSERT INTO fixture.scores VALUES (999,0);
    RAISE EXCEPTION 'Anonymous insert unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Demonstrate the rollback is scoped to new rules, with fixture records preserved.
DROP POLICY bounded_insert ON fixture.scores;
DROP POLICY bounded_update ON fixture.scores;
DROP POLICY preserve_journal ON fixture.scores;
DO $$
BEGIN
  IF (SELECT count(*) FROM fixture.scores)<>5 OR (SELECT value FROM fixture.scores WHERE id=2)<>7
  OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='fixture' AND tablename='scores' AND policyname='old_write')
  THEN RAISE EXCEPTION 'Rollback modified data or existing policy'; END IF;
END $$;
SELECT 'RLS_FIXTURE_PASSED: 13 identities + anonymous; rollback and view isolation' AS verdict;

-- Phase 12: actual proposed RPC on a synthetic schema, same private cluster.
\ir pss-atomic-fixture.sql

\ir competition-entry-rls-fixture.sql
\ir kyorugi-registration-rls-fixture.sql

\ir athlete-competition-entry-rls-fixture.sql
\ir athlete-competition-entry-insert-fixture.sql

\ir athlete-competition-entry-acl-fixture.sql

\ir phase40a-weigh-in-rls-fixture.sql

\ir phase40a-weigh-in-migration-fixture.sql
