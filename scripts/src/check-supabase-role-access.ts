import { spawnSync } from "node:child_process";
import process from "node:process";

type ConnectionParts = {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
};

function parseConnectionString(value: string): ConnectionParts | undefined {
  // Use the last @ so passwords containing @ still split at the host boundary.
  const match = value.match(/^postgres(?:ql)?:\/\/(.+)@([^@/]+)\/([^?]+)(?:\?.*)?$/);
  if (!match) return undefined;
  const colon = match[1].indexOf(":");
  if (colon < 1) return undefined;
  const [host, port = "5432"] = match[2].split(":");
  return {
    host,
    port,
    user: match[1].slice(0, colon),
    password: match[1].slice(colon + 1),
    database: decodeURIComponent(match[3]),
  };
}

const rawConnection = process.env.SUPABASE_DB_URL;
if (!rawConnection) {
  console.error("SUPABASE_DB_URL is required for role-based RLS checks.");
  process.exit(2);
}

const connection = parseConnectionString(rawConnection);
if (!connection) {
  console.error("SUPABASE_DB_URL must be a PostgreSQL connection URI.");
  process.exit(2);
}

const sql = String.raw`\set ON_ERROR_STOP on
BEGIN;

-- Test identities are selected from existing accounts, but all fixture edits
-- and inserts stay inside this transaction and are rolled back at the end.
SET LOCAL session_replication_role = replica;
SELECT id AS club_a_id FROM public.clubs ORDER BY id LIMIT 1 \gset
SELECT id AS club_b_id FROM public.clubs WHERE id <> :'club_a_id' ORDER BY id LIMIT 1 \gset
SELECT id AS club_user_a1 FROM public.user_profiles WHERE role = 'club' ORDER BY id LIMIT 1 \gset
SELECT id AS club_user_a2 FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 1 LIMIT 1 \gset
SELECT id AS club_user_b FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 2 LIMIT 1 \gset
SELECT id AS coach_test_user FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 3 LIMIT 1 \gset
SELECT id AS unlinked_club_user FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 4 LIMIT 1 \gset
SELECT id AS athlete_user FROM public.user_profiles WHERE role = 'athlete' ORDER BY id LIMIT 1 \gset
SELECT id AS federation_user FROM public.user_profiles WHERE role = 'federation' AND is_active = true ORDER BY id LIMIT 1 \gset
SELECT id AS event_id FROM public.tkd_events ORDER BY id LIMIT 1 \gset

UPDATE public.user_profiles SET club_id = :'club_a_id' WHERE id IN (:'club_user_a1', :'club_user_a2');
UPDATE public.user_profiles SET club_id = :'club_b_id' WHERE id = :'club_user_b';
UPDATE public.user_profiles SET role = 'coach', club_id = :'club_a_id' WHERE id = :'coach_test_user';
UPDATE public.user_profiles SET club_id = NULL WHERE id = :'unlinked_club_user';

INSERT INTO public.athletes (name, license_no, club_id, user_id, is_public, status)
VALUES (
  'RLS test athlete A',
  'RLS-' || replace(gen_random_uuid()::text, '-', ''),
  :'club_a_id',
  :'athlete_user',
  true,
  'actif'
)
RETURNING id AS athlete_a_id \gset

INSERT INTO public.athletes (name, license_no, club_id, is_public, status)
VALUES ('RLS test athlete B', 'RLS-' || replace(gen_random_uuid()::text, '-', ''), :'club_b_id', false, 'actif')
RETURNING id AS athlete_b_id \gset

INSERT INTO public.coach_athlete_roster (coach_id, athlete_id, is_active)
VALUES (:'coach_test_user', :'athlete_a_id', true);
INSERT INTO public.coach_athlete_roster (coach_id, athlete_id, is_active)
VALUES (:'club_user_b', :'athlete_b_id', true);

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_name, medical_cert_url, payment_proof_url,
  submitted_by_user_id, submitted_by_role
)
VALUES (
  :'athlete_a_id', 'RLS test competition A', 'private-medical-a', 'private-payment-a',
  :'athlete_user', 'athlete'
)
RETURNING id AS entry_a_id \gset
INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_name, medical_cert_url, payment_proof_url
)
VALUES (:'athlete_b_id', 'RLS test competition B', 'private-medical-b', 'private-payment-b')
RETURNING id AS entry_b_id \gset
INSERT INTO public.athletes (name, license_no, club, ligue, status)
VALUES ('RLS test unlinked athlete', 'RLS-' || replace(gen_random_uuid()::text, '-', ''), 'RLS unlinked', 'RLS', 'actif')
RETURNING id AS unlinked_athlete_id \gset
INSERT INTO public.athlete_competition_entries (athlete_id, competition_name)
VALUES (:'unlinked_athlete_id', 'RLS unlinked competition')
RETURNING id AS unlinked_entry_id \gset

INSERT INTO public.event_registrations (
  event_id, registrant_type, user_id, full_name, email, club_name,
  club_link_verified_at, club_link_verified_by
)
SELECT :'event_id', 'athlete', :'athlete_user', 'RLS test registrant A',
       'rls-a@example.invalid', c.name, now(), :'federation_user'
FROM public.clubs c WHERE c.id = :'club_a_id'
RETURNING id AS registration_a_id \gset
INSERT INTO public.event_registrations (
  event_id, registrant_type, user_id, full_name, email, club_name,
  club_link_verified_at, club_link_verified_by
)
SELECT :'event_id', 'athlete', :'club_user_b', 'RLS test registrant B',
       'rls-b@example.invalid', c.name, now(), :'federation_user'
FROM public.clubs c WHERE c.id = :'club_b_id'
RETURNING id AS registration_b_id \gset
INSERT INTO public.event_registrations (event_id, registrant_type, full_name, email, club_name)
SELECT :'event_id', 'athlete', 'RLS unlinked registrant', 'rls-unlinked@example.invalid', c.name
FROM public.clubs c WHERE c.id = :'club_a_id'
RETURNING id AS unlinked_registration_id \gset

INSERT INTO public.participation_fees (event_id, athlete_id, user_id, club_id, label)
VALUES (:'event_id', :'athlete_a_id', :'athlete_user', :'club_a_id', 'RLS test fee A')
RETURNING id AS fee_a_id \gset
INSERT INTO public.participation_fees (event_id, athlete_id, user_id, club_id, label)
VALUES (:'event_id', :'athlete_b_id', :'club_user_b', :'club_b_id', 'RLS test fee B')
RETURNING id AS fee_b_id \gset
INSERT INTO public.participation_fees (event_id, label)
VALUES (:'event_id', 'RLS unlinked fee')
RETURNING id AS unlinked_fee_id \gset
INSERT INTO public.public_registrations (role, full_name, email, user_id, club_id)
VALUES ('athlete', 'RLS unlinked public request', 'rls-public-unlinked@example.invalid', :'athlete_user', :'club_a_id')
RETURNING id AS unlinked_public_registration_id \gset

INSERT INTO public.club_competition_dossiers (club_id, submitted_by, club_name)
VALUES (:'club_a_id', :'club_user_a1', 'RLS temporary test')
RETURNING id AS dossier_a_id \gset

INSERT INTO public.club_registration_participants (dossier_id)
VALUES (:'dossier_a_id');
SET LOCAL session_replication_role = origin;

-- Athlete: own profile and own private athlete record only.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'athlete_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own profile' ELSE 'FAIL|athlete reads own profile' END
FROM public.user_profiles WHERE id = :'athlete_user';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another profile' ELSE 'FAIL|athlete cannot read another profile' END
FROM public.user_profiles WHERE id = :'club_user_a1';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own private record' ELSE 'FAIL|athlete reads own private record' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another private record' ELSE 'FAIL|athlete cannot read another private record' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own competition entry' ELSE 'FAIL|athlete reads own competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another competition entry' ELSE 'FAIL|athlete cannot read another competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own event registration' ELSE 'FAIL|athlete reads own event registration' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another user''s event registration' ELSE 'FAIL|athlete cannot read another user''s event registration' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own participation fee' ELSE 'FAIL|athlete reads own participation fee' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read another user''s participation fee' ELSE 'FAIL|athlete cannot read another user''s participation fee' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|athlete reads own public registration' ELSE 'FAIL|athlete reads own public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';
DO $$
DECLARE
  registration_id uuid;
  blocked boolean := false;
BEGIN
  SELECT id INTO registration_id FROM public.public_registrations
  WHERE email = 'rls-public-unlinked@example.invalid';
  BEGIN
    UPDATE public.public_registrations
    SET club_link_verified_at = now(), club_link_verified_by = auth.uid()
    WHERE id = registration_id;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Athlete marked a public club link as verified'; END IF;
END $$;
SELECT 'PASS|athlete cannot verify a public club link';
INSERT INTO public.athlete_competition_entries (athlete_id, competition_name, submitted_by_user_id, submitted_by_role)
VALUES (:'athlete_a_id', 'RLS athlete submission', :'athlete_user', 'athlete');
INSERT INTO public.event_registrations (event_id, user_id, full_name, email)
VALUES (:'event_id', :'athlete_user', 'RLS athlete submission', 'rls-athlete@example.invalid');
INSERT INTO public.participation_fees (event_id, athlete_id, user_id, club_id, label)
VALUES (:'event_id', :'athlete_a_id', :'athlete_user', :'club_a_id', 'RLS athlete fee submission');
SELECT 'PASS|athlete can submit own registration and fee';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|athlete cannot read a club dossier' ELSE 'FAIL|athlete cannot read a club dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';

-- A club account may see its own profile and club dossier, not another user's.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads own profile only' ELSE 'FAIL|club reads own profile only' END
FROM public.user_profiles WHERE id IN (:'club_user_a1', :'club_user_a2', :'club_user_b');
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads its dossier' ELSE 'FAIL|club reads its dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads its participant rows' ELSE 'FAIL|club reads its participant rows' END
FROM public.club_registration_participants WHERE dossier_id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads athletes in its club' ELSE 'FAIL|club reads athletes in its club' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club athlete' ELSE 'FAIL|club cannot read another club athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads own event registration' ELSE 'FAIL|club reads own event registration' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club registration' ELSE 'FAIL|club cannot read another club registration' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an unverified exact club-name registration' ELSE 'FAIL|club cannot read an unverified exact club-name registration' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads own competition entry' ELSE 'FAIL|club reads own competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club entry' ELSE 'FAIL|club cannot read another club entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an entry for an unlinked athlete' ELSE 'FAIL|club cannot read an entry for an unlinked athlete' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club reads own participation fee' ELSE 'FAIL|club reads own participation fee' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read another club fee' ELSE 'FAIL|club cannot read another club fee' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an unlinked fee' ELSE 'FAIL|club cannot read an unlinked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot read an unverified claimed public-registration club' ELSE 'FAIL|club cannot read an unverified claimed public-registration club' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';
WITH changed AS (
  UPDATE public.public_registrations SET club_id = :'club_a_id'
  WHERE id = :'unlinked_public_registration_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot assign a public registration to itself' ELSE 'FAIL|club cannot assign a public registration to itself' END
FROM changed;
INSERT INTO public.athlete_competition_entries (athlete_id, competition_name, submitted_by_user_id, submitted_by_role)
VALUES (:'athlete_a_id', 'RLS club submission', :'club_user_a1', 'club');
INSERT INTO public.event_registrations (event_id, registrant_type, user_id, full_name, email, club_name)
SELECT :'event_id', 'athlete', :'club_user_a1', 'RLS club submission',
       'rls-club@example.invalid', c.name
FROM public.clubs c WHERE c.id = :'club_a_id';
DO $$
DECLARE
  registration_id uuid;
  blocked boolean := false;
BEGIN
  SELECT id INTO registration_id FROM public.event_registrations
  WHERE email = 'rls-club@example.invalid';
  BEGIN
    UPDATE public.event_registrations
    SET club_link_verified_at = now(), club_link_verified_by = auth.uid()
    WHERE id = registration_id;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club marked an event registration link as verified'; END IF;
END $$;
SELECT 'PASS|club cannot verify an event registration club link';
INSERT INTO public.participation_fees (event_id, athlete_id, club_id, label)
VALUES (:'event_id', :'athlete_a_id', :'club_a_id', 'RLS club fee submission');
SELECT 'PASS|club can submit own registrations and fee';
WITH changed AS (
  UPDATE public.event_registrations SET notes = notes WHERE id = :'registration_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update own registration' ELSE 'FAIL|club can update own registration' END FROM changed;
WITH changed AS (
  UPDATE public.event_registrations SET notes = notes WHERE id = :'registration_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot update another registration' ELSE 'FAIL|club cannot update another registration' END FROM changed;
WITH changed AS (
  UPDATE public.athlete_competition_entries SET notes = notes WHERE id = :'entry_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update own competition entry' ELSE 'FAIL|club can update own competition entry' END FROM changed;
WITH changed AS (
  UPDATE public.athlete_competition_entries SET notes = notes WHERE id = :'entry_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot update another competition entry' ELSE 'FAIL|club cannot update another competition entry' END FROM changed;
WITH changed AS (
  UPDATE public.participation_fees SET notes = notes WHERE id = :'fee_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update own participation fee' ELSE 'FAIL|club can update own participation fee' END FROM changed;
WITH changed AS (
  UPDATE public.participation_fees SET notes = notes WHERE id = :'fee_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot update another participation fee' ELSE 'FAIL|club cannot update another participation fee' END FROM changed;
WITH changed AS (
  UPDATE public.clubs SET city = city WHERE id = :'club_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can edit its own club' ELSE 'FAIL|club can edit its own club' END FROM changed;
WITH changed AS (
  UPDATE public.clubs SET city = city WHERE id = :'club_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|club cannot edit another club' ELSE 'FAIL|club cannot edit another club' END FROM changed;
WITH changed AS (
  UPDATE public.user_profiles SET full_name = full_name WHERE id = auth.uid() RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|club can update safe own profile fields' ELSE 'FAIL|club can update safe own profile fields' END FROM changed;
DO $$
DECLARE
  blocked boolean := false;
  changed_rows integer := 0;
BEGIN
  BEGIN
    UPDATE public.user_profiles SET role = 'federation' WHERE id = auth.uid();
    GET DIAGNOSTICS changed_rows = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked OR changed_rows <> 0 THEN
    RAISE EXCEPTION 'Expected non-staff role changes to be blocked';
  END IF;
END $$;
SELECT 'PASS|club cannot promote its own profile';
DO $$
DECLARE
  blocked boolean := false;
  changed_rows integer := 0;
  other_club_id uuid;
BEGIN
  SELECT id INTO other_club_id FROM public.clubs
  WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  BEGIN
    UPDATE public.user_profiles SET club_id = other_club_id WHERE id = auth.uid();
    GET DIAGNOSTICS changed_rows = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked OR changed_rows <> 0 THEN
    RAISE EXCEPTION 'Expected club accounts to be unable to choose their own club';
  END IF;
END $$;
SELECT 'PASS|club cannot assign itself to another club';
DO $$
DECLARE
  blocked boolean := false;
  other_club_id uuid;
  other_athlete_id uuid;
BEGIN
  SELECT id INTO other_club_id FROM public.clubs
  WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  SELECT id INTO other_athlete_id FROM public.athletes
  WHERE name = 'RLS test athlete B' LIMIT 1;
  BEGIN
    INSERT INTO public.athlete_competition_entries (athlete_id, competition_name)
    VALUES (other_athlete_id, 'RLS forbidden entry');
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted an entry for another club'; END IF;
END $$;
SELECT 'PASS|club cannot insert another club entry';
DO $$
DECLARE
  blocked boolean := false;
  other_club_name text;
  event_id uuid;
BEGIN
  SELECT c.name INTO other_club_name FROM public.clubs c
  WHERE c.id <> public.ap_current_club_id() ORDER BY c.id LIMIT 1;
  SELECT e.id INTO event_id FROM public.tkd_events e ORDER BY e.id LIMIT 1;
  BEGIN
    INSERT INTO public.event_registrations (event_id, full_name, email, club_name)
    VALUES (event_id, 'RLS forbidden registration', 'rls-forbidden@example.invalid', other_club_name);
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a registration for another club'; END IF;
END $$;
SELECT 'PASS|club cannot insert another club registration';
DO $$
DECLARE
  blocked boolean := false;
  other_club_id uuid;
  other_athlete_id uuid;
BEGIN
  SELECT id INTO other_club_id FROM public.clubs
  WHERE id <> public.ap_current_club_id() ORDER BY id LIMIT 1;
  SELECT id INTO other_athlete_id FROM public.athletes
  WHERE name = 'RLS test athlete B' LIMIT 1;
  BEGIN
    INSERT INTO public.participation_fees (athlete_id, club_id, label)
    VALUES (other_athlete_id, other_club_id, 'RLS forbidden fee');
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club inserted a fee for another club'; END IF;
END $$;
SELECT 'PASS|club cannot insert another club fee';

-- A second club account in the same club can share its dossier; a different
-- club account cannot see or mutate the dossier or its participant rows.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a2', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads dossier' ELSE 'FAIL|same-club user reads dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads registration' ELSE 'FAIL|same-club user reads registration' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads payment' ELSE 'FAIL|same-club user reads payment' END
FROM public.participation_fees WHERE id = :'fee_a_id';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_b', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read dossier' ELSE 'FAIL|other club cannot read dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read dossier participants' ELSE 'FAIL|other club cannot read dossier participants' END
FROM public.club_registration_participants WHERE dossier_id = :'dossier_a_id';
WITH changed AS (
  UPDATE public.club_competition_dossiers SET notes = notes WHERE id = :'dossier_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot edit dossier' ELSE 'FAIL|other club cannot edit dossier' END FROM changed;
WITH changed AS (
  UPDATE public.athletes SET name = name WHERE id = :'athlete_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot edit athlete record' ELSE 'FAIL|other club cannot edit athlete record' END FROM changed;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club reads own event registration' ELSE 'FAIL|other club reads own event registration' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read first club registration' ELSE 'FAIL|other club cannot read first club registration' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club reads own competition entry' ELSE 'FAIL|other club reads own competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read first club entry' ELSE 'FAIL|other club cannot read first club entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|other club reads own payment' ELSE 'FAIL|other club reads own payment' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read first club payment' ELSE 'FAIL|other club cannot read first club payment' END
FROM public.participation_fees WHERE id = :'fee_a_id';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'unlinked_club_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read registrations' ELSE 'FAIL|unlinked club cannot read registrations' END
FROM public.event_registrations WHERE id IN (:'registration_a_id', :'registration_b_id');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read athlete records' ELSE 'FAIL|unlinked club cannot read athlete records' END
FROM public.athletes WHERE id IN (:'athlete_a_id', :'athlete_b_id');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read competition entries' ELSE 'FAIL|unlinked club cannot read competition entries' END
FROM public.athlete_competition_entries WHERE id IN (:'entry_a_id', :'entry_b_id');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|unlinked club cannot read payments' ELSE 'FAIL|unlinked club cannot read payments' END
FROM public.participation_fees WHERE id IN (:'fee_a_id', :'fee_b_id');

-- The coach sees only rostered athletes and cannot take over another coach's
-- entries. The fixture coach is temporary and no account change is committed.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'coach_test_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads assigned athlete' ELSE 'FAIL|coach reads assigned athlete' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read unassigned athlete' ELSE 'FAIL|coach cannot read unassigned athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads assigned competition entry' ELSE 'FAIL|coach reads assigned competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read unassigned competition entry' ELSE 'FAIL|coach cannot read unassigned competition entry' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read club payment details' ELSE 'FAIL|coach cannot read club payment details' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads own roster row' ELSE 'FAIL|coach reads own roster row' END
FROM public.coach_athlete_roster WHERE coach_id = :'coach_test_user';
WITH changed AS (
  UPDATE public.coach_athlete_roster SET notes = notes WHERE coach_id = :'coach_test_user' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach can update own roster row' ELSE 'FAIL|coach can update own roster row' END FROM changed;
WITH changed AS (
  UPDATE public.coach_athlete_roster SET notes = notes WHERE coach_id = :'club_user_b' RETURNING id
)
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot update another roster' ELSE 'FAIL|coach cannot update another roster' END FROM changed;
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads own profile' ELSE 'FAIL|coach reads own profile' END
FROM public.user_profiles WHERE id = :'coach_test_user';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read another profile' ELSE 'FAIL|coach cannot read another profile' END
FROM public.user_profiles WHERE id = :'club_user_b';

-- Inactive federation profiles must not be able to perform the assignment.
RESET ROLE;
SELECT is_active AS coach_was_active FROM public.user_profiles WHERE id = :'coach_test_user' \gset
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
UPDATE public.user_profiles SET role = 'federation', is_active = false WHERE id = :'coach_test_user';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'coach_test_user', true) AS claim \gset
SELECT CASE WHEN public.is_staff_user() = false
  THEN 'PASS|inactive federation account is not staff'
  ELSE 'FAIL|inactive federation account is not staff'
END;
WITH changed AS (
  UPDATE public.user_profiles SET club_id = :'club_b_id'
  WHERE id = :'unlinked_club_user' RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|inactive federation cannot assign a club account'
  ELSE 'FAIL|inactive federation cannot assign a club account'
END FROM changed;

-- Federal staff can read profiles and dossiers across clubs.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
UPDATE public.user_profiles
SET role = 'coach', is_active = :'coach_was_active'::boolean
WHERE id = :'coach_test_user';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another profile' ELSE 'FAIL|federation reads another profile' END
FROM public.user_profiles WHERE id = :'club_user_b';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another club dossier' ELSE 'FAIL|federation reads another club dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another club athlete' ELSE 'FAIL|federation reads another club athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 2 THEN 'PASS|federation reads registrations across clubs' ELSE 'FAIL|federation reads registrations across clubs' END
FROM public.event_registrations WHERE id IN (:'registration_a_id', :'registration_b_id');
SELECT CASE WHEN count(*) = 2 THEN 'PASS|federation reads competition entries across clubs' ELSE 'FAIL|federation reads competition entries across clubs' END
FROM public.athlete_competition_entries WHERE id IN (:'entry_a_id', :'entry_b_id');
SELECT CASE WHEN count(*) = 2 THEN 'PASS|federation reads payments across clubs' ELSE 'FAIL|federation reads payments across clubs' END
FROM public.participation_fees WHERE id IN (:'fee_a_id', :'fee_b_id');
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an unlinked public registration' ELSE 'FAIL|federation reads an unlinked public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an unlinked event registration' ELSE 'FAIL|federation reads an unlinked event registration' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an entry for an unlinked athlete' ELSE 'FAIL|federation reads an entry for an unlinked athlete' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads an unlinked fee' ELSE 'FAIL|federation reads an unlinked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';

UPDATE public.event_registrations
SET user_id = :'athlete_user',
    club_name = (SELECT name FROM public.clubs WHERE id = :'club_a_id'),
    club_link_verified_at = now(),
    club_link_verified_by = :'federation_user'
WHERE id = :'unlinked_registration_id';
UPDATE public.athletes SET club_id = :'club_a_id' WHERE id = :'unlinked_athlete_id';
UPDATE public.participation_fees
SET athlete_id = :'athlete_a_id', club_id = :'club_a_id'
WHERE id = :'unlinked_fee_id';
UPDATE public.public_registrations
SET club_id = :'club_a_id',
    club_link_verified_at = now(),
    club_link_verified_by = :'federation_user'
WHERE id = :'unlinked_public_registration_id';

WITH assigned AS (
  UPDATE public.user_profiles
  SET club_id = :'club_a_id'
  WHERE id = :'unlinked_club_user' AND role = 'club'
  RETURNING id, club_id
)
SELECT CASE WHEN count(*) = 1 AND bool_and(club_id = :'club_a_id')
  THEN 'PASS|active federation can assign an unlinked club account'
  ELSE 'FAIL|active federation can assign an unlinked club account'
END FROM assigned;
WITH corrected AS (
  UPDATE public.user_profiles
  SET club_id = :'club_b_id'
  WHERE id = :'unlinked_club_user' AND role = 'club'
  RETURNING id, club_id
)
SELECT CASE WHEN count(*) = 1 AND bool_and(club_id = :'club_b_id')
  THEN 'PASS|active federation can correct the club account assignment'
  ELSE 'FAIL|active federation can correct the club account assignment'
END FROM corrected;
WITH changed AS (
  UPDATE public.user_profiles SET role = 'coach' WHERE id = :'club_user_b' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can update another profile' ELSE 'FAIL|federation can update another profile' END
FROM changed;
WITH changed AS (
  UPDATE public.club_competition_dossiers SET notes = notes WHERE id = :'dossier_a_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can update another club dossier' ELSE 'FAIL|federation can update another club dossier' END
FROM changed;
WITH changed AS (
  UPDATE public.clubs SET city = city WHERE id = :'club_b_id' RETURNING id
)
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation can update another club' ELSE 'FAIL|federation can update another club' END
FROM changed;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'unlinked_club_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club athletes' ELSE 'FAIL|newly assigned club account reads its club athletes' END
FROM public.athletes WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club athletes' ELSE 'FAIL|newly assigned club account cannot read another club athletes' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club registrations' ELSE 'FAIL|newly assigned club account reads its club registrations' END
FROM public.event_registrations WHERE id = :'registration_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club registrations' ELSE 'FAIL|newly assigned club account cannot read another club registrations' END
FROM public.event_registrations WHERE id = :'registration_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club competition entries' ELSE 'FAIL|newly assigned club account reads its club competition entries' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club competition entries' ELSE 'FAIL|newly assigned club account cannot read another club competition entries' END
FROM public.athlete_competition_entries WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|newly assigned club account reads its club payments' ELSE 'FAIL|newly assigned club account reads its club payments' END
FROM public.participation_fees WHERE id = :'fee_b_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|newly assigned club account cannot read another club payments' ELSE 'FAIL|newly assigned club account cannot read another club payments' END
FROM public.participation_fees WHERE id = :'fee_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked event registration' ELSE 'FAIL|other club cannot read the newly linked event registration' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked competition entry' ELSE 'FAIL|other club cannot read the newly linked competition entry' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked fee' ELSE 'FAIL|other club cannot read the newly linked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|other club cannot read the newly linked public registration' ELSE 'FAIL|other club cannot read the newly linked public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a1', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked event registration' ELSE 'FAIL|assigned club reads the newly linked event registration' END
FROM public.event_registrations WHERE id = :'unlinked_registration_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked competition entry' ELSE 'FAIL|assigned club reads the newly linked competition entry' END
FROM public.athlete_competition_entries WHERE id = :'unlinked_entry_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked fee' ELSE 'FAIL|assigned club reads the newly linked fee' END
FROM public.participation_fees WHERE id = :'unlinked_fee_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|assigned club reads the newly linked public registration' ELSE 'FAIL|assigned club reads the newly linked public registration' END
FROM public.public_registrations WHERE id = :'unlinked_public_registration_id';

RESET ROLE;
SET LOCAL session_replication_role = replica;
SET LOCAL ROLE anon;
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous users cannot read athlete rows directly' ELSE 'FAIL|anonymous users cannot read athlete rows directly' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|anonymous users can read the safe public athlete profile' ELSE 'FAIL|anonymous users can read the safe public athlete profile' END
FROM public.public_athlete_profiles WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|public profile omits private athlete fields' ELSE 'FAIL|public profile omits private athlete fields' END
FROM public.public_athlete_profiles
WHERE id = :'athlete_a_id'
  AND to_jsonb(public_athlete_profiles) ?| ARRAY[
    'license_no', 'email', 'phone', 'address', 'date_of_birth',
    'emergency_contact_name', 'emergency_contact_phone',
    'emergency_contact_relation', 'certificate_urls', 'license_status',
    'insurance_provider', 'federation_notes', 'reviewed_by',
    'national_id', 'medical_notes', 'user_id'
  ];
SELECT CASE WHEN count(*) = 0 THEN 'PASS|private athlete profiles are absent from the public directory' ELSE 'FAIL|private athlete profiles are absent from the public directory' END
FROM public.public_athlete_profiles WHERE id = :'athlete_b_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|public view returns public competition result' ELSE 'FAIL|public view returns public competition result' END
FROM public.public_athlete_competition_results WHERE id = :'entry_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|public view omits medical and payment proofs' ELSE 'FAIL|public view omits medical and payment proofs' END
FROM public.public_athlete_competition_results
WHERE id = :'entry_a_id'
  AND (to_jsonb(public_athlete_competition_results) ? 'medical_cert_url'
       OR to_jsonb(public_athlete_competition_results) ? 'payment_proof_url');
SELECT CASE WHEN count(*) = 0 THEN 'PASS|anonymous users cannot read private entry table' ELSE 'FAIL|anonymous users cannot read private entry table' END
FROM public.athlete_competition_entries WHERE id = :'entry_b_id';
INSERT INTO public.event_registrations (event_id, registrant_type, full_name, email)
VALUES (:'event_id', 'athlete', 'RLS public submission', 'rls-public@example.invalid');
SELECT 'PASS|public registration form can still submit';

RESET ROLE;
ROLLBACK;
`;

const result = spawnSync(
  "psql",
  ["-X", "-qAt", "-F", "|", "-v", "ON_ERROR_STOP=1", "-f", "-"],
  {
    input: sql,
    encoding: "utf8",
    env: {
      ...process.env,
      PGHOST: connection.host,
      PGPORT: connection.port,
      PGUSER: connection.user,
      PGPASSWORD: connection.password,
      PGDATABASE: connection.database,
      PGSSLMODE: "require",
    },
  },
);

if (result.status !== 0) {
  const stderr = (result.stderr ?? "")
    .replaceAll(connection.password, "[redacted]")
    .replaceAll(rawConnection, "[redacted]");
  console.error("Supabase role-access checks could not complete.");
  if (stderr.trim()) console.error(stderr.trim());
  process.exit(result.status ?? 1);
}

const checks = (result.stdout ?? "").trim().split(/\r?\n/).filter(Boolean);
const failed = checks.filter((line) => line.startsWith("FAIL|"));
const passed = checks.filter((line) => line.startsWith("PASS|"));
for (const line of checks) {
  const [status, label] = line.split("|", 2);
  console.log(`${status === "PASS" ? "PASS" : "FAIL"} ${label}`);
}
console.log(`\n${passed.length}/${checks.length} role-access checks passed; all temporary rows were rolled back.`);
if (checks.length === 0 || failed.length) process.exitCode = 1;
