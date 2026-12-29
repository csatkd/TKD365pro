-- Phase 40A synthetic RLS fixture. Executed only in the disposable PostgreSQL cluster.
CREATE SCHEMA phase40a;
REVOKE ALL ON SCHEMA phase40a FROM PUBLIC;
GRANT USAGE ON SCHEMA phase40a TO fixture_anon, fixture_authenticated;

CREATE TABLE phase40a.profiles (
  id text PRIMARY KEY,
  role text NOT NULL,
  is_active boolean,
  is_super_admin boolean,
  is_admin boolean
);
INSERT INTO phase40a.profiles VALUES
 ('federation','federation',true,false,false),
 ('league','ligue',true,false,false),
 ('master','maitre',true,false,false),
 ('super','athlete',true,true,false),
 ('admin-flag-only','athlete',true,false,true),
 ('club','club',true,false,false),
 ('coach','coach',true,false,false),
 ('athlete','athlete',true,false,false),
 ('suspended','federation',false,false,false),
 ('inactive-super','athlete',false,true,false),
 ('pending','maitre',null,false,false),
 ('unknown','unknown',true,false,false);

CREATE FUNCTION phase40a.is_staff()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
 SELECT EXISTS (
   SELECT 1 FROM phase40a.profiles p
   WHERE p.id = nullif(current_setting('phase40a.identity',true),'')
     AND p.is_active IS TRUE
     AND (p.role IN ('federation','ligue','maitre') OR p.is_super_admin IS TRUE)
 )
$function$;
REVOKE ALL ON FUNCTION phase40a.is_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION phase40a.is_staff() TO fixture_authenticated;

CREATE TABLE phase40a.weigh_ins(id integer PRIMARY KEY, weight numeric NOT NULL);
INSERT INTO phase40a.weigh_ins VALUES (1,50),(2,60);
ALTER TABLE phase40a.weigh_ins ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON phase40a.weigh_ins TO fixture_authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON phase40a.weigh_ins TO fixture_anon;

-- Reproduce the live permissive authenticated policy; the new restrictive
-- policy must bound it without relying on browser-side route guards.
CREATE POLICY legacy_authenticated_all ON phase40a.weigh_ins
  FOR ALL TO fixture_authenticated USING (true) WITH CHECK (true);
CREATE POLICY phase40a_staff_only ON phase40a.weigh_ins
  AS RESTRICTIVE FOR ALL TO fixture_authenticated
  USING ((SELECT phase40a.is_staff()))
  WITH CHECK ((SELECT phase40a.is_staff()));

SET ROLE fixture_authenticated;
DO $test$
DECLARE who text; expected boolean; affected integer; inserted boolean; n integer:=0;
BEGIN
 FOREACH who IN ARRAY ARRAY[
  'federation','league','master','super','admin-flag-only','club','coach',
  'athlete','suspended','inactive-super','pending','unknown','missing',''
 ] LOOP
  n:=n+1;
  PERFORM set_config('phase40a.identity',who,true);
  expected:=who IN ('federation','league','master','super');
  IF (SELECT count(*) FROM phase40a.weigh_ins) <> (CASE WHEN expected THEN 2 ELSE 0 END)
    THEN RAISE EXCEPTION 'Unexpected SELECT scope for %',who; END IF;
  inserted:=true;
  BEGIN INSERT INTO phase40a.weigh_ins VALUES (100+n,70);
  EXCEPTION WHEN insufficient_privilege THEN inserted:=false; END;
  IF inserted IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Unexpected INSERT permission for %',who; END IF;
  UPDATE phase40a.weigh_ins SET weight=weight+1 WHERE id=1;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected <> (CASE WHEN expected THEN 1 ELSE 0 END) THEN RAISE EXCEPTION 'Unexpected UPDATE permission for %',who; END IF;
  DELETE FROM phase40a.weigh_ins WHERE id=2;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected <> (CASE WHEN expected THEN 1 ELSE 0 END) THEN RAISE EXCEPTION 'Unexpected DELETE permission for %',who; END IF;
  IF expected THEN
    INSERT INTO phase40a.weigh_ins VALUES (2,60);
    DELETE FROM phase40a.weigh_ins WHERE id=100+n;
  END IF;
 END LOOP;
END
$test$;
RESET ROLE;

SET ROLE fixture_anon;
DO $anon$
BEGIN
 PERFORM set_config('phase40a.identity','super',true);
 IF (SELECT count(*) FROM phase40a.weigh_ins)<>0 THEN RAISE EXCEPTION 'Anonymous SELECT unexpectedly allowed'; END IF;
 BEGIN INSERT INTO phase40a.weigh_ins VALUES (999,80);
   RAISE EXCEPTION 'Anonymous INSERT unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$anon$;
RESET ROLE;

SELECT 'PHASE40A_WEIGH_IN_RLS_PASSED: 14 authenticated identities + anon; SELECT/INSERT/UPDATE/DELETE role matrix' AS verdict;
