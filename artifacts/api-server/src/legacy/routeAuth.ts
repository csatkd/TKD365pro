import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from './next-server';
import { NextResponse } from './next-server';
import { createClient } from './supabaseServer';

export type AccessPolicy =
  | 'public'
  | 'public_token'
  | 'authenticated'
  | 'staff'
  | 'staff_or_referee'
  | 'score_entry'
  | 'staff_or_club'
  | 'staff_or_coach'
  | 'staff_or_maitre'
  | 'staff_or_cron'
  | 'pss_webhook';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type RoutePolicy = AccessPolicy | Partial<Record<HttpMethod, AccessPolicy>>;

interface UserProfileRow {
  id: string;
  role: string | null;
  is_active: boolean | null;
  account_locked?: boolean | null;
  is_admin: boolean | null;
  is_super_admin: boolean | null;
  is_independent_organizer: boolean | null;
}

function safeSecretEqual(candidate: string | null | undefined, expected: string | undefined): boolean {
  if (!expected || !candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function hasValidCronSecret(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  return safeSecretEqual(extractBearerToken(req), cronSecret);
}

// A PSS transport credential, when supplied, is an extra check, not a
// database identity. Only a verified Supabase score-entry account can write.
async function validPssTransport(req: NextRequest): Promise<boolean> {
  const expected = process.env.PSS_WEBHOOK_API_KEY?.trim();
  const bearer = extractBearerToken(req);
  const header = req.headers.get('x-api-key');
  if (header !== null && !safeSecretEqual(header.trim(), expected)) return false;
  if (bearer && bearer.split('.').length !== 3 && !safeSecretEqual(bearer, expected)) return false;
  try {
    const body: unknown = await req.clone().json();
    if (body && typeof body === 'object' && 'api_key' in body) {
      const key = body.api_key;
      if (typeof key !== 'string' || !safeSecretEqual(key.trim(), expected)) return false;
    }
  } catch {
    // The handler validates malformed JSON. Do not consume its original body.
  }
  return true;
}

function isStaffProfile(profile: UserProfileRow): boolean {
  return (
    profile.role === 'federation' ||
    profile.role === 'ligue' ||
    profile.is_admin === true ||
    profile.is_super_admin === true
  );
}

function profileSatisfiesPolicy(profile: UserProfileRow, policy: AccessPolicy): boolean {
  if (profile.is_active === false) return false;

  switch (policy) {
    case 'authenticated':
      return true;
    case 'staff':
    case 'staff_or_cron':
      return isStaffProfile(profile);
    case 'staff_or_maitre':
      return isStaffProfile(profile) || profile.role === 'maitre';
    case 'staff_or_referee':
      return isStaffProfile(profile) || profile.role === 'arbitre';
    case 'pss_webhook':
    case 'score_entry':
      return profile.is_active === true && profile.account_locked === false && (
        profile.is_super_admin === true ||
        (profile.role === 'arbitre' && profile.is_independent_organizer !== true)
      );
    case 'staff_or_club':
      return isStaffProfile(profile) || profile.role === 'club';
    case 'staff_or_coach':
      return (
        isStaffProfile(profile) ||
        profile.role === 'club' ||
        profile.role === 'coach' ||
        profile.role === 'maitre'
      );
    default:
      return false;
  }
}

export function resolvePolicy(routePolicy: RoutePolicy, method: HttpMethod): AccessPolicy {
  if (typeof routePolicy === 'string') return routePolicy;
  return routePolicy[method] ?? 'staff';
}

/**
 * Verifies that the incoming request satisfies the declared route policy.
 * Returns null when authorized, or a 401/403 JSON Response when rejected.
 */
export async function enforceRoutePolicy(
  req: NextRequest,
  policy: AccessPolicy
): Promise<Response | null> {
  if (policy === 'public' || policy === 'public_token') {
    return null;
  }

  if (policy === 'staff_or_cron' && hasValidCronSecret(req)) {
    return null;
  }

  if (policy === 'pss_webhook') {
    const decision = await authorizePssScoreWrite(req);
    return decision.authorized ? null : decision.response;
  }

  let supabase = await createClient();
  let user = null;

  const { data: cookieUserData, error: cookieAuthError } = await supabase.auth.getUser();
  if (!cookieAuthError && cookieUserData?.user) {
    user = cookieUserData.user;
  } else {
    const bearer = extractBearerToken(req);
    if (bearer) {
      const bearerClient = await createClient(bearer);
      const { data: bearerUserData, error: bearerAuthError } = await bearerClient.auth.getUser(bearer);
      if (!bearerAuthError && bearerUserData?.user) {
        user = bearerUserData.user;
        supabase = bearerClient;
      }
    }
  }

  if (!user) {
    return NextResponse.json(
      { success: false, error: 'Authentification requise' },
      { status: 401 }
    );
  }

  // Separate literal queries retain the Supabase type parser's exact field
  // inference; scoring still requires the explicit non-locked account state.
  const { data: profile, error: profileError } = policy === 'score_entry'
    ? await supabase.from('user_profiles')
        .select('id, role, is_active, is_admin, is_super_admin, is_independent_organizer, account_locked')
        .eq('id', user.id).maybeSingle()
    : await supabase.from('user_profiles')
        .select('id, role, is_active, is_admin, is_super_admin, is_independent_organizer')
        .eq('id', user.id).maybeSingle();

  if (profileError) {
    return NextResponse.json(
      { success: false, error: 'Impossible de vérifier le profil utilisateur' },
      { status: 403 }
    );
  }

  if (!profile) {
    // Allow freshly signed-up users without a profile row yet on 'authenticated' routes only.
    if (policy === 'authenticated') {
      return null;
    }
    return NextResponse.json(
      { success: false, error: 'Accès refusé : profil actif requis' },
      { status: 403 }
    );
  }

  if (!profileSatisfiesPolicy(profile as UserProfileRow, policy)) {
    return NextResponse.json(
      { success: false, error: 'Accès refusé : rôle insuffisant' },
      { status: 403 }
    );
  }

  return null;
}

type PssDecision =
  | { authorized: true; client: Awaited<ReturnType<typeof createClient>> }
  | { authorized: false; response: Response };

/** Verify the actual user of the very same client that will perform the writes. */
export async function authorizePssScoreWrite(req: NextRequest): Promise<PssDecision> {
  const reject = (status: 401 | 403, error: string): PssDecision => ({
    authorized: false, response: NextResponse.json({ success: false, error }, { status }),
  });
  if (!(await validPssTransport(req))) return reject(401, 'Authentification PSS invalide');

  const bearer = extractBearerToken(req);
  // An explicit JWT wins over cookies; never fall back to a different account.
  // A legacy transport-only Bearer key can coexist with an authorized cookie.
  const jwt = bearer && bearer.split('.').length === 3 ? bearer : null;
  const client = await createClient(jwt ?? undefined);
  const { data, error } = jwt ? await client.auth.getUser(jwt) : await client.auth.getUser();
  const user = error ? null : data?.user;
  if (!user) return reject(401, 'Session de saisie de scores requise');

  const { data: profile, error: profileError } = await client
    .from('user_profiles')
    .select('id, role, is_active, is_admin, is_super_admin, is_independent_organizer, account_locked')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError || !profile || profile.id !== user.id ||
      !profileSatisfiesPolicy(profile as UserProfileRow, 'score_entry')) {
    return reject(403, 'Accès refusé : rôle de saisie actif requis');
  }
  return { authorized: true, client };
}
