-- Phase 37 synthetic contract test; disposable local PostgreSQL only.
CREATE SCHEMA athlete_entry_fixture;
REVOKE ALL ON SCHEMA athlete_entry_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA athlete_entry_fixture TO fixture_authenticated;

CREATE TABLE athlete_entry_fixture.profiles (
 id text PRIMARY KEY, role text NOT NULL, is_active boolean NOT NULL,
 is_super_admin boolean NOT NULL DEFAULT false, is_admin boolean NOT NULL DEFAULT false
);
INSERT INTO athlete_entry_fixture.profiles VALUES
 ('federation','federation',true,false,false),('ligue','ligue',true,false,false),
 ('super','athlete',true,true,false),('admin','athlete',true,false,true),
 ('owner','club',true,false,false),('other-owner','coach',true,false,false),
 ('suspended','federation',false,false,false);

CREATE FUNCTION athlete_entry_fixture.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT EXISTS (SELECT 1 FROM athlete_entry_fixture.profiles p
  WHERE p.id=nullif(current_setting('fixture.identity',true),'')
   AND p.is_active IS TRUE
   AND (p.role IN ('federation','ligue') OR p.is_super_admin IS TRUE));
$$;
REVOKE ALL ON FUNCTION athlete_entry_fixture.is_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION athlete_entry_fixture.is_staff() TO fixture_authenticated;

CREATE TABLE athlete_entry_fixture.entries (
 id integer PRIMARY KEY, athlete_id integer NOT NULL, submitted_by_user_id text,
 submitted_by_role text, entry_status text NOT NULL DEFAULT 'pending',
 admin_approval_status text DEFAULT 'pending', payment_status text NOT NULL DEFAULT 'unpaid',
 fee_amount numeric DEFAULT 0, reviewed_by text, weigh_in_status text DEFAULT 'not_required',
 notes text
);
CREATE FUNCTION athlete_entry_fixture.guard_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF athlete_entry_fixture.is_staff() THEN RETURN NEW; END IF;
 IF NEW.athlete_id IS DISTINCT FROM OLD.athlete_id
 OR NEW.submitted_by_user_id IS DISTINCT FROM OLD.submitted_by_user_id
 OR NEW.submitted_by_role IS DISTINCT FROM OLD.submitted_by_role
 OR NEW.entry_status IS DISTINCT FROM OLD.entry_status
 OR NEW.admin_approval_status IS DISTINCT FROM OLD.admin_approval_status
 OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
 OR NEW.fee_amount IS DISTINCT FROM OLD.fee_amount
 OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
 OR NEW.weigh_in_status IS DISTINCT FROM OLD.weigh_in_status
 THEN RAISE EXCEPTION 'staff-only columns' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_update BEFORE UPDATE ON athlete_entry_fixture.entries
FOR EACH ROW EXECUTE FUNCTION athlete_entry_fixture.guard_update();

ALTER TABLE athlete_entry_fixture.entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON athlete_entry_fixture.entries TO fixture_authenticated;
CREATE POLICY entries_select ON athlete_entry_fixture.entries FOR SELECT TO fixture_authenticated
 USING (submitted_by_user_id=nullif(current_setting('fixture.identity',true),'') OR (SELECT athlete_entry_fixture.is_staff()));
CREATE POLICY entries_insert ON athlete_entry_fixture.entries FOR INSERT TO fixture_authenticated
 WITH CHECK (submitted_by_user_id=nullif(current_setting('fixture.identity',true),'') OR (SELECT athlete_entry_fixture.is_staff()));
CREATE POLICY entries_update ON athlete_entry_fixture.entries FOR UPDATE TO fixture_authenticated
 USING ((SELECT athlete_entry_fixture.is_staff()) OR
  (submitted_by_user_id=nullif(current_setting('fixture.identity',true),'')
   AND entry_status='pending' AND COALESCE(admin_approval_status,'pending')='pending'))
 WITH CHECK ((SELECT athlete_entry_fixture.is_staff()) OR
  (submitted_by_user_id=nullif(current_setting('fixture.identity',true),'')
   AND entry_status='pending' AND COALESCE(admin_approval_status,'pending')='pending'));
CREATE POLICY entries_delete ON athlete_entry_fixture.entries FOR DELETE TO fixture_authenticated
 USING ((SELECT athlete_entry_fixture.is_staff()) OR
  (submitted_by_user_id=nullif(current_setting('fixture.identity',true),'')
   AND entry_status='pending' AND COALESCE(admin_approval_status,'pending')='pending'));

INSERT INTO athlete_entry_fixture.entries(id,athlete_id,submitted_by_user_id,submitted_by_role)
SELECT n,100+n,'owner','club' FROM generate_series(1,8) AS n;
INSERT INTO athlete_entry_fixture.entries(id,athlete_id,submitted_by_user_id)
VALUES(100,200,'other-owner');

SET ROLE fixture_authenticated;
DO $phase37$
DECLARE actor text; idx integer:=0; changed integer; deleted integer; failed boolean;
BEGIN
 FOREACH actor IN ARRAY ARRAY['federation','ligue','super','admin','owner','other-owner','suspended','unknown'] LOOP
  idx:=idx+1;
  PERFORM set_config('fixture.identity',actor,true);
  UPDATE athlete_entry_fixture.entries SET notes='ordinary edit' WHERE id=idx;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed <> (CASE WHEN actor IN ('federation','ligue','super','owner') THEN 1 ELSE 0 END)
   THEN RAISE EXCEPTION 'Pending owner/staff UPDATE boundary failed for %',actor; END IF;

  failed:=false;
  BEGIN UPDATE athlete_entry_fixture.entries SET payment_status='paid' WHERE id=idx;
  EXCEPTION WHEN insufficient_privilege THEN failed:=true; END;
  IF actor='owner' AND NOT failed THEN RAISE EXCEPTION 'Owner changed payment field'; END IF;
  IF actor IN ('federation','ligue','super') AND failed THEN RAISE EXCEPTION 'Staff payment update denied'; END IF;

  failed:=false;
  BEGIN UPDATE athlete_entry_fixture.entries SET entry_status='approved' WHERE id=idx;
  EXCEPTION WHEN insufficient_privilege THEN failed:=true; END;
  IF actor='owner' AND NOT failed THEN RAISE EXCEPTION 'Owner changed workflow status'; END IF;
  IF actor IN ('federation','ligue','super') AND failed THEN RAISE EXCEPTION 'Staff workflow update denied'; END IF;

  DELETE FROM athlete_entry_fixture.entries WHERE id=idx;
  GET DIAGNOSTICS deleted=ROW_COUNT;
  IF deleted <> (CASE WHEN actor IN ('federation','ligue','super','owner') THEN 1 ELSE 0 END)
   THEN RAISE EXCEPTION 'DELETE boundary failed for %',actor; END IF;
 END LOOP;

 -- Once approved, even the owner cannot update or delete the entry.
 PERFORM set_config('fixture.identity','owner',true);
 INSERT INTO athlete_entry_fixture.entries(id,athlete_id,submitted_by_user_id,entry_status,admin_approval_status)
 VALUES(99,199,'owner','approved','approved');
 UPDATE athlete_entry_fixture.entries SET notes='late edit' WHERE id=99;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>0 THEN RAISE EXCEPTION 'Owner edited an approved entry'; END IF;
 DELETE FROM athlete_entry_fixture.entries WHERE id=99;
 GET DIAGNOSTICS deleted=ROW_COUNT;
 IF deleted<>0 THEN RAISE EXCEPTION 'Owner deleted an approved entry'; END IF;

 -- Owner cannot mutate a row owned by another account.
 UPDATE athlete_entry_fixture.entries SET notes='cross owner' WHERE id=100;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>0 THEN RAISE EXCEPTION 'Cross-owner update unexpectedly succeeded'; END IF;
 DELETE FROM athlete_entry_fixture.entries WHERE id=100;
 GET DIAGNOSTICS deleted=ROW_COUNT;
 IF deleted<>0 THEN RAISE EXCEPTION 'Cross-owner delete unexpectedly succeeded'; END IF;
END $phase37$;
RESET ROLE;
SELECT 'PHASE37_ATHLETE_ENTRY_OWNERSHIP_FIXTURE_PASSED: owner pending edits/deletes; staff privileged mutations; cross-owner, approved-owner, admin-only and inactive denied' AS verdict;
