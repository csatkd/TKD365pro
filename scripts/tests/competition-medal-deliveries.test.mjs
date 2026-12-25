import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  dispatchClubMedalDeliveries,
  invokeEmailWithRetry,
} from "../../artifacts/api-server/src/legacy/routes/competition/club-medal-deliveries.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const workflowRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/workflow-step-notify/route.ts"),
  "utf8",
);
const autoPublishRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/legacy/routes/competition/auto-publish/route.ts"),
  "utf8",
);
const deliverySql = readFileSync(
  path.join(root, "supabase/fixes/20261215_reliable_club_medal_deliveries.sql"),
  "utf8",
);

class FakeQuery {
  constructor(database, table) {
    this.database = database;
    this.table = table;
    this.action = "select";
    this.filters = [];
    this.returning = false;
    this.limitValue = null;
  }

  select() {
    this.returning = true;
    return this;
  }

  insert(rows) {
    this.action = "insert";
    this.values = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  upsert(rows, options) {
    this.action = "upsert";
    this.values = Array.isArray(rows) ? rows : [rows];
    this.options = options;
    return this;
  }

  update(values) {
    this.action = "update";
    this.values = values;
    return this;
  }

  eq(key, value) {
    this.filters.push((row) => row[key] === value);
    return this;
  }

  in(key, values) {
    this.filters.push((row) => values.includes(row[key]));
    return this;
  }

  lt(key, value) {
    this.filters.push((row) => row[key] != null && row[key] < value);
    return this;
  }

  limit(value) {
    this.limitValue = value;
    return this;
  }

  matches(row) {
    return this.filters.every((filter) => filter(row));
  }

  async execute() {
    const rows = this.database.tables[this.table];
    if (!rows) return { data: null, error: { message: `Unknown table ${this.table}` } };

    if (this.action === "insert") {
      rows.push(...this.values.map((row) => ({ ...row })));
      return { data: null, error: null };
    }

    if (this.action === "upsert") {
      const conflictColumns = this.options.onConflict.split(",");
      for (const value of this.values) {
        const exists = rows.some((row) => conflictColumns.every((column) => row[column] === value[column]));
        if (!exists) rows.push({ id: `delivery-${++this.database.id}`, ...value });
      }
      return { data: null, error: null };
    }

    if (this.action === "update") {
      const updated = rows.filter((row) => this.matches(row));
      for (const row of updated) Object.assign(row, this.values);
      return { data: this.returning ? updated.map((row) => ({ ...row })) : null, error: null };
    }

    const found = rows.filter((row) => this.matches(row));
    return { data: (this.limitValue == null ? found : found.slice(0, this.limitValue)).map((row) => ({ ...row })), error: null };
  }

  then(resolve, reject) {
    return Promise.resolve().then(() => this.execute()).then(resolve, reject);
  }
}

function makeFakeSupabase(emailSender) {
  const database = {
    id: 0,
    tables: {
      competition_notification_deliveries: [],
      competition_notification_claims: [],
      competition_workflow_notifications: [],
      notifications: [],
    },
  };
  return {
    ...database,
    tables: database.tables,
    from: (table) => new FakeQuery(database, table),
    functions: { invoke: emailSender },
  };
}

const oneClubDelivery = {
  recipientUserId: "club-manager-1",
  recipientEmail: "manager@example.test",
  inAppPayload: {
    title: "Médailles publiées",
    message: "Votre club a remporté une médaille.",
    type: "competition",
    is_read: false,
    created_at: "2026-12-15T09:00:00.000Z",
  },
  emailPayload: {
    alertType: "federation_event",
    subject: "Résultats publiés",
    title: "Médailles publiées",
    body: "Votre club a remporté une médaille.",
    recipientEmail: "manager@example.test",
  },
};

test("an email that fails once is retried immediately and succeeds", async () => {
  let attempts = 0;
  const result = await invokeEmailWithRetry(
    async () => {
      attempts++;
      return attempts === 1
        ? { data: { success: false, message: "temporary failure" }, error: null }
        : { data: { success: true, emailId: "email-retried" }, error: null };
    },
    oneClubDelivery.emailPayload,
    async () => {},
  );

  assert.equal(attempts, 2);
  assert.deepEqual(result, { attempts: 2, emailId: "email-retried" });
});

test("simultaneous publication requests claim a club email and in-app alert only once", async () => {
  let emailCalls = 0;
  const supabase = makeFakeSupabase(async () => {
    emailCalls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { data: { success: true, emailId: "email-1" }, error: null };
  });

  const results = await Promise.all([
    dispatchClubMedalDeliveries(supabase, "competition-1", [oneClubDelivery], { wait: async () => {} }),
    dispatchClubMedalDeliveries(supabase, "competition-1", [oneClubDelivery], { wait: async () => {} }),
  ]);

  assert.equal(emailCalls, 1);
  assert.equal(supabase.tables.notifications.length, 1);
  assert.equal(supabase.tables.competition_notification_deliveries.length, 2);
  assert.equal(supabase.tables.competition_notification_claims.length, 1);
  assert.equal(supabase.tables.competition_notification_claims[0].status, "sent");
  assert.equal(
    supabase.tables.competition_notification_deliveries.filter((row) => row.status === "sent").length,
    2,
  );
  assert.equal(results.reduce((count, result) => count + result.emailsSent, 0), 1);
  assert.equal(results.filter((result) => result.didWork).length, 1);
});

test("two different competitions can publish at the same time without sharing delivery claims", async () => {
  let emailCalls = 0;
  const supabase = makeFakeSupabase(async () => {
    emailCalls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { data: { success: true, emailId: `email-${emailCalls}` }, error: null };
  });

  await Promise.all([
    dispatchClubMedalDeliveries(supabase, "competition-a", [oneClubDelivery], { wait: async () => {} }),
    dispatchClubMedalDeliveries(supabase, "competition-b", [oneClubDelivery], { wait: async () => {} }),
  ]);

  assert.equal(emailCalls, 2);
  assert.equal(supabase.tables.notifications.length, 2);
  assert.equal(supabase.tables.competition_notification_deliveries.length, 4);
  assert.equal(
    supabase.tables.competition_notification_deliveries.filter((row) => row.status === "sent").length,
    4,
  );
});

test("an expired competition reservation can be reclaimed after an interrupted publication", async () => {
  let emailCalls = 0;
  const supabase = makeFakeSupabase(async () => {
    emailCalls++;
    return { data: { success: true, emailId: "email-recovered" }, error: null };
  });
  supabase.tables.competition_notification_claims.push({
    id: "claim-abandoned",
    competition_id: "competition-4",
    notification_type: "club_medal_summary",
    status: "sending",
    claim_token: "previous-owner",
    lease_expires_at: "2020-01-01T00:00:00.000Z",
  });

  const result = await dispatchClubMedalDeliveries(
    supabase,
    "competition-4",
    [oneClubDelivery],
    { wait: async () => {} },
  );

  assert.equal(result.didWork, true);
  assert.equal(result.alreadySent, true);
  assert.equal(result.inProgress, false);
  assert.equal(emailCalls, 1);
  assert.equal(supabase.tables.notifications.length, 1);
  assert.equal(supabase.tables.competition_notification_claims[0].status, "sent");
});

test("a later publication retries only failed email delivery", async () => {
  let emailCalls = 0;
  let shouldFail = true;
  const supabase = makeFakeSupabase(async () => {
    emailCalls++;
    if (shouldFail) return { data: { success: false, message: "temporary provider failure" }, error: null };
    return { data: { success: true, emailId: "email-retry-1" }, error: null };
  });

  const first = await dispatchClubMedalDeliveries(
    supabase,
    "competition-2",
    [oneClubDelivery],
    { wait: async () => {} },
  );
  assert.equal(first.emailsFailed, 1);
  assert.equal(first.emailsRetried, 1);
  assert.equal(first.inAppSent, 1);
  assert.equal(emailCalls, 2);
  assert.equal(supabase.tables.notifications.length, 1);
  assert.equal(supabase.tables.competition_notification_claims[0].status, "failed");

  shouldFail = false;
  const retry = await dispatchClubMedalDeliveries(
    supabase,
    "competition-2",
    [oneClubDelivery],
    { wait: async () => {} },
  );
  assert.equal(retry.emailsSent, 1);
  assert.equal(retry.inAppSent, 0);
  assert.equal(emailCalls, 3);
  assert.equal(supabase.tables.notifications.length, 1);
  assert.equal(supabase.tables.competition_notification_claims[0].status, "sent");
});

test("a medal summary marker does not block retrying only failed club emails", async () => {
  const callsByEmail = new Map();
  let recovered = false;
  const supabase = makeFakeSupabase(async (_functionName, { body }) => {
    const email = body.recipientEmail;
    callsByEmail.set(email, (callsByEmail.get(email) ?? 0) + 1);
    if (email === "second-manager@example.test" && !recovered) {
      return { data: { success: false, message: "temporary provider failure" }, error: null };
    }
    return { data: { success: true, emailId: `email-${email}` }, error: null };
  });
  const deliveries = [
    oneClubDelivery,
    {
      ...oneClubDelivery,
      recipientUserId: "club-manager-2",
      recipientEmail: "second-manager@example.test",
      emailPayload: {
        ...oneClubDelivery.emailPayload,
        recipientEmail: "second-manager@example.test",
      },
    },
  ];

  const first = await dispatchClubMedalDeliveries(
    supabase,
    "competition-3",
    deliveries,
    { wait: async () => {} },
  );
  assert.equal(first.emailsSent, 1);
  assert.equal(first.emailsFailed, 1);
  assert.equal(supabase.tables.notifications.length, 2);

  supabase.tables.competition_workflow_notifications.push({
    competition_id: "competition-3",
    step: "results",
    notification_type: "club_medal_summary",
  });
  recovered = true;

  const retry = await dispatchClubMedalDeliveries(
    supabase,
    "competition-3",
    deliveries,
    { wait: async () => {} },
  );

  assert.equal(retry.emailsSent, 1);
  assert.equal(retry.emailsFailed, 0);
  assert.equal(retry.inAppSent, 0);
  assert.equal(callsByEmail.get("manager@example.test"), 1);
  assert.equal(callsByEmail.get("second-manager@example.test"), 3);
  assert.equal(supabase.tables.notifications.length, 2);
  assert.equal(
    supabase.tables.competition_notification_deliveries.filter((row) => row.status === "sent").length,
    4,
  );
});

test("both publication routes use the shared delivery journal and SQL constrains duplicate claims", () => {
  assert.match(workflowRoute, /dispatchClubMedalDeliveries\(supabase, competition_id/);
  assert.match(autoPublishRoute, /dispatchClubMedalDeliveries\(supabase, competition_id/);
  assert.match(workflowRoute, /club_medal_summary_in_progress/);
  assert.match(autoPublishRoute, /club_medal_summary_in_progress/);
  assert.match(deliverySql, /UNIQUE \(competition_id, notification_type, recipient_user_id, channel\)/);
  assert.match(deliverySql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(deliverySql, /public\.is_staff_user\(\)/);
  assert.match(deliverySql, /staff_read_club_medal_delivery_notifications/);
  assert.match(readFileSync(path.join(root, "supabase/fixes/20261225_competition_notification_claims.sql"), "utf8"), /PRIMARY KEY \(competition_id, notification_type\)/);
});
