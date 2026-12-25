import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";

const { Pool } = pg;
const databaseUrl = process.env.SUPABASE_GRADE_TEST_DB_URL;
const fixtureTitlePrefix = "TKD365 grade-cycle test:";
const fixtureLicensePrefix = "TKD365-GRADE-CYCLE-TEST:";
const fixtureEmailPrefix = "tkd365-grade-cycle-test+";
const advisoryLockNamespace = 36570;
const advisoryLockKey = 1515;

if (!databaseUrl) {
  throw new Error(
    "Set SUPABASE_GRADE_TEST_DB_URL to a dedicated test database. " +
      "Do not use a development or production database.",
  );
}

const pool = new Pool({
  connectionString: databaseUrl,
  max: 4,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 5_000,
});
let poolClosed = false;
after(async () => {
  if (!poolClosed) await pool.end();
});

async function asFederationUser(client, userId, statement, params = []) {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query(
      "SELECT set_config('request.jwt.claim.sub', $1, true)",
      [userId],
    );
    const result = await client.query(statement, params);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function expectSqlState(operation, expectedState, message) {
  let caught;
  try {
    await operation();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `${message}: the operation unexpectedly succeeded`);
  assert.equal(caught.code, expectedState, message);
}

async function cleanFixtures(client) {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL session_replication_role = replica");
    const sessions = `SELECT id FROM public.exam_sessions
      WHERE title LIKE '${fixtureTitlePrefix}%'`;

    await client.query(`DELETE FROM public.exam_score_audit_trail WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_eligibility_audit WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_score_entries WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_score_deductions WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_candidate_round_aggregates WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_final_rankings WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_session_approvals WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_session_candidates WHERE session_id IN (${sessions})`);
    await client.query(`DELETE FROM public.exam_sessions WHERE title LIKE '${fixtureTitlePrefix}%'`);
    await client.query(
      `DELETE FROM public.grade_passages WHERE license_no LIKE '${fixtureLicensePrefix}%'`,
    );
    await client.query(
      `DELETE FROM public.athletes WHERE license_no LIKE '${fixtureLicensePrefix}%'`,
    );
    await client.query(
      `DELETE FROM public.user_profiles WHERE email LIKE '${fixtureEmailPrefix}%@example.invalid'`,
    );
    await client.query(
      `DELETE FROM auth.users WHERE email LIKE '${fixtureEmailPrefix}%@example.invalid'`,
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function createSession(client, title, maxCandidates) {
  const result = await client.query(
    `INSERT INTO public.exam_sessions (
      title, exam_date, target_belt_id, belt_category, max_candidates,
      min_age, min_months_since_last_exam, workflow_status, scoring_open
    )
    VALUES ($1, CURRENT_DATE + 10, 'jaune', 'couleur', $2, 5, 3, 'brouillon', false)
    RETURNING id`,
    [title, maxCandidates],
  );
  return result.rows[0].id;
}

async function createAthleteAndPassage(client, runId, suffix, userId) {
  const licenseNo = `${fixtureLicensePrefix}${runId}:${suffix}`;
  const athlete = await client.query(
    `INSERT INTO public.athletes (
      name, license_no, club, belt, date_of_birth, status
    )
    VALUES ($1, $2, 'Club de test isolé', 'blanche', DATE '1995-06-15', 'actif')
    RETURNING id`,
    [`Candidat test ${runId} ${suffix}`, licenseNo],
  );
  const passage = await client.query(
    `INSERT INTO public.grade_passages (
      athlete_id, candidate_name, license_no, club, ligue, current_belt,
      target_belt, belt_category, exam_date, exam_result, approval_status,
      approved_at, approved_by, created_by, age, coach, notes
    )
    VALUES (
      $1, $2, $3, 'Club de test isolé', 'Ligue de test', 'blanche',
      'jaune', 'couleur', (CURRENT_DATE + 10)::text, 'en attente',
      'approuvé', now(), $4, $4, 30, 'Maître de test', 'Donnée fictive'
    )
    RETURNING id`,
    [
      athlete.rows[0].id,
      `Candidat test ${runId} ${suffix}`,
      licenseNo,
      userId,
    ],
  );
  return { athleteId: athlete.rows[0].id, passageId: passage.rows[0].id };
}

async function transition(client, userId, sessionId, action) {
  return asFederationUser(
    client,
    userId,
    "SELECT public.transition_exam_session($1, $2, NULL) AS status",
    [sessionId, action],
  );
}

test(
  "rejoue le cycle complet de grade et sa publication concurrente",
  { timeout: 120_000 },
  async () => {
    const client = await pool.connect();
    const userId = randomUUID();
    const runId = randomUUID();
    const email = `${fixtureEmailPrefix}${runId}@example.invalid`;
    let locked = false;
    let fixtureWriteStarted = false;
    let fixtureTransactionOpen = false;
    let testFailure;

    try {
      await client.query("SELECT pg_advisory_lock($1, $2)", [
        advisoryLockNamespace,
        advisoryLockKey,
      ]);
      locked = true;

      const marker = await client.query(
        `SELECT marker FROM public.tkd365_grade_cycle_test_guard
         WHERE marker = 'isolated-grade-cycle-test-database'`,
      );
      assert.equal(
        marker.rowCount,
        1,
        "The isolated test database marker is missing. Install scripts/tests/grade-passage-cycle-test-db.sql only on the dedicated test database.",
      );

      const prerequisites = await client.query(`
        SELECT
          to_regprocedure('public.assign_grade_passage_to_exam_session(uuid,uuid)') IS NOT NULL AS can_assign,
          to_regprocedure('public.transition_exam_session(uuid,text,text)') IS NOT NULL AS can_transition,
          to_regprocedure('public.record_exam_candidate_decision(uuid,uuid,text)') IS NOT NULL AS can_decide,
          to_regprocedure('public.publish_exam_session_results(uuid)') IS NOT NULL AS can_publish,
          (
            SELECT target_rule.progression_order = current_rule.progression_order + 1
            FROM public.belt_progression_rules current_rule
            JOIN public.belt_progression_rules target_rule ON target_rule.belt_id = 'jaune'
            WHERE current_rule.belt_id = 'blanche'
          ) AS adjacent_belts,
          EXISTS (
            SELECT 1 FROM pg_enum
            WHERE enumtypid = 'public.belt_id'::regtype AND enumlabel = 'jaune'
          ) AS known_target_belt
      `);
      const ready = prerequisites.rows[0];
      assert.ok(
        ready.can_assign && ready.can_transition && ready.can_decide && ready.can_publish,
        "Required grade lifecycle functions are missing. Apply the grade-session lifecycle SQL fixes to this test database first.",
      );
      assert.ok(
        ready.adjacent_belts && ready.known_target_belt,
        "The isolated database must contain the white-to-yellow progression rule.",
      );

      await cleanFixtures(client);
      fixtureWriteStarted = true;
      await client.query("BEGIN");
      fixtureTransactionOpen = true;
      await client.query("SET LOCAL session_replication_role = replica");

      await client.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, $2, jsonb_build_object('full_name', 'Compte de test grade'))`,
        [userId, email],
      );
      await client.query(
        `INSERT INTO public.user_profiles (id, email, role, is_active)
         VALUES ($1, $2, 'federation', true)`,
        [userId, email],
      );

      const mainSessionId = await createSession(
        client,
        `${fixtureTitlePrefix}${runId}:principal`,
        3,
      );
      const otherSessionId = await createSession(
        client,
        `${fixtureTitlePrefix}${runId}:autre`,
        5,
      );
      const concurrentSessionId = await createSession(
        client,
        `${fixtureTitlePrefix}${runId}:concurrent`,
        1,
      );
      const candidates = {};
      for (const suffix of ["recu", "ajourne", "absent", "capacite", "concurrent"]) {
        candidates[suffix] = await createAthleteAndPassage(
          client,
          runId,
          suffix,
          userId,
        );
      }
      await client.query("COMMIT");
      fixtureTransactionOpen = false;

      const assigned = await asFederationUser(
        client,
        userId,
        "SELECT public.assign_grade_passage_to_exam_session($1, $2) AS candidate_id",
        [mainSessionId, candidates.recu.passageId],
      );
      const repeatedAssignment = await asFederationUser(
        client,
        userId,
        "SELECT public.assign_grade_passage_to_exam_session($1, $2) AS candidate_id",
        [mainSessionId, candidates.recu.passageId],
      );
      assert.equal(
        repeatedAssignment.rows[0].candidate_id,
        assigned.rows[0].candidate_id,
        "Repeating an assignment in the same session must return the existing candidate.",
      );

      const failedAssignment = await asFederationUser(
        client,
        userId,
        "SELECT public.assign_grade_passage_to_exam_session($1, $2) AS candidate_id",
        [mainSessionId, candidates.ajourne.passageId],
      );
      const absentAssignment = await asFederationUser(
        client,
        userId,
        "SELECT public.assign_grade_passage_to_exam_session($1, $2) AS candidate_id",
        [mainSessionId, candidates.absent.passageId],
      );
      await expectSqlState(
        () =>
          asFederationUser(
            client,
            userId,
            "SELECT public.assign_grade_passage_to_exam_session($1, $2)",
            [mainSessionId, candidates.capacite.passageId],
          ),
        "22023",
        "A session at capacity must reject another candidate",
      );
      await expectSqlState(
        () =>
          asFederationUser(
            client,
            userId,
            "SELECT public.assign_grade_passage_to_exam_session($1, $2)",
            [otherSessionId, candidates.recu.passageId],
          ),
        "23505",
        "A grade passage must not be assigned to two sessions",
      );

      const initialCandidates = await client.query(
        `SELECT count(*)::int AS count
         FROM public.exam_session_candidates WHERE session_id = $1`,
        [mainSessionId],
      );
      assert.equal(initialCandidates.rows[0].count, 3);

      await transition(client, userId, mainSessionId, "submit");
      await transition(client, userId, mainSessionId, "approve");
      await transition(client, userId, mainSessionId, "start_scoring");

      const decisions = [
        [assigned.rows[0].candidate_id, "réussi"],
        [failedAssignment.rows[0].candidate_id, "échoué"],
        [absentAssignment.rows[0].candidate_id, "absent"],
      ];
      for (const [candidateId, decision] of decisions) {
        await asFederationUser(
          client,
          userId,
          "SELECT public.record_exam_candidate_decision($1, $2, $3)",
          [mainSessionId, candidateId, decision],
        );
      }

      const publication = await asFederationUser(
        client,
        userId,
        "SELECT public.publish_exam_session_results($1) AS result",
        [mainSessionId],
      );
      assert.deepEqual(publication.rows[0].result, {
        already_published: false,
        published_count: 3,
        promoted_count: 1,
      });

      const repeatedPublication = await asFederationUser(
        client,
        userId,
        "SELECT public.publish_exam_session_results($1) AS result",
        [mainSessionId],
      );
      assert.deepEqual(repeatedPublication.rows[0].result, {
        already_published: true,
        published_count: 0,
        total_published: 3,
        promoted_count: 0,
      });

      const history = await client.query(
        `SELECT
          count(DISTINCT efr.candidate_id)
            FILTER (WHERE efr.published IS TRUE)::int AS published_results,
          count(DISTINCT audit.id)
            FILTER (WHERE audit.action_type = 'results_published')::int AS audit_entries
         FROM public.exam_session_candidates candidate
         JOIN public.exam_final_rankings efr
           ON efr.session_id = candidate.session_id
          AND efr.candidate_id = candidate.id
         LEFT JOIN public.exam_score_audit_trail audit
           ON audit.session_id = candidate.session_id
          AND audit.candidate_id = candidate.id
         WHERE candidate.session_id = $1`,
        [mainSessionId],
      );
      assert.equal(history.rows[0].published_results, 3);
      assert.equal(history.rows[0].audit_entries, 3);

      const gradeResults = await client.query(
        `SELECT license_no, exam_result::text AS exam_result
         FROM public.grade_passages
         WHERE id = ANY($1::uuid[])`,
        [
          [
            candidates.recu.passageId,
            candidates.ajourne.passageId,
            candidates.absent.passageId,
          ],
        ],
      );
      const resultByLicense = new Map(
        gradeResults.rows.map((row) => [row.license_no, row.exam_result]),
      );
      assert.equal(
        resultByLicense.get(`${fixtureLicensePrefix}${runId}:recu`),
        "reçu",
      );
      assert.equal(
        resultByLicense.get(`${fixtureLicensePrefix}${runId}:ajourne`),
        "ajourné",
      );
      assert.equal(
        resultByLicense.get(`${fixtureLicensePrefix}${runId}:absent`),
        "absent",
      );

      const promotedAthlete = await client.query(
        "SELECT belt::text AS belt FROM public.athletes WHERE id = $1",
        [candidates.recu.athleteId],
      );
      const unchangedAthletes = await client.query(
        `SELECT count(*)::int AS count FROM public.athletes
         WHERE id = ANY($1::uuid[]) AND belt::text = 'blanche'`,
        [[candidates.ajourne.athleteId, candidates.absent.athleteId]],
      );
      assert.equal(promotedAthlete.rows[0].belt, "jaune");
      assert.equal(unchangedAthletes.rows[0].count, 2);

      await expectSqlState(
        () =>
          asFederationUser(
            client,
            userId,
            "SELECT public.record_exam_candidate_decision($1, $2, 'échoué')",
            [mainSessionId, assigned.rows[0].candidate_id],
          ),
        "22023",
        "Decisions must be locked after the session is published",
      );
      await expectSqlState(
        () =>
          client.query(
            `UPDATE public.exam_final_rankings
             SET decision_notes = 'Modification interdite après publication'
             WHERE session_id = $1 AND candidate_id = $2`,
            [mainSessionId, assigned.rows[0].candidate_id],
          ),
        "55000",
        "Published ranking rows must reject edits",
      );
      const completedSession = await client.query(
        `SELECT workflow_status::text AS status, scoring_open
         FROM public.exam_sessions WHERE id = $1`,
        [mainSessionId],
      );
      assert.equal(completedSession.rows[0].status, "terminée");
      assert.equal(completedSession.rows[0].scoring_open, false);

      const concurrentCandidate = await asFederationUser(
        client,
        userId,
        "SELECT public.assign_grade_passage_to_exam_session($1, $2) AS candidate_id",
        [concurrentSessionId, candidates.concurrent.passageId],
      );
      await transition(client, userId, concurrentSessionId, "submit");
      await transition(client, userId, concurrentSessionId, "approve");
      await transition(client, userId, concurrentSessionId, "start_scoring");
      await asFederationUser(
        client,
        userId,
        "SELECT public.record_exam_candidate_decision($1, $2, 'réussi')",
        [concurrentSessionId, concurrentCandidate.rows[0].candidate_id],
      );

      const concurrentClients = [await pool.connect(), await pool.connect()];
      let concurrentResults;
      try {
        concurrentResults = await Promise.all(
          concurrentClients.map((concurrentClient) =>
            asFederationUser(
              concurrentClient,
              userId,
              "SELECT public.publish_exam_session_results($1) AS result",
              [concurrentSessionId],
            ),
          ),
        );
      } finally {
        concurrentClients.forEach((concurrentClient) => concurrentClient.release());
      }
      const outcomes = concurrentResults.map((result) => result.rows[0].result);
      assert.equal(
        outcomes.reduce((sum, result) => sum + result.published_count, 0),
        1,
        "Concurrent publication must publish only one result row",
      );
      assert.equal(
        outcomes.reduce((sum, result) => sum + result.promoted_count, 0),
        1,
        "Concurrent publication must promote the athlete only once",
      );
      assert.equal(
        outcomes.filter((result) => result.already_published).length,
        1,
        "The waiting publication must observe the already-published session",
      );

      const concurrentCounts = await client.query(
        `SELECT
          (SELECT count(*)::int FROM public.exam_final_rankings
           WHERE session_id = $1 AND published IS TRUE) AS rankings,
          (SELECT count(*)::int FROM public.exam_score_audit_trail
           WHERE session_id = $1 AND action_type = 'results_published') AS audit_entries,
          (SELECT count(*)::int FROM public.exam_session_candidates
           WHERE session_id = $1) AS candidates`,
        [concurrentSessionId],
      );
      assert.deepEqual(concurrentCounts.rows[0], {
        rankings: 1,
        audit_entries: 1,
        candidates: 1,
      });
      const concurrentBelt = await client.query(
        "SELECT belt::text AS belt FROM public.athletes WHERE id = $1",
        [candidates.concurrent.athleteId],
      );
      assert.equal(concurrentBelt.rows[0].belt, "jaune");
    } catch (error) {
      testFailure = error;
      throw error;
    } finally {
      try {
        if (fixtureTransactionOpen) await client.query("ROLLBACK");
        if (fixtureWriteStarted) await cleanFixtures(client);
      } catch (cleanupError) {
        if (testFailure) {
          testFailure.cleanupError = cleanupError;
        } else {
          throw cleanupError;
        }
      } finally {
        if (locked) {
          await client.query("SELECT pg_advisory_unlock($1, $2)", [
            advisoryLockNamespace,
            advisoryLockKey,
          ]);
        }
        client.release();
        await pool.end();
        poolClosed = true;
      }
    }
  },
);
