'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createClient, resetClient, clearAllAuthStorage, markSessionStale, hasValidStoredTokens, clearStaleFlag } from '@/lib/supabase/client';
import type { FeaturePermissions } from '@/lib/rolePermissions';
import { getPermissions } from '@/lib/rolePermissions';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { clearCompetitionSnapshotsForUser } from '@/lib/competitionOfflineStore';
import { clearOfflineScoreCachesForUser } from '@/lib/offlineScoreQueue';

export type FederationRole = 'federation' | 'ligue' | 'club' | 'coach' | 'arbitre' | 'maitre' | 'athlete' | 'organisateur';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: FederationRole;
  ligueId: string | null;
  clubId: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isIndependentOrganizer: boolean;
  organizerApplicationStatus: 'pending' | 'approved' | 'rejected' | null;
  organizerName: string | null;
  organizerPhone: string | null;
  organizerRegion: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AuthContextType {
  user: any;
  session: any;
  loading: boolean;
  profile: UserProfile | null;
  role: FederationRole | null;
  isSuperAdmin: boolean;
  permissions: FeaturePermissions;
  signUp: (email: string, password: string, metadata?: any) => Promise<any>;
  signIn: (email: string, password: string) => Promise<any>;
  signOut: () => Promise<void>;
  getCurrentUser: () => Promise<any>;
  isEmailVerified: () => boolean;
  getUserProfile: () => Promise<UserProfile | null>;
  refreshProfile: () => Promise<void>;
  hasRole: (roles: FederationRole[]) => boolean;
  can: (permission: keyof FeaturePermissions) => boolean;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

const isRefreshTokenError = (error: any): boolean => {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const code = (error.code || '').toLowerCase();
  return (
    msg.includes('refresh token not found') ||
    msg.includes('invalid refresh token') ||
    msg.includes('refresh_token_not_found') ||
    code === 'refresh_token_not_found' ||
    code === 'invalid_grant'
  );
};

const isRateLimitError = (error: any): boolean => {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const status = error.status || error.statusCode || 0;
  return (
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    status === 429
  );
};

// Check if stored session tokens are stale/invalid before making any auth calls
const hasValidStoredSession = (): boolean => {
  try {
    // Look for any supabase auth token in localStorage
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        (key.startsWith('sb-') || key.startsWith('sb_') || key.includes('supabase')) &&
        key.includes('auth-token')
      ) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          // If there's no refresh_token, the session is incomplete/stale
          if (!parsed?.refresh_token && !parsed?.currentSession?.refresh_token) {
            return false;
          }
          // Check expiry — if access token is expired AND no refresh token, it's stale
          const expiresAt = parsed?.expires_at || parsed?.currentSession?.expires_at;
          if (expiresAt && Date.now() / 1000 > expiresAt && !parsed?.refresh_token) {
            return false;
          }
        } catch {
          // Malformed JSON — treat as stale
          return false;
        }
        return true;
      }
    }
  } catch {}
  return false;
};

const clearStaleTokens = () => {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith('sb-') ||
          key.startsWith('sb_') ||
          key.includes('supabase') ||
          key.includes('auth-token'))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch {
    // localStorage may not be available in SSR context
  }
  try {
    if (typeof document !== 'undefined') {
      document.cookie.split(';').forEach((c) => {
        const name = c.trim().split('=')[0];
        if (
          name &&
          (name.startsWith('sb-') ||
            name.startsWith('sb_') ||
            name.includes('supabase') ||
            name.includes('auth-token'))
        ) {
          document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=None; Secure`;
        }
      });
    }
  } catch {
    // ignore cookie errors
  }
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<any>(null);
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const initialized = useRef(false);
  const currentUserId = useRef<string | null>(null);
  const handlingAuthFailure = useRef(false);
  const lastInitTime = useRef<number>(0);
  const rateLimitBackoff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionFailed = useRef(false);

  const getSupabase = () => createClient();

  const fetchProfile = async (userId: string): Promise<UserProfile | null> => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (error || !data) return null;
      return {
        id: data.id,
        email: data.email,
        fullName: uppercasePersonName(data.full_name),
        tkdCode: data.tkd_code,
        role: data.is_independent_organizer ? 'organisateur' : data.role as FederationRole,
        ligueId: data.ligue_id,
        clubId: data.club_id,
        avatarUrl: data.avatar_url,
        isActive: data.is_active,
        isAdmin: data.is_admin ?? false,
        isSuperAdmin: data.is_super_admin ?? false,
        isIndependentOrganizer: data.is_independent_organizer ?? false,
        organizerApplicationStatus: data.organizer_application_status ?? null,
        organizerName: data.organizer_name ?? null,
        organizerPhone: data.organizer_phone ?? null,
        organizerRegion: data.organizer_region ?? null,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    } catch {
      return null;
    }
  };

  const handleAuthFailure = async () => {
    // Prevent concurrent/repeated calls
    if (handlingAuthFailure.current) return;
    handlingAuthFailure.current = true;
    sessionFailed.current = true;

    if (currentUserId.current) {
      clearCompetitionSnapshotsForUser(currentUserId.current);
      clearOfflineScoreCachesForUser(currentUserId.current);
    }
    // Mark session stale BEFORE clearing — this disables autoRefreshToken on next client
    markSessionStale();
    clearAllAuthStorage();
    // Reset the singleton so next createClient() starts fresh without stale tokens
    resetClient();
    try {
      await getSupabase().auth.signOut({ scope: 'local' });
    } catch {
      // ignore — session may already be gone
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    currentUserId.current = null;
    setLoading(false);
    // Redirect to login so user can re-authenticate cleanly
    if (typeof window !== 'undefined' && !window.location.pathname.includes('sign-up-login-screen')) {
      window.location.href = '/sign-up-login-screen';
    }
    // Do NOT release the guard — keep it locked until user signs in again
  };

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    // Pre-flight: if stored session looks stale (no refresh token), clear it
    // BEFORE creating the Supabase client so it never attempts a token refresh
    if (typeof window !== 'undefined') {
      const hasAnyAuthKey = (() => {
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k.startsWith('sb-') || k.startsWith('sb_') || k.includes('supabase'))) return true;
          }
        } catch {}
        return false;
      })();

      // Only clear if there ARE stale keys (don't clear on first-ever visit)
      if (hasAnyAuthKey && !hasValidStoredTokens()) {
        markSessionStale();
        clearAllAuthStorage();
        resetClient();
        setSession(null);
        setUser(null);
        setProfile(null);
        currentUserId.current = null;
        setLoading(false);
        return;
      }
    }

    const supabase = getSupabase();

    const initSession = async () => {
      // Skip if session already failed — prevents re-triggering the error
      if (sessionFailed.current) return;

      // Cooldown: prevent calling getUser() more than once every 3 seconds
      const now = Date.now();
      if (now - lastInitTime.current < 3000) return;
      lastInitTime.current = now;

      try {
        // Step 1: Restore persisted session from localStorage/cookies first.
        // getSession() reads the locally-stored tokens without a network call,
        // allowing the UI to hydrate immediately on page reload.
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session) {
          const restoredUser = sessionData.session.user;
          setSession(sessionData.session);
          setUser(restoredUser);
          currentUserId.current = restoredUser.id;
          // Fetch profile in background while we validate the session server-side
          fetchProfile(restoredUser.id).then((p) => setProfile(p));
        }

        // Step 2: Validate the session server-side with getUser().
        // This confirms the token is still valid and triggers a refresh if needed.
        const {
          data: { user: currentUser },
          error,
        } = await supabase.auth.getUser();

        if (error) {
          if (isRefreshTokenError(error)) {
            await handleAuthFailure();
          } else if (isRateLimitError(error)) {
            // Rate limited — back off and retry once after 5 seconds
            if (rateLimitBackoff.current) clearTimeout(rateLimitBackoff.current);
            rateLimitBackoff.current = setTimeout(() => {
              lastInitTime.current = 0; // reset cooldown so retry is allowed
              initSession();
            }, 5000);
            setLoading(false);
          } else {
            // Any other auth error — treat as unauthenticated
            clearAllAuthStorage();
            resetClient();
            setSession(null);
            setUser(null);
            setProfile(null);
            currentUserId.current = null;
            setLoading(false);
          }
          return;
        }

        if (currentUser) {
          setUser(currentUser);
          // Re-fetch session to get the latest (possibly refreshed) tokens
          const { data: latestSession } = await supabase.auth.getSession();
          setSession(latestSession?.session ?? null);
          // Only re-fetch profile if user changed
          if (currentUser.id !== currentUserId.current) {
            currentUserId.current = currentUser.id;
            const p = await fetchProfile(currentUser.id);
            setProfile(p);
          }
        } else {
          setSession(null);
          setUser(null);
          setProfile(null);
          currentUserId.current = null;
        }
        setLoading(false);
      } catch (err: any) {
        if (isRefreshTokenError(err)) {
          await handleAuthFailure();
        } else {
          clearAllAuthStorage();
          resetClient();
          setSession(null);
          setUser(null);
          setProfile(null);
          currentUserId.current = null;
          setLoading(false);
        }
      }
    };

    initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event: any, newSession: any) => {
      // initSession handles the initial load — skip INITIAL_SESSION to avoid duplicate API calls
      if (event === 'INITIAL_SESSION') {
        return;
      }

      // Supabase emits SIGNED_OUT when a token refresh fails — treat it as auth failure
      if (event === 'SIGNED_OUT') {
        if (currentUserId.current) {
          clearCompetitionSnapshotsForUser(currentUserId.current);
          clearOfflineScoreCachesForUser(currentUserId.current);
        }
        // Mark stale to prevent any further token refresh attempts
        markSessionStale();
        clearAllAuthStorage();
        currentUserId.current = null;
        setSession(null);
        setUser(null);
        setProfile(null);
        setLoading(false);
        sessionFailed.current = true;
        // Only reset client and redirect after state is cleared
        resetClient();
        if (typeof window !== 'undefined' && !window.location.pathname.includes('sign-up-login-screen')) {
          window.location.href = '/sign-up-login-screen';
        }
        return;
      }

      if ((event === 'TOKEN_REFRESHED') && !newSession) {
        await handleAuthFailure();
        return;
      }

      if (event === 'TOKEN_REFRESHED' && newSession) {
        setSession(newSession);
        setUser(newSession.user);
        // Only re-fetch profile if user changed
        if (newSession.user && newSession.user.id !== currentUserId.current) {
          currentUserId.current = newSession.user.id;
          const p = await fetchProfile(newSession.user.id);
          setProfile(p);
        }
        setLoading(false);
        return;
      }

      const newUserId = newSession?.user?.id ?? null;
      setSession(newSession);
      setUser(newSession?.user ?? null);

      if (newUserId && newUserId !== currentUserId.current) {
        currentUserId.current = newUserId;
        const p = await fetchProfile(newUserId);
        setProfile(p);
      } else if (!newUserId) {
        currentUserId.current = null;
        setProfile(null);
      }

      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Email/Password Sign Up
  const signUp = async (email: string, password: string, metadata: any = {}) => {
    const { data, error } = await getSupabase().auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: metadata?.fullName || '',
          avatar_url: metadata?.avatarUrl || '',
          role: metadata?.role || 'athlete',
          tkd_code: metadata?.tkdCode || null,
        },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) throw error;
    return data;
  };

  // Email/Password Sign In
  const signIn = async (email: string, password: string) => {
    // Clear stale flag before signing in so autoRefreshToken is re-enabled
    clearStaleFlag();
    resetClient();
    const { data, error } = await getSupabase().auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    return data;
  };

  // Sign Out
  const signOut = async () => {
    if (currentUserId.current) {
      clearCompetitionSnapshotsForUser(currentUserId.current);
      clearOfflineScoreCachesForUser(currentUserId.current);
    }
    try {
      await getSupabase().auth.signOut();
    } catch {
      // Session may already be invalid — clear locally regardless
    }
    clearAllAuthStorage();
    resetClient();
    setProfile(null);
    setSession(null);
    setUser(null);
  };

  // Get Current User
  const getCurrentUser = async () => {
    const {
      data: { user },
      error,
    } = await getSupabase().auth.getUser();
    if (error) throw error;
    return user;
  };

  // Check if Email is Verified
  const isEmailVerified = () => {
    return user?.email_confirmed_at !== null;
  };

  // Get User Profile from Database
  const getUserProfile = async (): Promise<UserProfile | null> => {
    if (!user) return null;
    return fetchProfile(user.id);
  };

  // Refresh profile from DB
  const refreshProfile = async () => {
    if (!user) return;
    const p = await fetchProfile(user.id);
    setProfile(p);
  };

  // Check if current user has one of the given roles
  const hasRole = (roles: FederationRole[]): boolean => {
    if (!profile) return false;
    return roles.includes(profile.role);
  };

  const value: AuthContextType = {
    user,
    session,
    loading,
    profile,
    role: profile?.role ?? null,
    isSuperAdmin: profile?.isSuperAdmin ?? false,
    permissions: getPermissions(profile?.role ?? null, profile?.isSuperAdmin ?? false),
    signUp,
    signIn,
    signOut,
    getCurrentUser,
    isEmailVerified,
    getUserProfile,
    refreshProfile,
    hasRole,
    can: (permission) => getPermissions(profile?.role ?? null, profile?.isSuperAdmin ?? false)[permission] as boolean,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
