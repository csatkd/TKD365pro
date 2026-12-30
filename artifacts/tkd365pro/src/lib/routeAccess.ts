// Route access rules ported from the original Next.js middleware.

export const PROTECTED_ROUTES = [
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
  '/staff-admin',
  '/validation-centralisee',
  '/staff-reporting',
  '/staff-audit-changes',
  '/staff-channel',
  '/staff-event-registration',
  '/staff-profile',
  '/staff-metrics',
  '/staff-system-audit',
  '/staff-competition-metrics',
  '/staff-payment-reconciliation',
  '/referee-scoring',
  '/arbitre-live-scoring',
  '/arbiter-tatami-scoring',
  '/match-result-entry',
  '/staff-kyorugi-scoring',
  '/staff-live-match-results',
  '/poomsae-judge-assignments',
  '/referee-dashboard',
  '/referee-assignment',
  '/tatami-scoring',
  '/pss-interface',
  '/athlete-dashboard',
  '/athlete-my-profile',
  '/athlete-portal',
  '/athlete-stats',
  '/athlete-competition-dashboard',
  '/athlete-registration',
  '/athlete-database',
  '/coach-dashboard',
  '/coach-screen',
  '/coach-club-admin',
  '/coach-team-dashboard',
  '/club-manager',
  '/club-dashboard',
  '/club-overview',
  '/club-finance',
  '/club-access-badges',
  '/club-access-scan',
  '/club-competition-registration',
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
  '/oversight-dashboard',
  '/notification-hub',
  '/notification-feed',
  '/payment-invoices',
  '/exports',
  '/documents-repository',
  '/institutional-registry',
  '/messaging',
  '/event-checkin',
  '/accreditation-scan',
  '/event-checkout',
  '/event-reports',
  '/events',
  '/poomsae',
  '/casse-pairings',
  '/casse-final-results',
  '/casse-registration-management',
  '/casse-judge-scoring',
  '/staff-casse-scoring',
  '/casse-match-registration',
  '/kyorugi',
  '/federation-admin-dashboard',
  '/federation-ops-admin',
  '/federation-dossier-review',
  '/federation-record-linking',
  '/federation-staff-settings',
  '/federation-audit',
  '/federation-staff',
  '/federation-profile',
  '/federation-kpis',
  '/federation-landing',
  '/federation-partners',
  '/admin-users',
  '/admin-control-panel',
  '/admin-content',
  '/admin-audit-trail',
  '/admin-templates',
  '/admin-email-templates',
  '/admin-data-populator',
  '/super-admin-hub',
  '/super-admin-public-verification',
  '/super-admin-documentary-trust',
  '/super-admin-archive-operations',
  '/super-admin-continuity-center',
  '/super-admin-qualification',
  '/super-admin-industrialization',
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
  '/email-notifications',
  '/master-admin',
  '/athlete-portal-dashboard',
  '/coach-dedicated-portal',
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
  '/federation-exports',
  '/federation-competition-registrations',
  '/federation-results-publisher',
  '/federation-csv-import',
  '/federation-documents',
  '/athlete-competition-hub',
  '/athlete-competition-portal',
  '/athlete-analytics',
  '/athlete-notifications',
  '/athlete-profiles',
  '/athlete-personal-dashboard',
  '/athlete-registration-portal',
  '/athlete-management',
  '/athletes-directory',
  '/coach-athlete-matching',
  '/coach-athlete-results',
  '/coach-competition-hub',
  '/coach-portal',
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
  '/competitions-publiques',
  '/clubs-competition-portal',
  '/clubs-directory',
  '/club-competition-hub',
  '/ligue-competition-portal',
  '/admin-audit-log',
  '/admin-export-center',
  '/admin-federation-exports',
  '/admin-reporting-dashboard',
  '/admin-data-export',
  '/staff-administration',
  '/staff-athlete-import',
  '/staff-scoreboard',
  '/staff-user-management',
  '/payment-reconciliation',
  '/account-management',
  '/account-settings',
  '/account-profile',
  '/personal-profile',
  '/user-management',
  '/user-profile',
  '/age-weight-categories',
  '/belt-management',
  '/certificate-generator',
  '/ai-performance-dashboard',
  '/live-stream-admin',
  '/live-streaming',
  '/live-bracket-view',
  '/match-result-validation',
  '/director-results-approval',
  '/results-publication-gate',
  '/officials-bout-review',
  '/match-scoring-input',
  '/score-input',
  '/arbiter-score-submission',
  '/referee-tournament-scoring',
  '/notification-inbox',
  '/notifications-dashboard',
  '/post-competition-recorder',
  '/public-athlete-portal',
  '/public-registration',
  '/registration-management',
];

export const COACH_ALLOWED_PREFIXES = [
  '/validation-centralisee',
  '/passage-grades',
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

export const ATHLETE_ALLOWED_PREFIXES = [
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

const GATE_EXEMPT = [
  '/email-verification',
  '/complete-profile',
  '/sign-up-login-screen',
  '/reset-password',
  '/offline',
  '/auth/',
];

// Verification pages are exact public paths, not a public subtree.
const PUBLIC_VERIFICATION_ROUTES = new Set(['/verify-institutional','/verify-license','/verify-documents']);
const PUBLIC_ROUTE_PREFIXES = [
  '/events-publics',
  '/federation-landing',
  '/clubs-directory',
  '/athlete-profiles-publiques',
  '/tkd365-landing',
  '/public-calendar',
  '/public-competition-results',
  '/public-results',
  '/public-spectator-view',
  '/spectator-bracket-view',
  '/tournament-public-results',
  '/casse-spectator-view',
  '/event-details',
  '/event-showcase',
  '/historical-leaderboard',
  '/category-leaderboard',
  '/club-medal-leaderboard',
  '/live-competition-results',
  '/live-match-countdown',
  '/live-matches',
  '/official-competition-results',
  '/official-final-standings',
  '/unified-competition-results',
  '/tv-ceremony',
];

const SUPER_ADMIN_ONLY_PREFIXES = ['/super-admin', '/master-admin'];
// Dedicated write screens, including the legacy redirect for Casse.
const SCORE_ENTRY_PATHS = [
  '/tatami-scoring', '/arbitre-live-scoring', '/arbiter-tatami-scoring',
  '/referee-scoring', '/staff-kyorugi-scoring', '/staff-casse-scoring',
  '/casse-judge-scoring', '/match-result-entry', '/match-scoring-input',
  '/score-input', '/referee-tournament-scoring', '/arbiter-score-submission',
];
const FEDERATION_ONLY_PREFIXES = ['/federation-partners'];

function matchesPathPrefix(pathname: string, prefix: string): boolean {
  const normalizedPrefix = prefix.replace(/\/+$/, '') || '/';
  return pathname === normalizedPrefix || pathname.startsWith(`${normalizedPrefix}/`);
}

function matchesNamedPrefix(pathname: string, prefix: string): boolean {
  return (
    pathname === prefix ||
    pathname.startsWith(`${prefix}-`) ||
    pathname.startsWith(`${prefix}/`)
  );
}

function normalizePathname(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

export function isProtectedPath(pathname: string, knownRoutes?: ReadonlySet<string>): boolean {
  const normalizedPath = normalizePathname(pathname);
  if (
    PUBLIC_VERIFICATION_ROUTES.has(normalizedPath) ||
    PUBLIC_ROUTE_PREFIXES.some((path) => matchesPathPrefix(normalizedPath, path)) ||
    GATE_EXEMPT.some((path) => matchesPathPrefix(normalizedPath, path))
  ) {
    return false;
  }

  // When the app supplies its registered routes, protect every real page by default.
  // Unknown URLs still reach the not-found page instead of forcing a login.
  if (knownRoutes) return knownRoutes.has(normalizedPath);

  // Compatibility for callers that do not have the app's generated route list.
  return PROTECTED_ROUTES.some((route) => matchesPathPrefix(normalizedPath, route));
}

export interface GuardUser {
  email?: string | null;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, any> | null;
}

export interface GuardProfile {
  profile_completed_at?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  is_independent_organizer?: boolean | null;
  organizer_application_status?: 'pending' | 'approved' | 'rejected' | null;
  is_admin?: boolean | null;
  is_super_admin?: boolean | null;
}

/** Match writes use the database profile, never user-editable metadata. */
export function canEnterMatchScores(profile: GuardProfile | null | undefined): boolean {
  return profile?.is_active === true && (
    profile.is_super_admin === true ||
    (profile.role === 'arbitre' && profile.is_independent_organizer !== true)
  );
}

export function isScoreEntryPath(pathname: string): boolean {
  return SCORE_ENTRY_PATHS.some(path => matchesPathPrefix(normalizePathname(pathname), path));
}

/** Dashboard selection uses the database profile, not user-editable auth metadata. */
export function dashboardForUser(profile: GuardProfile | null): string {
  if (!profile) return '/complete-profile';
  if (profile.is_independent_organizer === true) return '/home-dashboard';
  const role = profile.role ?? '';
  if (profile.is_super_admin === true) return '/super-admin-hub';
  if (profile.is_admin === true) return '/admin-control-panel';
  if (role === 'federation' || role === 'ligue') return '/federation-admin-dashboard';
  if (role === 'club') return '/club-dashboard';
  if (role === 'coach' || role === 'maitre') return '/coach-dashboard';
  if (role === 'arbitre') return '/referee-dashboard';
  if (role === 'athlete') return '/athlete-dashboard';
  return '/home-dashboard';
}

/**
 * Mirrors the role gate used by `resolveRedirect` for protected routes.
 * Navigation can use this to hide destinations that would redirect a user.
 */
export function canAccessProtectedPathForProfile(
  pathname: string,
  profile: GuardProfile,
): boolean {
  const normalizedPath = normalizePathname(pathname);
  const isFederationOnlyPath = FEDERATION_ONLY_PREFIXES.some((prefix) =>
    matchesPathPrefix(normalizedPath, prefix),
  );
  if (isFederationOnlyPath) {
    if (profile.is_active !== true) return false;
    if (profile.is_super_admin !== true && profile.role !== 'federation') return false;
  }
  if (normalizedPath === '/home-dashboard') return true;

  const isSuperAdmin = profile.is_super_admin === true;
  if (isScoreEntryPath(normalizedPath)) return canEnterMatchScores(profile);
  if (
    SUPER_ADMIN_ONLY_PREFIXES.some((prefix) => matchesNamedPrefix(normalizedPath, prefix)) &&
    !isSuperAdmin
  ) {
    return false;
  }

  if (!isSuperAdmin && profile.is_independent_organizer === true) {
    return false;
  }

  const role = profile.role ?? '';
  const isStaff =
    isSuperAdmin ||
    profile.is_admin === true ||
    ['federation', 'ligue', 'maitre', 'arbitre', 'club'].includes(role);
  if (isStaff) return true;
  if (role === 'coach') {
    return COACH_ALLOWED_PREFIXES.some((path) => matchesPathPrefix(normalizedPath, path));
  }
  if (role === 'athlete') {
    return ATHLETE_ALLOWED_PREFIXES.some((path) => matchesPathPrefix(normalizedPath, path));
  }
  return false;
}

/**
 * Returns the path to redirect to, or null when access is allowed.
 * `profile` is the user's user_profiles row (null when not found / not loaded).
 */
export function resolveRedirect(
  pathname: string,
  user: GuardUser | null,
  profile: GuardProfile | null,
  search = '',
  knownRoutes?: ReadonlySet<string>,
): string | null {
  const normalizedPath = normalizePathname(pathname);
  const isProtected = isProtectedPath(normalizedPath, knownRoutes);

  if (!user) {
    if (!isProtected) return null;
    const returnTo = `${normalizedPath}${search}`;
    return `/sign-up-login-screen?redirect=${encodeURIComponent(returnTo)}`;
  }

  if (normalizedPath === '/sign-up-login-screen') {
    if (!user.email_confirmed_at) {
      const qs = new URLSearchParams({ email: user.email ?? '', mode: 'signup' });
      return `/email-verification?${qs.toString()}`;
    }
    if (!profile) return '/complete-profile';
    if (profile.is_active === false) return null;
    return dashboardForUser(profile);
  }

  if (!isProtected || GATE_EXEMPT.some((path) => matchesPathPrefix(normalizedPath, path))) return null;

  // Email verification gate
  if (!user.email_confirmed_at) {
    const qs = new URLSearchParams({ email: user.email ?? '', mode: 'signup' });
    return `/email-verification?${qs.toString()}`;
  }

  if (!profile) return '/complete-profile';
  const isSuperAdmin = profile.is_super_admin === true;

  // Profile completion gate
  if (!isSuperAdmin && !profile.profile_completed_at) return '/complete-profile';

  if (normalizedPath === '/home-dashboard') return null;

  if (
    SUPER_ADMIN_ONLY_PREFIXES.some((prefix) => matchesNamedPrefix(normalizedPath, prefix)) &&
    !isSuperAdmin
  ) {
    return dashboardForUser(profile);
  }

  // Role-based access uses the server-owned profile row, never user-editable metadata.
  return canAccessProtectedPathForProfile(normalizedPath, profile)
    ? null
    : dashboardForUser(profile);
}
