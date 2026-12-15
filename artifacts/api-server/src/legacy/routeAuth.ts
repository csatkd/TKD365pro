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
  is_admin: boolean | null;
  is_super_admin: boolean | null;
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

async function hasValidPssSecret(req: NextRequest): Promise<boolean> {
  const pssSecret = process.env.PSS_WEBHOOK_API_KEY?.trim();
  if (!pssSecret) return false;

  const headerKey = req.headers.get('x-api-key')?.trim() || extractBearerToken(req);
  if (safeSecretEqual(headerKey, pssSecret)) return true;

  // Allow api_key inside JSON body without consuming the stream passed to the handler.
  try {
    const cloned = req.clone();
    const body = (await cloned.json()) as { api_key?: unknown } | null;
    if (body && typeof body.api_key === 'string') {
      return safeSecretEqual(body.api_key.trim(), pssSecret);
    }
  } catch {
    // Non-JSON or empty body; fall through to false.
  }
  return false;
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
    case 'pss_webhook':
      return isStaffProfile(profile) || profile.role === 'arbitre';
    case 'score_entry':
      return profile.is_active === true && (profile.role === 'arbitre' || profile.is_super_admin === true);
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

  if (policy === 'pss_webhook' && (await hasValidPssSecret(req))) {
    return null;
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

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('id, role, is_active, is_admin, is_super_admin')
    .eq('id', user.id)
    .maybeSingle();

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
