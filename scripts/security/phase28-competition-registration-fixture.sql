-- Phase 28: competition-registration integrity fixture.
-- Synthetic identities and records only; included in the disposable local PostgreSQL cluster.
CREATE SCHEMA phase28;
REVOKE ALL ON SCHEMA phase28 FROM PUBLIC;
GRANT USAGE ON SCHEMA phase28 TO fixture_authenticated;

CREATE TABLE phase28.profiles (
 actor text PRIMARY KEY,
 role text NOT NULL CHECK (role IN ('athlete','club_admin','federation')),
 club_id text,
 athlete_id text,
 active boolean NOT NULL DEFAULT true
);
INSERT INTO phase28.profiles VALUES
 ('athlete-a-user','athlete','club-a','athlete-a',true),
 ('athlete-b-user','athlete','club-b','athlete-b',true),
 ('expired-user','athlete','club-a','athlete-expired',true),
 ('suspended-user','athlete','club-a','athlete-suspended',true),
 ('age-user','athlete','club-a','athlete-age',true),
 ('gender-user','athlete','club-a','athlete-gender',true),
 ('club-a-admin','club_admin','club-a',NULL,true),
 ('club-b-admin','club_admin','club-b',NULL,true),
 ('disabled-user','athlete','club-a','athlete-disabled',false);

CREATE TABLE phase28.athletes (
 id text PRIMARY KEY,
 club_id text NOT NULL,
 gender text NOT NULL CHECK (gender IN ('M','F')),
 date_of_birth date NOT NULL,
 active boolean NOT NULL DEFAULT true
);
INSERT INTO phase28.athletes VALUES
 ('athlete-a','club-a','M','2013-05-01',true),
 ('athlete-b','club-b','M','2013-08-01',true),
 ('athlete-expired','club-a','M','2013-04-01',true),
 ('athlete-suspended','club-a','M','2013-04-01',false),
 ('athlete-age','club-a','M','2000-01-01',true),
 ('athlete-gender','club-a','F','2013-04-01',true);

CREATE TABLE phase28.licenses (
 athlete_id text PRIMARY KEY REFERENCES phase28.athletes(id),
 license_no text NOT NULL UNIQUE,
 status text NOT NULL CHECK (status IN ('active','suspended','expired','revoked')),
 valid_until date NOT NULL
);
INSERT INTO phase28.licenses VALUES
 ('athlete-a','SYN-A-001','active','2027-12-31'),
 ('athlete-b','SYN-B-001','active','2027-12-31'),
 ('athlete-expired','SYN-X-001','expired','2026-12-01'),
 ('athlete-suspended','SYN-S-001','active','2027-12-31'),
 ('athlete-age','SYN-G-001','active','2027-12-31'),
 ('athlete-gender','SYN-F-001','active','2027-12-31');

CREATE TABLE phase28.competitions (
 id text PRIMARY KEY,
 starts_on date NOT NULL,
 registration_deadline date NOT NULL,
 status text NOT NULL CHECK (status IN ('draft','open','closed','cancelled'))
);
INSERT INTO phase28.competitions VALUES
 ('open-event','2027-02-01','2027-01-15','open'),
 ('closed-event','2027-02-01','2027-01-15','closed');

CREATE TABLE phase28.categories (
 id text PRIMARY KEY,
 competition_id text NOT NULL REFERENCES phase28.competitions(id),
 discipline text NOT NULL CHECK (discipline IN ('kyorugi','poomsae','casse')),
 gender text NOT NULL CHECK (gender IN ('M','F','mixed')),
 min_age integer,
 max_age integer,
 min_weight numeric(5,2),
 max_weight numeric(5,2),
 max_participants integer NOT NULL CHECK (max_participants > 0),
 active boolean NOT NULL DEFAULT true,
 CHECK (min_age IS NULL OR min_age >= 0),
 CHECK (max_age IS NULL OR max_age >= 0),
 CHECK (min_age IS NULL OR max_age IS NULL OR min_age <= max_age),
 CHECK ((min_weight IS NULL) = (max_weight IS NULL)),
 CHECK (min_weight IS NULL OR (min_weight >= 0 AND max_weight >= min_weight))
);
INSERT INTO phase28.categories VALUES
 ('boys-kyorugi','open-event','kyorugi','M',12,14,40,45,3,true),
 ('girls-kyorugi','open-event','kyorugi','F',12,14,40,45,3,true),
 ('boys-poomsae','open-event','poomsae','M',12,14,NULL,NULL,3,true),
 ('capacity-one','open-event','casse','M',12,14,NULL,NULL,1,true),
 ('closed-category','closed-event','kyorugi','M',12,14,40,45,3,true);

CREATE TABLE phase28.entries (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 athlete_id text NOT NULL REFERENCES phase28.athletes(id),
 competition_id text NOT NULL REFERENCES phase28.competitions(id),
 category_id text NOT NULL REFERENCES phase28.categories(id),
 discipline text NOT NULL,
 weight_kg numeric(5,2),
 submitted_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT one_entry_per_athlete_competition_discipline
   UNIQUE (athlete_id,competition_id,discipline)
);
CREATE FUNCTION phase28.validate_entry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
 v_actor text:=nullif(current_setting('phase28.actor',true),'');
 v_profile phase28.profiles%ROWTYPE;
 v_athlete phase28.athletes%ROWTYPE;
 v_license phase28.licenses%ROWTYPE;
 v_comp phase28.competitions%ROWTYPE;
 v_category phase28.categories%ROWTYPE;
 v_age integer;
 v_count integer;
 v_today date:=DATE '2026-12-29';
BEGIN
 SELECT * INTO v_profile FROM phase28.profiles WHERE actor=v_actor;
 IF NOT FOUND OR v_profile.active IS NOT TRUE OR v_profile.role<>'athlete'
    OR v_profile.athlete_id IS DISTINCT FROM NEW.athlete_id THEN
   RAISE EXCEPTION 'REGISTRATION_ACTOR_NOT_OWNER' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_athlete FROM phase28.athletes WHERE id=NEW.athlete_id;
 IF NOT FOUND OR v_athlete.active IS NOT TRUE THEN
   RAISE EXCEPTION 'ATHLETE_NOT_ACTIVE' USING ERRCODE='23514';
 END IF;
 SELECT * INTO v_license FROM phase28.licenses WHERE athlete_id=NEW.athlete_id;
 IF NOT FOUND OR v_license.status<>'active' OR v_license.valid_until<v_today THEN
   RAISE EXCEPTION 'LICENSE_NOT_VALID' USING ERRCODE='23514';
 END IF;
 SELECT * INTO v_comp FROM phase28.competitions WHERE id=NEW.competition_id;
 IF NOT FOUND OR v_comp.status<>'open' OR v_comp.registration_deadline<v_today OR v_comp.starts_on<v_today THEN
   RAISE EXCEPTION 'COMPETITION_NOT_OPEN' USING ERRCODE='23514';
 END IF;
 SELECT * INTO v_category FROM phase28.categories WHERE id=NEW.category_id FOR UPDATE;
 IF NOT FOUND OR v_category.active IS NOT TRUE
    OR v_category.competition_id<>NEW.competition_id
    OR v_category.discipline<>NEW.discipline THEN
   RAISE EXCEPTION 'CATEGORY_NOT_ELIGIBLE' USING ERRCODE='23514';
 END IF;
 IF v_category.gender NOT IN ('mixed',v_athlete.gender) THEN
   RAISE EXCEPTION 'CATEGORY_GENDER_MISMATCH' USING ERRCODE='23514';
 END IF;
 v_age:=extract(year FROM age(v_comp.starts_on,v_athlete.date_of_birth))::integer;
 IF (v_category.min_age IS NOT NULL AND v_age<v_category.min_age)
    OR (v_category.max_age IS NOT NULL AND v_age>v_category.max_age) THEN
   RAISE EXCEPTION 'CATEGORY_AGE_MISMATCH' USING ERRCODE='23514';
 END IF;
 IF v_category.min_weight IS NULL THEN
   IF NEW.weight_kg IS NOT NULL THEN RAISE EXCEPTION 'WEIGHT_NOT_APPLICABLE' USING ERRCODE='23514'; END IF;
 ELSE
   IF NEW.weight_kg IS NULL OR NEW.weight_kg<v_category.min_weight OR NEW.weight_kg>v_category.max_weight THEN
     RAISE EXCEPTION 'CATEGORY_WEIGHT_MISMATCH' USING ERRCODE='23514';
   END IF;
 END IF;
 SELECT count(*) INTO v_count FROM phase28.entries
 WHERE category_id=NEW.category_id AND (TG_OP='INSERT' OR id<>NEW.id);
 IF v_count>=v_category.max_participants THEN
   RAISE EXCEPTION 'CATEGORY_CAPACITY_REACHED' USING ERRCODE='23514';
 END IF;
 NEW.submitted_by:=v_actor;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION phase28.validate_entry() FROM PUBLIC;
CREATE TRIGGER validate_competition_entry
 BEFORE INSERT OR UPDATE ON phase28.entries
 FOR EACH ROW EXECUTE FUNCTION phase28.validate_entry();

ALTER TABLE phase28.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase28.athletes ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase28.entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON phase28.profiles,phase28.athletes TO fixture_authenticated;
GRANT SELECT,INSERT ON phase28.entries TO fixture_authenticated;
CREATE POLICY profile_self_read ON phase28.profiles FOR SELECT TO fixture_authenticated
 USING (actor=nullif(current_setting('phase28.actor',true),''));
CREATE POLICY athlete_scoped_read ON phase28.athletes FOR SELECT TO fixture_authenticated
 USING (EXISTS (SELECT 1 FROM phase28.profiles p
   WHERE p.actor=nullif(current_setting('phase28.actor',true),'') AND p.active IS TRUE
     AND (p.athlete_id=id OR (p.role='club_admin' AND p.club_id=athletes.club_id))));
GRANT USAGE,SELECT ON SEQUENCE phase28.entries_id_seq TO fixture_authenticated;
CREATE POLICY entry_read_scoped ON phase28.entries FOR SELECT TO fixture_authenticated
 USING (
   EXISTS (SELECT 1 FROM phase28.profiles p WHERE p.actor=nullif(current_setting('phase28.actor',true),'')
     AND p.active IS TRUE AND p.athlete_id=entries.athlete_id)
   OR EXISTS (SELECT 1 FROM phase28.profiles p JOIN phase28.athletes a ON a.club_id=p.club_id
     WHERE p.actor=nullif(current_setting('phase28.actor',true),'') AND p.active IS TRUE
       AND p.role='club_admin' AND a.id=entries.athlete_id)
 );
CREATE POLICY entry_insert_owner ON phase28.entries FOR INSERT TO fixture_authenticated
 WITH CHECK (EXISTS (SELECT 1 FROM phase28.profiles p
   WHERE p.actor=nullif(current_setting('phase28.actor',true),'')
     AND p.active IS TRUE AND p.role='athlete' AND p.athlete_id=athlete_id));

SET ROLE fixture_authenticated;
DO $$
DECLARE v_id bigint; v_count integer; v_rejected boolean;
BEGIN
 PERFORM set_config('phase28.actor','athlete-a-user',true);
 INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
 VALUES('athlete-a','open-event','boys-kyorugi','kyorugi',42)
 RETURNING id INTO v_id;
 IF (SELECT submitted_by FROM phase28.entries WHERE id=v_id)<>'athlete-a-user' THEN
   RAISE EXCEPTION 'Registration submitter was not server-derived';
 END IF;
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-a','open-event','boys-kyorugi','kyorugi',42);
 EXCEPTION WHEN unique_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Duplicate athlete/competition/discipline accepted'; END IF;

 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-a','open-event','boys-kyorugi','kyorugi',46);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Out-of-range weight accepted'; END IF;

 PERFORM set_config('phase28.actor','expired-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-expired','open-event','boys-kyorugi','kyorugi',42);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Expired license accepted'; END IF;

 PERFORM set_config('phase28.actor','suspended-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-suspended','open-event','boys-kyorugi','kyorugi',42);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Inactive athlete accepted'; END IF;

 PERFORM set_config('phase28.actor','age-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-age','open-event','boys-kyorugi','kyorugi',42);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Out-of-range age accepted'; END IF;

 PERFORM set_config('phase28.actor','gender-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-gender','open-event','boys-kyorugi','kyorugi',42);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Gender-incompatible category accepted'; END IF;

 PERFORM set_config('phase28.actor','athlete-a-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-a','closed-event','closed-category','kyorugi',42);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Closed competition accepted'; END IF;

 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-a','open-event','boys-poomsae','poomsae',42);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Weight supplied to non-weight category'; END IF;

 PERFORM set_config('phase28.actor','athlete-b-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-a','open-event','boys-poomsae','poomsae',NULL);
 EXCEPTION WHEN insufficient_privilege THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Cross-athlete registration allowed'; END IF;

 PERFORM set_config('phase28.actor','disabled-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-a','open-event','boys-poomsae','poomsae',NULL);
 EXCEPTION WHEN insufficient_privilege THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Disabled account registration allowed'; END IF;
END $$;
RESET ROLE;

-- Verify club-scoped visibility and category capacity using a separate category.
SET ROLE fixture_authenticated;
DO $$
DECLARE v_rejected boolean;
BEGIN
 PERFORM set_config('phase28.actor','athlete-a-user',true);
 INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
 VALUES('athlete-a','open-event','capacity-one','casse',NULL);
 PERFORM set_config('phase28.actor','athlete-b-user',true);
 v_rejected:=false;
 BEGIN
   INSERT INTO phase28.entries(athlete_id,competition_id,category_id,discipline,weight_kg)
   VALUES('athlete-b','open-event','capacity-one','casse',NULL);
 EXCEPTION WHEN check_violation THEN v_rejected:=true;
 END;
 IF NOT v_rejected THEN RAISE EXCEPTION 'Category capacity exceeded'; END IF;
 IF (SELECT count(*) FROM phase28.entries)<>0 THEN RAISE EXCEPTION 'Athlete B can read another club\'s registration rows'; END IF;
 PERFORM set_config('phase28.actor','club-a-admin',true);
 IF (SELECT count(*) FROM phase28.entries WHERE athlete_id='athlete-b')<>0 THEN
   RAISE EXCEPTION 'Club A can read Club B entries';
 END IF;
 PERFORM set_config('phase28.actor','club-b-admin',true);
 IF (SELECT count(*) FROM phase28.entries WHERE athlete_id='athlete-a')<>0 THEN
   RAISE EXCEPTION 'Club B can read Club A entries';
 END IF;
END $$;
RESET ROLE;
SELECT 'PHASE28_COMPETITION_REGISTRATION_PASSED: duplicate, license, athlete status, age, gender, weight, competition state, capacity and club isolation' AS verdict;
