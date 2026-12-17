import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { createClient } from '@/lib/supabase/client';
import { isProtectedPath, resolveRedirect, type GuardProfile, type GuardUser } from '@/lib/routeAccess';

/**
 * Client-side replacement for the original Next.js middleware: protects routes,
 * enforces the email-verification and profile-completion gates, sends signed-in
 * users away from the login page and restricts coach/athlete routes by role.
 */
export default function RouteGuard({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const [allowedPath, setAllowedPath] = useState<string | null>(null);
  const profileCache = useRef<{ userId: string; profile: GuardProfile | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const currentPath = window.location.pathname;
      const currentSearch = window.location.search;
      const supabase = createClient();
      let user: (GuardUser & { id: string }) | null = null;
      try {
        const { data } = await supabase.auth.getSession();
        user = (data.session?.user as any) ?? null;
      } catch {
        user = null;
      }

      let profile: GuardProfile | null = null;
      if (user && isProtectedPath(currentPath)) {
        if (profileCache.current?.userId === user.id) {
          profile = profileCache.current.profile;
        } else {
          try {
            const { data } = await supabase
              .from('user_profiles')
              .select('profile_completed_at, is_super_admin')
              .eq('id', user.id)
              .single();
            profile = (data as GuardProfile) ?? null;
          } catch {
            profile = null;
          }
          // Only cache completed profiles so finishing the profile is picked up immediately
          if (profile?.profile_completed_at) profileCache.current = { userId: user.id, profile };
        }
      }

      if (cancelled) return;
      const target = resolveRedirect(currentPath, user, profile, currentSearch);
      if (target && target.split('?')[0] !== currentPath) {
        setLocation(target, { replace: true });
      } else {
        setAllowedPath(location);
      }
    };
    check();
    return () => {
      cancelled = true;
    };
  }, [location, setLocation]);

  // Public pages render immediately; protected pages wait for the access check.
  if (!isProtectedPath(location) || allowedPath === location) return <>{children}</>;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="h-10 w-10 rounded-full border-4 border-primary-200 border-t-primary animate-spin" />
    </div>
  );
}
