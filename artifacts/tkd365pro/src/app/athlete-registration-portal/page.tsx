'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { alertEventRegistrationConfirmation } from '@/lib/emailAlerts';
import { COUNTRY_PROFILE, formatCurrencyXOF, formatDateCI } from '@/lib/countryProfile';
import {
  ageMatchesRange,
  eventYearAge,
  isCompetitionRuleSnapshot,
  type CompetitionRuleSnapshot,
  type PoomsaeRuleSet,
} from '@/lib/competitionRuleProfiles';
import {
  User, Mail, Phone, Calendar, Award, ChevronDown, CheckCircle2, AlertCircle,
  Loader2, Swords, Star, Layers, Shield, ArrowRight, Building2, Search,
  ClipboardList, Trophy, CreditCard, Banknote, Smartphone, Landmark, Wallet,
  MapPin, Clock, Tag, ChevronRight,
} from 'lucide-react';
import Link from '@/lib/next-compat/link';

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 'competition' | 'identity' | 'category' | 'payment' | 'review' | 'success';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string;
  venue: string;
  city: string;
  level: string;
  entry_fee: number | null;
  registration_deadline: string;
  categories: string[];
}

interface AgeWeightTemplate {
  id: string;
  name: string;
  age_group: string;
  gender: string;
  weight_min: number;
  weight_max: number;
  age_min: number | null;
  age_max: number | null;
  description: string;
  color_code: string | null;
}

interface PoomsaeCategory {
  id: string;
  name: string;
  age_group: string;
  gender: string;
  description: string | null;
}

interface CasseCategory {
  id: string;
  name: string;
  age_group: string;
  gender: string;
  description: string | null;
}

interface Club {
  id: string;
  name: string;
  code: string;
  city?: string;
  ligue_name?: string;
}

interface FormData {
  // Competition
  competition_id: string;
  // Identity
  full_name: string;
  email: string;
  phone: string;
  date_of_birth: string;
  gender: string;
  belt_grade: string;
  license_no: string;
  club_id: string;
  club_name_manual: string;
  // Category
  discipline: string;
  category: string;
  weight_class: string;
  age_weight_template_id: string;
  competition_level: string;
  // Payment
  payment_mode: string;
  payment_ref: string;
  payment_notes: string;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_GRADES = [
  'Ceinture Blanche', 'Ceinture Jaune', 'Ceinture Orange', 'Ceinture Verte',
  'Ceinture Bleue', 'Ceinture Rouge', 'Ceinture Noire 1er Dan',
  'Ceinture Noire 2ème Dan', 'Ceinture Noire 3ème Dan', 'Ceinture Noire 4ème Dan+',
];

const DISCIPLINES = [
  { id: 'kyorugi', label: 'Kyorugi', desc: 'Combat sportif', icon: Swords, activeClass: 'bg-red-600 border-red-600 text-white', baseClass: 'bg-red-50 border-red-200 hover:border-red-400 text-navy-700', iconColor: 'text-red-600' },
  { id: 'poomsae', label: 'Poomsae', desc: 'Formes techniques', icon: Star, activeClass: 'bg-purple-600 border-purple-600 text-white', baseClass: 'bg-purple-50 border-purple-200 hover:border-purple-400 text-navy-700', iconColor: 'text-purple-600' },
  { id: 'casse', label: 'Casse', desc: 'Techniques de bris', icon: Layers, activeClass: 'bg-orange-600 border-orange-600 text-white', baseClass: 'bg-orange-50 border-orange-200 hover:border-orange-400 text-navy-700', iconColor: 'text-orange-600' },
];

const PAYMENT_MODES = [
  { id: 'Orange Money', label: 'Orange Money', icon: Smartphone, color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-200', activeBorder: 'border-orange-500', activeBg: 'bg-orange-50' },
  { id: 'MTN MoMo', label: 'MTN MoMo', icon: Smartphone, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-200', activeBorder: 'border-yellow-500', activeBg: 'bg-yellow-50' },
  { id: 'Wave', label: 'Wave', icon: Wallet, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200', activeBorder: 'border-blue-500', activeBg: 'bg-blue-50' },
  { id: 'Virement bancaire', label: 'Virement bancaire', icon: Landmark, color: 'text-indigo-600', bg: 'bg-indigo-50', border: 'border-indigo-200', activeBorder: 'border-indigo-500', activeBg: 'bg-indigo-50' },
  { id: 'Espèces', label: 'Espèces (sur place)', icon: Banknote, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200', activeBorder: 'border-green-500', activeBg: 'bg-green-50' },
];

const COMPETITION_LEVELS = ['Régional', 'National', 'International', 'Loisir / Découverte'];

const STEPS: { id: Step; label: string }[] = [
  { id: 'competition', label: 'Compétition' },
  { id: 'identity', label: 'Identité' },
  { id: 'category', label: 'Catégorie' },
  { id: 'payment', label: 'Paiement' },
  { id: 'review', label: 'Vérification' },
];

const EMPTY_FORM: FormData = {
  competition_id: '', full_name: '', email: '', phone: '', date_of_birth: '',
  gender: '', belt_grade: '', license_no: '', club_id: '', club_name_manual: '',
  discipline: '', category: '', weight_class: '', age_weight_template_id: '',
  competition_level: '', payment_mode: '', payment_ref: '', payment_notes: '', notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StepIndicator({ current }: { current: Step }) {
  const idx = STEPS.findIndex(s => s.id === current);
  return (
    <div className="flex items-center justify-center gap-0 mb-6">
      {STEPS.map((step, i) => (
        <React.Fragment key={step.id}>
          <div className="flex flex-col items-center gap-1">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all ${
              i < idx ? 'bg-red-600 border-red-600 text-white' :
              i === idx ? 'bg-white border-red-600 text-red-600' : 'bg-white border-gray-200 text-gray-400'
            }`}>
              {i < idx ? <CheckCircle2 size={13} /> : i + 1}
            </div>
            <span className={`text-xs font-medium hidden sm:block ${i === idx ? 'text-red-600' : 'text-gray-400'}`}>{step.label}</span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={`h-0.5 w-8 sm:w-12 mx-1 mb-4 transition-all ${i < idx ? 'bg-red-600' : 'bg-gray-200'}`} />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <p className="mt-1 text-xs text-red-600 flex items-center gap-1"><AlertCircle size={11} />{msg}</p>;
}

function ReviewRow({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-xs text-gray-500 shrink-0">{label}</span>
      <span className={`text-xs font-semibold text-gray-800 text-right ${valueClass || ''}`}>{value}</span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteRegistrationPortalPage() {
  const supabase = createClient();
  const [step, setStep] = useState<Step>('competition');
  const [form, setForm] = useState<FormData>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedRuleSnapshot, setSelectedRuleSnapshot] = useState<CompetitionRuleSnapshot | null>(null);
  const [loadingComps, setLoadingComps] = useState(true);
  const [ageWeightTemplates, setAgeWeightTemplates] = useState<AgeWeightTemplate[]>([]);
  const [poomsaeCategories, setPoomsaeCategories] = useState<PoomsaeCategory[]>([]);
  const [casseCategories, setCasseCategories] = useState<CasseCategory[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubSearch, setClubSearch] = useState('');
  const [loadingClubs, setLoadingClubs] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const set = (field: keyof FormData, value: string) => {
    setForm(f => ({ ...f, [field]: value }));
    setErrors(e => ({ ...e, [field]: undefined }));
  };

  // ── Fetch competitions ───────────────────────────────────────────────────────
  useEffect(() => {
    const fetchCompetitions = async () => {
      setLoadingComps(true);
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, venue, city, level, entry_fee, registration_deadline, categories')
        .eq('published', true)
        .order('date_start', { ascending: true });
      setCompetitions((data as Competition[]) || []);
      setLoadingComps(false);
    };
    fetchCompetitions();
  }, []);

  useEffect(() => {
    if (!form.competition_id) {
      setSelectedRuleSnapshot(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('rule_profile_snapshot')
        .eq('id', form.competition_id)
        .maybeSingle();
      if (cancelled) return;
      setSelectedRuleSnapshot(!error && isCompetitionRuleSnapshot(data?.rule_profile_snapshot)
        ? data.rule_profile_snapshot
        : null);
    })();
    return () => { cancelled = true; };
  }, [form.competition_id]);

  // ── Fetch age/weight categories when discipline + gender changes ─────────────
  useEffect(() => {
    if (!form.discipline || !form.gender) return;
    const fetchCategories = async () => {
      setLoadingCategories(true);
      if (form.discipline === 'kyorugi') {
        const { data } = await supabase
          .from('kyorugi_age_weight_templates')
          .select('id, name, age_group, gender, weight_min, weight_max, age_min, age_max, description, color_code')
          .eq('is_active', true)
          .in('gender', [form.gender, 'Mixte'])
          .order('sort_order', { ascending: true });
        setAgeWeightTemplates((data as AgeWeightTemplate[]) || []);
      } else if (form.discipline === 'poomsae') {
        const { data } = await supabase
          .from('poomsae_categories')
          .select('id, name, age_group, gender, description')
          .in('gender', [form.gender, 'Mixte'])
          .order('name', { ascending: true });
        setPoomsaeCategories((data as PoomsaeCategory[]) || []);
      } else if (form.discipline === 'casse') {
        const { data } = await supabase
          .from('casse_categories')
          .select('id, name, age_group, gender, description')
          .in('gender', [form.gender, 'Mixte'])
          .order('name', { ascending: true });
        setCasseCategories((data as CasseCategory[]) || []);
      }
      setLoadingCategories(false);
    };
    fetchCategories();
  }, [form.discipline, form.gender]);

  // ── Fetch clubs ──────────────────────────────────────────────────────────────
  const fetchClubs = useCallback(async (q: string) => {
    setLoadingClubs(true);
    const query = supabase.from('clubs').select('id, name, code, city, ligue_name').eq('status', 'actif').order('name');
    if (q.trim()) query.ilike('name', `%${q.trim()}%`);
    const { data } = await query.limit(30);
    setClubs((data as Club[]) || []);
    setLoadingClubs(false);
  }, []);

  useEffect(() => {
    if (step === 'identity') fetchClubs(clubSearch);
  }, [step, clubSearch, fetchClubs]);

  // ── Validation ───────────────────────────────────────────────────────────────
  const validateStep = (s: Step): boolean => {
    const errs: Partial<Record<keyof FormData, string>> = {};
    if (s === 'competition') {
      if (!form.competition_id) errs.competition_id = 'Veuillez sélectionner une compétition';
    }
    if (s === 'identity') {
      if (!form.full_name.trim()) errs.full_name = 'Nom requis';
      if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Email valide requis';
      if (!form.gender) errs.gender = 'Genre requis';
      if (!form.date_of_birth) errs.date_of_birth = 'Date de naissance requise';
      if (!form.belt_grade) errs.belt_grade = 'Grade requis';
    }
    if (s === 'category') {
      if (!form.discipline) errs.discipline = 'Discipline requise';
      if (!form.category) errs.category = 'Catégorie requise';
    }
    if (s === 'payment') {
      if (!form.payment_mode) errs.payment_mode = 'Mode de paiement requis';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const ORDER: Step[] = ['competition', 'identity', 'category', 'payment', 'review'];

  const next = () => {
    if (!validateStep(step)) return;
    const idx = ORDER.indexOf(step);
    if (idx < ORDER.length - 1) setStep(ORDER[idx + 1]);
  };

  const back = () => {
    const idx = ORDER.indexOf(step);
    if (idx > 0) setStep(ORDER[idx - 1]);
  };

  // ── Submit ───────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const selectedComp = competitions.find(c => c.id === form.competition_id);
      const selectedClub = clubs.find(c => c.id === form.club_id);

      // 1. Insert into public_registrations (federation dossier)
      const { data: regData, error: regError } = await supabase
        .from('public_registrations')
        .insert({
          role: 'athlete',
          full_name: uppercasePersonName(form.full_name.trim()),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          date_of_birth: form.date_of_birth || null,
          gender: form.gender || null,
          belt_grade: form.belt_grade || null,
          discipline: form.discipline || null,
          category: form.category || null,
          weight_class: form.weight_class || null,
          competition_level: form.competition_level || null,
          club_id: form.club_id || null,
          club_name_manual: form.club_id ? (selectedClub?.name || null) : (form.club_name_manual.trim() || null),
          license_no: form.license_no.trim() || null,
          notes: form.notes.trim() || null,
          registration_status: 'pending',
        })
        .select('id')
        .single();

      if (regError) throw regError;

      // 2. Insert into competition_public_entries (competition enrollment)
      const { data: entryData, error: entryError } = await supabase
        .from('competition_public_entries')
        .insert({
          competition_id: form.competition_id,
          entry_type: 'athlete',
          athlete_full_name: uppercasePersonName(form.full_name.trim()),
          athlete_license_no: form.license_no.trim() || null,
          athlete_birth_date: form.date_of_birth || null,
          athlete_gender: form.gender || null,
          athlete_belt_grade: form.belt_grade || null,
          club_name: selectedClub?.name || form.club_name_manual.trim() || null,
          club_contact_email: form.email.trim(),
          category_name: form.category || null,
          entry_status: 'pending',
          payment_status: form.payment_mode === 'Espèces' ? 'unpaid' : 'pending_verification',
          entry_fee: selectedComp?.entry_fee || null,
          submitter_email: form.email.trim(),
          notes: form.notes.trim() || null,
        })
        .select('id')
        .single();

      if (entryError) throw entryError;

      // 3. Record payment submission (if not cash)
      if (form.payment_mode !== 'Espèces' && entryData?.id) {
        await supabase.from('competition_entry_payments').insert({
          entry_id: entryData.id,
          amount: selectedComp?.entry_fee || null,
          payment_method: form.payment_mode,
          payment_ref: form.payment_ref.trim() || null,
          notes: form.payment_notes.trim() || null,
        });
      }

      // 4. Send confirmation email
      const disciplineLabel = DISCIPLINES.find(d => d.id === form.discipline)?.label || form.discipline;
      alertEventRegistrationConfirmation({
        registrantName: form.full_name.trim(),
        registrantEmail: form.email.trim(),
        eventName: selectedComp?.name || 'Compétition TKD365 pro',
        eventType: disciplineLabel,
        eventDate: selectedComp?.date_start || 'À confirmer',
        eventLocation: selectedComp ? `${selectedComp.venue}, ${selectedComp.city}` : COUNTRY_PROFILE.name,
        registrantType: 'athlete',
        licenseNumber: form.license_no.trim() || undefined,
        clubName: selectedClub?.name || form.club_name_manual.trim() || undefined,
      });

      setStep('success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Une erreur est survenue. Veuillez réessayer.';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Input class helper ───────────────────────────────────────────────────────
  const inp = (field: keyof FormData) =>
    `w-full px-4 py-3 rounded-xl border text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 transition-all bg-white min-h-[48px] ${
      errors[field] ? 'border-red-400 focus:ring-red-200' : 'border-gray-200 focus:ring-red-200 focus:border-red-400'
    }`;

  const selectedComp = competitions.find(c => c.id === form.competition_id);
  const selectedClubObj = clubs.find(c => c.id === form.club_id);
  const disciplineObj = DISCIPLINES.find(d => d.id === form.discipline);
  const selectedPaymentMode = PAYMENT_MODES.find(p => p.id === form.payment_mode);
  const wtEventAge = selectedRuleSnapshot && selectedComp
    ? eventYearAge(form.date_of_birth, selectedComp.date_start)
    : null;
  const wtPoomsaeAgeRules = selectedRuleSnapshot?.discipline === 'Poomsae'
    ? selectedRuleSnapshot.rules as PoomsaeRuleSet
    : null;
  const eligibleKyorugiTemplates = selectedRuleSnapshot?.discipline === 'Kyorugi'
    ? ageWeightTemplates.filter(template => ageMatchesRange(wtEventAge, template.age_min, template.age_max))
    : ageWeightTemplates;
  const eligiblePoomsaeCategories = wtPoomsaeAgeRules
    ? poomsaeCategories.filter(category => {
        const group = category.age_group.toLowerCase();
        if (group.includes('cadet')) return ageMatchesRange(wtEventAge, wtPoomsaeAgeRules.age.cadet.min, wtPoomsaeAgeRules.age.cadet.max);
        if (group.includes('junior')) return ageMatchesRange(wtEventAge, wtPoomsaeAgeRules.age.junior.min, wtPoomsaeAgeRules.age.junior.max);
        if (group.includes('senior')) return wtEventAge !== null && wtEventAge >= wtPoomsaeAgeRules.age.seniorFrom;
        return true;
      })
    : poomsaeCategories;

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-red-950 to-gray-900 flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center">
            <Shield size={16} className="text-white" />
          </div>
          <span className="text-white font-bold text-base tracking-tight">TKD365 pro</span>
        </Link>
        <Link href="/sign-up-login-screen" className="text-sm text-gray-400 hover:text-white transition-colors flex items-center gap-1.5">
          Déjà membre ? <span className="text-red-400 font-semibold">Se connecter</span>
        </Link>
      </header>

      {/* Main */}
      <main className="flex-1 flex items-start justify-center px-4 py-8">
        <div className="w-full max-w-2xl">

          {/* Title */}
          {step !== 'success' && (
            <div className="text-center mb-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-500/20 border border-white-500/30 text-white text-xs font-semibold mb-3">
                <ClipboardList size={12} />
                Inscription Athlète — Portail Auto-Service
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1.5">Inscrivez-vous à une compétition</h1>
              <p className="text-gray-400 text-sm">Sélectionnez votre compétition, renseignez vos informations et soumettez votre dossier.</p>
            </div>
          )}

          {/* Card */}
          <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
            {step !== 'success' && (
              <div className="px-6 pt-6">
                <StepIndicator current={step} />
              </div>
            )}

            <div className="px-6 pb-6">

              {/* ── Step 1: Competition ─────────────────────────────────── */}
              {step === 'competition' && (
                <div className="space-y-4">
                  <h2 className="text-lg font-bold text-gray-900 mb-1">Sélectionner une compétition</h2>
                  <p className="text-sm text-gray-500 mb-4">Choisissez la compétition à laquelle vous souhaitez vous inscrire.</p>

                  {loadingComps ? (
                    <div className="flex items-center justify-center py-12 gap-2 text-gray-400">
                      <Loader2 size={18} className="animate-spin" />
                      <span className="text-sm">Chargement des compétitions...</span>
                    </div>
                  ) : competitions.length === 0 ? (
                    <div className="py-12 text-center">
                      <Trophy size={40} className="text-gray-300 mx-auto mb-3" />
                      <p className="text-gray-500 font-medium">Aucune compétition disponible</p>
                      <p className="text-sm text-gray-400 mt-1">Revenez bientôt pour les prochaines compétitions publiées.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {competitions.map(comp => {
                        const isSelected = form.competition_id === comp.id;
                        const typeIcon = comp.comp_type === 'Kyorugi' ? <Swords size={14} className="text-red-500" /> :
                          comp.comp_type === 'Poomsae' ? <Star size={14} className="text-purple-500" /> :
                          <Layers size={14} className="text-orange-500" />;
                        return (
                          <button
                            key={comp.id}
                            type="button"
                            onClick={() => set('competition_id', comp.id)}
                            className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                              isSelected
                                ? 'border-red-500 bg-red-50' :'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                  <span className="font-semibold text-gray-900 text-sm">{comp.name}</span>
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">
                                    {typeIcon}{comp.comp_type}
                                  </span>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-blue-50 text-blue-700">
                                    {comp.level}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 flex-wrap text-xs text-gray-500">
                                  <span className="flex items-center gap-1"><Calendar size={11} />{comp.date_start}{comp.date_end && comp.date_end !== comp.date_start ? ` → ${comp.date_end}` : ''}</span>
                                  {comp.venue && <span className="flex items-center gap-1"><MapPin size={11} />{comp.venue}{comp.city ? `, ${comp.city}` : ''}</span>}
                                  {comp.entry_fee != null && comp.entry_fee > 0 && (
                                    <span className="flex items-center gap-1 font-semibold text-green-700"><Tag size={11} />{formatCurrencyXOF(comp.entry_fee)}</span>
                                  )}
                                  {comp.registration_deadline && (
                                    <span className="flex items-center gap-1 text-amber-600"><Clock size={11} />Clôture : {comp.registration_deadline}</span>
                                  )}
                                </div>
                              </div>
                              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 ${
                                isSelected ? 'border-red-500 bg-red-500' : 'border-gray-300'
                              }`}>
                                {isSelected && <CheckCircle2 size={12} className="text-white" />}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <FieldError msg={errors.competition_id} />

                  {/* Option: register without specific competition */}
                  <div className="pt-2 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => { set('competition_id', 'general'); next(); }}
                      className="w-full text-center text-sm text-gray-500 hover:text-red-600 transition-colors py-2"
                    >
                      S&apos;inscrire à la fédération sans compétition spécifique →
                    </button>
                  </div>
                </div>
              )}

              {/* ── Step 2: Identity ─────────────────────────────────────── */}
              {step === 'identity' && (
                <div className="space-y-4">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">Informations personnelles</h2>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input value={form.full_name} onChange={e => set('full_name', uppercasePersonName(e.target.value))}
                        className={`${inp('full_name')} pl-10`} placeholder="Prénom Nom" />
                    </div>
                    <FieldError msg={errors.full_name} />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Adresse email <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                        className={`${inp('email')} pl-10`} placeholder="votre@email.com" />
                    </div>
                    <FieldError msg={errors.email} />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Téléphone</label>
                    <div className="relative">
                      <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input value={form.phone} onChange={e => set('phone', e.target.value)}
                        className={`${inp('phone')} pl-10`} placeholder="+225 XX XX XX XX XX" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Date de naissance <span className="text-red-500">*</span></label>
                      <div className="relative">
                        <Calendar size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input type="date" value={form.date_of_birth} onChange={e => set('date_of_birth', e.target.value)}
                          className={`${inp('date_of_birth')} pl-10`} />
                      </div>
                      <FieldError msg={errors.date_of_birth} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Genre <span className="text-red-500">*</span></label>
                      <select value={form.gender} onChange={e => { set('gender', e.target.value); set('category', ''); set('age_weight_template_id', ''); }} className={inp('gender')}>
                        <option value="">Sélectionner</option>
                        <option value="H">Homme</option>
                        <option value="F">Femme</option>
                      </select>
                      <FieldError msg={errors.gender} />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Grade de ceinture <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <Award size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <select value={form.belt_grade} onChange={e => set('belt_grade', e.target.value)}
                        className={`${inp('belt_grade')} pl-10 appearance-none`}>
                        <option value="">Sélectionner un grade</option>
                        {BELT_GRADES.map(g => <option key={g} value={g}>{g}</option>)}
                      </select>
                      <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                    </div>
                    <FieldError msg={errors.belt_grade} />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Numéro de licence (si existant)</label>
                    <input value={form.license_no} onChange={e => set('license_no', e.target.value)}
                      className={inp('license_no')} placeholder="TKD-XXXX-XXXX" />
                  </div>

                  {/* Club */}
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Club</label>
                    <div className="relative mb-2">
                      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input value={clubSearch} onChange={e => setClubSearch(e.target.value)}
                        className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400 bg-white min-h-[48px]"
                        placeholder="Rechercher un club..." />
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-xl border border-gray-100 divide-y divide-gray-50">
                      {loadingClubs ? (
                        <div className="flex items-center justify-center py-6 gap-2 text-gray-400">
                          <Loader2 size={14} className="animate-spin" /><span className="text-xs">Chargement...</span>
                        </div>
                      ) : clubs.length === 0 ? (
                        <div className="py-6 text-center text-xs text-gray-400">Aucun club trouvé</div>
                      ) : (
                        clubs.map(club => (
                          <button key={club.id} type="button" onClick={() => { set('club_id', club.id); set('club_name_manual', ''); }}
                            className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors min-h-[44px] ${
                              form.club_id === club.id ? 'bg-red-50 border-l-2 border-red-500' : 'hover:bg-gray-50'
                            }`}>
                            <Building2 size={13} className={form.club_id === club.id ? 'text-red-600' : 'text-gray-400'} />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-gray-800 truncate">{club.name}</div>
                              <div className="text-xs text-gray-400">{[club.city, club.ligue_name].filter(Boolean).join(' · ')}</div>
                            </div>
                            {form.club_id === club.id && <CheckCircle2 size={14} className="text-red-600 ml-auto shrink-0" />}
                          </button>
                        ))
                      )}
                    </div>
                    <input value={form.club_name_manual}
                      onChange={e => { set('club_name_manual', e.target.value); if (e.target.value) set('club_id', ''); }}
                      className={`${inp('club_name_manual')} mt-2`} placeholder="Ou saisir le nom du club manuellement" />
                  </div>
                </div>
              )}

              {/* ── Step 3: Category ─────────────────────────────────────── */}
              {step === 'category' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 mb-1">Discipline &amp; Catégorie</h2>
                  <p className="text-sm text-gray-500 mb-4">
                    {form.gender ? `Catégories disponibles pour ${form.gender === 'H' ? 'Homme' : 'Femme'}` : 'Sélectionnez votre discipline et catégorie'}
                  </p>

                  {/* Discipline */}
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-2">Discipline <span className="text-red-500">*</span></label>
                    <div className="grid grid-cols-3 gap-3">
                      {DISCIPLINES.map(d => {
                        const DIcon = d.icon;
                        const isActive = form.discipline === d.id;
                        return (
                          <button key={d.id} type="button"
                            onClick={() => { set('discipline', d.id); set('category', ''); set('age_weight_template_id', ''); set('weight_class', ''); }}
                            className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all text-center ${isActive ? d.activeClass : d.baseClass}`}>
                            <DIcon size={22} className={isActive ? 'text-white' : d.iconColor} />
                            <div>
                              <div className={`text-sm font-bold ${isActive ? 'text-white' : 'text-gray-800'}`}>{d.label}</div>
                              <div className={`text-xs mt-0.5 ${isActive ? 'text-white/80' : 'text-gray-500'}`}>{d.desc}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <FieldError msg={errors.discipline} />
                  </div>

                  {/* Dynamic categories */}
                  {form.discipline && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-2">
                        Catégorie d&apos;âge / poids <span className="text-red-500">*</span>
                        {!form.gender && <span className="text-amber-500 ml-1">(retournez à l&apos;étape précédente pour sélectionner le genre)</span>}
                      </label>
                      {selectedRuleSnapshot && (
                        <p className="mb-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900" data-testid="notice-wt-event-year-age">
                          Profil WT {selectedRuleSnapshot.discipline} · l’âge est calculé selon l’année de la compétition ({selectedComp?.date_start?.slice(0, 4) || 'date à confirmer'}).
                        </p>
                      )}

                      {loadingCategories ? (
                        <div className="flex items-center gap-2 py-4 text-gray-400">
                          <Loader2 size={14} className="animate-spin" /><span className="text-sm">Chargement des catégories...</span>
                        </div>
                      ) : form.discipline === 'kyorugi' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                          {eligibleKyorugiTemplates.length === 0 ? (
                            <p className="text-sm text-gray-400 col-span-2">Aucune catégorie compatible avec l’âge WT de cette compétition.</p>
                          ) : eligibleKyorugiTemplates.map(tpl => {
                            const isSelected = form.age_weight_template_id === tpl.id;
                            return (
                              <button key={tpl.id} type="button"
                                onClick={() => {
                                  set('age_weight_template_id', tpl.id);
                                  set('category', tpl.name);
                                  set('weight_class', `${tpl.weight_min}-${tpl.weight_max}kg`);
                                }}
                                className={`text-left p-3 rounded-xl border-2 transition-all ${
                                  isSelected ? 'border-red-500 bg-red-50' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                                }`}>
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <div className="text-sm font-semibold text-gray-900">{tpl.name}</div>
                                    <div className="text-xs text-gray-500 mt-0.5">
                                      {tpl.age_group} · {tpl.weight_min}–{tpl.weight_max} kg
                                      {tpl.age_min && tpl.age_max ? ` · ${tpl.age_min}–${tpl.age_max} ans` : ''}
                                    </div>
                                  </div>
                                  {tpl.color_code && (
                                    <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: tpl.color_code }} />
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ) : form.discipline === 'poomsae' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                          {eligiblePoomsaeCategories.length === 0 ? (
                            <p className="text-sm text-gray-400 col-span-2">Aucune catégorie disponible.</p>
                          ) : eligiblePoomsaeCategories.map(cat => {
                            const isSelected = form.category === cat.name;
                            return (
                              <button key={cat.id} type="button"
                                onClick={() => set('category', cat.name)}
                                className={`text-left p-3 rounded-xl border-2 transition-all ${
                                  isSelected ? 'border-purple-500 bg-purple-50' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                                }`}>
                                <div className="text-sm font-semibold text-gray-900">{cat.name}</div>
                                <div className="text-xs text-gray-500 mt-0.5">{cat.age_group} · {cat.gender}</div>
                              </button>
                            );
                          })}
                        </div>
                      ) : form.discipline === 'casse' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                          {casseCategories.length === 0 ? (
                            <p className="text-sm text-gray-400 col-span-2">Aucune catégorie disponible.</p>
                          ) : casseCategories.map(cat => {
                            const isSelected = form.category === cat.name;
                            return (
                              <button key={cat.id} type="button"
                                onClick={() => set('category', cat.name)}
                                className={`text-left p-3 rounded-xl border-2 transition-all ${
                                  isSelected ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                                }`}>
                                <div className="text-sm font-semibold text-gray-900">{cat.name}</div>
                                <div className="text-xs text-gray-500 mt-0.5">{cat.age_group} · {cat.gender}</div>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                      <FieldError msg={errors.category} />
                    </div>
                  )}

                  {/* Competition level */}
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-2">Niveau de compétition</label>
                    <div className="grid grid-cols-2 gap-2">
                      {COMPETITION_LEVELS.map(lvl => (
                        <button key={lvl} type="button" onClick={() => set('competition_level', lvl)}
                          className={`py-2.5 px-3 rounded-xl border text-sm font-medium transition-all ${
                            form.competition_level === lvl
                              ? 'bg-red-600 border-red-600 text-white' :'border-gray-200 text-gray-600 hover:border-red-300 hover:bg-red-50'
                          }`}>
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Notes complémentaires</label>
                    <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400 bg-white resize-none"
                      placeholder="Informations supplémentaires pour l'administration..." />
                  </div>
                </div>
              )}

              {/* ── Step 4: Payment ──────────────────────────────────────── */}
              {step === 'payment' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 mb-1">Mode de paiement</h2>

                  {selectedComp?.entry_fee != null && selectedComp.entry_fee > 0 && (
                    <div className="flex items-center gap-3 p-4 bg-green-50 border border-green-200 rounded-xl">
                      <Tag size={18} className="text-green-600 flex-shrink-0" />
                      <div>
                        <div className="text-sm font-bold text-green-800">Frais d&apos;inscription</div>
                        <div className="text-xl font-bold text-green-700">{formatCurrencyXOF(selectedComp.entry_fee)}</div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-2">Choisir le mode de paiement <span className="text-red-500">*</span></label>
                    <div className="grid grid-cols-1 gap-2">
                      {PAYMENT_MODES.map(pm => {
                        const PMIcon = pm.icon;
                        const isSelected = form.payment_mode === pm.id;
                        return (
                          <button key={pm.id} type="button"
                            onClick={() => set('payment_mode', pm.id)}
                            className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all text-left ${
                              isSelected
                                ? `${pm.activeBorder} ${pm.activeBg} border-2`
                                : `border-gray-200 hover:border-gray-300 hover:bg-gray-50`
                            }`}>
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${pm.bg}`}>
                              <PMIcon size={18} className={pm.color} />
                            </div>
                            <div className="flex-1">
                              <div className="text-sm font-semibold text-gray-900">{pm.label}</div>
                              {pm.id === 'Espèces' && (
                                <div className="text-xs text-gray-500 mt-0.5">Paiement à effectuer sur place le jour de la compétition</div>
                              )}
                              {pm.id === 'Virement bancaire' && (
                                <div className="text-xs text-gray-500 mt-0.5">Coordonnées bancaires communiquées après validation</div>
                              )}
                            </div>
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                              isSelected ? `${pm.activeBorder} bg-current` : 'border-gray-300'
                            }`}>
                              {isSelected && <CheckCircle2 size={12} className={pm.color} />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <FieldError msg={errors.payment_mode} />
                  </div>

                  {/* Payment reference (for non-cash) */}
                  {form.payment_mode && form.payment_mode !== 'Espèces' && (
                    <div className="space-y-3 p-4 bg-gray-50 rounded-xl border border-gray-200">
                      <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Détails du paiement</div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1.5">Référence / Numéro de transaction</label>
                        <input value={form.payment_ref} onChange={e => set('payment_ref', e.target.value)}
                          className={inp('payment_ref')} placeholder="Ex: TXN-123456789" />
                        <p className="text-xs text-gray-400 mt-1">Saisissez la référence de votre paiement pour faciliter la vérification.</p>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1.5">Notes sur le paiement</label>
                        <textarea value={form.payment_notes} onChange={e => set('payment_notes', e.target.value)} rows={2}
                          className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-red-400 bg-white resize-none"
                          placeholder="Informations complémentaires sur le paiement..." />
                      </div>
                    </div>
                  )}

                  {form.payment_mode === 'Espèces' && (
                    <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                      <AlertCircle size={16} className="text-amber-600 flex-shrink-0 mt-0.5" />
                      <div className="text-sm text-amber-700">
                        <strong>Paiement en espèces :</strong> Votre inscription sera enregistrée avec le statut <em>Non payé</em>. Le paiement devra être effectué sur place avant le début de la compétition.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Step 5: Review ───────────────────────────────────────── */}
              {step === 'review' && (
                <div className="space-y-4">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">Vérification de votre dossier</h2>

                  {submitError && (
                    <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      {submitError}
                    </div>
                  )}

                  {/* Competition */}
                  {selectedComp && (
                    <div className="bg-red-50 rounded-xl p-4 border border-red-100">
                      <div className="flex items-center gap-2 mb-2">
                        <Trophy size={14} className="text-red-600" />
                        <span className="text-xs font-bold text-red-700 uppercase tracking-wide">Compétition</span>
                      </div>
                      <div className="text-sm font-bold text-gray-900">{selectedComp.name}</div>
                      <div className="text-xs text-gray-500 mt-1">{selectedComp.date_start} · {selectedComp.venue}, {selectedComp.city}</div>
                    </div>
                  )}

                  <div className="bg-gray-50 rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Identité</div>
                    <ReviewRow label="Nom complet" value={form.full_name} />
                    <ReviewRow label="Email" value={form.email} />
                    {form.phone && <ReviewRow label="Téléphone" value={form.phone} />}
                    <ReviewRow label="Date de naissance" value={form.date_of_birth ? formatDateCI(form.date_of_birth) : '—'} />
                    <ReviewRow label="Genre" value={form.gender === 'H' ? 'Homme' : form.gender === 'F' ? 'Femme' : '—'} />
                    <ReviewRow label="Grade" value={form.belt_grade || '—'} />
                    <ReviewRow label="Club" value={selectedClubObj?.name || form.club_name_manual || 'Non spécifié'} />
                    {form.license_no && <ReviewRow label="Licence" value={form.license_no} />}
                  </div>

                  <div className="bg-gray-50 rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Discipline &amp; Catégorie</div>
                    <ReviewRow label="Discipline" value={disciplineObj?.label || form.discipline || '—'} />
                    <ReviewRow label="Catégorie" value={form.category || '—'} />
                    {form.weight_class && <ReviewRow label="Classe de poids" value={form.weight_class} />}
                    {form.competition_level && <ReviewRow label="Niveau" value={form.competition_level} />}
                  </div>

                  <div className="bg-gray-50 rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Paiement</div>
                    <ReviewRow label="Mode" value={selectedPaymentMode?.label || form.payment_mode || '—'} />
                    {form.payment_ref && <ReviewRow label="Référence" value={form.payment_ref} />}
                    {selectedComp?.entry_fee != null && selectedComp.entry_fee > 0 && (
                      <ReviewRow label="Montant" value={formatCurrencyXOF(selectedComp.entry_fee)} />
                    )}
                  </div>

                  <div className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                    <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-700 leading-relaxed">
                      Votre dossier sera soumis avec le statut <strong>En attente de validation</strong>. Le staff de la fédération examinera votre paiement et votre dossier avant de finaliser votre inscription.
                    </p>
                  </div>
                </div>
              )}

              {/* ── Success ──────────────────────────────────────────────── */}
              {step === 'success' && (
                <div className="py-8 text-center space-y-5">
                  <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                    <CheckCircle2 size={32} className="text-green-600" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-gray-900 mb-2">Dossier soumis avec succès !</h2>
                    <p className="text-sm text-gray-500 leading-relaxed max-w-sm mx-auto">
                      Votre inscription a été enregistrée. Le staff de la fédération examinera votre dossier et vous contactera à <strong className="text-gray-700">{form.email}</strong>.
                    </p>
                  </div>

                  {/* Workflow steps */}
                  <div className="bg-gray-50 rounded-xl p-4 text-left space-y-3 max-w-sm mx-auto">
                    <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">Prochaines étapes</div>
                    {[
                      { icon: CheckCircle2, color: 'text-green-600 bg-green-100', label: 'Dossier soumis', done: true },
                      { icon: CreditCard, color: 'text-amber-600 bg-amber-100', label: 'Vérification du paiement par le staff', done: false },
                      { icon: Shield, color: 'text-blue-600 bg-blue-100', label: 'Validation fédérale du dossier', done: false },
                      { icon: Award, color: 'text-purple-600 bg-purple-100', label: 'Génération de la licence TKD', done: false },
                    ].map((item, i) => {
                      const ItemIcon = item.icon;
                      return (
                        <div key={i} className="flex items-center gap-3">
                          <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${item.color}`}>
                            <ItemIcon size={13} />
                          </div>
                          <span className={`text-xs ${item.done ? 'font-semibold text-gray-800' : 'text-gray-500'}`}>{item.label}</span>
                          {item.done && <CheckCircle2 size={12} className="text-green-500 ml-auto" />}
                          {!item.done && <ChevronRight size={12} className="text-gray-300 ml-auto" />}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                    <Link href="/sign-up-login-screen"
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors">
                      Se connecter <ArrowRight size={14} />
                    </Link>
                    <button onClick={() => { setForm(EMPTY_FORM); setStep('competition'); }}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold hover:bg-gray-50 transition-colors">
                      Nouvelle inscription
                    </button>
                  </div>
                </div>
              )}

              {/* ── Navigation ───────────────────────────────────────────── */}
              {step !== 'success' && (
                <div className={`flex gap-3 mt-6 ${step === 'competition' ? 'justify-end' : 'justify-between'}`}>
                  {step !== 'competition' && (
                    <button onClick={back}
                      className="px-5 py-3 rounded-xl border border-gray-200 text-gray-600 text-sm font-semibold hover:bg-gray-50 transition-colors min-h-[48px]">
                      Retour
                    </button>
                  )}
                  {step !== 'review' ? (
                    <button onClick={next}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors min-h-[48px]">
                      Continuer <ArrowRight size={14} />
                    </button>
                  ) : (
                    <button onClick={handleSubmit} disabled={submitting}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors min-h-[48px] disabled:opacity-60 disabled:cursor-not-allowed">
                      {submitting
                        ? <><Loader2 size={14} className="animate-spin" /> Envoi en cours...</>
                        : <><CheckCircle2 size={14} /> Soumettre mon dossier</>}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {step !== 'success' && (
            <p className="text-center text-xs text-gray-500 mt-5">
              Déjà inscrit ?{' '}
              <Link href="/sign-up-login-screen" className="text-red-400 hover:text-red-300 font-semibold">
                Connectez-vous ici
              </Link>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
