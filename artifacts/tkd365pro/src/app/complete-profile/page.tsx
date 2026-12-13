'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import { User, Building2, MapPin, Calendar, CreditCard, CheckCircle2, Loader2, AlertCircle, ShieldCheck } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import AppLogo from '@/components/ui/AppLogo';
import { createClient } from '@/lib/supabase/client';

interface Club {
  id: string;
  name: string;
}

interface Ligue {
  id: string;
  name: string;
}

interface FormData {
  clubId: string;
  ligueId: string;
  birthDate: string;
  licenceNo: string;
}

interface FormErrors {
  clubId?: string;
  ligueId?: string;
  birthDate?: string;
  licenceNo?: string;
}

function CompleteProfileContent() {
  const router = useRouter();
  const [clubs, setClubs] = useState<Club[]>([]);
  const [ligues, setLigues] = useState<Ligue[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [userRole, setUserRole] = useState<string>('athlete');

  const [form, setForm] = useState<FormData>({
    clubId: '',
    ligueId: '',
    birthDate: '',
    licenceNo: '',
  });
  const [errors, setErrors] = useState<FormErrors>({});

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

  useEffect(() => {
    const loadInitialData = async () => {
      const supabase = createClient();

      // Check auth
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/sign-up-login-screen');
        return;
      }

      // Check if profile already completed
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('profile_completed_at, role, club_id, ligue_id')
        .eq('id', user.id)
        .single();

      if (profile?.profile_completed_at) {
        // Already completed — redirect to dashboard
        const role = profile.role as string;
        const destination = ROLE_DASHBOARD_MAP[role] ?? '/home-dashboard';
        router.replace(destination);
        return;
      }

      if (profile?.role) {
        setUserRole(profile.role as string);
      }

      // Pre-fill if partial data exists
      if (profile?.club_id) setForm(prev => ({ ...prev, clubId: profile.club_id ?? '' }));
      if (profile?.ligue_id) setForm(prev => ({ ...prev, ligueId: profile.ligue_id ?? '' }));

      // Load clubs and ligues
      const [clubsRes, liguesRes] = await Promise.all([
        supabase.from('clubs').select('id, name').order('name'),
        supabase.from('ligues').select('id, name').order('name'),
      ]);

      if (clubsRes.data) setClubs(clubsRes.data);
      if (liguesRes.data) setLigues(liguesRes.data);

      setLoadingData(false);
    };

    loadInitialData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const validate = (): boolean => {
    const newErrors: FormErrors = {};

    if (!form.clubId) newErrors.clubId = 'Veuillez sélectionner un club.';
    if (!form.ligueId) newErrors.ligueId = 'Veuillez sélectionner une ligue.';
    if (!form.birthDate) {
      newErrors.birthDate = 'Veuillez saisir votre date de naissance.';
    } else {
      const birth = new Date(form.birthDate);
      const today = new Date();
      const age = today.getFullYear() - birth.getFullYear();
      if (age < 5 || age > 100) {
        newErrors.birthDate = 'Date de naissance invalide.';
      }
    }
    if (!form.licenceNo.trim()) {
      newErrors.licenceNo = 'Veuillez saisir votre numéro de licence.';
    } else if (form.licenceNo.trim().length < 3) {
      newErrors.licenceNo = 'Numéro de licence trop court (minimum 3 caractères).';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (field: keyof FormData, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Session expirée. Veuillez vous reconnecter.');

      const { error } = await supabase
        .from('user_profiles')
        .update({
          club_id: form.clubId,
          ligue_id: form.ligueId,
          birth_date: form.birthDate,
          licence_no: form.licenceNo.trim().toUpperCase(),
          profile_completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (error) throw error;

      setSubmitted(true);
      toast.success('Profil complété avec succès !', {
        description: 'Redirection vers votre tableau de bord…',
      });

      setTimeout(() => {
        const destination = ROLE_DASHBOARD_MAP[userRole] ?? '/home-dashboard';
        router.push(destination);
      }, 1800);
    } catch (err: any) {
      toast.error(err?.message || 'Une erreur est survenue. Veuillez réessayer.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex items-center gap-3 text-navy-400">
          <Loader2 size={20} className="animate-spin" />
          <span className="text-sm font-500">Chargement…</span>
        </div>
      </div>
    );
  }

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
              Complétez<span className="block text-gradient-orange">votre</span>profil
            </h1>
            <p className="text-navy-300 text-base leading-relaxed max-w-sm">
              Ces informations sont obligatoires pour accéder à votre tableau de bord et participer aux activités fédérales.
            </p>
          </div>

          <div className="space-y-4">
            {[
              { step: '01', label: 'Inscription soumise', done: true },
              { step: '02', label: 'Vérification e-mail', done: true },
              { step: '03', label: 'Complétion du profil', done: false, active: true },
              { step: '04', label: 'Accès au tableau de bord', done: false },
            ].map((s) => (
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
              <p className="text-xs font-700 text-white">Étape obligatoire</p>
              <p className="text-xs text-navy-400 mt-0.5">L&apos;accès au tableau de bord est conditionné à la complétion de votre profil fédéral.</p>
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
            Complétez votre{' '}
            <span className="text-gradient-orange">profil</span>
          </h1>
          <p className="text-navy-300 text-sm mt-1.5">Informations obligatoires avant l&apos;accès au tableau de bord.</p>
        </div>
      </div>

      {/* Right panel — Form */}
      <div className="flex-1 flex flex-col justify-center items-center bg-white px-4 sm:px-8 lg:px-14 xl:px-20 py-8 sm:py-12 overflow-y-auto">
        <div className="w-full max-w-md">

          {submitted ? (
            <div className="text-center py-8">
              <div className="w-20 h-20 rounded-full bg-primary-50 border-2 border-primary-200 flex items-center justify-center mx-auto mb-6">
                <CheckCircle2 size={36} className="text-primary-500" />
              </div>
              <h2 className="text-2xl font-800 text-navy-900 mb-2">Profil complété !</h2>
              <p className="text-sm text-navy-400 mb-6">Vos informations ont été enregistrées. Redirection vers votre tableau de bord…</p>
              <div className="flex items-center justify-center gap-2 text-sm text-primary-600 font-600">
                <Loader2 size={16} className="animate-spin" />
                Accès au tableau de bord…
              </div>
            </div>
          ) : (
            <>
              <div className="mb-7">
                <div className="w-14 h-14 rounded-2xl bg-primary-50 border border-primary-100 flex items-center justify-center mb-5">
                  <User size={26} className="text-primary-500" />
                </div>
                <h2 className="text-xl sm:text-2xl font-800 text-navy-900">
                  Informations fédérales
                </h2>
                <p className="text-sm text-navy-400 mt-2 leading-relaxed">
                  Veuillez renseigner les informations ci-dessous pour finaliser votre inscription et accéder à votre tableau de bord.
                </p>
              </div>

              <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-600 text-amber-800">Formulaire obligatoire</p>
                  <p className="text-xs text-amber-700 mt-0.5">
                    Ces informations sont requises pour valider votre adhésion à la fédération.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5" noValidate>

                {/* Club */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <Building2 size={14} className="text-navy-400" />
                      Club <span className="text-red-500">*</span>
                    </span>
                  </label>
                  <select
                    value={form.clubId}
                    onChange={(e) => handleChange('clubId', e.target.value)}
                    className={`w-full px-3.5 py-3 rounded-xl border text-sm font-400 text-navy-800 bg-white transition-all duration-150 outline-none
                      focus:ring-2 focus:ring-primary-100 appearance-none
                      ${errors.clubId ? 'border-red-400 focus:border-red-400' : 'border-navy-200 focus:border-primary-400'}`}
                  >
                    <option value="">Sélectionner un club…</option>
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  {errors.clubId && (
                    <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                      <AlertCircle size={12} />
                      {errors.clubId}
                    </p>
                  )}
                </div>

                {/* Ligue */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <MapPin size={14} className="text-navy-400" />
                      Ligue <span className="text-red-500">*</span>
                    </span>
                  </label>
                  <select
                    value={form.ligueId}
                    onChange={(e) => handleChange('ligueId', e.target.value)}
                    className={`w-full px-3.5 py-3 rounded-xl border text-sm font-400 text-navy-800 bg-white transition-all duration-150 outline-none
                      focus:ring-2 focus:ring-primary-100 appearance-none
                      ${errors.ligueId ? 'border-red-400 focus:border-red-400' : 'border-navy-200 focus:border-primary-400'}`}
                  >
                    <option value="">Sélectionner une ligue…</option>
                    {ligues.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                  {errors.ligueId && (
                    <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                      <AlertCircle size={12} />
                      {errors.ligueId}
                    </p>
                  )}
                </div>

                {/* Birth Date */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <Calendar size={14} className="text-navy-400" />
                      Date de naissance <span className="text-red-500">*</span>
                    </span>
                  </label>
                  <input
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => handleChange('birthDate', e.target.value)}
                    max={new Date().toISOString().split('T')[0]}
                    className={`w-full px-3.5 py-3 rounded-xl border text-sm font-400 text-navy-800 bg-white transition-all duration-150 outline-none
                      focus:ring-2 focus:ring-primary-100
                      ${errors.birthDate ? 'border-red-400 focus:border-red-400' : 'border-navy-200 focus:border-primary-400'}`}
                  />
                  {errors.birthDate && (
                    <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                      <AlertCircle size={12} />
                      {errors.birthDate}
                    </p>
                  )}
                </div>

                {/* Licence Number */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <CreditCard size={14} className="text-navy-400" />
                      Numéro de licence <span className="text-red-500">*</span>
                    </span>
                  </label>
                  <input
                    type="text"
                    value={form.licenceNo}
                    onChange={(e) => handleChange('licenceNo', e.target.value)}
                    placeholder="Ex : TKD-2024-00123"
                    autoCapitalize="characters"
                    className={`w-full px-3.5 py-3 rounded-xl border text-sm font-400 text-navy-800 bg-white transition-all duration-150 outline-none
                      focus:ring-2 focus:ring-primary-100 placeholder:text-navy-300
                      ${errors.licenceNo ? 'border-red-400 focus:border-red-400' : 'border-navy-200 focus:border-primary-400'}`}
                  />
                  {errors.licenceNo && (
                    <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
                      <AlertCircle size={12} />
                      {errors.licenceNo}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 disabled:opacity-50 transition-all duration-150 active:scale-[0.98] card-shadow-md mt-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Enregistrement…
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      Valider et accéder au tableau de bord
                    </>
                  )}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-navy-400">
                Ces informations sont utilisées uniquement dans le cadre de la gestion fédérale.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CompleteProfilePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex items-center gap-3 text-navy-400">
          <Loader2 size={20} className="animate-spin" />
          <span className="text-sm font-500">Chargement…</span>
        </div>
      </div>
    }>
      <CompleteProfileContent />
    </Suspense>
  );
}
