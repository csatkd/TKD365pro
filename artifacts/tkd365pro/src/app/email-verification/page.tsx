'use client';

import React, { useState, useRef, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from '@/lib/next-compat/navigation';
import { MailCheck, RefreshCw, AlertCircle, CheckCircle2, Loader2, ArrowLeft, ShieldCheck } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import Link from '@/lib/next-compat/link';
import AppLogo from '@/components/ui/AppLogo';
import { createClient } from '@/lib/supabase/client';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN = 60;

function EmailVerificationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get('email') ?? '';
  const mode = searchParams.get('mode') ?? 'signup'; // 'staff' | 'signup'
  const staffId = searchParams.get('staffId') ?? '';
  const redirectAfter = searchParams.get('redirect') ?? '';

  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verified, setVerified] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isStaffMode = mode === 'staff' && !!staffId;

  // Role → dashboard route mapping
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

  const resolveRoleDashboard = async (userId: string): Promise<string> => {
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

  // Persist email_verified_at to user_profiles after successful OTP confirmation
  const persistEmailVerifiedAt = async (userId: string): Promise<void> => {
    try {
      const supabase = createClient();
      await supabase
        .from('user_profiles')
        .update({ email_verified_at: new Date().toISOString() })
        .eq('id', userId)
        .is('email_verified_at', null); // only update if not already set
    } catch {
      // Non-fatal — verification still succeeded
    }
  };

  // Start cooldown timer
  const startCooldown = useCallback(() => {
    setCooldown(RESEND_COOLDOWN);
    timerRef.current = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  useEffect(() => {
    inputRefs.current[0]?.focus();
    startCooldown();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [startCooldown]);

  const handleChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);
    setVerifyError('');

    if (digit && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    if (digit && index === OTP_LENGTH - 1) {
      const fullOtp = [...newOtp].join('');
      if (fullOtp.length === OTP_LENGTH) {
        handleVerify(fullOtp);
      }
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (otp[index]) {
        const newOtp = [...otp];
        newOtp[index] = '';
        setOtp(newOtp);
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    const newOtp = Array(OTP_LENGTH).fill('');
    pasted.split('').forEach((char, i) => { newOtp[i] = char; });
    setOtp(newOtp);
    setVerifyError('');
    const nextEmpty = pasted.length < OTP_LENGTH ? pasted.length : OTP_LENGTH - 1;
    inputRefs.current[nextEmpty]?.focus();
    if (pasted.length === OTP_LENGTH) {
      handleVerify(pasted);
    }
  };

  const handleVerify = async (code?: string) => {
    const token = code ?? otp.join('');
    if (token.length < OTP_LENGTH) {
      setVerifyError(`Veuillez saisir les ${OTP_LENGTH} chiffres du code.`);
      return;
    }

    setIsVerifying(true);
    setVerifyError('');

    try {
      if (isStaffMode) {
        // Staff email verification via custom API
        const res = await fetch('/api/staff/confirm-verification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staffId, token }),
        });
        const result = await res.json();
        if (!result.success) throw new Error(result.error || 'Vérification échouée.');

        setVerified(true);
        toast.success('Adresse e-mail vérifiée avec succès !', {
          description: 'Votre compte staff est maintenant activé pour les notifications.',
        });

        setTimeout(() => {
          router.push('/federation-staff-accounts');
        }, 2000);
      } else {
        // Standard signup OTP via Supabase Auth
        const supabase = createClient();
        const { data: otpData, error } = await supabase.auth.verifyOtp({
          email,
          token,
          type: 'signup',
        });

        if (error) throw error;

        // Persist email_verified_at to user_profiles
        const userId = otpData?.user?.id ?? otpData?.session?.user?.id;
        if (userId) {
          await persistEmailVerifiedAt(userId);
        }

        setVerified(true);
        toast.success('Adresse e-mail vérifiée avec succès !', {
          description: 'Redirection vers la complétion du profil…',
        });

        // If a specific redirect was requested (e.g. first-login-tutorial), use it
        if (redirectAfter) {
          setTimeout(() => {
            router.push(redirectAfter);
          }, 1800);
          return;
        }

        // Redirect to profile completion — middleware will forward to dashboard once complete
        setTimeout(() => {
          router.push('/complete-profile');
        }, 1800);
      }
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('Token has expired') || msg.includes('expired') || msg.includes('expiré')) {
        setVerifyError('Ce code a expiré. Veuillez en demander un nouveau.');
      } else if (msg.includes('invalid') || msg.includes('Token') || msg.includes('invalide')) {
        setVerifyError('Code incorrect. Vérifiez le code reçu par e-mail.');
      } else {
        setVerifyError(msg || 'Vérification échouée. Veuillez réessayer.');
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || isResending) return;
    if (!email) {
      toast.error("Adresse e-mail introuvable. Retournez à l'inscription.");
      return;
    }

    setIsResending(true);
    setVerifyError('');

    try {
      if (isStaffMode) {
        // Resend staff verification via custom API
        const res = await fetch('/api/staff/send-verification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staffId, email, staffName: '' }),
        });
        const result = await res.json();
        if (!result.success) throw new Error(result.error || 'Échec de l\'envoi');
        if (result.emailSent === false) {
          setOtp(Array(OTP_LENGTH).fill(''));
          toast.error(result.warning || "Le code a été renouvelé, mais l'e-mail n'a pas pu être envoyé. Réessayez.");
          return;
        }

        toast.success('Nouveau code envoyé !', {
          description: `Vérifiez votre boîte e-mail : ${email}`,
        });
      } else {
        const supabase = createClient();
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email,
        });

        if (error) throw error;

        toast.success('Nouveau code envoyé !', {
          description: `Vérifiez votre boîte e-mail : ${email}`,
        });
      }

      setOtp(Array(OTP_LENGTH).fill(''));
      inputRefs.current[0]?.focus();
      startCooldown();
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('rate limit') || msg.includes('Too many')) {
        toast.error('Trop de tentatives. Veuillez patienter quelques minutes.');
      } else {
        toast.error(msg || "Échec de l'envoi. Veuillez réessayer.");
      }
    } finally {
      setIsResending(false);
    }
  };

  const otpFilled = otp.every((d) => d !== '');
  const maskedEmail = email
    ? email.replace(/(.{2})(.*)(@.*)/, (_, a, b, c) => a + '*'.repeat(Math.max(b.length, 3)) + c)
    : '';

  const successRedirectLabel = isStaffMode ? 'Retour à la gestion des comptes staff…' : 'Accès au tableau de bord…';
  const successDescription = isStaffMode
    ? 'Votre adresse e-mail est confirmée. Les notifications et alertes sont maintenant activées.'
    : 'Votre compte est maintenant actif. Redirection en cours…';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <Toaster position="bottom-right" richColors />

      {/* Brand Panel */}
      <div className="hidden lg:flex lg:w-[52%] xl:w-[55%] flex-col justify-between relative overflow-hidden">
        <div className="absolute inset-0 gradient-navy" />
        <div className="absolute inset-0">
          <div className="absolute top-0 left-0 w-[500px] h-[500px] bg-primary-500/20 rounded-full blur-3xl -translate-x-1/3 -translate-y-1/3" />
          <div className="absolute bottom-0 right-0 w-[400px] h-[400px] bg-secondary-600/15 rounded-full blur-3xl translate-x-1/4 translate-y-1/4" />
          <div className="absolute top-1/2 left-1/2 w-72 h-72 bg-primary-400/10 rounded-full blur-2xl -translate-x-1/2 -translate-y-1/2" />
        </div>
        <div className="absolute inset-0 opacity-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={`ring-${i}`}
              className="absolute border border-white rounded-full"
              style={{
                width: `${(i + 1) * 120}px`,
                height: `${(i + 1) * 120}px`,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
              }}
            />
          ))}
        </div>

        <div className="relative z-10 p-10 xl:p-14">
          <div className="flex items-center gap-3 mb-12">
            <AppLogo src="/assets/images/TKD365_Pro_logo-1782897140650.png" size={44} />
            <div>
              <span className="font-800 text-xl text-white tracking-tight">FITKD</span>
              <p className="text-xs text-navy-300 mt-0.5">Fédération Ivoirienne de Taekwondo</p>
            </div>
          </div>

          <div className="mb-10">
            <h1 className="text-4xl xl:text-5xl font-800 text-white leading-tight mb-4">
              {isStaffMode ? (
                <>Activation<span className="block text-gradient-orange">du compte</span>staff</>
              ) : (
                <>Vérification<span className="block text-gradient-orange">de votre</span>identité</>
              )}
            </h1>
            <p className="text-navy-300 text-base leading-relaxed max-w-sm">
              {isStaffMode
                ? 'Confirmez votre adresse e-mail pour activer les notifications et alertes sur votre compte staff fédéral.'
                : 'Un code de confirmation a été envoyé à votre adresse e-mail. Saisissez-le pour activer votre compte et accéder au tableau de bord.'}
            </p>
          </div>

          <div className="space-y-4">
            {(isStaffMode
              ? [
                  { step: '01', label: 'Compte staff créé', done: true },
                  { step: '02', label: 'Vérification e-mail', done: false, active: true },
                  { step: '03', label: 'Notifications activées', done: false },
                ]
              : [
                  { step: '01', label: 'Inscription soumise', done: true },
                  { step: '02', label: 'Vérification e-mail obligatoire', done: false, active: true },
                  { step: '03', label: 'Accès au tableau de bord', done: false },
                ]
            ).map((s) => (
              <div key={s.step} className="flex items-center gap-4">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-800 border shrink-0
                    ${s.done ? 'bg-primary-500 border-primary-400 text-white' : (s as any).active ? 'bg-white/15 border-white/40 text-white' : 'bg-white/5 border-white/15 text-navy-400'}`}
                >
                  {s.done ? <CheckCircle2 size={14} /> : s.step}
                </div>
                <span className={`text-sm font-500 ${s.done ? 'text-primary-300' : (s as any).active ? 'text-white' : 'text-navy-500'}`}>
                  {s.label}
                </span>
                {(s as any).active && (
                  <span className="ml-auto px-2 py-0.5 text-[10px] font-700 rounded-full bg-primary-500/20 text-primary-300 border border-primary-500/30 uppercase tracking-wider">
                    En cours
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 mx-8 xl:mx-12 mb-10 p-5 rounded-xl bg-white/8 border border-white/10 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <ShieldCheck size={20} className="text-primary-400 shrink-0" />
            <div>
              <p className="text-xs font-700 text-white">Vérification obligatoire</p>
              <p className="text-xs text-navy-400 mt-0.5">L&apos;accès au tableau de bord est conditionné à la confirmation de votre adresse e-mail.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile top banner */}
      <div className="lg:hidden relative overflow-hidden gradient-navy py-8 px-6 sm:px-10">
        <div className="absolute inset-0">
          <div className="absolute top-0 left-0 w-64 h-64 bg-primary-500/20 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-0 right-0 w-48 h-48 bg-secondary-600/15 rounded-full blur-3xl translate-x-1/4 translate-y-1/4" />
        </div>
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-4">
            <AppLogo src="/assets/images/TKD365_Pro_logo-1782897140650.png" size={36} />
            <div>
              <span className="font-800 text-lg text-white tracking-tight">FITKD</span>
              <p className="text-xs text-navy-300 mt-0.5">Fédération Ivoirienne de Taekwondo</p>
            </div>
          </div>
          <h1 className="text-xl sm:text-2xl font-800 text-white leading-tight">
            {isStaffMode ? 'Activation du compte' : 'Vérification'}{' '}
            <span className="text-gradient-orange">e-mail</span>
          </h1>
          <p className="text-navy-300 text-sm mt-1.5">Saisissez le code reçu pour activer votre compte et accéder au tableau de bord.</p>
        </div>
      </div>

      {/* Right panel — OTP form */}
      <div className="flex-1 flex flex-col justify-center items-center bg-white px-4 sm:px-8 lg:px-14 xl:px-20 py-8 sm:py-12 overflow-y-auto">
        <div className="w-full max-w-md">

          {verified ? (
            <div className="text-center py-8">
              <div className="w-20 h-20 rounded-full bg-primary-50 border-2 border-primary-200 flex items-center justify-center mx-auto mb-6">
                <CheckCircle2 size={36} className="text-primary-500" />
              </div>
              <h2 className="text-2xl font-800 text-navy-900 mb-2">E-mail vérifié !</h2>
              <p className="text-sm text-navy-400 mb-6">{successDescription}</p>
              <div className="flex items-center justify-center gap-2 text-sm text-primary-600 font-600">
                <Loader2 size={16} className="animate-spin" />
                {successRedirectLabel}
              </div>
            </div>
          ) : (
            <>
              <div className="mb-7">
                <div className="w-14 h-14 rounded-2xl bg-primary-50 border border-primary-100 flex items-center justify-center mb-5">
                  <MailCheck size={26} className="text-primary-500" />
                </div>
                <h2 className="text-xl sm:text-2xl font-800 text-navy-900">
                  {isStaffMode ? 'Activez votre compte staff' : 'Confirmez votre e-mail'}
                </h2>
                <p className="text-sm text-navy-400 mt-2 leading-relaxed">
                  Un code à {OTP_LENGTH} chiffres a été envoyé à{' '}
                  {maskedEmail ? (
                    <span className="font-600 text-navy-700">{maskedEmail}</span>
                  ) : (
                    'votre adresse e-mail'
                  )}
                  .{' '}
                  {isStaffMode
                    ? 'Saisissez-le pour confirmer votre adresse et activer les notifications.'
                    : 'Cette étape est obligatoire avant d\'accéder au tableau de bord.'}
                </p>
              </div>

              {!isStaffMode && (
                <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                  <ShieldCheck size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-600 text-amber-800">Vérification obligatoire</p>
                    <p className="text-xs text-amber-700 mt-0.5">
                      Vous devez confirmer votre adresse e-mail avant d&apos;accéder à votre tableau de bord.
                    </p>
                  </div>
                </div>
              )}

              {isStaffMode && (
                <div className="mb-5 p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-3">
                  <ShieldCheck size={16} className="text-blue-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-600 text-blue-700">Vérification requise pour les alertes</p>
                    <p className="text-xs text-blue-600 mt-0.5">
                      Votre adresse e-mail doit être vérifiée avant de recevoir des notifications et alertes fédérales.
                    </p>
                  </div>
                </div>
              )}

              <div className="mb-6 p-3.5 rounded-xl bg-navy-50 border border-navy-100 flex items-start gap-3">
                <ShieldCheck size={16} className="text-primary-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-600 text-navy-700">Code valable 24 heures</p>
                  <p className="text-xs text-navy-500 mt-0.5">
                    Vérifiez votre dossier spam si vous ne trouvez pas l&apos;e-mail.
                  </p>
                </div>
              </div>

              {verifyError && (
                <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                  <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-red-700">{verifyError}</p>
                </div>
              )}

              <div className="mb-7">
                <label className="block text-sm font-600 text-navy-700 mb-3">
                  Code de vérification
                </label>
                <div className="flex gap-2 sm:gap-3 justify-between" onPaste={handlePaste}>
                  {otp.map((digit, i) => (
                    <input
                      key={i}
                      ref={(el) => { inputRefs.current[i] = el; }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleChange(i, e.target.value)}
                      onKeyDown={(e) => handleKeyDown(i, e)}
                      disabled={isVerifying || verified}
                      aria-label={`Chiffre ${i + 1} du code`}
                      className={`w-full aspect-square max-w-[52px] text-center text-xl font-800 font-mono rounded-xl border-2 transition-all duration-150 outline-none
                        ${digit ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-navy-200 bg-white text-navy-800'}
                        focus:border-primary-500 focus:ring-2 focus:ring-primary-100
                        disabled:opacity-50 disabled:cursor-not-allowed`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleVerify()}
                disabled={!otpFilled || isVerifying}
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 disabled:opacity-50 transition-all duration-150 active:scale-[0.98] card-shadow-md mb-5"
              >
                {isVerifying ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Vérification en cours…
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    Vérifier le code
                  </>
                )}
              </button>

              <div className="text-center">
                <p className="text-xs text-navy-400 mb-2">Vous n&apos;avez pas reçu le code ?</p>
                {cooldown > 0 ? (
                  <div className="flex items-center justify-center gap-2 text-xs text-navy-400">
                    <RefreshCw size={13} className="text-navy-300" />
                    <span>
                      Renvoyer dans{' '}
                      <span className="font-700 text-navy-600 font-tabular">{cooldown}s</span>
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={isResending}
                    className="inline-flex items-center gap-1.5 text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors disabled:opacity-50"
                  >
                    {isResending ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <RefreshCw size={13} />
                    )}
                    {isResending ? 'Envoi en cours…' : 'Renvoyer le code'}
                  </button>
                )}
              </div>

              <div className="mt-8 pt-6 border-t border-navy-100 text-center">
                <Link
                  href={isStaffMode ? '/federation-staff-accounts' : '/sign-up-login-screen'}
                  className="inline-flex items-center gap-1.5 text-xs text-navy-400 hover:text-navy-600 transition-colors"
                >
                  <ArrowLeft size={13} />
                  {isStaffMode ? 'Retour à la gestion des comptes staff' : 'Retour à la connexion'}
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function EmailVerificationPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex items-center gap-3 text-navy-400">
          <Loader2 size={20} className="animate-spin" />
          <span className="text-sm font-500">Chargement…</span>
        </div>
      </div>
    }>
      <EmailVerificationContent />
    </Suspense>
  );
}
