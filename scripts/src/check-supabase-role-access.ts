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
SELECT id AS club_a_id FROM public.clubs ORDER BY id LIMIT 1 \gset
SELECT id AS club_b_id FROM public.clubs WHERE id <> :'club_a_id' ORDER BY id LIMIT 1 \gset
SELECT id AS club_user_a1 FROM public.user_profiles WHERE role = 'club' ORDER BY id LIMIT 1 \gset
SELECT id AS club_user_a2 FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 1 LIMIT 1 \gset
SELECT id AS club_user_b FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 2 LIMIT 1 \gset
SELECT id AS coach_test_user FROM public.user_profiles WHERE role = 'club' ORDER BY id OFFSET 3 LIMIT 1 \gset
SELECT id AS athlete_user FROM public.user_profiles WHERE role = 'athlete' ORDER BY id LIMIT 1 \gset
SELECT id AS federation_user FROM public.user_profiles WHERE role = 'federation' ORDER BY id LIMIT 1 \gset

UPDATE public.user_profiles SET club_id = :'club_a_id' WHERE id IN (:'club_user_a1', :'club_user_a2');
UPDATE public.user_profiles SET club_id = :'club_b_id' WHERE id = :'club_user_b';
UPDATE public.user_profiles SET role = 'coach', club_id = :'club_a_id' WHERE id = :'coach_test_user';

INSERT INTO public.athletes (name, license_no, club_id, user_id, is_public)
VALUES ('RLS test athlete A', 'RLS-' || replace(gen_random_uuid()::text, '-', ''), :'club_a_id', :'athlete_user', false)
RETURNING id AS athlete_a_id \gset

INSERT INTO public.athletes (name, license_no, club_id, is_public)
VALUES ('RLS test athlete B', 'RLS-' || replace(gen_random_uuid()::text, '-', ''), :'club_b_id', false)
RETURNING id AS athlete_b_id \gset

INSERT INTO public.coach_athlete_roster (coach_id, athlete_id, is_active)
VALUES (:'coach_test_user', :'athlete_a_id', true);
INSERT INTO public.coach_athlete_roster (coach_id, athlete_id, is_active)
VALUES (:'club_user_b', :'athlete_b_id', true);

INSERT INTO public.club_competition_dossiers (club_id, submitted_by, club_name)
VALUES (:'club_a_id', :'club_user_a1', 'RLS temporary test')
RETURNING id AS dossier_a_id \gset

INSERT INTO public.club_registration_participants (dossier_id)
VALUES (:'dossier_a_id');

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

-- A second club account in the same club can share its dossier; a different
-- club account cannot see or mutate the dossier or its participant rows.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'club_user_a2', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|same-club user reads dossier' ELSE 'FAIL|same-club user reads dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';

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

-- The coach sees only rostered athletes and cannot take over another coach's
-- entries. The fixture coach is temporary and no account change is committed.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'coach_test_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|coach reads assigned athlete' ELSE 'FAIL|coach reads assigned athlete' END
FROM public.athletes WHERE id = :'athlete_a_id';
SELECT CASE WHEN count(*) = 0 THEN 'PASS|coach cannot read unassigned athlete' ELSE 'FAIL|coach cannot read unassigned athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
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

-- Federal staff can read profiles and dossiers across clubs.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another profile' ELSE 'FAIL|federation reads another profile' END
FROM public.user_profiles WHERE id = :'club_user_b';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another club dossier' ELSE 'FAIL|federation reads another club dossier' END
FROM public.club_competition_dossiers WHERE id = :'dossier_a_id';
SELECT CASE WHEN count(*) = 1 THEN 'PASS|federation reads another club athlete' ELSE 'FAIL|federation reads another club athlete' END
FROM public.athletes WHERE id = :'athlete_b_id';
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
