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
  console.error("SUPABASE_DB_URL is required for competition security checks.");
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

const sql = String.raw`\set ON_ERROR_STOP on
BEGIN;
${medalRefreshMigrationSql}
SET LOCAL session_replication_role = replica;

-- Fixtures are rolled back at the end. The test role must be able to assume
-- authenticated/anon so PostgreSQL evaluates the live RLS policies.
SELECT id AS athlete_user FROM public.user_profiles WHERE role = 'athlete' ORDER BY id LIMIT 1 \gset
SELECT id AS federation_user FROM public.user_profiles
 WHERE role = 'federation' AND is_active = true ORDER BY id LIMIT 1 \gset

INSERT INTO public.competitions (name, date_start)
VALUES ('RLS lifecycle results ' || gen_random_uuid(), CURRENT_DATE)
RETURNING id AS results_comp_id \gset
INSERT INTO public.competition_workflow_states (competition_id, phase)
VALUES (:'results_comp_id', 'results');
INSERT INTO public.competition_final_results (
  competition_id, category_name, event_type, athlete_name, athlete_club,
  final_rank, medal, publish_status
)
VALUES (
  :'results_comp_id', 'RLS Results Category', 'Kyorugi', 'RLS Results Athlete',
  'RLS Results Club', 1, 'gold', 'draft'
);
INSERT INTO public.competition_standings_publications (
  competition_id, category_key, category_label, status, is_frozen, standings
)
VALUES (
  :'results_comp_id', 'RLS-results-' || gen_random_uuid(), 'RLS draft category',
  'unfrozen', false, '[]'::jsonb
)
RETURNING id AS draft_category_id \gset

INSERT INTO public.competitions (name, date_start)
VALUES ('RLS lifecycle open ' || gen_random_uuid(), CURRENT_DATE)
RETURNING id AS open_comp_id \gset
INSERT INTO public.competition_workflow_states (competition_id, phase)
VALUES (:'open_comp_id', 'open');

INSERT INTO public.competitions (name, date_start)
VALUES ('RLS lifecycle published ' || gen_random_uuid(), CURRENT_DATE)
RETURNING id AS published_comp_id \gset
INSERT INTO public.competition_workflow_states (competition_id, phase)
VALUES (:'published_comp_id', 'published');
INSERT INTO public.competition_final_results (
  competition_id, category_name, event_type, athlete_name, athlete_club,
  final_rank, medal, publish_status
)
VALUES (
  :'published_comp_id', 'RLS Published Category', 'Kyorugi', 'RLS Published Athlete',
  'RLS Published Club', 1, 'gold', 'published'
);
INSERT INTO public.kyorugi_final_results (
  competition_id, registration_id, category_name, athlete_name, athlete_club,
  final_rank, medal
)
VALUES (
  :'published_comp_id', gen_random_uuid(), 'RLS Published Category',
  'RLS Published Athlete', 'RLS Published Club', 1, 'gold'
);
INSERT INTO public.competition_standings_publications (
  competition_id, category_key, category_label, status, standings
)
VALUES (
  :'published_comp_id', 'RLS-published-' || gen_random_uuid(), 'RLS published category',
  'published', '[]'::jsonb
)
RETURNING id AS published_category_id \gset

INSERT INTO public.competitions (name, date_start)
VALUES ('RLS lifecycle archive ' || gen_random_uuid(), CURRENT_DATE)
RETURNING id AS archive_comp_id \gset
INSERT INTO public.competition_workflow_states (competition_id, phase)
VALUES (:'archive_comp_id', 'published');
INSERT INTO public.competition_final_results (
  competition_id, category_name, event_type, athlete_name, athlete_club,
  final_rank, medal, publish_status
)
VALUES (
  :'archive_comp_id', 'RLS Archived Category', 'Kyorugi', 'RLS Archived Athlete',
  'RLS Archived Club', 1, 'gold', 'published'
)
RETURNING id AS archived_final_result_id \gset
INSERT INTO public.competition_standings_publications (
  competition_id, category_key, category_label, status, standings
)
VALUES (
  :'archive_comp_id', 'RLS-archived-' || gen_random_uuid(), 'RLS archived category',
  'published', '[]'::jsonb
)
RETURNING id AS archived_category_id \gset
INSERT INTO public.post_competition_rankings (
  competition_id, discipline, category, athlete_name, final_rank, ranking_points, season
)
VALUES (
  :'archive_comp_id', 'Kyorugi', 'RLS Archived Category', 'RLS Archived Athlete', 1, 100, '2026'
)
RETURNING id AS archived_post_ranking_id \gset
INSERT INTO public.club_medal_leaderboard (competition_id, club_name, gold_medals)
VALUES (:'archive_comp_id', 'RLS Archived Club', 1);

-- Restore normal trigger execution after inserting controlled fixtures.
SET LOCAL session_replication_role = origin;

-- Check callable privileges on public wrappers and the renamed internal RPCs.
SELECT CASE
  WHEN NOT has_function_privilege('anon', 'public.refresh_club_medal_leaderboard(uuid)', 'EXECUTE')
   AND NOT has_function_privilege('anon', 'public.snapshot_federation_ranking_points(uuid)', 'EXECUTE')
   AND NOT has_function_privilege('anon', 'public.refresh_athlete_federal_rankings()', 'EXECUTE')
   AND NOT has_function_privilege('anon', 'public.refresh_club_medal_leaderboard_unchecked(uuid)', 'EXECUTE')
   AND NOT has_function_privilege('anon', 'public.snapshot_federation_ranking_points_unchecked(uuid)', 'EXECUTE')
   AND NOT has_function_privilege('anon', 'public.refresh_athlete_federal_rankings_unchecked()', 'EXECUTE')
   AND NOT has_function_privilege('authenticated', 'public.refresh_club_medal_leaderboard_unchecked(uuid)', 'EXECUTE')
   AND NOT has_function_privilege('authenticated', 'public.snapshot_federation_ranking_points_unchecked(uuid)', 'EXECUTE')
   AND NOT has_function_privilege('authenticated', 'public.refresh_athlete_federal_rankings_unchecked()', 'EXECUTE')
  THEN 'PASS|anonymous and authenticated roles cannot call unchecked ranking RPCs'
  ELSE 'FAIL|anonymous and authenticated roles cannot call unchecked ranking RPCs'
END;

RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true) AS claim \gset
SELECT CASE WHEN count(*) = 1
  THEN 'PASS|public can read a published category after official publication'
  ELSE 'FAIL|public can read a published category after official publication'
END FROM public.competition_standings_publications WHERE id = :'published_category_id';
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|public cannot read draft category standings before publication'
  ELSE 'FAIL|public cannot read draft category standings before publication'
END FROM public.competition_standings_publications WHERE id = :'draft_category_id';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'athlete_user', true) AS claim \gset
SELECT set_config('tkd365.results_comp_id', :'results_comp_id', true) AS test_id \gset
SELECT set_config('tkd365.published_comp_id', :'published_comp_id', true) AS test_id \gset
SELECT CASE WHEN public.is_staff_user() = false
  THEN 'PASS|athlete is not treated as active staff for lifecycle writes'
  ELSE 'FAIL|athlete is not treated as active staff for lifecycle writes'
END;
WITH changed AS (
  UPDATE public.competition_workflow_states
  SET phase = 'published'
  WHERE competition_id = :'results_comp_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|athlete cannot bypass workflow publication through direct table writes'
  ELSE 'FAIL|athlete cannot bypass workflow publication through direct table writes'
END FROM changed;
WITH changed AS (
  UPDATE public.competition_standings_publications
  SET status = 'published'
  WHERE id = :'draft_category_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|athlete cannot publish category standings through direct writes'
  ELSE 'FAIL|athlete cannot publish category standings through direct writes'
END FROM changed;
DO $athlete_rpc_denied$
DECLARE
  blocked boolean := false;
  comp_id uuid := current_setting('tkd365.results_comp_id')::uuid;
BEGIN
  BEGIN
    PERFORM public.refresh_club_medal_leaderboard(comp_id);
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Non-staff caller executed the club ranking RPC'; END IF;
  blocked := false;
  BEGIN
    PERFORM public.snapshot_federation_ranking_points(current_setting('tkd365.published_comp_id')::uuid);
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Non-staff caller executed the federal snapshot RPC'; END IF;
  blocked := false;
  BEGIN
    PERFORM public.refresh_athlete_federal_rankings();
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Non-staff caller executed the federal refresh RPC'; END IF;
END
$athlete_rpc_denied$;
SELECT 'PASS|non-staff callers cannot execute any ranking RPC';

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
SELECT set_config('tkd365.results_comp_id', :'results_comp_id', true) AS test_id \gset
SELECT set_config('tkd365.published_comp_id', :'published_comp_id', true) AS test_id \gset
SELECT set_config('tkd365.open_comp_id', :'open_comp_id', true) AS test_id \gset
SELECT set_config('tkd365.archive_comp_id', :'archive_comp_id', true) AS test_id \gset
SELECT CASE WHEN public.is_staff_user() = true
  THEN 'PASS|active federation user is recognized as staff'
  ELSE 'FAIL|active federation user is recognized as staff'
END;
DO $staff_wrong_phase_denied$
DECLARE
  blocked boolean := false;
BEGIN
  BEGIN
    PERFORM public.refresh_club_medal_leaderboard(current_setting('tkd365.open_comp_id')::uuid);
  EXCEPTION WHEN invalid_parameter_value THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Club ranking RPC accepted a pre-results phase'; END IF;
  blocked := false;
  BEGIN
    PERFORM public.snapshot_federation_ranking_points(current_setting('tkd365.results_comp_id')::uuid);
  EXCEPTION WHEN invalid_parameter_value THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Federal snapshot RPC accepted a pre-publication phase'; END IF;
END
$staff_wrong_phase_denied$;
SELECT 'PASS|staff ranking RPCs reject incorrect phases';

SELECT public.refresh_club_medal_leaderboard(:'published_comp_id'::uuid);
SELECT public.refresh_club_medal_leaderboard(:'published_comp_id'::uuid);
SELECT CASE WHEN count(*) = 1 AND min(gold_medals) = 1 AND min(total_medals) = 1
  THEN 'PASS|published-phase club refresh succeeds without duplicate totals'
  ELSE 'FAIL|published-phase club refresh succeeds without duplicate totals'
END FROM public.club_medal_leaderboard WHERE competition_id = :'published_comp_id';

-- Retry the club calculation and federal snapshot inside the transaction.
SELECT public.refresh_club_medal_leaderboard(:'results_comp_id'::uuid);
SELECT public.refresh_club_medal_leaderboard(:'results_comp_id'::uuid);
SELECT CASE WHEN count(*) = 1 AND min(gold_medals) = 1
  THEN 'PASS|retrying the club calculation replaces rows without duplicates'
  ELSE 'FAIL|retrying the club calculation replaces rows without duplicates'
END FROM public.club_medal_leaderboard WHERE competition_id = :'results_comp_id';
SELECT set_config('tkd365.federal_snapshot_call', 'not_run', true);
DO $federal_snapshot_first_attempt$
BEGIN
  BEGIN
    PERFORM public.snapshot_federation_ranking_points(current_setting('tkd365.published_comp_id')::uuid);
    PERFORM set_config('tkd365.federal_snapshot_call', 'ok', true);
  EXCEPTION WHEN undefined_column THEN
    PERFORM set_config('tkd365.federal_snapshot_call', 'undefined_column', true);
  END;
END
$federal_snapshot_first_attempt$;
SELECT CASE current_setting('tkd365.federal_snapshot_call')
  WHEN 'ok' THEN 'PASS|federal snapshot RPC reads the live discipline schema'
  WHEN 'undefined_column' THEN 'FAIL|federal snapshot RPC references a missing discipline-result column'
  ELSE 'FAIL|federal snapshot RPC completes successfully'
END;
SELECT count(*)::text AS first_snapshot_count
  FROM public.federation_ranking_points_history WHERE competition_id = :'published_comp_id' \gset
DO $federal_snapshot_retry$
BEGIN
  IF current_setting('tkd365.federal_snapshot_call') = 'ok' THEN
    PERFORM public.snapshot_federation_ranking_points(current_setting('tkd365.published_comp_id')::uuid);
  END IF;
END
$federal_snapshot_retry$;
SELECT CASE
  WHEN current_setting('tkd365.federal_snapshot_call') <> 'ok'
    THEN 'SKIP|federal snapshot retry idempotence depends on a successful first snapshot'
  WHEN count(*) = :'first_snapshot_count'::integer AND count(*) > 0
    THEN 'PASS|retrying the federal snapshot does not duplicate history rows'
  ELSE 'FAIL|retrying the federal snapshot does not duplicate history rows'
END FROM public.federation_ranking_points_history WHERE competition_id = :'published_comp_id';

-- The official category page remains usable for staff during the published phase.
UPDATE public.competition_standings_publications
SET notes = 'staff update before archive'
WHERE id = :'published_category_id'
RETURNING id;
SELECT CASE WHEN count(*) = 1
  THEN 'PASS|active staff can manage a category after official publication'
  ELSE 'FAIL|active staff can manage a category after official publication'
END FROM public.competition_standings_publications
WHERE id = :'published_category_id' AND notes = 'staff update before archive';

-- Archive a prepared fixture, then verify the post-archive rows are immutable.
INSERT INTO public.competition_archive_snapshots (
  competition_id, archived_by, competition_name, final_results_snapshot
)
VALUES (
  :'archive_comp_id', :'federation_user', 'RLS archive candidate',
  '[{"result":"fixture"}]'::jsonb
)
RETURNING id \gset
SELECT set_config('tkd365.archive_comp_id', :'archive_comp_id', true) AS test_id \gset
RESET ROLE;
UPDATE public.competition_workflow_states
SET phase = 'archived'
WHERE competition_id = :'archive_comp_id' AND phase = 'published'
RETURNING id AS archived_state_id \gset

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :'federation_user', true) AS claim \gset
DO $archived$
DECLARE comp uuid := current_setting('tkd365.archive_comp_id')::uuid;
BEGIN
  BEGIN
    PERFORM public.refresh_club_medal_leaderboard(comp);
    RAISE EXCEPTION 'Unexpected club calculation after archive';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.snapshot_federation_ranking_points(comp);
    RAISE EXCEPTION 'Unexpected federal snapshot after archive';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END
$archived$;
SELECT 'PASS|archived competition rejects both competition-specific calculations';
WITH changed AS (
  UPDATE public.competition_archive_snapshots
  SET director_notes = 'should not persist'
  WHERE competition_id = :'archive_comp_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|archive snapshot cannot be updated after archival'
  ELSE 'FAIL|archive snapshot cannot be updated after archival'
END FROM changed;
WITH changed AS (
  DELETE FROM public.competition_archive_snapshots
  WHERE competition_id = :'archive_comp_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|archive snapshot cannot be deleted after archival'
  ELSE 'FAIL|archive snapshot cannot be deleted after archival'
END FROM changed;
WITH changed AS (
  UPDATE public.competition_final_results
  SET notes = 'should not persist'
  WHERE id = :'archived_final_result_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|final results cannot be edited after archival'
  ELSE 'FAIL|final results cannot be edited after archival'
END FROM changed;
WITH changed AS (
  UPDATE public.competition_standings_publications
  SET notes = 'should not persist'
  WHERE id = :'archived_category_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|category standings cannot be changed after archival'
  ELSE 'FAIL|category standings cannot be changed after archival'
END FROM changed;
WITH changed AS (
  UPDATE public.club_medal_leaderboard
  SET gold_medals = gold_medals
  WHERE competition_id = :'archive_comp_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|club leaderboard cannot be changed after archival'
  ELSE 'FAIL|club leaderboard cannot be changed after archival'
END FROM changed;
WITH changed AS (
  UPDATE public.post_competition_rankings
  SET ranking_points = ranking_points
  WHERE id = :'archived_post_ranking_id'
  RETURNING id
)
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|post-competition rankings cannot be changed after archival'
  ELSE 'FAIL|post-competition rankings cannot be changed after archival'
END FROM changed;
DO $archived_post_rankings_insert_delete$
DECLARE
  comp uuid := current_setting('tkd365.archive_comp_id')::uuid;
  affected integer := 0;
BEGIN
  PERFORM set_config('tkd365.archive_insert_blocked', 'false', true);
  PERFORM set_config('tkd365.archive_delete_blocked', 'false', true);
  BEGIN
    INSERT INTO public.post_competition_rankings (
      competition_id, discipline, category, athlete_name, final_rank, ranking_points, season
    )
    VALUES (
      comp, 'Kyorugi', 'RLS Archived Category', 'RLS Archived Insert Attempt', 2, 80, '2026'
    );
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR SQLSTATE '55000' THEN
    affected := 0;
  END;
  PERFORM set_config('tkd365.archive_insert_blocked', (affected = 0)::text, true);

  affected := 0;
  BEGIN
    DELETE FROM public.post_competition_rankings
    WHERE competition_id = comp;
    GET DIAGNOSTICS affected = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR SQLSTATE '55000' THEN
    affected := 0;
  END;
  PERFORM set_config('tkd365.archive_delete_blocked', (affected = 0)::text, true);
END
$archived_post_rankings_insert_delete$;
SELECT CASE
  WHEN current_setting('tkd365.archive_insert_blocked') = 'true'
   AND current_setting('tkd365.archive_delete_blocked') = 'true'
    THEN 'PASS|post-competition rankings cannot be inserted or deleted after archival'
  ELSE 'FAIL|post-competition rankings cannot be inserted or deleted after archival'
END;

RESET ROLE;
DO $archived_post_rankings_trigger$
DECLARE
  comp uuid := current_setting('tkd365.archive_comp_id')::uuid;
  blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.post_competition_rankings
       SET ranking_points = ranking_points
     WHERE competition_id = comp;
  EXCEPTION WHEN SQLSTATE '55000' THEN
    blocked := true;
  END;
  PERFORM set_config('tkd365.archive_trigger_blocked', blocked::text, true);
END
$archived_post_rankings_trigger$;
SELECT CASE WHEN current_setting('tkd365.archive_trigger_blocked') = 'true'
  THEN 'PASS|archive trigger rejects direct post-archive ranking writes'
  ELSE 'FAIL|archive trigger rejects direct post-archive ranking writes'
END;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true) AS claim \gset
SELECT CASE WHEN count(*) = 0
  THEN 'PASS|public cannot read private archive snapshots'
  ELSE 'FAIL|public cannot read private archive snapshots'
END FROM public.competition_archive_snapshots WHERE competition_id = :'archive_comp_id';
SELECT CASE WHEN count(*) = 1
  THEN 'PASS|published category standings remain publicly readable after archival'
  ELSE 'FAIL|published category standings remain publicly readable after archival'
END FROM public.competition_standings_publications WHERE id = :'archived_category_id';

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
  console.error("Supabase competition security checks could not complete.");
  if (stderr.trim()) console.error(stderr.trim());
  process.exit(result.status ?? 1);
}

const checks = (result.stdout ?? "").trim().split(/\r?\n/)
  .filter((line) => line.startsWith("PASS|") || line.startsWith("FAIL|") || line.startsWith("SKIP|"));
const failed = checks.filter((line) => line.startsWith("FAIL|"));
const skipped = checks.filter((line) => line.startsWith("SKIP|"));
for (const line of checks) {
  const [status, label] = line.split("|", 2);
  console.log(`${status} ${label}`);
}
console.log(`\n${checks.length - failed.length - skipped.length}/${checks.length} competition security checks passed; ${skipped.length} skipped; all fixture changes were rolled back.`);
if (checks.length === 0 || failed.length) process.exitCode = 1;
