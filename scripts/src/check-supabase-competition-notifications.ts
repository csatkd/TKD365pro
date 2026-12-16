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

function redactSecrets(text: string, connection: ConnectionParts, rawConnection: string): string {
  return text
    .replaceAll(connection.password, "[redacted]")
    .replaceAll(rawConnection, "[redacted]");
}

const rawConnection = process.env.SUPABASE_DB_URL;
if (!rawConnection) {
  console.error("SUPABASE_DB_URL is required for competition notification trigger checks.");
  process.exit(2);
}

const connection = parseConnectionString(rawConnection);
if (!connection) {
  console.error("SUPABASE_DB_URL must be a PostgreSQL connection URI.");
  process.exit(2);
}

const sql = String.raw`\set ON_ERROR_STOP on
SET client_min_messages TO notice;

BEGIN;

SELECT replace(gen_random_uuid()::text, '-', '') AS test_suffix \gset

-- Seed temporary users for every notified role so the check does not depend on
-- pre-existing accounts for any role (e.g. coach). handle_new_user() creates
-- the corresponding public.user_profiles rows automatically; everything rolls back.
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  gen_random_uuid(),
  'rollback-notify-federation-' || :'test_suffix' || '@example.invalid',
  jsonb_build_object('role', 'federation', 'full_name', 'Rollback Notify Federation')
)
RETURNING id::text AS federation_user_id \gset

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  gen_random_uuid(),
  'rollback-notify-athlete-' || :'test_suffix' || '@example.invalid',
  jsonb_build_object('role', 'athlete', 'full_name', 'Rollback Notify Athlete')
)
RETURNING id::text AS athlete_user_id \gset

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  gen_random_uuid(),
  'rollback-notify-club-' || :'test_suffix' || '@example.invalid',
  jsonb_build_object('role', 'club', 'full_name', 'Rollback Notify Club')
)
RETURNING id::text AS club_user_id \gset

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  gen_random_uuid(),
  'rollback-notify-coach-' || :'test_suffix' || '@example.invalid',
  jsonb_build_object('role', 'coach', 'full_name', 'Rollback Notify Coach')
)
RETURNING id::text AS coach_user_id \gset

SELECT
  (SELECT count(*) FROM public.user_profiles WHERE role::text = 'federation' AND id IS NOT NULL) AS federation_count,
  (SELECT count(*) FROM public.user_profiles WHERE role::text = 'athlete' AND id IS NOT NULL) AS athlete_count,
  (SELECT count(*) FROM public.user_profiles WHERE role::text = 'club' AND id IS NOT NULL) AS club_count,
  (SELECT count(*) FROM public.user_profiles WHERE role::text = 'coach' AND id IS NOT NULL) AS coach_count
\gset

SELECT CASE WHEN
  EXISTS (SELECT 1 FROM public.user_profiles WHERE id = :'federation_user_id' AND role::text = 'federation')
  AND EXISTS (SELECT 1 FROM public.user_profiles WHERE id = :'athlete_user_id' AND role::text = 'athlete')
  AND EXISTS (SELECT 1 FROM public.user_profiles WHERE id = :'club_user_id' AND role::text = 'club')
  AND EXISTS (SELECT 1 FROM public.user_profiles WHERE id = :'coach_user_id' AND role::text = 'coach')
THEN 'PASS|temporary role fixtures created'
ELSE 'FAIL|temporary role fixtures created' END;

-- Phase 1: INSERT competition with initial status 'à venir'
INSERT INTO public.competitions (name, comp_type, status, date_start, location)
VALUES (
  'Rollback Notification Check ' || :'test_suffix',
  'Kyorugi',
  'à venir',
  CURRENT_DATE::text,
  'Rollback Test Venue'
)
RETURNING id::text AS comp_id, name AS comp_name \gset

SELECT CASE WHEN
  (
    SELECT count(*) = :federation_count
       AND count(DISTINCT user_id) = :federation_count
       AND bool_or(user_id = :'federation_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'medium'
      AND role_target = 'federation'
      AND title = 'Nouvelle compétition créée'
      AND action_url = '/competitions'
      AND is_read = false
      AND is_dismissed = false
  )
THEN 'PASS|insert competition notifies federation role'
ELSE 'FAIL|insert competition notifies federation role' END;

SELECT CASE WHEN NOT EXISTS (
  SELECT 1
  FROM public.notifications
  WHERE source_type = 'competitions'
    AND source_id = :'comp_id'
    AND role_target IN ('athlete', 'club', 'coach')
)
THEN 'PASS|insert competition does not notify athlete, club, or coach'
ELSE 'FAIL|insert competition does not notify athlete, club, or coach' END;

SELECT CASE WHEN NOT EXISTS (
  SELECT 1
  FROM public.staff_competition_alerts
  WHERE competition_id = :'comp_id'
)
THEN 'PASS|insert competition does not create staff alerts'
ELSE 'FAIL|insert competition does not create staff alerts' END;

-- Phase 2: Transition 'à venir' -> 'en cours'
UPDATE public.competitions
SET status = 'en cours'
WHERE id = :'comp_id';

SELECT CASE WHEN
  (
    SELECT count(*) = :athlete_count
       AND count(DISTINCT user_id) = :athlete_count
       AND bool_or(user_id = :'athlete_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'high'
      AND role_target = 'athlete'
      AND title = 'Compétition en cours — ' || :'comp_name'
      AND action_url = '/competition-outcomes'
  )
THEN 'PASS|en cours transition notifies athlete role'
ELSE 'FAIL|en cours transition notifies athlete role' END;

SELECT CASE WHEN
  (
    SELECT count(*) = :club_count
       AND count(DISTINCT user_id) = :club_count
       AND bool_or(user_id = :'club_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'high'
      AND role_target = 'club'
      AND title = 'Compétition en cours — ' || :'comp_name'
      AND action_url = '/competition-results'
  )
THEN 'PASS|en cours transition notifies club role'
ELSE 'FAIL|en cours transition notifies club role' END;

SELECT CASE WHEN
  (
    SELECT count(*) = :coach_count
       AND count(DISTINCT user_id) = :coach_count
       AND bool_or(user_id = :'coach_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'high'
      AND role_target = 'coach'
      AND title = 'Compétition en cours — ' || :'comp_name'
      AND action_url = '/competition-results'
  )
THEN 'PASS|en cours transition notifies coach role'
ELSE 'FAIL|en cours transition notifies coach role' END;

SELECT CASE WHEN
  (
    SELECT count(*) = 1
    FROM public.staff_competition_alerts
    WHERE competition_id = :'comp_id'
      AND alert_type = 'competition_status'
      AND severity = 'info'
      AND title = 'Compétition en cours — ' || :'comp_name'
      AND target_roles = ARRAY['club', 'coach', 'federation', 'ligue']
  )
THEN 'PASS|en cours transition creates staff competition alert'
ELSE 'FAIL|en cours transition creates staff competition alert' END;

-- Phase 3: Transition 'en cours' -> 'terminée'
UPDATE public.competitions
SET status = 'terminée'
WHERE id = :'comp_id';

SELECT CASE WHEN
  (
    SELECT count(*) = :athlete_count
       AND count(DISTINCT user_id) = :athlete_count
       AND bool_or(user_id = :'athlete_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'medium'
      AND role_target = 'athlete'
      AND title = 'Résultats disponibles — ' || :'comp_name'
      AND action_url = '/competition-outcomes'
  )
THEN 'PASS|terminée transition notifies athlete role'
ELSE 'FAIL|terminée transition notifies athlete role' END;

SELECT CASE WHEN
  (
    SELECT count(*) = :club_count
       AND count(DISTINCT user_id) = :club_count
       AND bool_or(user_id = :'club_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'medium'
      AND role_target = 'club'
      AND title = 'Compétition terminée — ' || :'comp_name'
      AND action_url = '/competition-results'
  )
THEN 'PASS|terminée transition notifies club role'
ELSE 'FAIL|terminée transition notifies club role' END;

SELECT CASE WHEN
  (
    SELECT count(*) = :coach_count
       AND count(DISTINCT user_id) = :coach_count
       AND bool_or(user_id = :'coach_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'medium'
      AND role_target = 'coach'
      AND title = 'Compétition terminée — ' || :'comp_name'
      AND action_url = '/competition-results'
  )
THEN 'PASS|terminée transition notifies coach role'
ELSE 'FAIL|terminée transition notifies coach role' END;

SELECT CASE WHEN
  (SELECT count(*) FROM public.staff_competition_alerts WHERE competition_id = :'comp_id') = 1
THEN 'PASS|terminée transition does not create extra staff alerts'
ELSE 'FAIL|terminée transition does not create extra staff alerts' END;

-- Phase 4: Transition 'terminée' -> 'à venir' (exercises UPDATE branch for 'à venir')
UPDATE public.competitions
SET status = 'à venir'
WHERE id = :'comp_id';

SELECT CASE WHEN
  (
    SELECT count(*) = :athlete_count
       AND count(DISTINCT user_id) = :athlete_count
       AND bool_or(user_id = :'athlete_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'high'
      AND role_target = 'athlete'
      AND title = 'Inscriptions ouvertes — ' || :'comp_name'
      AND action_url = '/competition-entry'
  )
THEN 'PASS|à venir transition notifies athlete role'
ELSE 'FAIL|à venir transition notifies athlete role' END;

SELECT CASE WHEN
  (
    SELECT count(*) = :club_count
       AND count(DISTINCT user_id) = :club_count
       AND bool_or(user_id = :'club_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'high'
      AND role_target = 'club'
      AND title = 'Inscriptions ouvertes — ' || :'comp_name'
      AND action_url = '/club-competition-registration'
  )
THEN 'PASS|à venir transition notifies club role'
ELSE 'FAIL|à venir transition notifies club role' END;

SELECT CASE WHEN
  (
    SELECT count(*) = :coach_count
       AND count(DISTINCT user_id) = :coach_count
       AND bool_or(user_id = :'coach_user_id')
    FROM public.notifications
    WHERE source_type = 'competitions'
      AND source_id = :'comp_id'
      AND type = 'competition'
      AND priority = 'high'
      AND role_target = 'coach'
      AND title = 'Inscriptions ouvertes — ' || :'comp_name'
      AND action_url = '/competition-results'
  )
THEN 'PASS|à venir transition notifies coach role'
ELSE 'FAIL|à venir transition notifies coach role' END;

SELECT CASE WHEN
  (SELECT count(*) FROM public.staff_competition_alerts WHERE competition_id = :'comp_id') = 1
THEN 'PASS|à venir transition does not create extra staff alerts'
ELSE 'FAIL|à venir transition does not create extra staff alerts' END;

ROLLBACK;

SELECT CASE WHEN
  NOT EXISTS (SELECT 1 FROM public.competitions WHERE id = :'comp_id')
  AND NOT EXISTS (SELECT 1 FROM public.notifications WHERE source_id = :'comp_id')
  AND NOT EXISTS (SELECT 1 FROM public.staff_competition_alerts WHERE competition_id = :'comp_id')
  AND NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id IN (:'federation_user_id', :'athlete_user_id', :'club_user_id', :'coach_user_id')
  )
THEN 'PASS|all competition notification test rows rolled back'
ELSE 'FAIL|all competition notification test rows rolled back' END;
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

const stdout = result.stdout ?? "";
const stderr = result.stderr ?? "";

if (result.error || result.status !== 0) {
  const safeStderr = redactSecrets(stderr, connection, rawConnection);
  console.error("Supabase competition notification trigger checks could not complete.");
  if (result.error) {
    console.error(redactSecrets(result.error.message, connection, rawConnection));
  }
  if (safeStderr.trim()) console.error(safeStderr.trim());
  process.exit(result.status ?? 1);
}

const checks = stdout.trim().split(/\r?\n/).filter(Boolean);
const failed = checks.filter((line) => line.startsWith("FAIL|"));
const expectedChecks = [
  "temporary role fixtures created",
  "insert competition notifies federation role",
  "insert competition does not notify athlete, club, or coach",
  "insert competition does not create staff alerts",
  "en cours transition notifies athlete role",
  "en cours transition notifies club role",
  "en cours transition notifies coach role",
  "en cours transition creates staff competition alert",
  "terminée transition notifies athlete role",
  "terminée transition notifies club role",
  "terminée transition notifies coach role",
  "terminée transition does not create extra staff alerts",
  "à venir transition notifies athlete role",
  "à venir transition notifies club role",
  "à venir transition notifies coach role",
  "à venir transition does not create extra staff alerts",
  "all competition notification test rows rolled back",
];

const observedLabels = new Set(checks.map((line) => line.split("|", 2)[1]));
const missingChecks = expectedChecks.filter((label) => !observedLabels.has(label));
const noticeLines = stderr
  .split(/\r?\n/)
  .filter((line) => /\bNOTICE:/i.test(line))
  .map((line) => redactSecrets(line, connection, rawConnection));

for (const line of checks) {
  const [status, label] = line.split("|", 2);
  console.log(`${status === "PASS" ? "PASS" : "FAIL"} ${label}`);
}

if (noticeLines.length) {
  console.error("Unexpected PostgreSQL NOTICE emitted during competition notification check:");
  for (const notice of noticeLines) console.error(notice);
  process.exitCode = 1;
}

if (missingChecks.length) {
  console.error("Required competition notification checks were missing:");
  for (const label of missingChecks) console.error(`- ${label}`);
  process.exitCode = 1;
}

const passedCount = checks.filter((line) => line.startsWith("PASS|")).length;
console.log(
  `\n${passedCount}/${checks.length} competition notification trigger checks passed; all test rows were rolled back.`,
);
if (checks.length === 0 || failed.length) process.exitCode = 1;
