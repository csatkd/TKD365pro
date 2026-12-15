'use client';

import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { getRoleDefaultDashboard } from '@/lib/rolePermissions';
import { canWriteBracketData } from '@/lib/bracketPermissions';

export function useBracketWriteGuard() {
  const { user, profile, loading, isSuperAdmin } = useAuth();
  const router = useRouter();
  const isAuthorized =
    !loading && !!user && canWriteBracketData(profile, isSuperAdmin);

  useEffect(() => {
    if (loading) return;
    if (!user || !profile) {
      router.replace('/sign-up-login-screen');
      return;
    }
    if (!canWriteBracketData(profile, isSuperAdmin)) {
      router.replace(getRoleDefaultDashboard(profile.role, isSuperAdmin));
    }
  }, [loading, user, profile, isSuperAdmin, router]);

  return { isAuthorized, isLoading: loading };
}
