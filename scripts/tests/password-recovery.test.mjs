// Runs the real route logic and migration against a throwaway local PostgreSQL cluster.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";

import {
  PASSWORD_RECOVERY_RESPONSE,
  processPasswordRecoveryRequest,
} from "../../artifacts/api-server/src/legacy/passwordRecovery.ts";
import {
  consumePasswordRecoveryRateLimits,
  findEmailByTkdCode,
  parseDatabaseUrl,
} from "../../artifacts/api-server/src/legacy/passwordRecoveryRateLimit.ts";

test("a password with unescaped special characters keeps the right host", () => {
  const config = parseDatabaseUrl("postgresql://postgres.ref:p@ss#w/rd?%:1@aws-0.pooler.supabase.com:6543/postgres");
  assert.deepEqual(config, {
    host: "aws-0.pooler.supabase.com",
    port: 6543,
    user: "postgres.ref",
    password: "p@ss#w/rd?%:1",
    database: "postgres",
  });
  assert.equal(parseDatabaseUrl("postgresql://u:a%40b@host/db").password, "a@b");
  assert.throws(() => parseDatabaseUrl("not a url"));
});

test("password recovery by TKD code", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "recovery-db-"));
  const data = join(dir, "data");
  execFileSync("initdb", ["-D", data, "-U", "postgres", "-A", "trust"], { stdio: "ignore" });
  execFileSync("pg_ctl", ["-D", data, "-l", join(dir, "log"), "-o", `-k ${dir} -c listen_addresses=''`, "-w", "start"], { stdio: "ignore" });
  const db = new pg.Pool({ host: dir, user: "postgres", database: "postgres" });
  t.after(async () => {
    await db.end();
    execFileSync("pg_ctl", ["-D", data, "-m", "immediate", "stop"], { stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
  });

  await db.query(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE public.user_profiles (email text, tkd_code text);
    INSERT INTO public.user_profiles VALUES ('membre@example.com', 'TKD-1234');`);
  const migration = readFileSync(new URL("../../supabase/fixes/20261225_password_recovery_rate_limits.sql", import.meta.url), "utf8");
  await db.query(migration);
  await db.query(migration); // safe to run twice

  const sent = [];
  const failures = [];
  const request = (identifier, ip) =>
    processPasswordRecoveryRequest(identifier, ip, "test-secret", {
      checkRateLimit: (keys) => consumePasswordRecoveryRateLimits(db, keys),
      findEmailByTkdCode: (code) => findEmailByTkdCode(db, code),
      sendResetLink: async (email) => { sent.push(email); },
      onFailure: (stage) => failures.push(stage),
    });

  await t.test("a valid code sends to the registered address without returning it", async () => {
    const response = await request("tkd-1234", "10.0.0.1");
    assert.deepEqual(response, PASSWORD_RECOVERY_RESPONSE);
    assert.equal(sent.at(-1), "membre@example.com");
    assert.ok(!JSON.stringify(response).includes("membre@"));
  });

  await t.test("an unknown code gets the same response and reaches no account", async () => {
    assert.deepEqual(await request("TKD-9999", "10.0.0.2"), PASSWORD_RECOVERY_RESPONSE);
    assert.match(sent.at(-1), /@example\.invalid$/);
  });

  await t.test("the per-identifier limit holds across different addresses", async () => {
    sent.length = 0;
    for (let i = 0; i < 4; i++) {
      assert.deepEqual(await request("TKD-1234", `10.1.0.${i}`), PASSWORD_RECOVERY_RESPONSE);
    }
    // One attempt was already used above, so the fifth one is refused.
    assert.equal(sent.filter((email) => email === "membre@example.com").length, 3);
    assert.match(sent.at(-1), /@example\.invalid$/);
  });

  await t.test("the per-address limit stops code scanning, even in parallel", async () => {
    await db.query("TRUNCATE public.password_recovery_rate_limits");
    sent.length = 0;
    await Promise.all(Array.from({ length: 12 }, (_, i) => request(`user${i}@example.com`, "10.2.0.1")));
    assert.equal(sent.filter((email) => email.startsWith("user")).length, 8);
  });

  await t.test("the public and signed-in roles cannot call the limiter or read its table", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.query(
        `SELECT has_function_privilege($1, 'public.consume_password_recovery_rate_limit(text,text)', 'EXECUTE') AS run,
                has_table_privilege($1, 'public.password_recovery_rate_limits', 'SELECT') AS read`,
        [role],
      );
      assert.deepEqual(rows[0], { run: false, read: false });
    }
  });

  assert.deepEqual(failures, []);

  await t.test("a limiter outage closes code lookups but keeps email recovery", async () => {
    await db.query("DROP FUNCTION public.consume_password_recovery_rate_limit(text, text)");
    await request("TKD-1234", "10.3.0.1");
    assert.match(sent.at(-1), /@example\.invalid$/);
    await request("direct@example.com", "10.3.0.1");
    assert.equal(sent.at(-1), "direct@example.com");
  });
});
