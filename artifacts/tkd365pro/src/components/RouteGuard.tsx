import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { createClient } from '@/lib/supabase/client';
import { isProtectedPath, resolveRedirect, type GuardProfile, type GuardUser } from '@/lib/routeAccess';

/**
 * Client-side replacement for the original Next.js middleware: protects routes,
 * enforces the email-verification and profile-completion gates, sends signed-in
 * users away from the login page and restricts coach/athlete routes by role.
 */
export default function RouteGuard({
  children,
  knownRoutes,
}: {
  children: React.ReactNode;
  knownRoutes: ReadonlySet<string>;
}) {
  const [location, setLocation] = useLocation();
  const [allowedPath, setAllowedPath] = useState<string | null>(null);
  const [accessBlocked, setAccessBlocked] = useState(false);
  const [blockedOrganizerStatus, setBlockedOrganizerStatus] = useState<GuardProfile['organizer_application_status']>(null);
  const [authRevision, setAuthRevision] = useState(0);
  const profileCache = useRef<{ userId: string; profile: GuardProfile | null } | null>(null);
  const observedUserId = useRef<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (nextUserId !== observedUserId.current) {
        observedUserId.current = nextUserId;
        profileCache.current = null;
        setAllowedPath(null);
        setAccessBlocked(false);
        setBlockedOrganizerStatus(null);
        setAuthRevision((revision) => revision + 1);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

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
      if (user && (isProtectedPath(currentPath, knownRoutes) || currentPath === '/sign-up-login-screen')) {
        if (profileCache.current?.userId === user.id) {
          profile = profileCache.current.profile;
        } else {
          try {
            const { data } = await supabase
              .from('user_profiles')
              .select('profile_completed_at, role, is_active, is_admin, is_super_admin')
              .eq('id', user.id)
              .single();
            profile = (data as GuardProfile) ?? null;
            if (profile) {
              const { data: organizerAccess } = await supabase.rpc('get_my_organizer_access');
              if (organizerAccess && typeof organizerAccess === 'object' && !Array.isArray(organizerAccess)) {
                profile = { ...profile, ...(organizerAccess as GuardProfile) };
              }
            }
          } catch {
            profile = null;
          }
          // Only cache completed profiles so finishing the profile is picked up immediately
          if (profile?.profile_completed_at && profile.is_active !== false) {
            profileCache.current = { userId: user.id, profile };
          }
        }
      }

      if (cancelled) return;
      const protectedPath = isProtectedPath(currentPath, knownRoutes);
      if (user && profile?.is_active === false && protectedPath) {
        setAccessBlocked(true);
        setBlockedOrganizerStatus(profile.organizer_application_status ?? null);
        setAllowedPath(null);
        return;
      }

      setAccessBlocked(false);
      setBlockedOrganizerStatus(null);
      const target = resolveRedirect(currentPath, user, profile, currentSearch, knownRoutes);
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
  }, [authRevision, knownRoutes, location, setLocation]);

  // Public pages render immediately; protected pages wait for the access check.
  if (accessBlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div role="alert" className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            {blockedOrganizerStatus === 'pending'
              ? 'Demande en cours de validation'
              : blockedOrganizerStatus === 'rejected'
                ? 'Demande non approuvée'
                : 'Accès suspendu'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {blockedOrganizerStatus === 'pending'
              ? 'Votre demande de compte organisateur indépendant est en attente de vérification par le super administrateur. L’accès de gestion sera ouvert après approbation.'
              : blockedOrganizerStatus === 'rejected'
                ? 'Le super administrateur n’a pas approuvé cette demande. Contactez l’assistance pour connaître les suites possibles.'
                : 'Ce compte est désactivé. Contactez l’administration de votre fédération pour obtenir de l’aide.'}
          </p>
          <button
            type="button"
            onClick={() => {
              profileCache.current = null;
              setAccessBlocked(false);
              setAuthRevision((revision) => revision + 1);
            }}
            className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Vérifier à nouveau
          </button>
          <button
            type="button"
            onClick={async () => {
              await createClient().auth.signOut();
              setLocation('/sign-up-login-screen', { replace: true });
            }}
            className="ml-2 mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
          >
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  if (!isProtectedPath(location, knownRoutes) || allowedPath === location) return <>{children}</>;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="h-10 w-10 rounded-full border-4 border-primary-200 border-t-primary animate-spin" />
    </div>
  );
}
