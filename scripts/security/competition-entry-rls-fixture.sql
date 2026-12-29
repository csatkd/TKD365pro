-- Phase 31: synthetic contract tests for competition-entry RLS.
-- This fixture is NOT a migration and does NOT inspect or alter a Supabase project.
-- It runs only inside run-rls-fixture.mjs's disposable local PostgreSQL cluster.
CREATE SCHEMA competition_rls_fixture;
REVOKE ALL ON SCHEMA competition_rls_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA competition_rls_fixture TO fixture_authenticated;

CREATE TABLE competition_rls_fixture.actors (
  actor_id text PRIMARY KEY,
  active boolean NOT NULL,
  staff boolean NOT NULL DEFAULT false
);
INSERT INTO competition_rls_fixture.actors(actor_id,active,staff) VALUES
 ('federation',true,true), ('super',true,true),
 ('club-a',true,false), ('coach-a',true,false), ('athlete-a',true,false),
 ('club-b',true,false), ('coach-b',true,false), ('athlete-b',true,false),
 ('coach-outsider',true,false), ('suspended-club',false,false);

CREATE TABLE competition_rls_fixture.athlete_access (
  actor_id text NOT NULL REFERENCES competition_rls_fixture.actors(actor_id),
  athlete_id text NOT NULL,
  PRIMARY KEY(actor_id,athlete_id)
);
INSERT INTO competition_rls_fixture.athlete_access VALUES
 ('club-a','athlete-a'), ('coach-a','athlete-a'),
 ('athlete-a','athlete-a'), ('club-b','athlete-b'),
 ('coach-b','athlete-b'), ('athlete-b','athlete-b'),
 -- Deliberately linked but inactive: proves active-state enforcement, not merely absence of membership.
 ('suspended-club','athlete-a');

CREATE FUNCTION competition_rls_fixture.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM competition_rls_fixture.actors a
   WHERE a.actor_id = nullif(current_setting('fixture.identity',true),'')
     AND a.active IS TRUE AND a.staff IS TRUE
 );
$$;
CREATE FUNCTION competition_rls_fixture.can_read_athlete(p_athlete_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM competition_rls_fixture.actors a
   JOIN competition_rls_fixture.athlete_access x ON x.actor_id=a.actor_id
   WHERE a.actor_id = nullif(current_setting('fixture.identity',true),'')
     AND a.active IS TRUE AND x.athlete_id=p_athlete_id
 );
$$;
REVOKE ALL ON FUNCTION competition_rls_fixture.is_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION competition_rls_fixture.can_read_athlete(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION competition_rls_fixture.is_staff() TO fixture_authenticated;
GRANT EXECUTE ON FUNCTION competition_rls_fixture.can_read_athlete(text) TO fixture_authenticated;

CREATE TABLE competition_rls_fixture.entries (
  id integer PRIMARY KEY,
  athlete_id text NOT NULL,
  entry_status text NOT NULL,
  admin_approval_status text NOT NULL,
  payment_status text NOT NULL,
  category_name text
);
INSERT INTO competition_rls_fixture.entries VALUES
 (1,'athlete-a','pending','pending','unpaid','Cadet'),
 (2,'athlete-b','pending','pending','unpaid','Junior');
ALTER TABLE competition_rls_fixture.entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON competition_rls_fixture.entries TO fixture_authenticated;

-- Read access may follow athlete ownership, club membership or active coach roster.
CREATE POLICY entries_read_scoped
 ON competition_rls_fixture.entries FOR SELECT TO fixture_authenticated
 USING (
   (SELECT competition_rls_fixture.is_staff())
   OR (SELECT competition_rls_fixture.can_read_athlete(athlete_id))
 );
-- New submissions must be the caller's own athlete record (or staff).
CREATE POLICY entries_insert_owner_or_staff
 ON competition_rls_fixture.entries FOR INSERT TO fixture_authenticated
 WITH CHECK (
   (SELECT competition_rls_fixture.is_staff())
   OR (
     athlete_id = nullif(current_setting('fixture.identity',true),'')
     AND (SELECT competition_rls_fixture.can_read_athlete(athlete_id))
   )
 );
-- Sensitive decisions are staff-only. Do not reuse the read-visibility helper.
CREATE POLICY entries_update_staff_only
 ON competition_rls_fixture.entries FOR UPDATE TO fixture_authenticated
 USING ((SELECT competition_rls_fixture.is_staff()))
 WITH CHECK ((SELECT competition_rls_fixture.is_staff()));
CREATE POLICY entries_delete_staff_only
 ON competition_rls_fixture.entries FOR DELETE TO fixture_authenticated
 USING ((SELECT competition_rls_fixture.is_staff()));

SET ROLE fixture_authenticated;
DO $$
DECLARE actor text; visible_rows integer; changed integer; removed integer;
BEGIN
 FOREACH actor IN ARRAY ARRAY[
   'federation','super','club-a','coach-a','athlete-a',
   'club-b','coach-b','athlete-b','coach-outsider','suspended-club','unknown'
 ] LOOP
   PERFORM set_config('fixture.identity',actor,true);
   SELECT count(*) INTO visible_rows FROM competition_rls_fixture.entries;
   IF visible_rows <> (CASE
     WHEN actor IN ('federation','super') THEN 2
     WHEN actor IN ('club-a','coach-a','athlete-a') THEN 1
     WHEN actor IN ('club-b','coach-b','athlete-b') THEN 1
     ELSE 0 END)
   THEN RAISE EXCEPTION 'Unexpected row visibility for actor %: %',actor,visible_rows; END IF;

   UPDATE competition_rls_fixture.entries
     SET entry_status='approved', admin_approval_status='approved', payment_status='paid'
     WHERE id=1;
   GET DIAGNOSTICS changed=ROW_COUNT;
   IF changed <> (CASE WHEN actor IN ('federation','super') THEN 1 ELSE 0 END)
   THEN RAISE EXCEPTION 'Sensitive update boundary failed for actor %',actor; END IF;

 END LOOP;
END $$;
RESET ROLE;

SET ROLE fixture_authenticated;
DO $$
DECLARE actor text; accepted boolean; new_id integer := 200;
BEGIN
 FOREACH actor IN ARRAY ARRAY['athlete-a','club-a','coach-a','coach-outsider','federation','suspended-club'] LOOP
   PERFORM set_config('fixture.identity',actor,true);
   accepted := true;
   BEGIN
     INSERT INTO competition_rls_fixture.entries
       (id,athlete_id,entry_status,admin_approval_status,payment_status,category_name)
     VALUES (new_id, 'athlete-a','pending','pending','unpaid','Cadet');
   EXCEPTION WHEN insufficient_privilege THEN accepted := false;
   END;
   IF accepted IS DISTINCT FROM (actor IN ('athlete-a','federation'))
   THEN RAISE EXCEPTION 'Insert ownership boundary failed for actor %',actor; END IF;
   new_id := new_id + 1;
 END LOOP;
END $$;
RESET ROLE;

SET ROLE fixture_authenticated;
DO $$
DECLARE actor text; removed integer;
BEGIN
 FOREACH actor IN ARRAY ARRAY['club-a','coach-a','athlete-a','club-b','coach-b','athlete-b','coach-outsider','suspended-club','unknown','federation'] LOOP
   PERFORM set_config('fixture.identity',actor,true);
   DELETE FROM competition_rls_fixture.entries WHERE id=2;
   GET DIAGNOSTICS removed=ROW_COUNT;
   IF removed <> (CASE WHEN actor='federation' THEN 1 ELSE 0 END)
   THEN RAISE EXCEPTION 'Delete boundary failed for actor %',actor; END IF;
 END LOOP;
END $$;
RESET ROLE;

SELECT 'COMPETITION_ENTRY_RLS_FIXTURE_PASSED: scoped read; owner submission; staff-only approval/payment/update/delete; inactive actor denied' AS verdict;
