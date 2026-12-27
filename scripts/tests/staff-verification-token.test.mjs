// Runs the real router, route handler and SQL function against a throwaway local
// PostgreSQL cluster. Only the Supabase client is replaced.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import pg from "pg";

const apiRequire = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const express = apiRequire("express");

let db;
let rpcCalls = 0;

// Factory seam instead of `mock.module` (unsupported by the tsx loader on Node 20).
const { setSupabaseClientFactory } = await import("../../artifacts/api-server/src/legacy/supabaseServer.ts");
setSupabaseClientFactory(async () => ({
  rpc: async (name, args) => {
    rpcCalls++;
    assert.equal(name, "confirm_staff_email_verification");
    const client = await db.connect();
    try {
      await client.query("SET ROLE anon");
      const { rows } = await client.query(
        "SELECT public.confirm_staff_email_verification($1, $2) AS outcome",
        [args.p_staff_id, args.p_token],
      );
      return { data: rows[0].outcome, error: null };
    } catch (error) {
      return { data: null, error };
    } finally {
      await client.query("RESET ROLE");
      client.release();
    }
  },
}));

const { createLegacyRouter } = await import("../../artifacts/api-server/src/legacy/router.ts");

function confirmationFunctionSql() {
  const fix = readFileSync(
    new URL("../../supabase/fixes/20261214_close_open_table_access.sql", import.meta.url),
    "utf8",
  );
  const start = fix.indexOf("CREATE OR REPLACE FUNCTION public.confirm_staff_email_verification(");
  const grant = "GRANT EXECUTE ON FUNCTION public.confirm_staff_email_verification(uuid, text) TO anon, authenticated;";
  const end = fix.indexOf(grant, start);
  assert.ok(start >= 0 && end > start, "confirmation function not found in the SQL fix");
  return fix.slice(start, end + grant.length);
}

const INVALID = { success: false, error: "Code invalide ou introuvable." };
const EXPIRED = { success: false, error: "Ce code a expiré. Veuillez en demander un nouveau." };
const REQUIRED = { success: false, error: "staffId and token are required" };

test("staff e-mail confirmation only accepts a live, unused token", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "staff-verification-db-"));
  const data = join(dir, "data");
  execFileSync("initdb", ["-D", data, "-U", "postgres", "-A", "trust"], { stdio: "ignore" });
  execFileSync("pg_ctl", ["-D", data, "-l", join(dir, "log"), "-o", `-k ${dir} -c listen_addresses=''`, "-w", "start"], { stdio: "ignore" });
  db = new pg.Pool({ host: dir, user: "postgres", database: "postgres" });
  const app = express();
  app.use(express.json());
  app.use("/api", createLegacyRouter());
  const server = createServer(app);
  t.after(async () => {
    server.close();
    await db.end();
    execFileSync("pg_ctl", ["-D", data, "-m", "immediate", "stop"], { stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/staff/confirm-verification`;

  await db.query(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE TABLE public.federation_staff (
      id uuid PRIMARY KEY,
      email_verified boolean NOT NULL DEFAULT false,
      updated_at timestamptz
    );
    CREATE TABLE public.staff_email_verifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      staff_id uuid NOT NULL REFERENCES public.federation_staff(id),
      token text NOT NULL,
      verified_at timestamptz,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE public.federation_staff ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.staff_email_verifications ENABLE ROW LEVEL SECURITY;`);
  await db.query(confirmationFunctionSql());

  // Anonymous request: no cookie and no Authorization header.
  const send = async (rawBody, contentType = "application/json") => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": contentType },
      body: rawBody,
    });
    const text = await response.text();
    return { status: response.status, text };
  };
  const confirm = async (body) => {
    const { status, text } = await send(JSON.stringify(body));
    return { status, body: JSON.parse(text) };
  };

  const issue = async (token, lifetime = "1 hour") => {
    const staffId = randomUUID();
    await db.query("INSERT INTO public.federation_staff (id) VALUES ($1)", [staffId]);
    await db.query(
      `INSERT INTO public.staff_email_verifications (staff_id, token, expires_at)
       VALUES ($1, $2, now() + $3::interval)`,
      [staffId, token, lifetime],
    );
    return staffId;
  };
  const stateOf = async (staffId) => {
    const { rows } = await db.query(
      `SELECT s.email_verified, s.updated_at, v.verified_at
       FROM public.federation_staff s
       JOIN public.staff_email_verifications v ON v.staff_id = s.id
       WHERE s.id = $1`,
      [staffId],
    );
    return rows[0];
  };
  const untouched = { email_verified: false, updated_at: null, verified_at: null };

  await t.test("a missing staffId or token is rejected before the database", async () => {
    const staffId = await issue("111111");
    const callsBefore = rpcCalls;
    for (const body of [
      {},
      { staffId },
      { staffId, token: "" },
      { staffId, token: null },
      { token: "111111" },
      { staffId: "", token: "111111" },
    ]) {
      assert.deepEqual(await confirm(body), { status: 400, body: REQUIRED }, JSON.stringify(body));
    }
    assert.equal(rpcCalls, callsBefore);
    assert.deepEqual(await stateOf(staffId), untouched);
  });

  await t.test("an unreadable body or malformed staffId never reaches the database", async () => {
    const staffId = await issue("222222");
    const callsBefore = rpcCalls;
    for (const [body, type] of [
      ["{not json", "application/json"],
      ["null", "application/json"],
      [`staffId=${staffId}&token=222222`, "application/x-www-form-urlencoded"],
    ]) {
      const { status, text } = await send(body, type);
      assert.ok(status >= 400, `${body} returned ${status}`);
      assert.doesNotMatch(text, /"success":true/);
    }
    for (const malformed of ["abc", `${staffId}x`, "' OR '1'='1", 42]) {
      assert.deepEqual(
        await confirm({ staffId: malformed, token: "222222" }),
        { status: 400, body: INVALID },
        String(malformed),
      );
    }
    assert.equal(rpcCalls, callsBefore);
    assert.deepEqual(await stateOf(staffId), untouched);
  });

  await t.test("a wrong or malformed token is rejected", async () => {
    const staffId = await issue("333333");
    const otherStaffId = await issue("444444");
    for (const token of ["000000", "444444", "33333", "3333330", " 333333", "   ", "%", "' OR '1'='1", {}, true]) {
      assert.deepEqual(
        await confirm({ staffId, token }),
        { status: 400, body: INVALID },
        JSON.stringify(token),
      );
    }
    assert.deepEqual(await confirm({ staffId: randomUUID(), token: "333333" }), { status: 400, body: INVALID });
    assert.deepEqual(await stateOf(staffId), untouched);
    assert.deepEqual(await stateOf(otherStaffId), untouched);
  });

  await t.test("an expired token is rejected every time", async () => {
    const staffId = await issue("555555", "-1 second");
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.deepEqual(await confirm({ staffId, token: "555555" }), { status: 400, body: EXPIRED });
    }
    assert.deepEqual(await stateOf(staffId), untouched);
  });

  await t.test("a valid token works once and cannot be replayed", async () => {
    const staffId = await issue("666666");
    assert.deepEqual(await confirm({ staffId, token: "666666" }), { status: 200, body: { success: true } });
    const confirmed = await stateOf(staffId);
    assert.equal(confirmed.email_verified, true);
    assert.ok(confirmed.verified_at);

    assert.deepEqual(await confirm({ staffId, token: "666666" }), { status: 400, body: INVALID });
    assert.deepEqual(await stateOf(staffId), confirmed);
  });

  await t.test("simultaneous submissions consume a token only once", async () => {
    const staffId = await issue("777777");
    // Hold the row lock until several requests are queued on it, so they truly overlap.
    const blocker = await db.connect();
    let pending;
    try {
      await blocker.query("BEGIN");
      await blocker.query("SELECT 1 FROM public.staff_email_verifications WHERE staff_id = $1 FOR UPDATE", [staffId]);
      pending = Array.from({ length: 5 }, () => confirm({ staffId, token: "777777" }));
      const deadline = Date.now() + 10_000;
      let waiting = 0;
      while (waiting < pending.length) {
        assert.ok(Date.now() < deadline, `only ${waiting} requests reached the row lock`);
        const { rows } = await blocker.query(
          "SELECT pg_stat_clear_snapshot(), (SELECT count(*)::int FROM pg_stat_activity WHERE wait_event_type = 'Lock') AS waiting",
        );
        waiting = rows[0].waiting;
      }
    } finally {
      await blocker.query("COMMIT");
      blocker.release();
    }
    const results = await Promise.all(pending);
    assert.equal(results.filter((result) => result.status === 200).length, 1);
    for (const result of results.filter((item) => item.status !== 200)) {
      assert.deepEqual(result, { status: 400, body: INVALID });
    }
  });
});
