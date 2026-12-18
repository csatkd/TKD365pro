import assert from "node:assert/strict";
import { mock, test } from "node:test";

let state;
const emailInvocations = [];
const insertedNotifications = [];

mock.module("../../artifacts/api-server/src/legacy/supabaseServer.ts", {
  exports: {
    createClient: async () => ({
      auth: {
        getUser: async () => ({
          data: { user: state.user },
          error: state.user ? null : { message: "No test session" },
        }),
      },
      functions: {
        invoke: async (_name, { body }) => {
          emailInvocations.push(body);
          return { error: null };
        },
      },
      from(table) {
        const filters = [];
        const query = {
          select() {
            return query;
          },
          eq(column, value) {
            filters.push([column, value]);
            return query;
          },
          async maybeSingle() {
            const rows = state.tables[table] ?? [];
            const row = rows.find((candidate) =>
              filters.every(([column, value]) => candidate[column] === value),
            );
            return { data: row ?? null, error: null };
          },
          insert(payload) {
            if (table === "notifications") insertedNotifications.push(payload);
            return Promise.resolve({ error: null });
          },
        };
        return query;
      },
    }),
  },
});

const { POST } = await import(
  "../../artifacts/api-server/src/legacy/routes/coach/send-renewal-reminder/route.ts"
);

const userA = { id: "coach-a" };
const athleteA = {
  id: "athlete-a",
  name: "Athlète du club A",
  email: "athlete-a@example.test",
  user_id: "athlete-user-a",
  club_id: "club-a",
};
const athleteB = {
  id: "athlete-b",
  name: "Athlète du club B",
  email: "athlete-b@example.test",
  user_id: "athlete-user-b",
  club_id: "club-b",
};

function resetState({ user = userA, profile, athletes = [athleteA, athleteB], roster = [] } = {}) {
  state = {
    user,
    tables: {
      user_profiles: [profile ?? {
        id: user?.id,
        role: "coach",
        club_id: "club-a",
        is_active: true,
      }],
      athletes,
      coach_athlete_roster: roster,
    },
  };
  emailInvocations.length = 0;
  insertedNotifications.length = 0;
}

function postReminder(overrides = {}) {
  return POST({
    json: async () => ({
      athleteId: athleteA.id,
      athleteName: "Nom falsifié par l’appelant",
      athleteEmail: "intruder@example.test",
      coachName: "Coach A",
      expiryDate: "2026-12-20",
      expiryType: "licence",
      daysUntilExpiry: 5,
      ...overrides,
    }),
  });
}

test("coach renewal reminders are restricted to athletes linked to the caller's club", async (t) => {
  await t.test("allows the coach's active roster and uses database-owned contact details", async () => {
    resetState({
      roster: [{ coach_id: userA.id, athlete_id: athleteA.id, is_active: true }],
    });

    const response = await postReminder();
    const payload = emailInvocations[0];

    assert.equal(response.status, 200);
    assert.equal(emailInvocations.length, 1);
    assert.equal(payload.recipientEmail, athleteA.email);
    assert.equal(payload.details["Athlète"], athleteA.name);
    assert.equal(insertedNotifications.length, 1);
    assert.equal(insertedNotifications[0].user_id, athleteA.id);
  });

  await t.test("refuses another club's athlete without sending email or creating a notification", async () => {
    resetState({
      roster: [],
    });

    const response = await postReminder({
      athleteId: athleteB.id,
      athleteName: "Nom falsifié",
      athleteEmail: "attacker@example.test",
    });

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      success: false,
      error: "Athlete not found or outside your club",
    });
    assert.equal(emailInvocations.length, 0);
    assert.equal(insertedNotifications.length, 0);
  });

  await t.test("refuses another club's athlete even if a stale roster row links them", async () => {
    resetState({
      roster: [{ coach_id: userA.id, athlete_id: athleteB.id, is_active: true }],
    });

    const response = await postReminder({
      athleteId: athleteB.id,
      athleteName: "Nom falsifié",
      athleteEmail: "attacker@example.test",
    });

    assert.equal(response.status, 404);
    assert.equal(emailInvocations.length, 0);
    assert.equal(insertedNotifications.length, 0);
  });

  await t.test("refuses an unlinked athlete even when the caller supplies an email", async () => {
    resetState({
      roster: [],
    });

    const response = await postReminder();

    assert.equal(response.status, 404);
    assert.equal(emailInvocations.length, 0);
    assert.equal(insertedNotifications.length, 0);
  });

  await t.test("refuses a different club's athlete for a club account", async () => {
    resetState({
      profile: {
        id: "club-admin-a",
        role: "club",
        club_id: "club-a",
        is_active: true,
      },
      user: { id: "club-admin-a" },
      roster: [],
    });

    const response = await postReminder({ athleteId: athleteB.id });

    assert.equal(response.status, 404);
    assert.equal(emailInvocations.length, 0);
    assert.equal(insertedNotifications.length, 0);
  });

  await t.test("allows a club account to target a member of its own club", async () => {
    resetState({
      profile: {
        id: "club-admin-a",
        role: "club",
        club_id: "club-a",
        is_active: true,
      },
      user: { id: "club-admin-a" },
      roster: [],
    });

    const response = await postReminder();

    assert.equal(response.status, 200);
    assert.equal(emailInvocations[0].recipientEmail, athleteA.email);
    assert.equal(insertedNotifications.length, 1);
  });

  await t.test("preserves cross-club access for authorized federation staff", async () => {
    resetState({
      profile: {
        id: "federation-staff",
        role: "federation",
        club_id: null,
        is_active: true,
      },
      user: { id: "federation-staff" },
      roster: [],
    });

    const response = await postReminder({ athleteId: athleteB.id });

    assert.equal(response.status, 200);
    assert.equal(emailInvocations[0].recipientEmail, athleteB.email);
    assert.equal(insertedNotifications.length, 1);
  });
});
