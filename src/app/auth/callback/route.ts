import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { type NextRequest } from 'next/server';

// Role → dashboard route mapping (mirrors LoginForm)
const ROLE_DASHBOARD_MAP: Record<string, string> = {
  super_admin:  '/super-admin-hub',
  federation:   '/federation-admin-dashboard',
  ligue:        '/federation-admin-dashboard',
  club:         '/club-dashboard',
  coach:        '/coach-dashboard',
  arbitre:      '/referee-dashboard',
  maitre:       '/coach-dashboard',
  athlete:      '/athlete-dashboard',
};

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? null;
  const type = searchParams.get('type') ?? null;
  const errorParam = searchParams.get('error');
  const errorDescription = searchParams.get('error_description');

  // Determine the correct redirect base:
  // 1. Use NEXT_PUBLIC_SITE_URL if set (production env var)
  // 2. Fall back to the request origin (works for both platform URL and custom domain)
  const redirectBase =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    origin;

  // Handle OAuth/email errors gracefully
  if (errorParam) {
    const msg = encodeURIComponent(errorDescription || errorParam);
    return NextResponse.redirect(`${redirectBase}/sign-up-login-screen?error=${msg}`);
  }

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data?.session) {
      // Password recovery flow — redirect to dedicated reset-password page
      if (type === 'recovery' || next === '/account-settings') {
        return NextResponse.redirect(`${redirectBase}/reset-password`);
      }

      // New user signup confirmation — redirect to onboarding tutorial
      if (type === 'signup') {
        return NextResponse.redirect(`${redirectBase}/first-login-tutorial`);
      }

      // If a specific next path was requested, use it
      if (next) {
        return NextResponse.redirect(`${redirectBase}${next}`);
      }

      const userId = data.session.user?.id;
      let destination = '/home-dashboard';

      // Prefer reading role from user_profiles (source of truth) over metadata
      if (userId) {
        try {
          const { data: profile } = await supabase
            .from('user_profiles')
            .select('role, is_super_admin')
            .eq('id', userId)
            .single();

          if (profile) {
            if (profile.is_super_admin) {
              destination = ROLE_DASHBOARD_MAP['super_admin'];
            } else if (profile.role && ROLE_DASHBOARD_MAP[profile.role]) {
              destination = ROLE_DASHBOARD_MAP[profile.role];
            }
          } else {
            // Fallback to metadata if profile not yet created
            const meta = data.session.user?.user_metadata || {};
            const isSuperAdmin = meta.is_super_admin === true;
            const role = meta.role as string | undefined;
            if (isSuperAdmin) {
              destination = ROLE_DASHBOARD_MAP['super_admin'];
            } else if (role && ROLE_DASHBOARD_MAP[role]) {
              destination = ROLE_DASHBOARD_MAP[role];
            }
          }
        } catch {
          // Fallback to metadata on error
          const meta = data.session.user?.user_metadata || {};
          const isSuperAdmin = meta.is_super_admin === true;
          const role = meta.role as string | undefined;
          if (isSuperAdmin) {
            destination = ROLE_DASHBOARD_MAP['super_admin'];
          } else if (role && ROLE_DASHBOARD_MAP[role]) {
            destination = ROLE_DASHBOARD_MAP[role];
          }
        }
      }

      return NextResponse.redirect(`${redirectBase}${destination}`);
    }
  }

  return NextResponse.redirect(`${redirectBase}/sign-up-login-screen`);
}