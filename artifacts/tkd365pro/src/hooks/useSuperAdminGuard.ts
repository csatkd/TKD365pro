'use client';
import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Guards super-admin-only pages.
 * - Unauthenticated users → /sign-up-login-screen
 * - Authenticated but not super-admin → /home-dashboard
 */
export function useSuperAdminGuard() {
  const { user, loading, isSuperAdmin } = useAuth();
  const router = useRouter();

  const isAuthorized = !loading && !!user && isSuperAdmin;

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router?.replace('/sign-up-login-screen');
      return;
    }

    if (!isSuperAdmin) {
      router?.replace('/home-dashboard');
    }
  }, [loading, user, isSuperAdmin, router]);

  return { isAuthorized, isLoading: loading };
}
