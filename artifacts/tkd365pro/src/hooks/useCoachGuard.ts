'use client';
import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { getRoleDefaultDashboard } from '@/lib/rolePermissions';

/** Roles that are allowed to access coach-specific workflows */
const COACH_ROLES: FederationRole[] = ['coach', 'federation', 'ligue', 'club', 'maitre'];

/**
 * Guards coach-only pages.
 * - Unauthenticated users → /sign-up-login-screen
 * - Authenticated but wrong role → role-appropriate dashboard
 * Super-admins always pass.
 */
export function useCoachGuard(allowedRoles: FederationRole[] = COACH_ROLES) {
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
