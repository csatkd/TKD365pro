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

const rawConnection = process.env.SUPABASE_DB_URL;
if (!rawConnection) {
  console.error("SUPABASE_DB_URL is required for weigh-in sync checks.");
  process.exit(2);
}

const connection = parseConnectionString(rawConnection);
if (!connection) {
  console.error("SUPABASE_DB_URL must be a PostgreSQL connection URI.");
  process.exit(2);
}

const sql = String.raw`\set ON_ERROR_STOP on
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.competitions c
    CROSS JOIN public.clubs cl
    WHERE NOT EXISTS (
      SELECT 1 FROM public.athlete_weigh_ins wi
      WHERE wi.competition_id = c.id
        AND NULLIF(BTRIM(COALESCE(wi.license_no, '')), '') IS NULL
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.kyorugi_registrations kr
      WHERE kr.competition_id = c.id
        AND NULLIF(BTRIM(COALESCE(kr.athlete_license, '')), '') IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'A competition and club without empty-license weigh-ins are required for this check.';
  END IF;
END $$;

SELECT c.id::text AS competition_id,
       c.name AS competition_name,
       COALESCE(c.comp_type::text, 'Kyorugi') AS competition_type,
       c.date_start::text AS competition_date,
       COALESCE(c.location, '') AS competition_location,
       cl.id::text AS club_id
FROM public.competitions c
CROSS JOIN (SELECT id FROM public.clubs ORDER BY id LIMIT 1) cl
WHERE NOT EXISTS (
        SELECT 1 FROM public.athlete_weigh_ins wi
        WHERE wi.competition_id = c.id
          AND NULLIF(BTRIM(COALESCE(wi.license_no, '')), '') IS NULL
      )
  AND NOT EXISTS (
        SELECT 1 FROM public.kyorugi_registrations kr
        WHERE kr.competition_id = c.id
          AND NULLIF(BTRIM(COALESCE(kr.athlete_license, '')), '') IS NULL
      )
ORDER BY c.date_start DESC NULLS LAST
LIMIT 1
\gset

SELECT replace(gen_random_uuid()::text, '-', '') AS test_suffix \gset

INSERT INTO public.kyorugi_age_weight_templates (
  name, age_group, gender, weight_min, weight_max, age_min, age_max,
  description, is_official, is_active, sort_order
)
VALUES (
  'ROLLBACK-WEIGH-IN-' || :'test_suffix',
  'Senior',
  'H',
  60.5,
  60.5,
  NULL,
  NULL,
  'Temporary weigh-in trigger check; rolled back',
  false,
  true,
  -2147483648
)
RETURNING id::text AS test_template_id \gset

INSERT INTO public.athletes (name, license_no, club_id, gender, date_of_birth, weight, status)
VALUES (
  'Rollback weigh-in passed ' || :'test_suffix',
  'SYNC-' || :'test_suffix' || '-PASS',
  :'club_id',
  'H',
  DATE '1990-01-01',
  60.5,
  'actif'
)
RETURNING id::text AS passed_athlete_id \gset

INSERT INTO public.athletes (name, license_no, club_id, gender, date_of_birth, weight, status)
VALUES (
  'Rollback weigh-in failed ' || :'test_suffix',
  'SYNC-' || :'test_suffix' || '-FAILED',
  :'club_id',
  'H',
  DATE '1990-01-01',
  80,
  'actif'
)
RETURNING id::text AS failed_athlete_id \gset

INSERT INTO public.athletes (name, license_no, club_id, gender, date_of_birth, weight, status)
VALUES (
  'Rollback weigh-in absent ' || :'test_suffix',
  'SYNC-' || :'test_suffix' || '-ABSENT',
  :'club_id',
  'H',
  DATE '1990-01-01',
  60.5,
  'actif'
)
RETURNING id::text AS absent_athlete_id \gset

INSERT INTO public.athletes (name, license_no, club_id, gender, date_of_birth, weight, status)
VALUES (
  'Rollback weigh-in empty license ' || :'test_suffix',
  'SYNC-' || :'test_suffix' || '-EMPTY',
  :'club_id',
  'H',
  DATE '1990-01-01',
  60.5,
  'actif'
)
RETURNING id::text AS empty_athlete_id \gset

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name, competition_type, competition_date,
  location, category, category_name, weight_category, discipline,
  entry_status, admin_approval_status, payment_status
)
VALUES (
  :'passed_athlete_id', :'competition_id', :'competition_name', :'competition_type',
  NULLIF(:'competition_date', '')::date, :'competition_location', 'Initial', 'Initial',
  'Initial', 'Kyorugi', 'pending', 'pending', 'unpaid'
)
RETURNING id::text AS passed_entry_id \gset

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name, competition_type, competition_date,
  location, category, category_name, weight_category, discipline,
  entry_status, admin_approval_status, payment_status
)
VALUES (
  :'failed_athlete_id', :'competition_id', :'competition_name', :'competition_type',
  NULLIF(:'competition_date', '')::date, :'competition_location', 'Initial', 'Initial',
  'Initial', 'Kyorugi', 'pending', 'pending', 'unpaid'
)
RETURNING id::text AS failed_entry_id \gset

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name, competition_type, competition_date,
  location, category, category_name, weight_category, discipline,
  entry_status, admin_approval_status, payment_status
)
VALUES (
  :'absent_athlete_id', :'competition_id', :'competition_name', :'competition_type',
  NULLIF(:'competition_date', '')::date, :'competition_location', 'Initial', 'Initial',
  'Initial', 'Kyorugi', 'pending', 'pending', 'unpaid'
)
RETURNING id::text AS absent_entry_id \gset

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name, competition_type, competition_date,
  location, category, category_name, weight_category, discipline,
  entry_status, admin_approval_status, payment_status
)
VALUES (
  :'empty_athlete_id', :'competition_id', :'competition_name', :'competition_type',
  NULLIF(:'competition_date', '')::date, :'competition_location', 'Initial', 'Initial',
  'Initial', 'Kyorugi', 'pending', 'pending', 'unpaid'
)
RETURNING id::text AS empty_entry_id \gset

INSERT INTO public.kyorugi_registrations (
  competition_id, athlete_id, club_name, registrant_type, athlete_name, athlete_license,
  athlete_gender, weight_category, age_category, belt_grade, registration_status, payment_status
)
SELECT :'competition_id', a.id, 'Rollback sync test', 'individual', a.name, a.license_no,
       'H', 'Initial', 'Senior', '1er Dan', 'pending', 'en_attente'
FROM public.athletes a
WHERE a.id = :'passed_athlete_id'
RETURNING id::text AS passed_kyorugi_id \gset

INSERT INTO public.kyorugi_registrations (
  competition_id, athlete_id, club_name, registrant_type, athlete_name, athlete_license,
  athlete_gender, weight_category, age_category, belt_grade, registration_status, payment_status
)
SELECT :'competition_id', a.id, 'Rollback sync test', 'individual', a.name, '',
       'H', 'Initial', 'Senior', '1er Dan', 'pending', 'en_attente'
FROM public.athletes a
WHERE a.id = :'empty_athlete_id'
RETURNING id::text AS empty_kyorugi_id \gset

INSERT INTO public.athlete_weigh_ins (
  competition_id, athlete_id, license_no, athlete_name, club, gender, age_group,
  declared_weight, measured_weight, category_name, weigh_in_status, weigh_in_time,
  official_name, notes
)
SELECT :'competition_id', a.id, a.license_no, a.name, 'Rollback sync test', 'H', 'Senior',
       60.5, 60.5, 'Initial', 'passed', now(), 'Supabase trigger check', 'rolled back'
FROM public.athletes a
WHERE a.id = :'passed_athlete_id'
RETURNING id::text AS passed_weigh_in_id \gset

INSERT INTO public.athlete_weigh_ins (
  competition_id, athlete_id, license_no, athlete_name, club, gender, age_group,
  declared_weight, measured_weight, category_name, weigh_in_status, weigh_in_time,
  official_name, notes
)
SELECT :'competition_id', a.id, a.license_no, a.name, 'Rollback sync test', 'H', 'Senior',
       80, 80, 'Initial', 'failed', now(), 'Supabase trigger check', 'rolled back'
FROM public.athletes a
WHERE a.id = :'failed_athlete_id'
RETURNING id::text AS failed_weigh_in_id \gset

INSERT INTO public.athlete_weigh_ins (
  competition_id, athlete_id, license_no, athlete_name, club, gender, age_group,
  declared_weight, measured_weight, category_name, weigh_in_status, weigh_in_time,
  official_name, notes
)
SELECT :'competition_id', a.id, a.license_no, a.name, 'Rollback sync test', 'H', 'Senior',
       60.5, NULL, 'Initial', 'absent', now(), 'Supabase trigger check', 'rolled back'
FROM public.athletes a
WHERE a.id = :'absent_athlete_id'
RETURNING id::text AS absent_weigh_in_id \gset

INSERT INTO public.athlete_weigh_ins (
  competition_id, athlete_id, license_no, athlete_name, club, gender, age_group,
  declared_weight, measured_weight, category_name, weigh_in_status, weigh_in_time,
  official_name, notes
)
SELECT :'competition_id', a.id, '', a.name, 'Rollback sync test', 'H', 'Senior',
       60.5, 60.5, 'Initial', 'passed', now(), 'Supabase trigger check', 'rolled back'
FROM public.athletes a
WHERE a.id = :'empty_athlete_id'
RETURNING id::text AS empty_weigh_in_id \gset

SELECT CASE WHEN EXISTS (
  SELECT 1 FROM public.athlete_competition_entries e
  WHERE e.id = :'passed_entry_id'
    AND e.weigh_in_status = 'passed'
    AND e.weigh_in_measured_weight = 60.5
    AND e.weigh_in_id = :'passed_weigh_in_id'
    AND e.weigh_in_at IS NOT NULL
) THEN 'PASS|passed weigh-in updates competition entry'
  ELSE 'FAIL|passed weigh-in updates competition entry' END;

SELECT CASE WHEN EXISTS (
  SELECT 1 FROM public.kyorugi_registrations r
  WHERE r.id = :'passed_kyorugi_id'
    AND r.weight_category = 'ROLLBACK-WEIGH-IN-' || :'test_suffix'
    AND r.age_category = 'Senior'
    AND r.registration_status = 'approved'
) THEN 'PASS|passed weigh-in assigns Kyorugi category'
  ELSE 'FAIL|passed weigh-in assigns Kyorugi category' END;

SELECT CASE WHEN EXISTS (
  SELECT 1 FROM public.athlete_competition_entries e
  WHERE e.id = :'failed_entry_id'
    AND e.weigh_in_status = 'failed'
    AND e.weigh_in_measured_weight = 80
    AND e.entry_status = 'rejected'
    AND e.admin_approval_status = 'rejected'
    AND e.rejection_reason LIKE 'Pesée hors catégorie%'
) THEN 'PASS|failed weigh-in rejects competition entry'
  ELSE 'FAIL|failed weigh-in rejects competition entry' END;

SELECT CASE WHEN EXISTS (
  SELECT 1 FROM public.athlete_competition_entries e
  WHERE e.id = :'absent_entry_id'
    AND e.weigh_in_status = 'absent'
    AND e.entry_status = 'rejected'
    AND e.admin_approval_status = 'rejected'
    AND e.rejection_reason = 'Athlète absent à la pesée.'
) THEN 'PASS|absent weigh-in rejects competition entry'
  ELSE 'FAIL|absent weigh-in rejects competition entry' END;

SELECT CASE WHEN EXISTS (
  SELECT 1 FROM public.athlete_competition_entries e
  WHERE e.id = :'empty_entry_id'
    AND e.weigh_in_status = 'passed'
    AND e.weigh_in_measured_weight = 60.5
    AND e.weigh_in_id = :'empty_weigh_in_id'
) THEN 'PASS|empty-license weigh-in matches competition entry by athlete id'
  ELSE 'FAIL|empty-license weigh-in matches competition entry by athlete id' END;

SELECT CASE WHEN EXISTS (
  SELECT 1 FROM public.kyorugi_registrations r
  WHERE r.id = :'empty_kyorugi_id'
    AND r.weight_category = 'ROLLBACK-WEIGH-IN-' || :'test_suffix'
    AND r.age_category = 'Senior'
    AND r.registration_status = 'approved'
) THEN 'PASS|empty-license weigh-in matches Kyorugi entry by athlete id'
  ELSE 'FAIL|empty-license weigh-in matches Kyorugi entry by athlete id' END;

ROLLBACK;
SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM public.athlete_competition_entries WHERE id = :'passed_entry_id'
) THEN 'PASS|all weigh-in test rows rolled back'
  ELSE 'FAIL|all weigh-in test rows rolled back' END;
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
  const safeStderr = stderr
    .replaceAll(connection.password, "[redacted]")
    .replaceAll(rawConnection, "[redacted]");
  console.error("Supabase weigh-in sync checks could not complete.");
  if (safeStderr.trim()) console.error(safeStderr.trim());
  process.exit(result.status ?? 1);
}

const checks = stdout.trim().split(/\r?\n/).filter(Boolean);
const failed = checks.filter((line) => line.startsWith("FAIL|"));
const expectedChecks = [
  "passed weigh-in updates competition entry",
  "passed weigh-in assigns Kyorugi category",
  "failed weigh-in rejects competition entry",
  "absent weigh-in rejects competition entry",
  "empty-license weigh-in matches competition entry by athlete id",
  "empty-license weigh-in matches Kyorugi entry by athlete id",
  "all weigh-in test rows rolled back",
];
const observedLabels = new Set(checks.map((line) => line.split("|", 2)[1]));
const missingChecks = expectedChecks.filter((label) => !observedLabels.has(label));
const triggerFailureNotices = stderr
  .split(/\r?\n/)
  .filter((line) => /NOTICE:\s*(?:fn_sync_weigh_in_to_registration failed|Auto bracket assignment failed)/i.test(line))
  .map((line) => line.replaceAll(connection.password, "[redacted]").replaceAll(rawConnection, "[redacted]"));

for (const line of checks) {
  const [status, label] = line.split("|", 2);
  console.log(`${status === "PASS" ? "PASS" : "FAIL"} ${label}`);
}

if (triggerFailureNotices.length) {
  console.error("Weigh-in trigger failure NOTICE:");
  for (const notice of triggerFailureNotices) console.error(notice);
  process.exitCode = 1;
}

if (missingChecks.length) {
  console.error("Required weigh-in sync checks were missing:");
  for (const label of missingChecks) console.error(`- ${label}`);
  process.exitCode = 1;
}

console.log(`\n${checks.filter((line) => line.startsWith("PASS|")).length}/${checks.length} weigh-in sync checks passed; all test rows were rolled back.`);
if (checks.length === 0 || failed.length) process.exitCode = 1;
