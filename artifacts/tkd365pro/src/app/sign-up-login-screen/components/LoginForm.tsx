'use client';
import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, Shield, AlertCircle, LogIn, Loader2, Star, UserPlus, KeyRound, CheckCircle2, Settings } from 'lucide-react';
import { toast } from 'sonner';
import Link from '@/lib/next-compat/link';
import { useRouter } from '@/lib/next-compat/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { alertNewRegistration } from '@/lib/emailAlerts';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import SuperAdminPanel from './SuperAdminPanel';

// Available roles for self-registration
const SIGNUP_ROLES = [
  { value: 'athlete',  label: 'Athlète',  description: 'Compétitions, grades, résultats', icon: '🥋' },
  { value: 'coach',    label: 'Coach',    description: 'Suivi des athlètes, compétiteurs et équipes',  icon: '🏅' },
  { value: 'arbitre',  label: 'Arbitre',  description: 'Arbitrage des compétitions',       icon: '⚖️' },
  { value: 'club',     label: 'Club / Centre', description: 'Gestion du club, du centre et des membres',   icon: '🏢' },
  { value: 'maitre', label: 'Maître / Instructeur', description: 'Passages de grades, formations', icon: '🎓' },
  { value: 'independent_organizer', label: 'Organisateur indépendant', description: 'Compétitions et activités, après validation du super administrateur', icon: '📋' },
];

// Role → dashboard route mapping
const ROLE_DASHBOARD_MAP: Record<string, string> = {
  super_admin:  '/super-admin-hub',
  federation:   '/federation-admin-dashboard',
  ligue:        '/federation-admin-dashboard',
  organisateur: '/home-dashboard',
  club:         '/club-dashboard',
  coach:        '/coach-dashboard',
  arbitre:      '/referee-dashboard',
  maitre:       '/coach-dashboard',
  athlete:      '/athlete-dashboard',
};

type FormMode = 'login' | 'signup' | 'reset';

function getSafeReturnPath(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;

  try {
    const url = new URL(value, window.location.origin);
    if (
      url.origin !== window.location.origin ||
      url.pathname === '/sign-up-login-screen' ||
      url.pathname.startsWith('/sign-up-login-screen/')
    ) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export default function LoginForm() {
  const [formMode, setFormMode] = useState<FormMode>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [returnPath, setReturnPath] = useState<string | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [identifierError, setIdentifierError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [mounted, setMounted] = useState(false);

  // Super admin panel state
  const [showSuperAdminPanel, setShowSuperAdminPanel] = useState(false);
  const [loggedInSuperAdmin, setLoggedInSuperAdmin] = useState<{ id: string; name: string; email: string; role: string } | null>(null);

  // Sign-up mode state
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpFullName, setSignUpFullName] = useState('');
  const [signUpRole, setSignUpRole] = useState('athlete');
  const [organizerName, setOrganizerName] = useState('');
  const [organizerPhone, setOrganizerPhone] = useState('');
  const [organizerRegion, setOrganizerRegion] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [signUpConfirm, setSignUpConfirm] = useState('');
  const [signUpError, setSignUpError] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);

  // Password reset state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const { signIn } = useAuth();
  const router = useRouter();

  // Read ?error= from URL on mount — client-side only to avoid SSR/hydration mismatch
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlError = params.get('error');
    if (params.get('mode') === 'signup') setFormMode('signup');
    setReturnPath(getSafeReturnPath(params.get('redirect')));
    if (urlError) {
      setLoginError(decodeURIComponent(urlError));
    }
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

    // Detect role from TKD code
  const detectRole = (code: string): string => {
    const upper = code.toUpperCase();
    if (upper === 'TKD-0001') return 'Super Admin';
    const num = parseInt(upper.replace('TKD-', ''), 10);
    if (num < 10)  return 'Fédération';
    if (num < 100) return 'Ligue';
    if (num < 200) return 'Club';
    if (num < 300) return 'Coach';
    if (num < 400) return 'Arbitre';
    if (num < 500) return 'Maître / Instructeur';
    return 'Athlète';
  };

  const isTkdCode = identifier.toUpperCase().startsWith('TKD-');
  const isEmail = identifier.includes('@');
  const detectedRole = isTkdCode && identifier.length > 4 ? detectRole(identifier.toUpperCase()) : null;
  const isSuperAdmin = identifier.toUpperCase() === 'TKD-0001';

  const validate = (): boolean => {
    let valid = true;
    setIdentifierError('');
    setPasswordError('');

    if (!identifier.trim()) {
      setIdentifierError("L'identifiant est obligatoire");
      valid = false;
    } else if (!isEmail && !isTkdCode) {
      setIdentifierError('Format invalide — utilisez votre code TKD (TKD-XXXX) ou votre adresse e-mail');
      valid = false;
    } else if (isTkdCode && !/^TKD-\d{4}$/i.test(identifier.trim())) {
      setIdentifierError('Format TKD invalide — ex: TKD-XXXX');
      valid = false;
    }

    if (!password) {
      setPasswordError('Le mot de passe / PIN est obligatoire');
      valid = false;
    } else if (password.length < 4) {
      setPasswordError('Minimum 4 caractères');
      valid = false;
    }

    return valid;
  };

  const resolveEmail = async (id: string): Promise<string | null> => {
    if (id.includes('@')) return id.toLowerCase().trim();

    const supabase = createClient();
    const { data, error } = await supabase
      .from('user_profiles')
      .select('email')
      .ilike('tkd_code', id.trim())
      .maybeSingle();

    if (!error && data?.email) return data.email;

    return null;
  };

  // Resolve the dashboard route based on user profile after login
  const resolveDashboard = async (userId: string): Promise<string> => {
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('user_profiles')
        .select('role, is_super_admin')
        .eq('id', userId)
        .single();

      if (!data) return '/home-dashboard';
      if (data.is_super_admin) return ROLE_DASHBOARD_MAP['super_admin'];
      return ROLE_DASHBOARD_MAP[data.role as string] ?? '/home-dashboard';
    } catch {
      return '/home-dashboard';
    }
  };

  const switchMode = (mode: FormMode) => {
    setFormMode(mode);
    setLoginError('');
    setSignUpError('');
    setResetError('');
    setResetSent(false);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setLoginError('');

    try {
      const email = await resolveEmail(identifier);

      if (!email) {
        setLoginError(
          isTkdCode
            ? "Code TKD non trouvé. Vérifiez votre identifiant ou contactez l'administrateur." :'Adresse e-mail non reconnue.'
        );
        setIsLoading(false);
        return;
      }

      const data = await signIn(email, password);

      toast.success(`Bienvenue — ${detectedRole ?? 'Utilisateur'} connecté`, {
        description: isSuperAdmin
          ? 'Accès Super Administrateur — tous les privilèges activés' :'Connexion réussie',
      });

      const userId = data?.user?.id ?? data?.session?.user?.id;
      let destination = '/home-dashboard';
      if (userId) {
        destination = await resolveDashboard(userId);
      }
      if (returnPath) destination = returnPath;

      // If super admin, fetch profile and offer panel before redirect
      if (isSuperAdmin && userId) {
        try {
          const supabase = createClient();
          const { data: profile } = await supabase
            .from('user_profiles')
            .select('full_name, email, role, is_super_admin')
            .eq('id', userId)
            .single();
          if (profile?.is_super_admin) {
            setLoggedInSuperAdmin({
              id: userId,
              name: profile.full_name || 'Super Administrateur',
              email: profile.email || email,
              role: profile.role || 'federation',
            });
          }
        } catch {
          // non-fatal
        }
      }

      setTimeout(() => {
        window.location.href = destination;
      }, 800);
    } catch (err: any) {
      const msg = err?.message || '';
      if (
        msg.includes('Invalid login credentials') ||
        msg.includes('invalid_credentials') ||
        msg.includes('invalid login')
      ) {
        setLoginError('Identifiants invalides — vérifiez votre code TKD / e-mail et mot de passe / PIN.');
      } else if (msg.includes('Email not confirmed')) {
        setLoginError("Votre adresse e-mail n'a pas encore été confirmée. Vérifiez votre boîte mail ou utilisez la réinitialisation de mot de passe.");
      } else if (msg.includes('Too many requests') || msg.includes('rate limit')) {
        setLoginError('Trop de tentatives. Veuillez patienter quelques minutes.');
      } else {
        setLoginError(msg || 'Une erreur est survenue. Veuillez réessayer.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const onSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignUpError('');

    if (!signUpFullName.trim() || signUpFullName.trim().length < 2) {
      setSignUpError('Le nom complet est obligatoire (minimum 2 caractères).');
      return;
    }
    if (!signUpEmail.trim() || !signUpEmail.includes('@')) {
      setSignUpError('Adresse e-mail invalide.');
      return;
    }
    if (signUpRole === 'independent_organizer') {
      if (organizerName.trim().length < 2) {
        setSignUpError('Indiquez le nom de votre structure ou de votre activité.');
        return;
      }
      if (organizerPhone.trim().length < 8) {
        setSignUpError('Indiquez un numéro de téléphone valide.');
        return;
      }
      if (organizerRegion.trim().length < 2) {
        setSignUpError('Indiquez votre ville ou région.');
        return;
      }
    }
    if (signUpPassword.length < 6) {
      setSignUpError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (signUpPassword !== signUpConfirm) {
      setSignUpError('Les mots de passe ne correspondent pas.');
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createClient();
      if (signUpRole === 'independent_organizer') {
        const { data: approvalReady, error: readinessError } = await supabase.rpc('independent_organizer_signup_enabled');
        if (readinessError || approvalReady !== true) {
          setSignUpError('Les inscriptions d’organisateurs ne sont pas encore activées. Réessayez après la mise en place du processus de validation.');
          return;
        }
      }
      const { error } = await supabase.auth.signUp({
        email: signUpEmail.trim().toLowerCase(),
        password: signUpPassword,
        options: {
          data: {
            full_name: uppercasePersonName(signUpFullName.trim()),
            // Keep the database role low-privilege until the super administrator approves.
            role: signUpRole === 'independent_organizer' ? 'athlete' : signUpRole,
            requested_account_type: signUpRole,
            organizer_name: signUpRole === 'independent_organizer' ? organizerName.trim() : null,
            organizer_phone: signUpRole === 'independent_organizer' ? organizerPhone.trim() : null,
            organizer_region: signUpRole === 'independent_organizer' ? organizerRegion.trim() : null,
            is_super_admin: false,
          },
          emailRedirectTo: `${import.meta.env.VITE_SITE_URL || window.location.origin}/auth/callback?type=signup`,
        },
      });
      if (error) throw error;

      // Send welcome email + admin notification via Resend
      alertNewRegistration({
        memberName: signUpFullName.trim(),
        memberEmail: signUpEmail.trim().toLowerCase(),
        memberRole: signUpRole === 'independent_organizer'
          ? 'Organisateur indépendant — à valider'
          : signUpRole,
        notifyAdmin: true,
      }).catch(() => {/* non-fatal */});

      // Send welcome/verification guidance email via Resend
      fetch('/api/email/signup-welcome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: signUpEmail.trim().toLowerCase(),
          name: signUpFullName.trim(),
        }),
      }).catch(() => {/* non-fatal */});

      toast.success('Inscription réussie !', {
        description: signUpRole === 'independent_organizer'
          ? 'Vérifiez votre e-mail. Votre accès sera ouvert après validation du super administrateur.'
          : 'Vérifiez votre e-mail pour confirmer votre compte.',
      });

      setTimeout(() => {
        const nextPath = signUpRole === 'independent_organizer' ? '/home-dashboard' : '/first-login-tutorial';
        router.push(`/email-verification?email=${encodeURIComponent(signUpEmail.trim().toLowerCase())}&redirect=${encodeURIComponent(nextPath)}`);
      }, 800);
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('already registered') || msg.includes('User already registered')) {
        setSignUpError('Cette adresse e-mail est déjà utilisée. Connectez-vous à la place.');
      } else if (msg.includes('rate limit') || msg.includes('Too many')) {
        setSignUpError('Trop de tentatives. Veuillez patienter quelques minutes.');
      } else {
        setSignUpError(msg || "Échec de l'inscription. Veuillez réessayer.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const onResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');

    const identifierToReset = resetIdentifier.trim();
    const isResetEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifierToReset);
    const isResetTkdCode = /^TKD-\d{4}$/i.test(identifierToReset);
    if (!isResetEmail && !isResetTkdCode) {
      setResetError('Saisissez une adresse e-mail valide ou un code TKD au format TKD-1234.');
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createClient();
      let accountEmail = isResetEmail ? identifierToReset.toLowerCase() : null;

      if (isResetTkdCode) {
        const { data, error: lookupError } = await supabase
          .from('user_profiles')
          .select('email')
          .ilike('tkd_code', identifierToReset)
          .maybeSingle();
        if (lookupError) {
          throw new Error('Impossible de vérifier le code TKD pour le moment. Réessayez plus tard.');
        }
        accountEmail = data?.email?.trim().toLowerCase() || null;
      }

      if (accountEmail) {
        const { error } = await supabase.auth.resetPasswordForEmail(accountEmail, {
          redirectTo: `${import.meta.env.VITE_SITE_URL || window.location.origin}/auth/callback?next=/account-settings`,
        });
        if (error) throw error;
      }

      setResetSent(true);
      toast.success('Demande traitée', {
        description: 'Si un compte correspond, un lien a été envoyé à son adresse e-mail enregistrée.',
      });
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('rate limit') || msg.includes('Too many')) {
        setResetError('Trop de tentatives. Veuillez patienter quelques minutes.');
      } else {
        setResetError(msg || "Échec de l'envoi. Veuillez réessayer.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div suppressHydrationWarning className="relative isolate flex-1 flex flex-col justify-center items-center bg-white px-4 sm:px-8 lg:px-14 xl:px-20 py-8 sm:py-12 overflow-y-auto">
      <img
        src="/assets/images/taekwondo-dollyo-chagi-watermark.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full max-w-none object-cover object-center opacity-[0.075] grayscale select-none"
      />
      {!mounted ? null : (
      <div className="relative z-10 w-full max-w-md">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <h2 className="text-xl sm:text-2xl font-800 text-navy-900">
            {formMode === 'login' ? 'Connexion' : formMode === 'signup' ? 'Créer un compte' : 'Réinitialiser le mot de passe'}
          </h2>
          <p className="text-sm text-navy-600 mt-1.5">
            {formMode === 'login' ?'Saisissez votre code TKD ou e-mail et votre mot de passe / PIN pour accéder à votre espace.'
              : formMode === 'signup' ?'Inscrivez-vous pour accéder à la plateforme.' :'Saisissez votre e-mail ou votre code TKD pour recevoir un lien de réinitialisation.'}
          </p>
        </div>

        {/* Toggle sign-in / sign-up */}
        {formMode !== 'reset' && (
          <div className="mb-5 flex rounded-xl border border-navy-200 overflow-hidden" role="tablist" aria-label="Mode de connexion">
            <button
              type="button"
              role="tab"
              aria-selected={formMode === 'login'}
              onClick={() => switchMode('login')}
              className={`flex-1 py-2.5 text-xs font-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-inset ${formMode === 'login' ? 'bg-navy-900 text-white' : 'bg-white text-navy-700 hover:bg-navy-50'}`}
            >
              Connexion
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={formMode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`flex-1 py-2.5 text-xs font-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-inset ${formMode === 'signup' ? 'bg-navy-900 text-white' : 'bg-white text-navy-700 hover:bg-navy-50'}`}
            >
              Inscription
            </button>
          </div>
        )}

        {/* ── PASSWORD RESET FORM ── */}
        {formMode === 'reset' && (
          <div>
            {resetSent ? (
              <div className="text-center py-8">
                <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 size={28} className="text-green-600" />
                </div>
                <h3 className="text-base font-700 text-navy-900 mb-2">E-mail envoyé !</h3>
                <p className="text-sm text-navy-600 mb-6">
                  Si un compte correspond, un lien de réinitialisation a été envoyé à son adresse e-mail enregistrée. Vérifiez votre boîte mail et les spams.
                </p>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-sm text-primary-700 font-600 hover:text-primary-800 transition-colors underline"
                >
                  ← Retour à la connexion
                </button>
              </div>
            ) : (
              <>
                {resetError && (
                  <div role="alert" className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                    <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                    <p className="text-xs text-red-700">{resetError}</p>
                  </div>
                )}
                <form onSubmit={onResetPassword} className="space-y-4" noValidate>
                  <div>
                    <label htmlFor="reset-email" className="block text-sm font-600 text-navy-700 mb-1.5">
                      Adresse e-mail ou code TKD
                    </label>
                    <input
                      id="reset-email"
                      type="text"
                      placeholder="email@exemple.com ou TKD-1234"
                      autoComplete="username"
                      value={resetIdentifier}
                      onChange={(e) => { setResetIdentifier(e.target.value); setResetError(''); }}
                      className="w-full px-4 py-3 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white transition-all duration-150"
                      aria-required="true"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 disabled:opacity-60 transition-all duration-150 active:scale-[0.98] card-shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-orange-600"
                  >
                    {isLoading ? (
                      <><Loader2 size={16} className="animate-spin" /><span>Envoi en cours…</span></>
                    ) : (
                      <><KeyRound size={16} /><span>Envoyer le lien de réinitialisation</span></>
                    )}
                  </button>
                </form>
                <div className="mt-5 text-center">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-xs text-primary-700 font-600 hover:text-primary-800 transition-colors underline"
                  >
                    ← Retour à la connexion
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── SIGN-UP FORM ── */}
        {formMode === 'signup' && (
          <div id="signup-panel" role="tabpanel">
            {signUpError && (
              <div role="alert" aria-live="assertive" className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                <p className="text-xs text-red-700">{signUpError}</p>
              </div>
            )}

            <form onSubmit={onSignUp} className="space-y-4" noValidate>
              {/* Full name */}
              <div>
                <label htmlFor="signup-fullname" className="block text-sm font-600 text-navy-700 mb-1.5">
                  Nom complet
                </label>
                <input
                  id="signup-fullname"
                  type="text"
                  placeholder="Nom Prénom"
                  autoComplete="name"
                  value={signUpFullName}
                  onChange={(e) => { setSignUpFullName(uppercasePersonName(e.target.value)); setSignUpError(''); }}
                  className="w-full px-4 py-3 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white transition-all duration-150"
                  aria-required="true"
                />
              </div>

              {/* Email */}
              <div>
                <label htmlFor="signup-email" className="block text-sm font-600 text-navy-700 mb-1.5">
                  Adresse e-mail
                </label>
                <input
                  id="signup-email"
                  type="email"
                  placeholder="email@exemple.com"
                  autoComplete="email"
                  value={signUpEmail}
                  onChange={(e) => { setSignUpEmail(e.target.value); setSignUpError(''); }}
                  className="w-full px-4 py-3 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white transition-all duration-150"
                  aria-required="true"
                />
              </div>

              {/* Role selection */}
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-2">
                  Votre rôle
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {SIGNUP_ROLES.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setSignUpRole(r.value)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                        signUpRole === r.value
                          ? 'border-primary-400 bg-primary-50 ring-1 ring-primary-300' :'border-navy-200 bg-white hover:border-navy-300 hover:bg-navy-50'
                      }`}
                      aria-pressed={signUpRole === r.value}
                    >
                      <span className="text-base">{r.icon}</span>
                      <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${
                        signUpRole === r.value ? 'border-primary-500 bg-primary-500' : 'border-navy-300'
                      }`}>
                        {signUpRole === r.value && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <div>
                        <p className="text-xs font-700 text-navy-800">{r.label}</p>
                        <p className="text-xs text-navy-500">{r.description}</p>
                      </div>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-navy-500">
                  Les rôles Fédération et Ligue sont attribués par l&apos;administrateur. Un compte organisateur reste bloqué jusqu&apos;à sa validation.
                </p>
              </div>

              {signUpRole === 'independent_organizer' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-700 text-amber-950">Demande de compte organisateur</p>
                    <p className="mt-1 text-xs text-amber-800">Ces renseignements seront examinés par le super administrateur. Aucun accès de gestion n&apos;est accordé avant approbation.</p>
                  </div>
                  <div>
                    <label htmlFor="organizer-name" className="block text-sm font-600 text-navy-700 mb-1.5">Nom de la structure ou de l&apos;activité</label>
                    <input
                      id="organizer-name"
                      type="text"
                      autoComplete="organization"
                      maxLength={120}
                      value={organizerName}
                      onChange={(e) => { setOrganizerName(e.target.value); setSignUpError(''); }}
                      className="w-full px-4 py-3 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="organizer-phone" className="block text-sm font-600 text-navy-700 mb-1.5">Téléphone de contact</label>
                    <input
                      id="organizer-phone"
                      type="tel"
                      autoComplete="tel"
                      maxLength={40}
                      placeholder="+225 ..."
                      value={organizerPhone}
                      onChange={(e) => { setOrganizerPhone(e.target.value); setSignUpError(''); }}
                      className="w-full px-4 py-3 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="organizer-region" className="block text-sm font-600 text-navy-700 mb-1.5">Ville ou région d&apos;activité</label>
                    <input
                      id="organizer-region"
                      type="text"
                      autoComplete="address-level1"
                      maxLength={120}
                      value={organizerRegion}
                      onChange={(e) => { setOrganizerRegion(e.target.value); setSignUpError(''); }}
                      className="w-full px-4 py-3 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white"
                      required
                    />
                  </div>
                </div>
              )}

              {/* Password */}
              <div>
                <label htmlFor="signup-password" className="block text-sm font-600 text-navy-700 mb-1.5">
                  Mot de passe
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showSignUpPassword ? 'text' : 'password'}
                    placeholder="Minimum 6 caractères"
                    autoComplete="new-password"
                    value={signUpPassword}
                    onChange={(e) => { setSignUpPassword(e.target.value); setSignUpError(''); }}
                    className="w-full px-4 py-3 pr-11 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white transition-all duration-150"
                    aria-required="true"
                    aria-describedby="signup-password-hint"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignUpPassword(!showSignUpPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-500 hover:text-navy-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded"
                    aria-label={showSignUpPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showSignUpPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                <p id="signup-password-hint" className="mt-1 text-xs text-navy-600">Minimum 6 caractères</p>
              </div>

              {/* Confirm password */}
              <div>
                <label htmlFor="signup-confirm" className="block text-sm font-600 text-navy-700 mb-1.5">
                  Confirmer le mot de passe
                </label>
                <input
                  id="signup-confirm"
                  type="password"
                  placeholder="Répétez le mot de passe"
                  autoComplete="new-password"
                  value={signUpConfirm}
                  onChange={(e) => { setSignUpConfirm(e.target.value); setSignUpError(''); }}
                  className="w-full px-4 py-3 rounded-xl border border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none text-sm text-navy-800 bg-white transition-all duration-150"
                  aria-required="true"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 disabled:opacity-60 transition-all duration-150 active:scale-[0.98] card-shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-orange-600"
                aria-busy={isLoading}
              >
                {isLoading ? (
                  <><Loader2 size={16} className="animate-spin" /><span>Inscription en cours…</span></>
                ) : (
                  <><UserPlus size={16} /><span>Créer mon compte</span></>
                )}
              </button>
            </form>

            <div className="mt-6 text-center">
              <p className="text-xs text-navy-600">
                Déjà inscrit ?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-primary-700 font-600 hover:text-primary-800 transition-colors underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded"
                >
                  Se connecter
                </button>
              </p>
            </div>
          </div>
        )}

        {/* ── LOGIN FORM ── */}
        {formMode === 'login' && (
          <div id="login-panel" role="tabpanel">
            {/* Format hint */}
            <div className="mb-4 p-3.5 rounded-xl bg-navy-50 border border-navy-100 flex items-start gap-3" role="note">
              <Shield size={16} className="text-primary-500 shrink-0 mt-0.5 bg-[rgba(175,254,183,0)]" />
              <div>
                <p className="text-xs font-600 text-navy-700">Identifiant accepté</p>
                <p className="text-xs text-navy-600 mt-0.5">
                  Code TKD: <span className="font-mono font-600 text-navy-700">TKD-XXXX</span>
                  {' '}ou votre adresse e-mail
                </p>
              </div>
            </div>

            {/* Super admin indicator */}
            {isSuperAdmin && (
              <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3" role="status" aria-live="polite">
                <Star size={16} className="text-amber-500 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-xs font-700 text-amber-800">Super Administrateur détecté</p>
                  <p className="text-xs text-amber-700 mt-0.5">Accès complet à tous les espaces et fonctionnalités.</p>
                </div>
                {loggedInSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowSuperAdminPanel(true)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-700 hover:bg-amber-200 transition-colors shrink-0"
                    title="Ouvrir le panneau de gestion super-admin"
                  >
                    <Settings size={11} />
                    Gérer
                  </button>
                )}
              </div>
            )}

            {/* Error */}
            {loginError && (
              <div role="alert" aria-live="assertive" className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                <p className="text-xs text-red-700">{loginError}</p>
              </div>
            )}

            {/* Form */}
            <form onSubmit={onSubmit} className="space-y-5" noValidate aria-label="Formulaire de connexion">
              {/* Identifier */}
              <div>
                <label htmlFor="identifier" className="block text-sm font-600 text-navy-700 mb-1.5">
                  Code TKD ou adresse e-mail
                </label>
                <p id="identifier-hint" className="text-xs text-navy-600 mb-2">Ex: TKD-XXXX ou votre adresse e-mail</p>
                <div className="relative">
                  <input
                    id="identifier"
                    type="text"
                    placeholder="TKD-0000 ou email@exemple.com"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => { setIdentifier(e.target.value); setIdentifierError(''); setLoginError(''); }}
                    aria-required="true"
                    aria-describedby={`identifier-hint${identifierError ? ' identifier-error' : ''}`}
                    aria-invalid={!!identifierError}
                    className={`w-full px-4 py-3 rounded-xl border text-sm font-600 font-mono text-navy-800 bg-white transition-all duration-150 focus-visible:outline-none
                      ${identifierError
                        ? 'border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-100' :'border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100'
                      }`}
                  />
                  {detectedRole && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2" aria-live="polite">
                      <span className={`px-2 py-0.5 text-xs font-600 rounded-md ${isSuperAdmin ? 'bg-amber-100 text-amber-700' : 'bg-primary-100 text-primary-700'}`}>
                        {detectedRole}
                      </span>
                    </div>
                  )}
                </div>
                {identifierError && (
                  <p id="identifier-error" role="alert" className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle size={12} />
                    {identifierError}
                  </p>
                )}
              </div>

              {/* Password / PIN */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="text-sm font-600 text-navy-700">
                    {isSuperAdmin ? 'PIN' : 'Mot de passe / PIN'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (identifier.trim()) setResetIdentifier(identifier.trim());
                      switchMode('reset');
                    }}
                    className="text-xs text-primary-700 hover:text-primary-800 font-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>
                <p id="password-hint" className="text-xs text-navy-600 mb-2">
                  {isSuperAdmin ? 'Saisissez votre PIN numérique à 4 chiffres' : 'PIN numérique ou mot de passe alphanumérique'}
                </p>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder={isSuperAdmin ? '••••' : '••••••••'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setPasswordError(''); setLoginError(''); }}
                    aria-required="true"
                    aria-describedby={`password-hint${passwordError ? ' password-error' : ''}`}
                    aria-invalid={!!passwordError}
                    className={`w-full px-4 py-3 pr-11 rounded-xl border text-sm text-navy-800 bg-white transition-all duration-150 focus-visible:outline-none
                      ${passwordError
                        ? 'border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-100' :'border-navy-200 focus:border-primary-400 focus:ring-2 focus:ring-primary-100'
                      }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-500 hover:text-navy-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                {passwordError && (
                  <p id="password-error" role="alert" className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle size={12} />
                    {passwordError}
                  </p>
                )}
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={isLoading}
                aria-busy={isLoading}
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 disabled:opacity-60 transition-all duration-150 active:scale-[0.98] card-shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-orange-600 bg-[rgba(3,226,22,0)]"
              >
                {isLoading ? (
                  <><Loader2 size={16} className="animate-spin" /><span>Connexion en cours...</span></>
                ) : (
                  <><LogIn size={16} /><span>Se connecter</span></>
                )}
              </button>
            </form>

            {/* Footer links */}
            <div className="mt-8 text-center">
              <p className="text-xs text-navy-600">
                Problème de connexion ?{' '}
                <a href={`mailto:${COUNTRY_PROFILE.federation.email}`} className="text-primary-700 font-600 hover:text-primary-800 transition-colors underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
                  Contacter l&apos;administrateur
                </a>
              </p>
              <p className="text-xs text-navy-600 mt-3">
                <Link href="/tkd365-landing" className="hover:text-navy-800 transition-colors underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
                  ← Retour à l’accueil TKD365 pro
                </Link>
              </p>
              <div className="mt-5 pt-4 border-t border-navy-100">
                <p className="text-xs font-600 text-navy-700 mb-2">Spectateurs & visiteurs (sans connexion)</p>
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs">
                  <Link href="/public-results" className="text-primary-700 hover:text-primary-800 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
                    Brackets, scores finaux & classements
                  </Link>
                  <Link href="/public-spectator-view" className="text-primary-700 hover:text-primary-800 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
                    Scores en direct
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Super Admin Panel Modal */}
        {showSuperAdminPanel && loggedInSuperAdmin && (
          <SuperAdminPanel
            currentUser={loggedInSuperAdmin}
            onClose={() => setShowSuperAdminPanel(false)}
          />
        )}
      </div>
      )}
    </div>
  );
}