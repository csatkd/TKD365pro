import { spawnSync } from "node:child_process";
import process from "node:process";

type ConnectionParts = {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
};

type RestResult = {
  response: Response;
  body: string;
};

function parseConnectionString(value: string): ConnectionParts | undefined {
  const match = value.match(
    /^postgres(?:ql)?:\/\/(.+)@([^@/]+)\/([^?]+)(?:\?.*)?$/,
  );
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

const baseUrl = (
  process.env.SUPABASE_URL ??
  process.env.VITE_SUPABASE_URL ??
  ""
).replace(/\/$/, "");
const anonKey =
  process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? "";
const rawConnection = process.env.SUPABASE_DB_URL;

if (!baseUrl || !anonKey || !rawConnection) {
  console.error(
    "SUPABASE_URL / SUPABASE_ANON_KEY (ou VITE_*) et SUPABASE_DB_URL sont requis.",
  );
  process.exit(2);
}

const connection: ConnectionParts = (() => {
  const parsed = parseConnectionString(rawConnection);
  if (parsed) return parsed;
  console.error("SUPABASE_DB_URL must be a PostgreSQL connection URI.");
  process.exitCode = 2;
  throw new Error("Invalid Supabase database connection URI.");
})();

const marker = `tkd365-payment-check-${crypto.randomUUID().replaceAll("-", "")}`;
const freshEmail = `${marker}-fresh@example.invalid`;
const oldEmail = `${marker}-old@example.invalid`;

function runSql(sql: string): string {
  const result = spawnSync(
    "psql",
    [
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-A",
      "-t",
      "-h",
      connection.host,
      "-p",
      connection.port,
      "-U",
      connection.user,
      "-d",
      connection.database,
      "-c",
      sql,
    ],
    {
      encoding: "utf8",
      env: { ...process.env, PGPASSWORD: connection.password },
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `Database check failed: ${result.stderr.trim() || "psql exited unsuccessfully"}`,
    );
  }
  return result.stdout.trim();
}

async function request(
  table: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>,
  query?: Record<string, string>,
  returnRepresentation = false,
): Promise<RestResult> {
  const url = new URL(`/rest/v1/${table}`, baseUrl);
  for (const [key, value] of Object.entries(query ?? {}))
    url.searchParams.set(key, value);
  const response = await fetch(url, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "Content-Type": "application/json",
      ...(returnRepresentation ? { Prefer: "return=representation" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { response, body: await response.text() };
}

function expectCreated(result: RestResult, label: string): string {
  if (!result.response.ok) {
    throw new Error(
      `${label} failed with HTTP ${result.response.status}: ${result.body.slice(0, 500)}`,
    );
  }
  let rows: unknown;
  try {
    rows = JSON.parse(result.body);
  } catch {
    throw new Error(
      `${label} did not return a representation of the new registration.`,
    );
  }
  const id = Array.isArray(rows)
    ? (rows[0] as { id?: unknown } | undefined)?.id
    : undefined;
  if (typeof id !== "string" || !id) {
    throw new Error(`${label} did not return the new registration ID.`);
  }
  return id;
}

async function expectRejectedPayment(
  entryId: string,
  label: string,
): Promise<void> {
  const result = await request("competition_entry_payments", "POST", {
    entry_id: entryId,
    amount: 1,
    payment_method: "Virement bancaire",
    payment_ref: `${marker}-${label}`,
  });
  if (result.response.ok) {
    throw new Error(
      `${label} was accepted with HTTP ${result.response.status}.`,
    );
  }
  if (![400, 401, 403, 409].includes(result.response.status)) {
    throw new Error(
      `${label} returned unexpected HTTP ${result.response.status}: ${result.body.slice(0, 500)}`,
    );
  }
  console.log(`PASS|anon REST rejects ${label}`);
}

async function verifyAnonymousCannotReadPayment(
  entryId: string,
): Promise<void> {
  const result = await request("competition_entry_payments", "GET", undefined, {
    select: "id",
    entry_id: `eq.${entryId}`,
  });

  if ([401, 403].includes(result.response.status)) {
    console.log("PASS|anonymous cannot read registration payments");
    return;
  }
  if (!result.response.ok) {
    throw new Error(
      `Anonymous payment read returned unexpected HTTP ${result.response.status}: ${result.body.slice(0, 500)}`,
    );
  }

  let rows: unknown;
  try {
    rows = JSON.parse(result.body);
  } catch {
    throw new Error("Anonymous payment read returned an invalid response.");
  }
  if (!Array.isArray(rows) || rows.length !== 0) {
    throw new Error("Anonymous read returned payment rows.");
  }
  console.log("PASS|anonymous cannot read registration payments");
}

async function main(): Promise<void> {
  const failures: string[] = [];
  let freshEntryId: string | undefined;
  try {
    freshEntryId = expectCreated(
      await request(
        "competition_public_entries",
        "POST",
        {
          athlete_full_name: "Public payment integration check",
          submitter_email: freshEmail,
        },
        undefined,
        true,
      ),
      "Public registration",
    );
    console.log(
      "PASS|anon REST creates a public registration and returns its ID",
    );
  } catch (error) {
    failures.push(
      `Public registration: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (freshEntryId) {
    try {
      const payment = await request("competition_entry_payments", "POST", {
        entry_id: freshEntryId,
        amount: 1,
        payment_method: "Virement bancaire",
        payment_ref: `${marker}-first`,
      });
      if (!payment.response.ok) {
        throw new Error(
          `First payment failed with HTTP ${payment.response.status}: ${payment.body.slice(0, 500)}`,
        );
      }
      console.log("PASS|anon REST submits the first payment");
    } catch (error) {
      failures.push(
        `First payment: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    try {
      const persistedCount = runSql(
        `SELECT count(*) FROM public.competition_entry_payments p ` +
          `JOIN public.competition_public_entries e ON e.id = p.entry_id ` +
          `WHERE e.submitter_email = '${freshEmail}' AND p.payment_ref = '${marker}-first';`,
      );
      if (persistedCount !== "1") {
        throw new Error(
          `The successful payment was not persisted (matching rows: ${persistedCount || "none"}).`,
        );
      }
      console.log("PASS|the payment is present in the database");
    } catch (error) {
      failures.push(
        `Payment persistence: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    try {
      await expectRejectedPayment(freshEntryId, "a second payment");
      const paymentCount = runSql(
        `SELECT count(*) FROM public.competition_entry_payments p ` +
          `JOIN public.competition_public_entries e ON e.id = p.entry_id ` +
          `WHERE e.submitter_email = '${freshEmail}';`,
      );
      if (paymentCount !== "1") {
        throw new Error(
          `The second payment changed the stored payment count to ${paymentCount || "none"}.`,
        );
      }
    } catch (error) {
      failures.push(
        `Second payment rejection: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    try {
      await verifyAnonymousCannotReadPayment(freshEntryId);
    } catch (error) {
      failures.push(
        `Anonymous payment read: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  try {
    const oldEntryId = expectCreated(
      await request(
        "competition_public_entries",
        "POST",
        {
          athlete_full_name: "Old public payment integration check",
          submitter_email: oldEmail,
          created_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
        },
        undefined,
        true,
      ),
      "Old public registration fixture",
    );
    const oldEntryAge = runSql(
      `SELECT count(*) FROM public.competition_public_entries ` +
        `WHERE id = '${oldEntryId}' AND created_at < now() - interval '2 hours';`,
    );
    if (oldEntryAge !== "1") {
      throw new Error(
        "The old-registration fixture was not older than two hours.",
      );
    }
    await expectRejectedPayment(oldEntryId, "a payment on an old registration");
    const oldEntryPaymentCount = runSql(
      `SELECT count(*) FROM public.competition_entry_payments WHERE entry_id = '${oldEntryId}';`,
    );
    if (oldEntryPaymentCount !== "0") {
      throw new Error("A payment row was stored for the old registration.");
    }
  } catch (error) {
    failures.push(
      `Old registration rejection: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  try {
    const removedPayments = runSql(
      `DELETE FROM public.competition_entry_payments p ` +
        `USING public.competition_public_entries e ` +
        `WHERE p.entry_id = e.id AND e.submitter_email IN ('${freshEmail}', '${oldEmail}');`,
    );
    const removedEntries = runSql(
      `DELETE FROM public.competition_public_entries ` +
        `WHERE submitter_email IN ('${freshEmail}', '${oldEmail}');`,
    );
    console.log(
      `CLEANUP|payments=${removedPayments || "done"};entries=${removedEntries || "done"}`,
    );
  } catch (error) {
    failures.push(
      `Test-data cleanup: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  for (const failure of failures) console.error(`FAIL|${failure}`);
  if (failures.length > 0) process.exitCode = 1;
}

await main();
