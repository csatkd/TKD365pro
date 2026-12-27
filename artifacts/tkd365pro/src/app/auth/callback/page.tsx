'use client';

import React, { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from '@/lib/next-compat/navigation';

// Role → dashboard route mapping (mirrors LoginForm)
const ROLE_DASHBOARD_MAP: Record<string, string> = {
  super_admin: '/super-admin-hub',
  federation: '/federation-admin-dashboard',
  ligue: '/federation-admin-dashboard',
  club: '/club-dashboard',
  coach: '/coach-dashboard',
  arbitre: '/referee-dashboard',
  maitre: '/coach-dashboard',
  athlete: '/athlete-dashboard',
};

function destinationFor(profile: { role?: string; is_super_admin?: boolean } | null, meta: Record<string, any>) {
  const isSuperAdmin = profile ? !!profile.is_super_admin : meta.is_super_admin === true;
  const role = profile ? profile.role : (meta.role as string | undefined);
  if (isSuperAdmin) return ROLE_DASHBOARD_MAP.super_admin;
  if (role && ROLE_DASHBOARD_MAP[role]) return ROLE_DASHBOARD_MAP[role];
  return '/home-dashboard';
}

/** Browser-side port of the original /auth/callback route handler. */
export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    const run = async () => {
      // Recovery links requested through the server return their session in the URL fragment.
      if (new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery') {
        return router.replace(`/reset-password${window.location.hash}`);
      }

      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const next = params.get('next');
      const type = params.get('type');
      const errorParam = params.get('error');
      const errorDescription = params.get('error_description');

      if (errorParam) {
        router.replace(`/sign-up-login-screen?error=${encodeURIComponent(errorDescription || errorParam)}`);
        return;
      }

      if (code) {
        const supabase = createClient();
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error && data?.session) {
          if (type === 'recovery' || next === '/account-settings') return router.replace('/reset-password');
          if (type === 'signup') return router.replace('/first-login-tutorial');
          if (next) return router.replace(next);

          const meta = data.session.user?.user_metadata || {};
          let profile: { role?: string; is_super_admin?: boolean } | null = null;
          try {
            const { data: row } = await supabase
              .from('user_profiles')
              .select('role, is_super_admin')
              .eq('id', data.session.user.id)
              .single();
            profile = row ?? null;
          } catch {
            profile = null;
          }
          return router.replace(destinationFor(profile, meta));
        }
      }

      router.replace('/sign-up-login-screen');
    };
    run();
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="h-10 w-10 rounded-full border-4 border-primary-200 border-t-primary animate-spin" />
    </div>
  );
}
