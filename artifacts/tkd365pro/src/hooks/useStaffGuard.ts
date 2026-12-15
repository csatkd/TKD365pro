'use client';
import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { getRoleDefaultDashboard } from '@/lib/rolePermissions';

export type StaffRole = FederationRole | 'staff' | 'admin';

const STAFF_ROLES: StaffRole[] = ['federation', 'ligue', 'maitre'];

/**
 * Validates that the current user has one of the allowed staff roles.
 * Redirects to /sign-up-login-screen if unauthenticated, or role-appropriate
 * dashboard if unauthorized.
 *
 * @param allowedRoles - subset of staff roles allowed on this page (defaults to all staff roles)
 * @returns { isAuthorized, isLoading }
 */
export function useStaffGuard(allowedRoles: StaffRole[] = STAFF_ROLES) {
  const { user, profile, loading, isSuperAdmin } = useAuth();
  const router = useRouter();

  const isAuthorized =
    !loading &&
    !!user &&
    profile?.isActive === true &&
    (isSuperAdmin || allowedRoles.includes(profile.role as StaffRole));

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.replace('/sign-up-login-screen');
      return;
    }

    if (
      profile?.isActive !== true ||
      (!isSuperAdmin && !allowedRoles.includes(profile.role as StaffRole))
    ) {
      router.replace(getRoleDefaultDashboard(profile?.role ?? null, isSuperAdmin));
    }
  }, [loading, user, profile, isSuperAdmin, allowedRoles, router]);

  return { isAuthorized, isLoading: loading };
}
