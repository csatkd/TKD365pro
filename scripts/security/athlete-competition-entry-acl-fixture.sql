-- Phase 39 ACL contract fixture. Synthetic objects only; disposable local PostgreSQL.
CREATE SCHEMA phase39_acl_fixture;
REVOKE ALL ON SCHEMA phase39_acl_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA phase39_acl_fixture TO fixture_anon, fixture_authenticated;

CREATE TABLE phase39_acl_fixture.athlete_competition_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id uuid NOT NULL,
  notes text
);
GRANT ALL PRIVILEGES ON TABLE phase39_acl_fixture.athlete_competition_entries
  TO fixture_anon, fixture_authenticated;

-- Mirror the proposed migration against the isolated fixture table.
REVOKE ALL PRIVILEGES
  ON TABLE phase39_acl_fixture.athlete_competition_entries
  FROM fixture_anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER
  ON TABLE phase39_acl_fixture.athlete_competition_entries
  FROM fixture_authenticated;

DO $$
BEGIN
  IF has_table_privilege('fixture_anon', 'phase39_acl_fixture.athlete_competition_entries', 'SELECT')
     OR has_table_privilege('fixture_anon', 'phase39_acl_fixture.athlete_competition_entries', 'INSERT')
     OR has_table_privilege('fixture_anon', 'phase39_acl_fixture.athlete_competition_entries', 'UPDATE')
     OR has_table_privilege('fixture_anon', 'phase39_acl_fixture.athlete_competition_entries', 'DELETE')
     OR has_table_privilege('fixture_anon', 'phase39_acl_fixture.athlete_competition_entries', 'TRUNCATE')
     OR has_table_privilege('fixture_anon', 'phase39_acl_fixture.athlete_competition_entries', 'REFERENCES')
     OR has_table_privilege('fixture_anon', 'phase39_acl_fixture.athlete_competition_entries', 'TRIGGER') THEN
    RAISE EXCEPTION 'anon still has a table privilege';
  END IF;

  IF NOT has_table_privilege('fixture_authenticated', 'phase39_acl_fixture.athlete_competition_entries', 'SELECT')
     OR NOT has_table_privilege('fixture_authenticated', 'phase39_acl_fixture.athlete_competition_entries', 'INSERT')
     OR NOT has_table_privilege('fixture_authenticated', 'phase39_acl_fixture.athlete_competition_entries', 'UPDATE')
     OR NOT has_table_privilege('fixture_authenticated', 'phase39_acl_fixture.athlete_competition_entries', 'DELETE') THEN
    RAISE EXCEPTION 'authenticated CRUD was not preserved';
  END IF;

  IF has_table_privilege('fixture_authenticated', 'phase39_acl_fixture.athlete_competition_entries', 'TRUNCATE')
     OR has_table_privilege('fixture_authenticated', 'phase39_acl_fixture.athlete_competition_entries', 'REFERENCES')
     OR has_table_privilege('fixture_authenticated', 'phase39_acl_fixture.athlete_competition_entries', 'TRIGGER') THEN
    RAISE EXCEPTION 'authenticated retains an unnecessary table privilege';
  END IF;
END;
$$;

SET ROLE fixture_authenticated;
INSERT INTO phase39_acl_fixture.athlete_competition_entries(athlete_id, notes)
VALUES ('39000000-0000-0000-0000-000000000001', 'fixture');
UPDATE phase39_acl_fixture.athlete_competition_entries SET notes='updated'
WHERE athlete_id='39000000-0000-0000-0000-000000000001';
DO $$
BEGIN
  IF (SELECT count(*) FROM phase39_acl_fixture.athlete_competition_entries) <> 1 THEN
    RAISE EXCEPTION 'authenticated CRUD smoke test failed';
  END IF;
END;
$$;
RESET ROLE;

SET ROLE fixture_anon;
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM 1 FROM phase39_acl_fixture.athlete_competition_entries;
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'anon SELECT unexpectedly succeeded'; END IF;

  denied := false;
  BEGIN
    INSERT INTO phase39_acl_fixture.athlete_competition_entries(athlete_id)
    VALUES ('39000000-0000-0000-0000-000000000002');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'anon INSERT unexpectedly succeeded'; END IF;
END;
$$;
RESET ROLE;

SELECT 'PHASE39_ATHLETE_ENTRY_ACL_FIXTURE_PASSED: anon revoked; authenticated CRUD retained; excess ACL removed' AS verdict;
