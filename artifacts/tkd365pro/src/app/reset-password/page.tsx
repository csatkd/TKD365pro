'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from '@/lib/next-compat/navigation';
import { Eye, EyeOff, Lock, CheckCircle2, AlertCircle, Loader2, ShieldCheck, KeyRound } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import AppLogo from '@/components/ui/AppLogo';
import { alertPasswordChanged } from '@/lib/emailAlerts';

// ─── Password strength helper ─────────────────────────────────────────────────
function getStrength(pwd: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd)) score++;
  if (/[0-9]/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;

  if (score <= 1) return { score, label: 'Très faible', color: 'bg-red-500' };
  if (score === 2) return { score, label: 'Faible', color: 'bg-orange-400' };
  if (score === 3) return { score, label: 'Moyen', color: 'bg-yellow-400' };
  if (score === 4) return { score, label: 'Fort', color: 'bg-emerald-400' };
  return { score, label: 'Très fort', color: 'bg-emerald-600' };
}

// ─── Audit logger ─────────────────────────────────────────────────────────────
async function logResetEvent(
  supabase: ReturnType<typeof createClient>,
  userId: string | null,
  email: string,
  eventType: 'reset_requested' | 'reset_completed' | 'reset_failed' | 'account_unlocked',
  metadata?: Record<string, unknown>
) {
  try {
    await supabase.from('password_reset_audit_log').insert({
      user_id: userId,
      email,
      event_type: eventType,
      metadata: metadata ?? {},
    });
  } catch {
    // Non-fatal — audit logging should never block the reset flow
  }
}

// ─── Inner component (uses useSearchParams) ───────────────────────────────────
function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userId, setUserId] = useState<string | null>(null);

  const strength = getStrength(newPassword);

  // ── Intercept Supabase recovery token from URL hash ──────────────────────
  useEffect(() => {
    const supabase = createClient();

    // Supabase sends recovery tokens as URL hash fragments: #access_token=...&type=recovery
    // We need to exchange them for a session
    const handleRecovery = async () => {
      // Check if there's already a session (e.g. user came via auth/callback)
      const { data: sessionData } = await supabase.auth.getSession();
      // A recovery link wins over a session already open in this browser.
      const hasRecoveryLink =
        new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';
      if (!hasRecoveryLink && sessionData?.session?.user) {
        setUserEmail(sessionData.session.user.email ?? '');
        setUserId(sessionData.session.user.id);
        setSessionReady(true);
        return;
      }

      // Parse hash fragment manually (Next.js doesn't expose hash server-side)
      if (typeof window !== 'undefined') {
        const hash = window.location.hash.substring(1);
        const params = new URLSearchParams(hash);
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        const type = params.get('type');

        if (accessToken && type === 'recovery') {
          const { data, error: sessionErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken ?? '',
          });

          if (sessionErr || !data?.session) {
            setSessionError(
              "Le lien de réinitialisation est invalide ou a expiré. Veuillez demander un nouveau lien."
            );
            return;
          }

          setUserEmail(data.session.user.email ?? '');
          setUserId(data.session.user.id);
          setSessionReady(true);

          // Clean the hash from the URL for security
          window.history.replaceState(null, '', window.location.pathname);
          return;
        }

        // Also handle code-based flow (from auth/callback redirect)
        const code = searchParams.get('code');
        if (!code && !accessToken) {
          setSessionError(
            "Aucun token de réinitialisation trouvé. Veuillez utiliser le lien envoyé par email."
          );
        }
      }
    };

    handleRecovery();
  }, [searchParams]);

  // ── Submit handler ────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (strength.score < 2) {
      setError('Le mot de passe est trop faible. Ajoutez des majuscules, chiffres ou caractères spéciaux.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }

    setIsLoading(true);
    const supabase = createClient();

    try {
      const { data: updateData, error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        await logResetEvent(supabase, userId, userEmail, 'reset_failed', {
          error: updateError.message,
        });
        setError(
          updateError.message.includes('same password')
            ? 'Le nouveau mot de passe doit être différent de l\'ancien.' : updateError.message ||'Une erreur est survenue. Veuillez réessayer.'
        );
        return;
      }

      const accountUserId = updateData.user?.id ?? userId;
      const accountEmail = updateData.user?.email ?? userEmail;

      // Unlock account if it was locked
      if (accountUserId) {
        await supabase
          .from('user_profiles')
          .update({
            account_locked: false,
            locked_at: null,
            failed_login_attempts: 0,
          })
          .eq('id', accountUserId);

        await logResetEvent(supabase, accountUserId, accountEmail, 'reset_completed', {
          timestamp: new Date().toISOString(),
        });

        // Log account unlock separately for audit trail
        await logResetEvent(supabase, accountUserId, accountEmail, 'account_unlocked', {
          reason: 'password_reset',
          timestamp: new Date().toISOString(),
        });

        try {
          const { error: notificationError } = await supabase.from('notifications').insert({
            user_id: accountUserId,
            type: 'role_action',
            priority: 'high',
            title: 'Votre mot de passe a été modifié',
            message: "Le mot de passe de votre compte TKD365 pro vient d’être modifié. Si vous n’êtes pas à l’origine de cette action, contactez immédiatement l’administration pour sécuriser votre compte.",
            action_url: '/notification-hub',
            action_label: 'Voir la notification',
            is_read: false,
          });
          if (notificationError) {
            console.warn('[PasswordReset] In-app security notification failed:', notificationError.message);
          }
        } catch (notificationError) {
          console.warn('[PasswordReset] In-app security notification failed:', notificationError);
        }
      }

      if (accountEmail) {
        await alertPasswordChanged({ recipientEmail: accountEmail });
      }

      setSuccess(true);

      // Redirect to login after 3 seconds
      setTimeout(() => {
        router.push('/sign-up-login-screen');
      }, 3000);
    } catch {
      setError('Une erreur inattendue est survenue. Veuillez réessayer.');
    } finally {
      setIsLoading(false);
    }
  };

  // ── Success state ─────────────────────────────────────────────────────────
  if (success) {
    return (
      <div className="flex flex-col items-center justify-center text-center gap-5 py-8">
        <div className="w-20 h-20 rounded-full bg-emerald-500/15 flex items-center justify-center">
          <CheckCircle2 size={40} className="text-emerald-500" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-navy-900 mb-2">Mot de passe réinitialisé !</h2>
          <p className="text-navy-500 text-sm leading-relaxed max-w-xs mx-auto">
            Votre mot de passe a été mis à jour avec succès. Votre compte est maintenant débloqué.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-navy-400 bg-navy-50 px-4 py-2 rounded-full">
          <Loader2 size={12} className="animate-spin" />
          Redirection vers la connexion…
        </div>
      </div>
    );
  }

  // ── Session error state ───────────────────────────────────────────────────
  if (sessionError) {
    return (
      <div className="flex flex-col items-center justify-center text-center gap-5 py-8">
        <div className="w-20 h-20 rounded-full bg-red-500/10 flex items-center justify-center">
          <AlertCircle size={40} className="text-red-500" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-navy-900 mb-2">Lien invalide ou expiré</h2>
          <p className="text-navy-500 text-sm leading-relaxed max-w-xs mx-auto">{sessionError}</p>
        </div>
        <button
          onClick={() => router.push('/sign-up-login-screen')}
          className="px-6 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 transition-colors"
        >
          Retour à la connexion
        </button>
      </div>
    );
  }

  // ── Loading session state ─────────────────────────────────────────────────
  if (!sessionReady) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16">
        <Loader2 size={32} className="animate-spin text-primary-500" />
        <p className="text-navy-500 text-sm">Vérification du lien de réinitialisation…</p>
      </div>
    );
  }

  // ── Main form ─────────────────────────────────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      {userEmail && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-navy-50 border border-navy-100">
          <ShieldCheck size={14} className="text-primary-500 shrink-0" />
          <span className="text-xs text-navy-600 truncate">{userEmail}</span>
        </div>
      )}

      {/* New password */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="new-password" className="text-sm font-semibold text-navy-700">
          Nouveau mot de passe
        </label>
        <div className="relative">
          <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
          <input
            id="new-password"
            type={showNew ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimum 8 caractères"
            autoComplete="new-password"
            required
            className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-navy-200 bg-white text-navy-900 text-sm placeholder:text-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent transition"
          />
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors"
            aria-label={showNew ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          >
            {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        {/* Strength bar */}
        {newPassword.length > 0 && (
          <div className="flex flex-col gap-1 mt-1">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                    i <= strength.score ? strength.color : 'bg-navy-100'
                  }`}
                />
              ))}
            </div>
            <span className={`text-xs font-medium ${
              strength.score <= 1 ? 'text-red-500' :
              strength.score === 2 ? 'text-orange-400' :
              strength.score === 3 ? 'text-yellow-500': 'text-emerald-500'
            }`}>
              {strength.label}
            </span>
          </div>
        )}
      </div>

      {/* Confirm password */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="confirm-password" className="text-sm font-semibold text-navy-700">
          Confirmer le mot de passe
        </label>
        <div className="relative">
          <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
          <input
            id="confirm-password"
            type={showConfirm ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Répétez le mot de passe"
            autoComplete="new-password"
            required
            className={`w-full pl-9 pr-10 py-2.5 rounded-xl border text-sm placeholder:text-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent transition bg-white text-navy-900 ${
              confirmPassword.length > 0 && confirmPassword !== newPassword
                ? 'border-red-300' :'border-navy-200'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowConfirm((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors"
            aria-label={showConfirm ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          >
            {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {confirmPassword.length > 0 && confirmPassword !== newPassword && (
          <p className="text-xs text-red-500 flex items-center gap-1">
            <AlertCircle size={11} /> Les mots de passe ne correspondent pas
          </p>
        )}
        {confirmPassword.length > 0 && confirmPassword === newPassword && (
          <p className="text-xs text-emerald-500 flex items-center gap-1">
            <CheckCircle2 size={11} /> Les mots de passe correspondent
          </p>
        )}
      </div>

      {/* Password rules */}
      <ul className="grid grid-cols-2 gap-1.5 text-xs text-navy-500">
        {[
          { rule: newPassword.length >= 8, label: '8 caractères min.' },
          { rule: /[A-Z]/.test(newPassword), label: 'Une majuscule' },
          { rule: /[0-9]/.test(newPassword), label: 'Un chiffre' },
          { rule: /[^A-Za-z0-9]/.test(newPassword), label: 'Un caractère spécial' },
        ].map(({ rule, label }) => (
          <li key={label} className={`flex items-center gap-1.5 ${rule ? 'text-emerald-600' : 'text-navy-400'}`}>
            <CheckCircle2 size={11} className={rule ? 'text-emerald-500' : 'text-navy-200'} />
            {label}
          </li>
        ))}
      </ul>

      {/* Error */}
      {error && (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={isLoading || !newPassword || !confirmPassword}
        className="w-full py-3 rounded-xl bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {isLoading ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Réinitialisation…
          </>
        ) : (
          <>
            <KeyRound size={16} />
            Réinitialiser le mot de passe
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => router.push('/sign-up-login-screen')}
        className="text-xs text-navy-400 hover:text-navy-600 transition-colors text-center"
      >
        Retour à la connexion
      </button>
    </form>
  );
}

// ─── Page wrapper ─────────────────────────────────────────────────────────────
export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Brand panel — mirrors sign-up-login-screen layout */}
      <div className="hidden lg:flex lg:w-[420px] xl:w-[480px] gradient-navy flex-col justify-between p-10 relative overflow-hidden shrink-0">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute top-0 left-0 w-80 h-80 bg-primary-500/20 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-0 right-0 w-64 h-64 bg-secondary-600/15 rounded-full blur-3xl translate-x-1/4 translate-y-1/4" />
        </div>
        <div className="relative z-10 flex flex-col gap-8">
          <div className="flex items-center gap-3">
            <AppLogo size={44} />
            <div>
              <span className="font-bold text-xl text-white tracking-tight">TKD365 pro</span>
              <p className="text-xs text-navy-200 mt-0.5">Plateforme officielle de gestion</p>
            </div>
          </div>
          <div>
            <h1 className="text-3xl font-bold text-white leading-tight mb-3">
              Réinitialisation<br />
              <span className="text-gradient-orange">sécurisée</span>
            </h1>
            <p className="text-navy-200 text-sm leading-relaxed">
              Définissez un nouveau mot de passe fort pour sécuriser votre compte et reprendre l&apos;accès à la plateforme.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {[
              { icon: '🔒', text: 'Chiffrement de bout en bout' },
              { icon: '📋', text: 'Journal d\'audit complet' },
              { icon: '🔓', text: 'Déblocage automatique du compte' },
            ].map((item) => (
              <div key={item.text} className="flex items-center gap-3 text-sm text-navy-200">
                <span className="text-base">{item.icon}</span>
                {item.text}
              </div>
            ))}
          </div>
        </div>
        <p className="relative z-10 text-xs text-navy-400">
          © {new Date().getFullYear()} TKD365 pro — Tous droits réservés
        </p>
      </div>

      {/* Form panel */}
      <main className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 bg-white">
        {/* Mobile logo */}
        <div className="lg:hidden flex items-center gap-2 mb-8">
          <AppLogo size={36} />
          <span className="font-bold text-lg text-navy-900">TKD365 pro</span>
        </div>

        <div className="w-full max-w-md">
          <div className="mb-8">
            <div className="w-12 h-12 rounded-2xl bg-primary-50 flex items-center justify-center mb-4">
              <KeyRound size={22} className="text-primary-600" />
            </div>
            <h2 className="text-2xl font-bold text-navy-900 mb-1">Nouveau mot de passe</h2>
            <p className="text-navy-500 text-sm">
              Choisissez un mot de passe fort pour sécuriser votre compte.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-primary-500" />
              </div>
            }
          >
            <ResetPasswordForm />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
