import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
    user: decodeURIComponent(match[1].slice(0, colon)),
    password: decodeURIComponent(match[1].slice(colon + 1)),
    database: decodeURIComponent(match[3]),
  };
}

const rawConnection = process.env.SUPABASE_DB_URL;
if (!rawConnection) {
  console.error("SUPABASE_DB_URL is required for the rollback-only Kyorugi lifecycle check.");
  process.exit(2);
}

const connection = parseConnectionString(rawConnection);
if (!connection) {
  console.error("SUPABASE_DB_URL must be a PostgreSQL connection URI.");
  process.exit(2);
}

const medalRefreshMigrationSql = readFileSync(
  new URL("../../supabase/fixes/20261224_allow_published_medal_refresh.sql", import.meta.url),
  "utf8",
);

// This integration check deliberately uses one transaction and always rolls it
// back. It exercises live database triggers/RPCs; route-specific transition
// prerequisites are covered by test:competition-lifecycle.
const sql = String.raw`\set ON_ERROR_STOP on
BEGIN;

${medalRefreshMigrationSql}

CREATE OR REPLACE FUNCTION pg_temp.assert_true(p_condition boolean, p_message text)
RETURNS void
LANGUAGE plpgsql
AS $assert$
BEGIN
  IF NOT COALESCE(p_condition, false) THEN
    RAISE EXCEPTION 'ASSERTION FAILED: %', p_message;
  END IF;
END;
$assert$;

CREATE OR REPLACE FUNCTION pg_temp.capture_sqlstate(p_statement text)
RETURNS text
LANGUAGE plpgsql
AS $capture$
DECLARE
  v_state text;
BEGIN
  EXECUTE p_statement;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
  RETURN v_state;
END;
$capture$;

CREATE OR REPLACE FUNCTION pg_temp.assert_rejected(
  p_statement text,
  p_expected_state text,
  p_message text
)
RETURNS void
LANGUAGE plpgsql
AS $rejected$
DECLARE
  v_actual_state text;
BEGIN
  v_actual_state := pg_temp.capture_sqlstate(p_statement);
  IF v_actual_state IS DISTINCT FROM p_expected_state THEN
    RAISE EXCEPTION 'ASSERTION FAILED: % (expected SQLSTATE %, got %)',
      p_message, p_expected_state, COALESCE(v_actual_state, 'statement succeeded');
  END IF;
END;
$rejected$;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE role::text = 'federation' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'An active federation profile is required for this rollback-only integration check.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.arbiters) THEN
    RAISE EXCEPTION 'An arbiter record is required for the rollback-only schedule fixture.';
  END IF;
END
$preflight$;

SELECT id::text AS federation_user
FROM public.user_profiles
WHERE role::text = 'federation' AND is_active = true
ORDER BY id
LIMIT 1
\gset

SELECT id::text AS arbiter_id
FROM public.arbiters
ORDER BY id
LIMIT 1
\gset

SELECT replace(gen_random_uuid()::text, '-', '') AS test_suffix
\gset
SELECT 'Rollback Kyorugi ' || :'test_suffix' AS competition_name
\gset
SELECT 'ROLLBACK-KYORUGI-' || :'test_suffix' AS category_name
\gset

-- Skip unrelated notification triggers while creating disposable base fixtures.
SET LOCAL session_replication_role = replica;

INSERT INTO public.competitions (name, comp_type, date_start, location)
VALUES (:'competition_name', 'Kyorugi', to_char(CURRENT_DATE, 'YYYY-MM-DD'), 'Transaction de test')
RETURNING id::text AS competition_id
\gset

INSERT INTO public.competition_workflow_states (competition_id, phase)
VALUES (:'competition_id', 'draft');

INSERT INTO public.kyorugi_age_weight_templates (
  name, age_group, gender, weight_min, weight_max, age_min, age_max,
  description, is_official, is_active, sort_order
)
VALUES (
  :'category_name', 'Senior', 'H', 60.5, 60.5, NULL, NULL,
  'Temporary Kyorugi lifecycle fixture; rolled back', false, true, -2147483648
);

INSERT INTO public.athletes (name, license_no, club, gender, date_of_birth, weight, status)
VALUES
  ('Rollback rouge ' || :'test_suffix', 'ROLLBACK-' || :'test_suffix' || '-R', 'Club de test', 'H', DATE '1990-01-01', '60.5', 'actif')
RETURNING id::text AS red_athlete_id
\gset

INSERT INTO public.athletes (name, license_no, club, gender, date_of_birth, weight, status)
VALUES
  ('Rollback bleu ' || :'test_suffix', 'ROLLBACK-' || :'test_suffix' || '-B', 'Club de test', 'H', DATE '1991-01-01', '60.5', 'actif')
RETURNING id::text AS blue_athlete_id
\gset

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name, competition_type, competition_date,
  location, category, category_name, weight_category, discipline,
  entry_status, admin_approval_status, payment_status, weigh_in_status
)
VALUES (
  :'red_athlete_id', :'competition_id', :'competition_name', 'Kyorugi',
  to_char(CURRENT_DATE, 'YYYY-MM-DD'), 'Transaction de test',
  'Initial', 'Initial', 'Initial', 'Kyorugi',
  'pending', 'pending', 'paid', NULL
)
RETURNING id::text AS red_entry_id
\gset

INSERT INTO public.athlete_competition_entries (
  athlete_id, competition_id, competition_name, competition_type, competition_date,
  location, category, category_name, weight_category, discipline,
  entry_status, admin_approval_status, payment_status, weigh_in_status
)
VALUES (
  :'blue_athlete_id', :'competition_id', :'competition_name', 'Kyorugi',
  to_char(CURRENT_DATE, 'YYYY-MM-DD'), 'Transaction de test',
  'Initial', 'Initial', 'Initial', 'Kyorugi',
  'pending', 'pending', 'paid', NULL
)
RETURNING id::text AS blue_entry_id
\gset

INSERT INTO public.kyorugi_registrations (
  competition_id, athlete_id, club_name, registrant_type, athlete_name, athlete_license,
  athlete_gender, weight_category, age_category, belt_grade, registration_status, payment_status
)
SELECT :'competition_id', a.id, 'Club de test', 'individual', a.name, a.license_no,
       'H', 'Initial', 'Senior', '1er Dan', 'pending', 'en_attente'
FROM public.athletes a
WHERE a.id = :'red_athlete_id'
RETURNING id::text AS red_registration_id
\gset

INSERT INTO public.kyorugi_registrations (
  competition_id, athlete_id, club_name, registrant_type, athlete_name, athlete_license,
  athlete_gender, weight_category, age_category, belt_grade, registration_status, payment_status
)
SELECT :'competition_id', a.id, 'Club de test', 'individual', a.name, a.license_no,
       'H', 'Initial', 'Senior', '1er Dan', 'pending', 'en_attente'
FROM public.athletes a
WHERE a.id = :'blue_athlete_id'
RETURNING id::text AS blue_registration_id
\gset

SET LOCAL session_replication_role = origin;

UPDATE public.athlete_competition_entries
SET admin_approval_status = 'approved', entry_status = 'approved'
WHERE competition_id = :'competition_id';

SELECT pg_temp.assert_true(
  (SELECT count(*) = 2
   FROM public.athlete_competition_entries
   WHERE competition_id = :'competition_id'
     AND discipline = 'Kyorugi'
     AND admin_approval_status = 'approved'
     AND (weigh_in_status IS NULL OR weigh_in_status <> 'passed')),
  'approved Kyorugi entries without a passed weigh-in remain blocked'
);
SELECT 'RESULT|PASS|approval is recorded and incomplete weigh-ins block the draw';

INSERT INTO public.athlete_weigh_ins (
  competition_id, athlete_id, license_no, athlete_name, club, gender, age_group,
  declared_weight, measured_weight, category_name, weigh_in_status, weigh_in_time,
  official_name, notes
)
SELECT :'competition_id', a.id, a.license_no, a.name, 'Club de test', 'H', 'Senior',
       60.5, 60.5, 'Initial', 'passed', now(), 'Supabase lifecycle test', 'rolled back'
FROM public.athletes a
WHERE a.id = :'red_athlete_id'
RETURNING id::text AS red_weigh_in_id
\gset

SELECT pg_temp.assert_true(
  (SELECT count(*) = 1
   FROM public.athlete_competition_entries
   WHERE competition_id = :'competition_id'
     AND admin_approval_status = 'approved'
     AND (weigh_in_status IS NULL OR weigh_in_status <> 'passed')),
  'one unweighed approved entry still blocks the draw'
);

INSERT INTO public.athlete_weigh_ins (
  competition_id, athlete_id, license_no, athlete_name, club, gender, age_group,
  declared_weight, measured_weight, category_name, weigh_in_status, weigh_in_time,
  official_name, notes
)
SELECT :'competition_id', a.id, a.license_no, a.name, 'Club de test', 'H', 'Senior',
       60.5, 60.5, 'Initial', 'passed', now(), 'Supabase lifecycle test', 'rolled back'
FROM public.athletes a
WHERE a.id = :'blue_athlete_id'
RETURNING id::text AS blue_weigh_in_id
\gset

SELECT pg_temp.assert_true(
  (SELECT count(*) = 2
   FROM public.athlete_competition_entries
   WHERE competition_id = :'competition_id'
     AND admin_approval_status = 'approved'
     AND weigh_in_status = 'passed'
     AND weigh_in_id IS NOT NULL
     AND weigh_in_at IS NOT NULL),
  'the weigh-in trigger synchronizes both approved entries'
);
SELECT 'RESULT|PASS|weigh-in records sync to approved competition entries';

INSERT INTO public.competition_categories (
  competition_id, name, comp_type, gender, age_group, weight_min, weight_max,
  weight_label, max_participants, bracket_type, is_active, category_difficulty
)
VALUES (
  :'competition_id', :'category_name', 'Kyorugi', 'H', 'Senior', 60.5, 60.5,
  '60.5 kg', 16, 'single_elimination', true, 'standard'
)
RETURNING id::text AS category_id
\gset

INSERT INTO public.kyorugi_categories (
  competition_id, name, gender, age_group, weight_min, weight_max
)
VALUES (
  :'competition_id', :'category_name', 'H', 'Senior', 60.5, 60.5
)
RETURNING id::text AS legacy_category_id
\gset

UPDATE public.athlete_competition_entries
SET category_id = :'category_id', category_name = :'category_name'
WHERE competition_id = :'competition_id';

UPDATE public.competition_workflow_states SET phase = 'open'
WHERE competition_id = :'competition_id';
UPDATE public.competition_workflow_states SET phase = 'closed'
WHERE competition_id = :'competition_id';
UPDATE public.competition_workflow_states SET phase = 'draws'
WHERE competition_id = :'competition_id';
SELECT gen_random_uuid()::text AS match_id,
       gen_random_uuid()::text AS scheduled_probe_id
\gset

INSERT INTO public.competition_brackets (
  competition_id, category_name, bracket_type, bracket_data, participants_count,
  is_generated, generated_by, publication_status, published_at, published_by
)
VALUES (
  :'competition_id', :'category_name', 'single_elimination',
  jsonb_build_object(
    'categoryName', :'category_name',
    'participants', jsonb_build_array(
      jsonb_build_object('athleteId', :'red_athlete_id', 'name', 'Rollback rouge ' || :'test_suffix'),
      jsonb_build_object('athleteId', :'blue_athlete_id', 'name', 'Rollback bleu ' || :'test_suffix')
    ),
    'matches', jsonb_build_array(
      jsonb_build_object('id', :'match_id', 'round', 'Finale',
        'redAthleteId', :'red_athlete_id', 'blueAthleteId', :'blue_athlete_id')
    )
  ),
  2, true, :'federation_user', 'published', now(), :'federation_user'
)
RETURNING id::text AS bracket_id
\gset

SELECT pg_temp.assert_true(
  (SELECT count(*) > 0 FROM public.competition_brackets
   WHERE competition_id = :'competition_id' AND publication_status = 'published'),
  'the published bracket is available before tatami scheduling'
);
UPDATE public.competition_workflow_states SET phase = 'tatami'
WHERE competition_id = :'competition_id';

INSERT INTO public.tatami_match_slots (
  competition_id, bracket_id, category_name, match_id,
  red_athlete, blue_athlete, round_name, tatami_number, scheduled_time
)
VALUES (
  :'competition_id', :'bracket_id', :'category_name', :'match_id',
  'Rollback rouge ' || :'test_suffix', 'Rollback bleu ' || :'test_suffix',
  'Finale', 1, now() + interval '1 hour'
)
RETURNING id::text AS slot_id
\gset

INSERT INTO public.arbiter_availability_slots (
  arbiter_id, competition_id, tatami_number, date_start, date_end, status, notes
)
VALUES (
  :'arbiter_id', :'competition_id', 1, now(), now() + interval '2 hours',
  'disponible', 'Synthetic availability fixture; rolled back'
);

SELECT COALESCE(pg_temp.capture_sqlstate(format(
  'INSERT INTO public.kyorugi_matches (id, competition_id, category_id, round_name, match_number, match_status) VALUES (%L::uuid, %L::uuid, %L::uuid, %L, 99, %L)',
  :'scheduled_probe_id', :'competition_id', :'legacy_category_id', 'Finale', 'scheduled'
)), '') AS scheduled_status_state
\gset

SELECT CASE
  WHEN :'scheduled_status_state' = '23514'
    THEN 'RESULT|WARN|the live Kyorugi match constraints reject scheduled status'
  WHEN :'scheduled_status_state' = ''
    THEN 'RESULT|PASS|the live Kyorugi match accepts scheduled status'
  ELSE 'RESULT|FAIL|unexpected status error while probing scheduled Kyorugi matches'
END;

DELETE FROM public.kyorugi_matches
WHERE id = :'scheduled_probe_id';

SELECT pg_temp.assert_rejected(
  format(
    'UPDATE public.tatami_match_slots SET slot_status = %L WHERE id = %L::uuid',
    'in_progress', :'slot_id'
  ),
  '55000',
  'a tatami slot cannot start before the scoring phase'
);
SELECT pg_temp.assert_true(
  (SELECT slot_status::text = 'scheduled'
   FROM public.tatami_match_slots WHERE id = :'slot_id'),
  'the slot remains scheduled before scoring'
);
SELECT 'RESULT|PASS|score entry is blocked before the scoring phase';

UPDATE public.competition_workflow_states SET phase = 'scoring'
WHERE competition_id = :'competition_id';

INSERT INTO public.kyorugi_matches (
  id, competition_id, category_id, round_name, match_number, tatami,
  red_athlete_id, red_name, red_club, red_score,
  blue_athlete_id, blue_name, blue_club, blue_score, match_status
)
VALUES (
  :'match_id', :'competition_id', :'legacy_category_id', 'Finale', 1, 1,
  :'red_athlete_id', 'Rollback rouge ' || :'test_suffix', 'Club de test', 0,
  :'blue_athlete_id', 'Rollback bleu ' || :'test_suffix', 'Club de test', 0, 'in_progress'
);

UPDATE public.tatami_match_slots SET slot_status = 'in_progress'
WHERE id = :'slot_id';

SELECT pg_temp.assert_rejected(
  format(
    'UPDATE public.competition_workflow_states SET phase = %L WHERE competition_id = %L::uuid',
    'results', :'competition_id'
  ),
  '23514',
  'results cannot close while a Kyorugi match is open'
);
SELECT pg_temp.assert_true(
  (SELECT phase = 'scoring' FROM public.competition_workflow_states
   WHERE competition_id = :'competition_id'),
  'the rejected transition leaves the competition in scoring'
);
SELECT 'RESULT|PASS|results cannot close while a Kyorugi match is open';

UPDATE public.kyorugi_matches
SET red_score = 8, blue_score = 3, winner_side = 'red', win_method = 'points',
    match_status = 'completed'
WHERE id = :'match_id';
UPDATE public.tatami_match_slots SET slot_status = 'completed'
WHERE id = :'slot_id';
UPDATE public.competition_workflow_states SET phase = 'results'
WHERE competition_id = :'competition_id';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true)
\gset
SELECT pg_temp.assert_true(public.is_staff_user(), 'active federation profile is recognized as staff');

INSERT INTO public.kyorugi_final_results (
  competition_id, registration_id, category_name, athlete_name, athlete_club,
  athlete_gender, weight_category, age_category, belt_grade,
  round1_score, total_score, final_rank, medal
)
SELECT :'competition_id', r.id, :'category_name', a.name, 'Club de test',
       'H', '60.5 kg', 'Senior', '1er Dan',
       CASE WHEN a.id = :'red_athlete_id' THEN 8 ELSE 3 END,
       CASE WHEN a.id = :'red_athlete_id' THEN 8 ELSE 3 END,
       CASE WHEN a.id = :'red_athlete_id' THEN 1 ELSE 2 END,
       CASE WHEN a.id = :'red_athlete_id' THEN 'gold' ELSE 'silver' END
FROM public.kyorugi_registrations r
JOIN public.athletes a ON a.id = r.athlete_id
WHERE r.competition_id = :'competition_id'
ORDER BY a.id;

INSERT INTO public.competition_final_results (
  competition_id, category_name, event_type, athlete_id, athlete_name,
  athlete_club, final_rank, medal, publish_status
)
SELECT :'competition_id', :'category_name', 'Kyorugi', NULL::uuid, a.name,
       'Club de test',
       CASE WHEN a.id = :'red_athlete_id' THEN 1 ELSE 2 END,
       CASE WHEN a.id = :'red_athlete_id' THEN 'gold' ELSE 'silver' END,
       'draft'
FROM public.athletes a
WHERE a.id IN (:'red_athlete_id', :'blue_athlete_id');

INSERT INTO public.director_results_approvals (
  competition_id, approval_status, director_notes, signature_hash, signed_at, signed_by
)
VALUES (
  :'competition_id', 'signed', 'Temporary signed approval fixture',
  'rollback-signature-' || :'test_suffix', now(), :'federation_user'
);

SELECT pg_temp.assert_rejected(
  format(
    'UPDATE public.competition_final_results SET publish_status = %L WHERE competition_id = %L::uuid',
    'published', :'competition_id'
  ),
  '23514',
  'final results cannot publish before the official phase'
);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM public.competition_final_results
   WHERE competition_id = :'competition_id' AND publish_status = 'draft'),
  'final results remain draft before official publication'
);
SELECT 'RESULT|PASS|final results cannot publish before the official phase';

SELECT pg_temp.assert_rejected(
  format(
    'SELECT public.snapshot_federation_ranking_points(%L::uuid)',
    :'competition_id'
  ),
  '22023',
  'ranking snapshots cannot run before official publication'
);
SELECT 'RESULT|PASS|ranking snapshots are blocked before official publication';

UPDATE public.competition_workflow_states SET phase = 'published'
WHERE competition_id = :'competition_id';

UPDATE public.competition_final_results
SET publish_status = 'published'
WHERE competition_id = :'competition_id' AND publish_status = 'draft';

SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM public.competition_final_results
   WHERE competition_id = :'competition_id' AND publish_status = 'published')
  AND (SELECT count(*) = 1
       AND min(gold_medals) = 1
       AND min(silver_medals) = 1
       AND min(total_medals) = 2
       FROM public.club_medal_leaderboard
       WHERE competition_id = :'competition_id'),
  'official publication updates final results and club medal totals'
);
SELECT 'RESULT|PASS|official publication updates final-result rows and club medals';

SELECT public.refresh_club_medal_leaderboard(:'competition_id'::uuid);
SELECT public.refresh_club_medal_leaderboard(:'competition_id'::uuid);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 1
       AND min(gold_medals) = 1
       AND min(silver_medals) = 1
       AND min(total_medals) = 2
       FROM public.club_medal_leaderboard
       WHERE competition_id = :'competition_id'),
  'retrying medal refresh after publication does not duplicate club totals'
);
SELECT 'RESULT|PASS|repeated club medal refresh remains idempotent after publication';
UPDATE public.director_results_approvals
SET published_at = now(), published_by = :'federation_user'
WHERE competition_id = :'competition_id';

SELECT pg_temp.capture_sqlstate(format(
  'SELECT public.snapshot_federation_ranking_points(%L::uuid)',
  :'competition_id'
)) AS first_snapshot_state
\gset
SELECT CASE
  WHEN :'first_snapshot_state' = ''
    THEN 'RESULT|PASS|federal ranking snapshot accepts linked Kyorugi athletes'
  WHEN :'first_snapshot_state' = '23503'
    THEN 'RESULT|WARN|ranking history rejects athlete-table IDs because its foreign key targets user profiles'
  ELSE 'RESULT|FAIL|unexpected error while creating the first federal ranking snapshot'
END;

-- Keep testing idempotency and archive handling after recording the live FK
-- mismatch. This nulls only disposable registrations; the transaction rolls
-- back, so this is not a production workaround.
RESET ROLE;
UPDATE public.kyorugi_registrations
SET athlete_id = NULL
WHERE competition_id = :'competition_id'
  AND :'first_snapshot_state' = '23503';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true)
\gset

SELECT public.snapshot_federation_ranking_points(:'competition_id'::uuid) AS first_snapshot_rows
\gset

SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM public.federation_ranking_points_history
   WHERE competition_id = :'competition_id' AND discipline = 'Kyorugi'),
  'both Kyorugi finalists receive one ranking snapshot row'
);
SELECT count(*)::text AS snapshot_count_before
FROM public.federation_ranking_points_history
WHERE competition_id = :'competition_id' AND discipline = 'Kyorugi'
\gset
SELECT COALESCE(sum(computed_points), 0)::text AS snapshot_points_before
FROM public.federation_ranking_points_history
WHERE competition_id = :'competition_id' AND discipline = 'Kyorugi'
\gset

SELECT public.snapshot_federation_ranking_points(:'competition_id'::uuid) AS repeated_snapshot_rows
\gset

SELECT pg_temp.assert_true(
  (SELECT count(*)::text = :'snapshot_count_before'
      AND COALESCE(sum(computed_points), 0)::text = :'snapshot_points_before'
   FROM public.federation_ranking_points_history
   WHERE competition_id = :'competition_id' AND discipline = 'Kyorugi'),
  'repeating the snapshot does not duplicate or alter saved ranking points'
);
SELECT 'RESULT|PASS|publication and repeated federal ranking snapshots are idempotent';

UPDATE public.competition_workflow_states
SET federal_ranking_snapshotted = true, federal_ranking_snapshotted_at = now()
WHERE competition_id = :'competition_id';

INSERT INTO public.competition_archive_snapshots (
  competition_id, archived_by, competition_name, competition_date_start,
  total_participants, total_categories, total_matches, total_medals_awarded,
  final_results_snapshot
)
VALUES (
  :'competition_id', :'federation_user', :'competition_name', CURRENT_DATE,
  2, 1, 1, 2,
  (SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.final_rank), '[]'::jsonb)
   FROM public.competition_final_results r
   WHERE r.competition_id = :'competition_id')
);

UPDATE public.competition_workflow_states SET phase = 'archived'
WHERE competition_id = :'competition_id';

SELECT pg_temp.assert_true(
  (SELECT phase = 'archived' FROM public.competition_workflow_states
   WHERE competition_id = :'competition_id')
  AND (SELECT count(*) = 1 FROM public.competition_archive_snapshots
       WHERE competition_id = :'competition_id'),
  'archive captures one immutable final-results snapshot'
);

RESET ROLE;
SELECT pg_temp.assert_rejected(
  format(
    'UPDATE public.kyorugi_matches SET red_score = 99 WHERE id = %L::uuid',
    :'match_id'
  ),
  '55000',
  'archived matches reject score changes'
);
SELECT pg_temp.assert_true(
  (SELECT red_score = 8 FROM public.kyorugi_matches WHERE id = :'match_id'),
  'archived match score remains unchanged'
);
SELECT 'RESULT|PASS|archived matches reject score changes';

ROLLBACK;
SELECT 'RESULT|PASS|all lifecycle fixtures were rolled back';
`;

const result = spawnSync("psql", ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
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
});

if (result.error || result.status !== 0) {
  console.error("Kyorugi lifecycle integration check failed; the open transaction was rolled back.");
  if (result.stderr?.trim()) console.error(result.stderr.trim());
  process.exit(result.status ?? 1);
}

const lines = (result.stdout ?? "").split(/\r?\n/).filter(Boolean);
const failures = lines.filter((line) => line.startsWith("RESULT|FAIL|"));
if (failures.length > 0) {
  console.error("Kyorugi lifecycle integration check reported failures:");
  for (const failure of failures) console.error(failure);
  process.exit(1);
}

const passes = lines.filter((line) => line.startsWith("RESULT|PASS|"));
const warnings = lines.filter((line) => line.startsWith("RESULT|WARN|"));
if (!lines.includes("RESULT|PASS|all lifecycle fixtures were rolled back")) {
  console.error("Kyorugi lifecycle integration check did not confirm transaction rollback.");
  process.exit(1);
}

console.log(
  warnings.length
    ? `Kyorugi lifecycle transaction completed with ${warnings.length} production-blocking finding(s); fixtures were rolled back.`
    : `Kyorugi lifecycle integration check passed (${passes.length} assertions).`,
);
for (const pass of passes) console.log(pass);
for (const warning of warnings) console.error(warning);
if (warnings.length > 0) process.exit(1);
