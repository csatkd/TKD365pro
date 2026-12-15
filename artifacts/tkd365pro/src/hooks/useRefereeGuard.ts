'use client';
import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';

/** Roles that are allowed to access referee-specific workflows */
const REFEREE_ROLES: FederationRole[] = ['arbitre', 'federation', 'ligue'];

/**
 * Guards referee-only pages.
 * - Unauthenticated users → /sign-up-login-screen
 * - Authenticated but wrong role → /home-dashboard
 * Super-admins always pass.
 */
export function useRefereeGuard(allowedRoles: FederationRole[] = REFEREE_ROLES) {
  const { user, profile, loading, isSuperAdmin } = useAuth();
  const router = useRouter();

  const isAuthorized =
    !loading &&
    !!user &&
    profile?.isActive === true &&
    (isSuperAdmin || allowedRoles.includes(profile.role));

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.replace('/sign-up-login-screen');
      return;
    }

    if (
      profile?.isActive !== true ||
      (!isSuperAdmin && !allowedRoles.includes(profile.role))
    ) {
      router.replace('/home-dashboard');
    }
  }, [loading, user, profile, isSuperAdmin, allowedRoles, router]);

  return { isAuthorized, isLoading: loading };
}

const SCORE_ENTRY_ROLES: FederationRole[] = ['arbitre'];

/** Score entry is reserved for active referees and super-admins. */
export function useScoreEntryGuard() {
  return useRefereeGuard(SCORE_ENTRY_ROLES);
}
