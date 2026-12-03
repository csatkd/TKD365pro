import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// ─── Server-side console suppressor ──────────────────────────────────────────
// Supabase's internal GoTrueClient logs refresh-token errors via console.error
// on the Node.js side (middleware runs in the Edge/Node runtime).
// We suppress those here so they never appear in the server logs.
const _origError = console.error.bind(console);
const _origWarn = console.warn.bind(console);
const _isRefreshMsg = (...args: any[]): boolean => {
  for (const a of args) {
    if (!a) continue;
    if (
      a?.__isAuthError === true ||
      a?.code === 'refresh_token_not_found' ||
      a?.code === 'invalid_grant'
    )
      return true;
    const s = (
      typeof a === 'string'
        ? a
        : a?.message || a?.error_description || a?.error || ''
    ).toLowerCase();
    if (
      s.includes('refresh token not found') ||
      s.includes('invalid refresh token') ||
      s.includes('refresh_token_not_found') ||
      s.includes('invalid_grant') ||
      s.includes('authapierror')
    )
      return true;
  }
  return false;
};
console.error = (...args: any[]) => { if (_isRefreshMsg(...args)) return; _origError(...args); };
console.warn  = (...args: any[]) => { if (_isRefreshMsg(...args)) return; _origWarn(...args); };
// ─────────────────────────────────────────────────────────────────────────────

function getProjectRef(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  return url.match(/https:\/\/([^.]+)\./)?.[1] ?? '';
}

function injectTokenFromHeader(request: NextRequest): void {
  const token = request.headers.get('x-sb-token');
  if (!token) return;
  const hasCookie = request.cookies.getAll().some((c) => c.name.includes('auth-token'));
  if (hasCookie) return;
  request.cookies.set(`sb-${getProjectRef()}-auth-token`, token);
}

/** Returns true only if there is an auth cookie that contains a refresh_token */
function hasValidAuthCookie(request: NextRequest): boolean {
  const authCookies = request.cookies
    .getAll()
    .filter((c) => c.name.includes('auth-token') || c.name.startsWith('sb-'));

  if (authCookies.length === 0) return false;

  for (const cookie of authCookies) {
    try {
      const decoded = decodeURIComponent(cookie.value);
      const parsed = JSON.parse(decoded);
      const refreshToken =
        parsed?.refresh_token || parsed?.currentSession?.refresh_token;
      if (refreshToken) return true;
    } catch {
      // Not JSON or malformed — could be a chunked cookie segment.
      // If the cookie name looks like a real auth cookie, treat it as potentially valid
      // and let Supabase's getUser() do the actual validation below.
      if (cookie.name.includes('auth-token') || cookie.name.match(/^sb-[a-z0-9]+-auth-token/)) {
        return true;
      }
    }
  }
  return false;
}

// Protected routes that require authentication
const PROTECTED_ROUTES = [
  '/home-dashboard',
  '/athletes',
  '/competitions',
  '/grades',
  '/members',
  '/designations',
  '/formations',
  '/clubs',
  '/notifications',
  '/reports',
  '/activity-log',
  '/settings',
  // Staff workflows
  '/staff-admin',
  '/staff-reporting',
  '/staff-audit-changes',
  '/staff-channel',
  '/staff-event-registration',
  '/staff-profile',
  '/staff-metrics',
  '/staff-system-audit',
  '/staff-competition-metrics',
  '/staff-payment-reconciliation',
  // Referee workflows
  '/referee-scoring',
  '/arbitre-live-scoring',
  '/referee-dashboard',
  '/referee-assignment',
  '/tatami-scoring',
  '/pss-interface',
  // Athlete workflows
  '/athlete-dashboard',
  '/athlete-my-profile',
  '/athlete-portal',
  '/athlete-stats',
  '/athlete-competition-dashboard',
  '/athlete-registration',
  '/athlete-database',
  // Coach workflows
  '/coach-dashboard',
  '/coach-screen',
  '/coach-club-admin',
  '/coach-team-dashboard',
  // Club workflows
  '/club-manager',
  '/club-dashboard',
  '/club-overview',
  '/club-competition-registration',
  // Operations & competition management
  '/operations-dashboard',
  '/live-match-dashboard',
  '/live-bracket-management',
  '/bracket-generator',
  '/bracket-approval-gate',
  '/results-visibility-admin',
  '/officials-management',
  '/weigh-in',
  '/kyorugi-manage',
  '/kyorugi-bracket',
  '/competition-definition',
  '/competition-entry',
  '/competition-outcomes',
  '/competition-design',
  '/competition-archive',
  '/competition-exports',
  '/protests-claims',
  '/passage-grades',
  '/frais-participation',
  '/designations',
  '/judge-management',
  '/judge-staff',
  '/belt-progression',
  '/live-results',
  '/live-leaderboard',
  '/match-results',
  '/match-outcomes',
  '/results-rankings',
  '/rankings-leaderboards',
  '/scoreboard',
  '/weigh-in',
  '/oversight-dashboard',
  '/notification-hub',
  '/notification-feed',
  '/payment-invoices',
  '/exports',
  '/documents-repository',
  '/messaging',
  '/event-checkin',
  '/event-checkout',
  '/event-reports',
  '/events',
  '/poomsae',
  '/kyorugi',
  '/federation-admin-dashboard',
  '/federation-ops-admin',
  '/federation-dossier-review',
  '/federation-staff-settings',
  '/federation-audit',
  '/federation-staff',
  '/federation-profile',
  '/federation-kpis',
  '/federation-landing',
  '/admin-users',
  '/admin-control-panel',
  '/admin-content',
  '/admin-audit-trail',
  '/admin-templates',
  '/admin-email-templates',
  '/admin-data-populator',
  '/super-admin-hub',
  '/super-admin-roles',
  '/super-admin-staff',
  '/super-admin-users',
  '/super-admin-clubs',
  '/super-admin-competitions',
  '/super-admin-permissions',
  '/super-admin-account-gen',
  '/super-admin-audit-timeline',
  '/role-management',
  '/comprehensive-reports',
  '/analytics-dashboard',
  '/staff-reporting',
  '/email-notifications',
  '/master-admin',
  '/athlete-portal-dashboard',
  '/coach-dedicated-portal',
  // Federation screens
  '/federation-direct-messaging',
  '/federation-staff-management',
  '/federation-competition-exports',
  '/federation-competitions',
  '/federation-admin-staff',
  '/federation-coach-management',
  '/federation-competition-pairings',
  '/federation-broadcast-center',
  '/federation-payment-admin',
  '/federation-notification-hub',
  '/federation-staff-admin',
  '/federation-staff-accounts',
  '/federation-staff-setup',
  '/federation-staff-roles',
  '/federation-staff-settings',
  '/federation-settings',
  '/federation-system-config',
  '/federation-overview-dashboard',
  '/federation-reporting',
  '/federation-reports',
  '/federation-payment-overview',
  '/federation-notifications',
  '/federation-analytics',
  '/federation-athletes',
  '/federation-athlete-management',
  '/federation-admin-users',
  '/federation-admin-dashboard',
  '/federation-dossier-review',
  '/federation-exports',
  '/federation-competition-registrations',
  '/federation-results-publisher',
  '/federation-csv-import',
  '/federation-documents',
  '/federation-kpis',
  '/federation-ops-admin',
  // Athlete screens
  '/athlete-competition-hub',
  '/athlete-competition-portal',
  '/athlete-competition-dashboard',
  '/athlete-analytics',
  '/athlete-notifications',
  '/athlete-profiles',
  '/athlete-my-profile',
  '/athlete-personal-dashboard',
  '/athlete-registration-portal',
  '/athlete-management',
  '/athlete-database',
  '/athletes-directory',
  '/athlete-profiles-publiques',
  '/athlete-portal',
  // Coach screens
  '/coach-athlete-matching',
  '/coach-athlete-results',
  '/coach-competition-hub',
  '/coach-portal',
  '/coach-screen',
  // Competition screens
  '/competition-admin',
  '/competition-day-execution',
  '/competition-enrollment',
  '/competition-finance',
  '/competition-management',
  '/competition-payment-management',
  '/competition-registration-hub',
  '/competition-results',
  '/competition-scoreboard',
  '/competition-settings',
  '/competition-setup',
  '/competition-stream',
  '/competition-outcomes',
  '/competitions-publiques',
  '/clubs-competition-portal',
  '/clubs-directory',
  '/club-competition-hub',
  '/club-competition-registration',
  '/ligue-competition-portal',
  // Admin screens
  '/admin-audit-log',
  '/admin-export-center',
  '/admin-federation-exports',
  '/admin-reporting-dashboard',
  '/admin-data-export',
  '/admin-users',
  '/admin-control-panel',
  '/admin-content',
  '/admin-audit-trail',
  '/admin-templates',
  '/admin-email-templates',
  '/admin-data-populator',
  // Staff screens
  '/staff-administration',
  '/staff-athlete-import',
  '/staff-event-registration',
  '/staff-payment-reconciliation',
  '/staff-scoreboard',
  '/staff-user-management',
  '/staff-admin',
  '/staff-reporting',
  '/staff-audit-changes',
  '/staff-channel',
  '/staff-profile',
  '/staff-metrics',
  '/staff-system-audit',
  '/staff-competition-metrics',
  // Other protected screens
  '/payment-reconciliation',
  '/account-management',
  '/account-settings',
  '/account-profile',
  '/personal-profile',
  '/user-management',
  '/user-profile',
  '/age-weight-categories',
  '/belt-management',
  '/belt-progression',
  '/certificate-generator',
  '/comprehensive-reports',
  '/analytics-dashboard',
  '/ai-performance-dashboard',
  '/live-stream-admin',
  '/live-streaming',
  '/live-bracket-view',
  '/live-match-dashboard',
  '/live-leaderboard',
  '/live-results',
  '/live-bracket-management',
  '/match-result-validation',
  '/match-scoring-input',
  '/match-results',
  '/match-outcomes',
  '/notification-inbox',
  '/notifications-dashboard',
  '/oversight-dashboard',
  '/post-competition-recorder',
  '/public-athlete-portal',
  '/public-registration',
  '/registration-management',
  '/role-management',
  '/staff-reporting',
  '/email-notifications',
];

export async function middleware(request: NextRequest) {
  injectTokenFromHeader(request);
  let supabaseResponse = NextResponse.next({ request });

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_ROUTES.some((route) => pathname.startsWith(route));

  // If there are no valid auth cookies, skip the Supabase getUser() call entirely.
  // This prevents the "refresh_token_not_found" error from being triggered when
  // there is no session at all (e.g. first visit, after logout, stale cookies).
  if (!hasValidAuthCookie(request)) {
    // Clear any stale/partial auth cookies
    const staleCookies = request.cookies
      .getAll()
      .filter((c) => c.name.includes('auth-token') || c.name.startsWith('sb-'));
    staleCookies.forEach(({ name }) => {
      supabaseResponse.cookies.set(name, '', { maxAge: 0, path: '/' });
    });

    if (isProtected) {
      const url = request.nextUrl.clone();
      url.pathname = '/sign-up-login-screen';
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            supabaseResponse.cookies.set(name, value, options);
          });
        },
      },
      // Add suppressGetSessionWarnings to the Supabase client config
      suppressGetSessionWarnings: true,
    }
  );

  let user = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error) {
      user = data.user;
    } else {
      // Invalid/expired refresh token — clear stale cookies and treat as unauthenticated
      const cookiesToClear = request.cookies.getAll().filter((c) =>
        c.name.includes('auth-token') || c.name.startsWith('sb-')
      );
      cookiesToClear.forEach(({ name }) => {
        supabaseResponse.cookies.set(name, '', { maxAge: 0, path: '/' });
      });
    }
  } catch {
    // Network or unexpected error — treat as unauthenticated
    user = null;
  }

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = '/sign-up-login-screen';
    return NextResponse.redirect(url);
  }

  // ── Email verification gate ──────────────────────────────────────────────
  // If user is authenticated but email is NOT confirmed (Supabase Auth level),
  // block access to protected routes and redirect to the verification page.
  // Allow: /email-verification, /sign-up-login-screen, /auth/callback, API routes
  if (
    user &&
    isProtected &&
    !pathname.startsWith('/email-verification') &&
    !pathname.startsWith('/complete-profile') &&
    !pathname.startsWith('/sign-up-login-screen') &&
    !pathname.startsWith('/auth/') &&
    !pathname.startsWith('/api/')
  ) {
    const emailConfirmedAt = user.email_confirmed_at;
    if (!emailConfirmedAt) {
      const url = request.nextUrl.clone();
      url.pathname = '/email-verification';
      // Pass the email so the page can show it and allow resend
      const userEmail = user.email ?? '';
      url.searchParams.set('email', userEmail);
      url.searchParams.set('mode', 'signup');
      return NextResponse.redirect(url);
    }
  }
  // ────────────────────────────────────────────────────────────────────────

  // ── Profile completion gate ──────────────────────────────────────────────
  // If user is authenticated, email is confirmed, but profile is NOT completed,
  // block access to protected routes and redirect to /complete-profile.
  // Allow: /complete-profile, /email-verification, /sign-up-login-screen, /auth/callback, API routes
  if (
    user &&
    user.email_confirmed_at &&
    isProtected &&
    !pathname.startsWith('/complete-profile') &&
    !pathname.startsWith('/email-verification') &&
    !pathname.startsWith('/sign-up-login-screen') &&
    !pathname.startsWith('/auth/') &&
    !pathname.startsWith('/api/')
  ) {
    // Check profile_completed_at in user_profiles
    const { data: profileRow } = await supabase
      .from('user_profiles')
      .select('profile_completed_at, is_super_admin')
      .eq('id', user.id)
      .single();

    // Super admins bypass the profile completion gate
    const isSuperAdmin = profileRow?.is_super_admin === true ||
      user.user_metadata?.is_super_admin === true;

    if (!isSuperAdmin && profileRow && !profileRow.profile_completed_at) {
      const url = request.nextUrl.clone();
      url.pathname = '/complete-profile';
      return NextResponse.redirect(url);
    }
  }
  // ────────────────────────────────────────────────────────────────────────

  // Redirect authenticated users away from login page to their role-based dashboard
  if (user && pathname === '/sign-up-login-screen') {
    const url = request.nextUrl.clone();
    // Determine role from user metadata for fast redirect (no DB call needed)
    const meta = user.user_metadata || {};
    const isSuperAdmin = meta.is_super_admin === true;
    const role = meta.role as string | undefined;

    let destination = '/home-dashboard';
    if (isSuperAdmin) {
      destination = '/super-admin-hub';
    } else if (role === 'federation' || role === 'ligue') {
      destination = '/federation-admin-dashboard';
    } else if (role === 'club') {
      destination = '/club-dashboard';
    } else if (role === 'coach' || role === 'maitre') {
      destination = '/coach-dashboard';
    } else if (role === 'arbitre') {
      destination = '/referee-dashboard';
    } else if (role === 'athlete') {
      destination = '/athlete-dashboard';
    }

    url.pathname = destination;
    return NextResponse.redirect(url);
  }

  // ── Role-based route access control ─────────────────────────────────────
  // Only applies to authenticated users on protected routes.
  // Super-admins, federation, ligue, maitre (staff) → full access.
  // coach / club → restricted to their module routes.
  // athlete → restricted to profile and results routes.
  if (
    user &&
    isProtected &&
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/auth/') &&
    !pathname.startsWith('/complete-profile') &&
    !pathname.startsWith('/email-verification') &&
    !pathname.startsWith('/home-dashboard') &&
    !pathname.startsWith('/sign-up-login-screen')
  ) {
    const meta = user.user_metadata || {};
    const isSuperAdmin =
      meta.is_super_admin === true ||
      (await (async () => {
        // Fallback: check DB only if metadata doesn't have the flag
        if (meta.is_super_admin !== undefined) return false;
        try {
          const { data } = await supabase
            .from('user_profiles')
            .select('is_super_admin')
            .eq('id', user.id)
            .single();
          return data?.is_super_admin === true;
        } catch {
          return false;
        }
      })());

    const role = (meta.role as string | undefined) ?? '';

    // Staff roles have unrestricted access
    const isStaff =
      isSuperAdmin ||
      role === 'federation' ||
      role === 'ligue' ||
      role === 'maitre' ||
      role === 'arbitre' ||
      role === 'club';

    if (!isStaff) {
      if (role === 'coach') {
        // Coaches: allowed routes
        const coachAllowedPrefixes = [
          '/coach-athlete-pool',
          '/coach-athlete-results',
          '/coach-athlete-matching',
          '/coach-competition-hub',
          '/coach-club-admin',
          '/coach-club-registrations',
          '/coach-dashboard',
          '/coach-dedicated-portal',
          '/coach-live-matchups',
          '/coach-portal',
          '/coach-score-dispute-review',
          '/coach-screen',
          '/coach-team-dashboard',
          '/coach-workspace',
          '/live-matches',
          '/live-match-countdown',
          '/live-match-dashboard',
          '/live-bracket-view',
          '/live-competition-results',
          '/live-results',
          '/live-leaderboard',
          '/match-results',
          '/match-outcomes',
          '/competition-results',
          '/competition-outcomes',
          '/competition-interactive-calendar',
          '/competition-scoreboard',
          '/competition-stream',
          '/results-rankings',
          '/rankings-leaderboards',
          '/federation-rankings',
          '/scoreboard',
          '/athlete-competition-hub',
          '/athlete-competition-portal',
          '/athlete-competition-dashboard',
          '/athlete-competition-results',
          '/athlete-analytics',
          '/athlete-notifications',
          '/athlete-profiles',
          '/athlete-my-profile',
          '/athlete-personal-dashboard',
          '/athlete-stats',
          '/athlete-career-stats',
          '/athlete-individual-record',
          '/athlete-performance-history',
          '/athlete-comprehensive-profile',
          '/athlete-coach-live-scores',
          '/notifications',
          '/notification-feed',
          '/notification-hub',
          '/notification-inbox',
          '/central-notification-inbox',
          '/unified-inbox',
          '/messaging',
          '/messagerie',
          '/personal-account',
          '/account-settings',
          '/account-profile',
          '/personal-profile',
          '/user-profile',
          '/settings',
        ];
        const isAllowed = coachAllowedPrefixes.some((p) => pathname.startsWith(p));
        if (!isAllowed) {
          const url = request.nextUrl.clone();
          url.pathname = '/coach-dashboard';
          return NextResponse.redirect(url);
        }
      } else if (role === 'athlete') {
        // Athletes: allowed routes
        const athleteAllowedPrefixes = [
          '/athlete-dashboard',
          '/athlete-my-profile',
          '/athlete-personal-dashboard',
          '/athlete-private-dashboard',
          '/athlete-portal',
          '/athlete-portal-dashboard',
          '/athlete-self-service',
          '/athlete-stats',
          '/athlete-career-stats',
          '/athlete-individual-record',
          '/athlete-performance-history',
          '/athlete-comprehensive-profile',
          '/athlete-competition-hub',
          '/athlete-competition-portal',
          '/athlete-competition-dashboard',
          '/athlete-competition-results',
          '/athlete-competition-registration-form',
          '/athlete-competition-self-registration',
          '/athlete-competition-search-register',
          '/athlete-competition-browser',
          '/athlete-registration',
          '/athlete-registration-portal',
          '/athlete-registration-profile',
          '/athlete-application-status',
          '/athlete-analytics',
          '/athlete-notifications',
          '/athlete-license-renewal',
          '/competition-results',
          '/competition-outcomes',
          '/competition-interactive-calendar',
          '/competition-scoreboard',
          '/competition-stream',
          '/competition-enrollment',
          '/competition-entry',
          '/competition-registration-hub',
          '/competition-registration-submission',
          '/results-rankings',
          '/rankings-leaderboards',
          '/federation-rankings',
          '/live-results',
          '/live-leaderboard',
          '/live-bracket-view',
          '/live-competition-results',
          '/live-matches',
          '/live-match-countdown',
          '/match-results',
          '/match-outcomes',
          '/scoreboard',
          '/notifications',
          '/notification-feed',
          '/notification-hub',
          '/notification-inbox',
          '/central-notification-inbox',
          '/unified-inbox',
          '/messaging',
          '/messagerie',
          '/personal-account',
          '/account-settings',
          '/account-profile',
          '/personal-profile',
          '/user-profile',
          '/settings',
          '/belt-progression',
          '/passage-grades',
          '/grades',
          '/payment-invoices',
          '/member-invoices',
          '/frais-participation',
          '/event-checkout',
          '/events',
          '/event-checkin',
        ];
        const isAllowed = athleteAllowedPrefixes.some((p) => pathname.startsWith(p));
        if (!isAllowed) {
          const url = request.nextUrl.clone();
          url.pathname = '/athlete-dashboard';
          return NextResponse.redirect(url);
        }
      }
    }
  }
  // ────────────────────────────────────────────────────────────────────────

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
