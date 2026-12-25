import assert from "node:assert/strict";
import { mock, test } from "node:test";

let state;
const emailInvocations = [];
const insertedNotifications = [];
const certificateEmails = [];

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
        invoke: async (name, { body }) => {
          if (name === "send-email-alert" && body.alertType === "stage_certificate") {
            certificateEmails.push(body);
          } else {
            emailInvocations.push(body);
          }
          return { error: null };
        },
      },
      from(table) {
        const filters = [];
        let updatePayload = null;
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
          update(payload) {
            updatePayload = payload;
            return query;
          },
          insert(payload) {
            if (table === "notifications") insertedNotifications.push(payload);
            return Promise.resolve({ error: null });
          },
          then(resolve, reject) {
            const rows = state.tables[table] ?? [];
            if (updatePayload) {
              for (const row of rows) {
                if (filters.every(([column, value]) => row[column] === value)) {
                  Object.assign(row, updatePayload);
                }
              }
            }
            return Promise.resolve({ error: null }).then(resolve, reject);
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
const { POST: sendStageCertificate } = await import(
  "../../artifacts/api-server/src/legacy/routes/email/stage-certificate/route.ts"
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
      stage_certificates: [
        {
          id: "certificate-a",
          created_by: "coach-a",
          participant_name: "Participant A vérifié",
          participant_email: "participant-a@example.test",
          club_name: "Club A",
          instructor: "Coach A",
          stage_title: "Stage A",
          stage_type: "technique",
          stage_level: "avancé",
          start_date: "2026-06-01",
          end_date: "2026-06-02",
          location: "Abidjan",
          certification_level: "Niveau A",
          certificate_number: "CERT-A",
          status: "generated",
        },
        {
          id: "certificate-b",
          created_by: "coach-b",
          participant_name: "Participant B privé",
          participant_email: "participant-b@example.test",
          club_name: "Club B",
          instructor: "Coach B",
          stage_title: "Stage B privé",
          stage_type: "technique",
          stage_level: "débutant",
          start_date: "2026-07-01",
          end_date: "2026-07-02",
          location: "Bouaké",
          certification_level: "Niveau B",
          certificate_number: "CERT-B",
          status: "generated",
        },
      ],
    },
  };
  emailInvocations.length = 0;
  insertedNotifications.length = 0;
  certificateEmails.length = 0;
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

function postStageCertificate(certificateId, overrides = {}) {
  return sendStageCertificate({
    json: async () => ({
      certificateId,
      participantName: "Nom falsifié",
      participantEmail: "attacker@example.test",
      stageTitle: "Stage falsifié",
      certificateNumber: "CERT-FALSIFIÉ",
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

  await t.test("sends the coach's certificate using saved certificate details", async () => {
    resetState();

    const response = await postStageCertificate("certificate-a");

    assert.equal(response.status, 200);
    assert.equal(certificateEmails.length, 1);
    assert.equal(certificateEmails[0].recipientEmail, "participant-a@example.test");
    assert.equal(certificateEmails[0].recipientName, "Participant A vérifié");
    assert.equal(certificateEmails[0].details["Stage"], "Stage A");
    assert.equal(certificateEmails[0].details["N° Attestation"], "CERT-A");
    assert.equal(state.tables.stage_certificates[0].status, "sent");
    assert.equal(state.tables.stage_certificates[1].status, "generated");
  });

  await t.test("hides another club's certificate and leaves it unchanged", async () => {
    resetState();

    const response = await postStageCertificate("certificate-b");

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      success: false,
      error: "Certificate not found or outside your access",
    });
    assert.equal(certificateEmails.length, 0);
    assert.equal(state.tables.stage_certificates[0].status, "generated");
    assert.equal(state.tables.stage_certificates[1].status, "generated");
  });

  await t.test("rejects a club account before reading or changing a certificate", async () => {
    const clubUser = { id: "club-admin-a" };
    resetState({
      user: clubUser,
      profile: { id: clubUser.id, role: "club", club_id: "club-a", is_active: true },
    });

    const response = await postStageCertificate("certificate-a");

    assert.equal(response.status, 403);
    assert.equal(certificateEmails.length, 0);
    assert.equal(state.tables.stage_certificates[0].status, "generated");
  });

  await t.test("keeps federation staff cross-club certificate access", async () => {
    const federationUser = { id: "federation-staff" };
    resetState({
      user: federationUser,
      profile: {
        id: federationUser.id,
        role: "federation",
        is_active: true,
      },
    });

    const response = await postStageCertificate("certificate-b");

    assert.equal(response.status, 200);
    assert.equal(certificateEmails.length, 1);
    assert.equal(certificateEmails[0].recipientEmail, "participant-b@example.test");
    assert.equal(state.tables.stage_certificates[1].status, "sent");
  });
});
