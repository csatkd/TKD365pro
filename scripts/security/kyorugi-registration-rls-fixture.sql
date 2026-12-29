-- Synthetic Phase 36 contract test. Runs only in the disposable local
-- PostgreSQL cluster created by scripts/security/run-rls-fixture.mjs.
CREATE SCHEMA kyorugi_rls_fixture;
REVOKE ALL ON SCHEMA kyorugi_rls_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA kyorugi_rls_fixture TO fixture_authenticated;

CREATE TABLE kyorugi_rls_fixture.profiles (
  id text PRIMARY KEY,
  role text NOT NULL,
  is_active boolean,
  is_super_admin boolean NOT NULL DEFAULT false,
  is_admin boolean NOT NULL DEFAULT false
);
INSERT INTO kyorugi_rls_fixture.profiles VALUES
 ('federation','federation',true,false,false),
 ('ligue','ligue',true,false,false),
 ('super','athlete',true,true,false),
 ('admin','athlete',true,false,true),
 ('athlete-a','athlete',true,false,false),
 ('athlete-b','athlete',true,false,false),
 ('coach','coach',true,false,false),
 ('suspended-staff','federation',false,false,false);

CREATE FUNCTION kyorugi_rls_fixture.is_kyorugi_staff()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM kyorugi_rls_fixture.profiles p
   WHERE p.id = nullif(current_setting('fixture.identity',true),'')
     AND p.is_active IS TRUE
     AND (p.role IN ('federation','ligue')
          OR p.is_super_admin IS TRUE)
 );
$$;
REVOKE ALL ON FUNCTION kyorugi_rls_fixture.is_kyorugi_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kyorugi_rls_fixture.is_kyorugi_staff() TO fixture_authenticated;

CREATE TABLE kyorugi_rls_fixture.registrations (
  id integer PRIMARY KEY,
  submitted_by text NOT NULL,
  club_id uuid,
  athlete_id uuid,
  registration_status text NOT NULL DEFAULT 'pending',
  payment_status text NOT NULL DEFAULT 'en_attente',
  reviewed_by text
);
INSERT INTO kyorugi_rls_fixture.registrations(id,submitted_by) VALUES
 (1,'athlete-a'),(2,'athlete-b');
ALTER TABLE kyorugi_rls_fixture.registrations ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE, DELETE ON kyorugi_rls_fixture.registrations TO fixture_authenticated;
REVOKE INSERT ON kyorugi_rls_fixture.registrations FROM fixture_authenticated;
GRANT INSERT (id, submitted_by) ON kyorugi_rls_fixture.registrations TO fixture_authenticated;

CREATE POLICY select_owner_or_staff
ON kyorugi_rls_fixture.registrations FOR SELECT TO fixture_authenticated
USING (
 submitted_by = nullif(current_setting('fixture.identity',true),'')
 OR (SELECT kyorugi_rls_fixture.is_kyorugi_staff())
);
CREATE POLICY insert_owner_or_staff
ON kyorugi_rls_fixture.registrations FOR INSERT TO fixture_authenticated
WITH CHECK (
 submitted_by = nullif(current_setting('fixture.identity',true),'')
 OR (SELECT kyorugi_rls_fixture.is_kyorugi_staff())
);
CREATE POLICY update_staff_only
ON kyorugi_rls_fixture.registrations FOR UPDATE TO fixture_authenticated
USING ((SELECT kyorugi_rls_fixture.is_kyorugi_staff()))
WITH CHECK ((SELECT kyorugi_rls_fixture.is_kyorugi_staff()));
-- No DELETE policy is intentional.

SET ROLE fixture_authenticated;
DO $$
DECLARE
 actor text;
 visible_rows integer;
 changed integer;
 deleted integer;
 expected_rows integer;
BEGIN
 FOREACH actor IN ARRAY ARRAY[
   'federation','ligue','super','admin','athlete-a','athlete-b','coach','suspended-staff','unknown'
 ] LOOP
   PERFORM set_config('fixture.identity',actor,true);
   expected_rows := CASE WHEN actor IN ('federation','ligue','super') THEN 2
                         WHEN actor IN ('athlete-a','athlete-b') THEN 1 ELSE 0 END;
   SELECT count(*) INTO visible_rows FROM kyorugi_rls_fixture.registrations;
   IF visible_rows <> expected_rows THEN
     RAISE EXCEPTION 'Unexpected SELECT visibility for %: got %, expected %',actor,visible_rows,expected_rows;
   END IF;

   UPDATE kyorugi_rls_fixture.registrations
     SET registration_status='approved', reviewed_by=actor WHERE id=1;
   GET DIAGNOSTICS changed=ROW_COUNT;
   IF changed <> (CASE WHEN actor IN ('federation','ligue','super') THEN 1 ELSE 0 END) THEN
     RAISE EXCEPTION 'UPDATE boundary failed for %',actor;
   END IF;

   DELETE FROM kyorugi_rls_fixture.registrations WHERE id=2;
   GET DIAGNOSTICS deleted=ROW_COUNT;
   IF deleted <> 0 THEN RAISE EXCEPTION 'DELETE unexpectedly allowed for %',actor; END IF;
 END LOOP;
END $$;
RESET ROLE;

-- Insert tests run after the read-count assertions so successful fixture
-- inserts cannot contaminate the expected visibility of later identities.
SET ROLE fixture_authenticated;
DO $$
DECLARE
 actor text;
 accepted boolean;
 next_id integer := 100;
BEGIN
 FOREACH actor IN ARRAY ARRAY[
   'federation','ligue','super','admin','athlete-a','athlete-b','coach','suspended-staff','unknown'
 ] LOOP
   PERFORM set_config('fixture.identity',actor,true);
   accepted := true;
   BEGIN
     INSERT INTO kyorugi_rls_fixture.registrations(id,submitted_by)
     VALUES(next_id,actor);
   EXCEPTION WHEN insufficient_privilege THEN accepted := false;
   END;
   IF NOT accepted THEN RAISE EXCEPTION 'Own INSERT unexpectedly denied for %',actor; END IF;
   next_id := next_id + 1;

   accepted := true;
   BEGIN
     INSERT INTO kyorugi_rls_fixture.registrations(id,submitted_by)
     VALUES(next_id,'unrelated-owner');
   EXCEPTION WHEN insufficient_privilege THEN accepted := false;
   END;
   IF accepted AND actor NOT IN ('federation','ligue','super') THEN
     RAISE EXCEPTION 'Cross-owner INSERT unexpectedly allowed for %',actor;
   END IF;
   next_id := next_id + 1;

   -- Client roles cannot assign privileged workflow/payment columns.
   accepted := true;
   BEGIN
     INSERT INTO kyorugi_rls_fixture.registrations(id,submitted_by,payment_status,registration_status)
     VALUES(next_id,actor,'paid','approved');
   EXCEPTION WHEN insufficient_privilege THEN accepted := false;
   END;
   IF accepted THEN RAISE EXCEPTION 'Sensitive INSERT columns unexpectedly writable for %',actor; END IF;
   next_id := next_id + 1;

   accepted := true;
   BEGIN
     INSERT INTO kyorugi_rls_fixture.registrations(id,submitted_by,club_id,athlete_id)
     VALUES(next_id,actor,gen_random_uuid(),gen_random_uuid());
   EXCEPTION WHEN insufficient_privilege THEN accepted := false;
   END;
   IF accepted THEN RAISE EXCEPTION 'Unexposed club/athlete linkage columns writable for %',actor; END IF;
   next_id := next_id + 1;
 END LOOP;
END $$;
RESET ROLE;

DO $check$
BEGIN
 IF (SELECT count(*) FROM kyorugi_rls_fixture.registrations WHERE payment_status='en_attente' AND registration_status='pending') < 2 THEN
   RAISE EXCEPTION 'Sensitive fields did not retain safe defaults';
 END IF;
END $check$;
SELECT 'KYORUGI_REGISTRATION_RLS_FIXTURE_PASSED: owner/staff read and insert; sensitive insert columns blocked; Federation/Ligue/Super-admin-only update; admin-flag-only denied; delete denied; inactive staff denied' AS verdict;
