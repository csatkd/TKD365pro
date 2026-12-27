import pg from 'pg';
import type { PasswordRecoveryRateLimitKeys } from './passwordRecovery';

let pool: pg.Pool | null = null;

/**
 * The stored password may contain unescaped special characters, which a URL parser would read as
 * part of the host. Split at the last @ instead and pass discrete fields to the driver.
 */
export function parseDatabaseUrl(value: string): pg.PoolConfig {
  const match = value.trim().match(/^postgres(?:ql)?:\/\/(.+)@([^@/]+)\/([^?]+)(?:\?.*)?$/);
  const colon = match ? match[1].indexOf(':') : -1;
  if (!match || colon < 1) throw new Error('Password recovery database URL is invalid');

  const [host, port = '5432'] = match[2].split(':');
  const decode = (part: string) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part; // A literal % in an unescaped password.
    }
  };
  return {
    host,
    port: Number(port),
    user: decode(match[1].slice(0, colon)),
    password: decode(match[1].slice(colon + 1)),
    database: decode(match[3]),
  };
}

/** Direct server-side connection: the lookup and the limiter are never reachable with the public key. */
export function getPasswordRecoveryPool(): pg.Pool {
  if (pool) return pool;
  const connectionString = process.env.SUPABASE_DB_URL?.trim();
  if (!connectionString) throw new Error('Password recovery database is not configured');

  pool = new pg.Pool({
    ...parseDatabaseUrl(connectionString),
    // Encrypted; Supabase's pooler certificate is issued by its own authority.
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 4000,
    idleTimeoutMillis: 10000,
  });
  // An idle connection dropped by the server must not crash the API process.
  pool.on('error', () => {});
  return pool;
}

type Queryable = Pick<pg.Pool, 'query'>;

export async function consumePasswordRecoveryRateLimits(
  db: Queryable,
  keys: PasswordRecoveryRateLimitKeys,
): Promise<boolean> {
  const { rows } = await db.query(
    'SELECT public.consume_password_recovery_rate_limit($1, $2) AS allowed',
    [keys.ip, keys.identifier],
  );
  return rows[0]?.allowed === true;
}

export async function findEmailByTkdCode(db: Queryable, code: string): Promise<string | null> {
  const { rows } = await db.query(
    'SELECT email FROM public.user_profiles WHERE upper(tkd_code) = $1 LIMIT 2',
    [code],
  );
  // An ambiguous code must not send a recovery link to an arbitrary account.
  return rows.length === 1 ? rows[0].email ?? null : null;
}
