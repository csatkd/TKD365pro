'use client';
import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { getRoleDefaultDashboard } from '@/lib/rolePermissions';

/** Roles that are allowed to access athlete-specific workflows */
const ATHLETE_ROLES: FederationRole[] = ['athlete', 'coach', 'federation', 'ligue', 'maitre'];

/**
 * Guards athlete-only pages.
 * - Unauthenticated users → /sign-up-login-screen
 * - Authenticated but wrong role → role-appropriate dashboard
 * Super-admins always pass.
 */
export function useAthleteGuard(allowedRoles: FederationRole[] = ATHLETE_ROLES) {
  const { user, profile, loading, isSuperAdmin } = useAuth();
  const router = useRouter();

  const isAuthorized =
    !loading &&
    !!user &&
    (isSuperAdmin || (!!profile && allowedRoles.includes(profile.role)));

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.replace('/sign-up-login-screen');
      return;
    }

    if (!isSuperAdmin && profile && !allowedRoles.includes(profile.role)) {
      router.replace(getRoleDefaultDashboard(profile.role, isSuperAdmin));
    }
  }, [loading, user, profile, isSuperAdmin, allowedRoles, router]);

  return { isAuthorized, isLoading: loading };
}
