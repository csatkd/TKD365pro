'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Swords, Star, Layers, Trophy, Calendar, MapPin, Users, Clock, ChevronRight, CheckCircle2, AlertCircle, AlertTriangle, ArrowLeft, Search, Shield, Tag, Info, Loader2, CheckCheck, User, Building2, Hash, Scale, Award, RefreshCw, ChevronDown, ChevronUp, Lock, FileText,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'open' | 'closed' | 'live' | 'completed' | 'draft';
type PortalStep = 'discipline' | 'competitions' | 'category' | 'review' | 'success';

interface Competition {
  id: string;
  name: string;
  discipline: Discipline;
  level: string;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  venue: string;
  city: string;
  status: CompStatus;
  global_capacity: number;
  enrolled_count: number;
  organizer: string;
  description: string | null;
  require_medical_cert: boolean;
  require_licence: boolean;
  contact_email: string | null;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  gender: 'M' | 'F' | 'Mixte';
  age_group: string;
  bracket_format: string;
  max_participants: number;
  entry_fee: number;
  registration_deadline: string | null;
  enrolled_count: number;
  weight_class?: string;
  form_name?: string;
}

interface AthleteProfile {
  id: string;
  full_name: string;
  tkd_code: string | null;
  club_name: string | null;
  belt: string | null;
  gender: string | null;
  date_of_birth: string | null;
  licence_valid: boolean;
  medical_cert_valid: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { id: Discipline; label: string; desc: string; icon: React.ReactNode; color: string; bg: string; border: string; activeBg: string; activeBorder: string }[] = [
  {
    id: 'Kyorugi',
    label: 'Kyorugi',
    desc: 'Combat sportif — catégories de poids',
    icon: <Swords className="w-6 h-6" />,
    color: 'text-red-600',
    bg: 'bg-red-50',
    border: 'border-red-200',
    activeBg: 'bg-red-600',
    activeBorder: 'border-red-600',
  },
  {
    id: 'Poomsae',
    label: 'Poomsae',
    desc: 'Formes techniques — catégories d\'âge',
    icon: <Star className="w-6 h-6" />,
    color: 'text-violet-600',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    activeBg: 'bg-violet-600',
    activeBorder: 'border-violet-600',
  },
  {
    id: 'Casse',
    label: 'Casse',
    desc: 'Techniques de bris — niveaux de ceinture',
    icon: <Layers className="w-6 h-6" />,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    activeBg: 'bg-amber-600',
    activeBorder: 'border-amber-600',
  },
];

const WEIGHT_CLASSES: Record<string, string[]> = {
  Kyorugi: ['-30 kg', '-33 kg', '-37 kg', '-41 kg', '-45 kg', '-49 kg', '-53 kg', '-57 kg', '-63 kg', '-68 kg', '-73 kg', '-80 kg', '+80 kg'],
};

const POOMSAE_FORMS: string[] = [
  'Taegeuk 1 Jang', 'Taegeuk 2 Jang', 'Taegeuk 3 Jang', 'Taegeuk 4 Jang',
  'Taegeuk 5 Jang', 'Taegeuk 6 Jang', 'Taegeuk 7 Jang', 'Taegeuk 8 Jang',
  'Koryo', 'Keumgang', 'Taebaek', 'Pyongwon', 'Sipjin', 'Jitae', 'Cheonkwon', 'Hansu', 'Ilyeo',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatFCFA(amount: number): string {
  return new Intl.NumberFormat('fr-FR').format(amount) + ' FCFA';
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function capacityPct(enrolled: number, max: number): number {
  if (!max) return 0;
  return Math.min(100, Math.round((enrolled / max) * 100));
}

function capBarColor(pct: number): string {
  if (pct >= 90) return 'bg-red-500';
  if (pct >= 70) return 'bg-amber-500';
  return 'bg-green-500';
}

function capTextColor(pct: number): string {
  if (pct >= 90) return 'text-red-700';
  if (pct >= 70) return 'text-amber-700';
  return 'text-green-700';
}

function isDeadlinePassed(deadline: string): boolean {
  return new Date(deadline) < new Date();
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StepBar({ step }: { step: PortalStep }) {
  const steps: { key: PortalStep; label: string }[] = [
    { key: 'discipline', label: 'Discipline' },
    { key: 'competitions', label: 'Compétition' },
    { key: 'category', label: 'Catégorie' },
    { key: 'review', label: 'Récapitulatif' },
  ];
  const activeIdx = steps.findIndex((s) => s.key === step);
  return (
    <div className="flex items-center gap-0 mb-8">
      {steps.map((s, i) => {
        const done = i < activeIdx;
        const active = i === activeIdx;
        return (
          <React.Fragment key={s.key}>
            <div className="flex flex-col items-center gap-1 min-w-0">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                done ? 'bg-green-500 text-white' : active ? 'bg-primary-600 text-white shadow-md shadow-primary-200' : 'bg-navy-100 text-navy-400'
              }`}>
                {done ? <CheckCheck size={14} /> : i + 1}
              </div>
              <span className={`text-[10px] font-semibold whitespace-nowrap ${active ? 'text-primary-700' : done ? 'text-green-600' : 'text-navy-400'}`}>
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div className={`flex-1 h-0.5 mx-1 mb-4 transition-all ${done ? 'bg-green-400' : 'bg-navy-100'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function CapBar({ enrolled, max }: { enrolled: number; max: number }) {
  const pct = capacityPct(enrolled, max);
  const remaining = max - enrolled;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-navy-500 font-medium">{enrolled}/{max} inscrits</span>
        <span className={`font-bold ${capTextColor(pct)}`}>
          {remaining > 0 ? `${remaining} place${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''}` : 'Complet'}
        </span>
      </div>
      <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${capBarColor(pct)}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function DisciplineBadge({ discipline }: { discipline: Discipline }) {
  const d = DISCIPLINES.find((x) => x.id === discipline);
  if (!d) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${d.bg} ${d.color} border ${d.border}`}>
      {d.icon && React.cloneElement(d.icon as React.ReactElement<{ className?: string }>, { className: 'w-3 h-3' })}
      {d.label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteCompetitionPortalPage() {
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'club', 'federation', 'ligue']);
  const { user, profile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();

  const [step, setStep] = useState<PortalStep>('discipline');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [athleteProfile, setAthleteProfile] = useState<AthleteProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Selections
  const [selectedDiscipline, setSelectedDiscipline] = useState<Discipline | null>(null);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CompetitionCategory | null>(null);
  const [selectedWeight, setSelectedWeight] = useState<string>('');
  const [selectedForm, setSelectedForm] = useState<string>('');
  const [expandedComp, setExpandedComp] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLevel, setFilterLevel] = useState<string>('Tous');

  // Result
  const [enrollmentRef, setEnrollmentRef] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // ── Load data ─────────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();

      const { data: compsData, error: compsError } = await supabase
        .from('competitions')
        .select('id, name, discipline:comp_type, level, date_start, date_end, registration_deadline, venue, city, status, global_capacity:capacity, organizer, description:instance_notes, require_medical_cert, require_licence, contact_email, is_public')
        .eq('status', 'à venir')
        .eq('is_public', true)
        .order('date_start', { ascending: true });
      if (compsError) throw compsError;

      if (compsData && compsData.length > 0) {
        const compIds = compsData.map((c: any) => c.id);
        const { data: regCounts, error: regCountsError } = await supabase
          .from('athlete_competition_entries')
          .select('competition_id')
          .in('competition_id', compIds)
          .neq('entry_status', 'cancelled');
        if (regCountsError) throw regCountsError;

        const countMap: Record<string, number> = {};
        (regCounts || []).forEach((r: any) => {
          if (r.competition_id) countMap[r.competition_id] = (countMap[r.competition_id] || 0) + 1;
        });
        setCompetitions(compsData.map((c: any) => ({ ...c, enrolled_count: countMap[c.id] || 0 })));
      } else {
        setCompetitions([]);
      }

      const { data: catsData, error: catsError } = await supabase
        .from('competition_categories')
        .select('id, competition_id, name, gender, age_group, bracket_format:bracket_type, max_participants')
        .order('name', { ascending: true });
      if (catsError) throw catsError;

      if (catsData && catsData.length > 0) {
        const catIds = catsData.map((c: any) => c.id);
        const { data: catCounts, error: catCountsError } = await supabase
          .from('athlete_competition_entries')
          .select('category_id')
          .in('category_id', catIds)
          .neq('entry_status', 'cancelled');
        if (catCountsError) throw catCountsError;
        const catMap: Record<string, number> = {};
        (catCounts || []).forEach((r: any) => {
          if (r.category_id) catMap[r.category_id] = (catMap[r.category_id] || 0) + 1;
        });
        setCategories(catsData.map((c: any) => ({
          ...c,
          entry_fee: 0,
          enrolled_count: catMap[c.id] || 0,
        })));
      } else {
        setCategories([]);
      }

      if (user) {
        const { data: ath, error: athleteError } = await supabase
          .from('athletes')
          .select('id, full_name:name, tkd_code:license_no, club_name:clubs(name), belt, gender, date_of_birth')
          .eq('user_id', user.id)
          .maybeSingle();
        if (athleteError) throw athleteError;

        if (ath) {
          setAthleteProfile({
            id: ath.id,
            full_name: ath.full_name,
            tkd_code: ath.tkd_code,
            club_name: (ath.club_name as any)?.name ?? null,
            belt: ath.belt,
            gender: ath.gender,
            date_of_birth: ath.date_of_birth,
            licence_valid: true,
            medical_cert_valid: true,
          });
        } else {
          setAthleteProfile(null);
        }
      } else {
        setAthleteProfile(null);
      }
    } catch {
      setCompetitions([]);
      setCategories([]);
      showToast('Impossible de charger les données des compétitions. Veuillez réessayer.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, profile]);

  useEffect(() => {
    if (!guardLoading && isAuthorized) loadData();
  }, [guardLoading, isAuthorized, loadData]);

  // ── Derived ───────────────────────────────────────────────────────────────

  const disciplineComps = competitions.filter((c) => {
    if (!selectedDiscipline) return false;
    const matchDisc = c.discipline === selectedDiscipline;
    const matchSearch = !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.city.toLowerCase().includes(searchQuery.toLowerCase());
    const matchLevel = filterLevel === 'Tous' || c.level === filterLevel;
    return matchDisc && matchSearch && matchLevel;
  });

  const compLevels = ['Tous', ...Array.from(new Set(competitions.filter(c => c.discipline === selectedDiscipline).map(c => c.level)))];

  const compCategories = selectedComp
    ? categories.filter((cat) => cat.competition_id === selectedComp.id)
    : [];

  // ── Fee calculation ───────────────────────────────────────────────────────

  function calcFees(cat: CompetitionCategory) {
    const parsedBase = Number(cat.entry_fee);
    const base = Number.isFinite(parsedBase) ? parsedBase : 0;
    const levy = Math.round(base * 0.1);
    return { base, levy, total: base + levy };
  }

  // ── Submit ────────────────────────────────────────────────────────────────

  async function handleSubmit() {
    if (!athleteProfile) {
      showToast("Aucun profil athlète n'est associé à votre compte. Créez votre profil athlète avant de vous inscrire.", 'error');
      return;
    }
    if (!selectedComp || !selectedCategory) return;
    setSubmitting(true);
    try {
      const supabase = createClient();
      const fees = calcFees(selectedCategory);
      const totalFee = Number.isFinite(fees.total) ? fees.total : 0;
      const weightCategory =
        selectedComp.discipline === 'Kyorugi' && selectedWeight
          ? selectedWeight
          : selectedCategory.weight_class || selectedCategory.name;
      const notesParts = [
        totalFee > 0 ? `Frais: ${totalFee} FCFA` : null,
        selectedComp.discipline === 'Poomsae' && selectedForm ? `Forme: ${selectedForm}` : null,
      ].filter(Boolean);

      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .insert({
          athlete_id: athleteProfile.id,
          competition_id: selectedComp.id,
          competition_name: selectedComp.name,
          competition_type: selectedComp.discipline,
          discipline: selectedComp.discipline,
          competition_date: selectedComp.date_start,
          location: [selectedComp.city, selectedComp.venue].filter(Boolean).join(' — '),
          category_id: selectedCategory.id,
          category: selectedCategory.name,
          category_name: selectedCategory.name,
          weight_category: weightCategory,
          entry_status: 'pending',
          admin_approval_status: 'pending',
          payment_status: 'unpaid',
          entry_fee: totalFee,
          fee_amount: totalFee,
          licence_valid: athleteProfile.licence_valid,
          medical_cert_valid: athleteProfile.medical_cert_valid,
          submitted_by_role: profile?.role || 'athlete',
          submitted_by_user_id: user?.id ?? null,
          submitted_at: new Date().toISOString(),
          notes: notesParts.length > 0 ? notesParts.join(' · ') : null,
        })
        .select('id')
        .single();

      if (error) throw error;
      if (!data?.id) {
        throw new Error("L'inscription n'a pas pu être enregistrée. Veuillez réessayer.");
      }
      setEnrollmentRef(data.id);
      setStep('success');
      showToast('Inscription soumise avec succès !', 'success');
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string' && (err as { message: string }).message.trim()
          ? (err as { message: string }).message
          : "Erreur lors de l'inscription. Veuillez réessayer.";
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Reset ─────────────────────────────────────────────────────────────────

  function resetPortal() {
    setStep('discipline');
    setSelectedDiscipline(null);
    setSelectedComp(null);
    setSelectedCategory(null);
    setSelectedWeight('');
    setSelectedForm('');
    setSearchQuery('');
    setFilterLevel('Tous');
    setAgreedToTerms(false);
    setEnrollmentRef(null);
  }

  // ── Guards ────────────────────────────────────────────────────────────────

  if (guardLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 text-primary-500 animate-spin" />
            <p className="text-navy-500 text-sm font-medium">Chargement du portail…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-4xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-6">
          <Link
            href="/athlete-competition-dashboard"
            className="inline-flex items-center gap-1.5 text-sm text-navy-500 hover:text-primary-600 font-medium mb-4 transition-colors"
          >
            <ArrowLeft size={14} />
            Retour au tableau de bord
          </Link>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-navy-900 mb-1">Portail d'Inscription aux Compétitions</h1>
              <p className="text-navy-500 text-sm">Inscrivez-vous aux compétitions ouvertes par discipline, catégorie et poids/forme</p>
            </div>
            {athleteProfile && (
              <div className="hidden sm:flex items-center gap-2 bg-white border border-navy-200 rounded-xl px-3 py-2 shadow-sm flex-shrink-0">
                <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center">
                  <User size={14} className="text-primary-600" />
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold text-navy-800 leading-tight">{athleteProfile.full_name}</p>
                  {athleteProfile.tkd_code && <p className="text-[10px] text-navy-400">{athleteProfile.tkd_code}</p>}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Missing athlete profile banner */}
        {!athleteProfile && step !== 'success' && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-amber-900">Profil athlète requis pour s'inscrire</p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Aucun profil athlète n'est associé à votre compte. Vous pouvez consulter les compétitions ouvertes, mais vous devez créer votre profil athlète avant de soumettre une inscription.
                </p>
              </div>
            </div>
            <Link
              href="/athlete-registration-profile"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-amber-600 text-white rounded-xl text-xs font-semibold hover:bg-amber-700 transition-colors flex-shrink-0"
            >
              Créer mon profil athlète
              <ChevronRight size={14} />
            </Link>
          </div>
        )}

        {/* Step bar */}
        {step !== 'success' && <StepBar step={step} />}

        {/* ── STEP 1: Discipline ─────────────────────────────────────────── */}
        {step === 'discipline' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-6">
              <h2 className="text-lg font-bold text-navy-900 mb-1">Choisissez votre discipline</h2>
              <p className="text-sm text-navy-500 mb-6">Sélectionnez la discipline dans laquelle vous souhaitez vous inscrire</p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {DISCIPLINES.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => setSelectedDiscipline(d.id)}
                    className={`relative flex flex-col items-center gap-3 p-6 rounded-2xl border-2 transition-all text-center group ${
                      selectedDiscipline === d.id
                        ? `${d.activeBg} ${d.activeBorder} text-white shadow-lg scale-[1.02]`
                        : `${d.bg} ${d.border} hover:border-opacity-60 hover:shadow-md`
                    }`}
                  >
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all ${
                      selectedDiscipline === d.id ? 'bg-white/20' : `${d.bg}`
                    }`}>
                      <span className={selectedDiscipline === d.id ? 'text-white' : d.color}>
                        {React.cloneElement(d.icon as React.ReactElement<{ className?: string }>, { className: 'w-7 h-7' })}
                      </span>
                    </div>
                    <div>
                      <p className={`font-bold text-base ${selectedDiscipline === d.id ? 'text-white' : 'text-navy-900'}`}>{d.label}</p>
                      <p className={`text-xs mt-0.5 ${selectedDiscipline === d.id ? 'text-white/80' : 'text-navy-500'}`}>{d.desc}</p>
                    </div>
                    {selectedDiscipline === d.id && (
                      <div className="absolute top-3 right-3">
                        <CheckCircle2 size={18} className="text-white" />
                      </div>
                    )}
                  </button>
                ))}
              </div>

              {/* Discipline info */}
              {selectedDiscipline && (
                <div className="mt-5 p-4 rounded-xl bg-navy-50 border border-navy-200">
                  <div className="flex items-start gap-2">
                    <Info size={14} className="text-navy-400 mt-0.5 flex-shrink-0" />
                    <div className="text-xs text-navy-600">
                      {selectedDiscipline === 'Kyorugi' && (
                        <span>Le Kyorugi est le combat sportif. Vous serez classé par <strong>catégorie de poids</strong>. Assurez-vous de connaître votre poids de compétition.</span>
                      )}
                      {selectedDiscipline === 'Poomsae' && (
                        <span>Le Poomsae est la discipline des formes techniques. Vous serez classé par <strong>âge et niveau de ceinture</strong>. La forme imposée dépend de votre catégorie.</span>
                      )}
                      {selectedDiscipline === 'Casse' && (
                        <span>La Casse est la discipline des techniques de bris. Vous serez classé par <strong>niveau de ceinture noire</strong>. Choisissez votre catégorie selon votre Dan.</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                disabled={!selectedDiscipline}
                onClick={() => setStep('competitions')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 text-white rounded-xl font-semibold text-sm hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-md shadow-primary-200"
              >
                Voir les compétitions
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 2: Competitions ───────────────────────────────────────── */}
        {step === 'competitions' && selectedDiscipline && (
          <div className="space-y-5">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une compétition…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 bg-navy-50"
                  />
                </div>
                <select
                  value={filterLevel}
                  onChange={(e) => setFilterLevel(e.target.value)}
                  className="px-3 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-200 bg-navy-50 text-navy-700"
                >
                  {compLevels.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>
            </div>

            {/* Competition list */}
            <div className="space-y-3">
              {disciplineComps.length === 0 ? (
                <div className="bg-white rounded-2xl border border-navy-200 p-10 text-center">
                  <Trophy size={32} className="text-navy-300 mx-auto mb-3" />
                  <p className="text-navy-600 font-semibold text-sm">Aucune compétition {selectedDiscipline} ouverte</p>
                  <p className="text-navy-400 text-xs mt-1">Les inscriptions ouvriront prochainement</p>
                </div>
              ) : (
                disciplineComps.map((comp) => {
                  const pct = capacityPct(comp.enrolled_count, comp.global_capacity);
                  const isFull = comp.enrolled_count >= comp.global_capacity;
                  const deadlinePassed = isDeadlinePassed(comp.registration_deadline);
                  const isExpanded = expandedComp === comp.id;
                  const isSelected = selectedComp?.id === comp.id;

                  return (
                    <div
                      key={comp.id}
                      className={`bg-white rounded-2xl border-2 shadow-sm transition-all ${
                        isSelected ? 'border-primary-500 shadow-primary-100' : 'border-navy-200 hover:border-navy-300'
                      }`}
                    >
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <DisciplineBadge discipline={comp.discipline} />
                              <span className="text-xs font-medium text-navy-500 bg-navy-100 px-2 py-0.5 rounded-full">{comp.level}</span>
                              {isFull && <span className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">Complet</span>}
                              {deadlinePassed && !isFull && <span className="text-xs font-bold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full flex items-center gap-1"><Lock size={10} />Délai dépassé</span>}
                            </div>
                            <h3 className="font-bold text-navy-900 text-base leading-tight">{comp.name}</h3>
                          </div>
                          <button
                            onClick={() => setExpandedComp(isExpanded ? null : comp.id)}
                            className="text-navy-400 hover:text-navy-600 transition-colors flex-shrink-0 mt-1"
                          >
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                          <div className="flex items-center gap-1.5 text-xs text-navy-600">
                            <Calendar size={12} className="text-navy-400 flex-shrink-0" />
                            <span>{formatDate(comp.date_start)}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-navy-600">
                            <MapPin size={12} className="text-navy-400 flex-shrink-0" />
                            <span>{comp.city}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-navy-600">
                            <Clock size={12} className="text-navy-400 flex-shrink-0" />
                            <span>Délai : {formatDate(comp.registration_deadline)}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-navy-600">
                            <Building2 size={12} className="text-navy-400 flex-shrink-0" />
                            <span className="truncate">{comp.organizer}</span>
                          </div>
                        </div>

                        <CapBar enrolled={comp.enrolled_count} max={comp.global_capacity} />

                        {isExpanded && (
                          <div className="mt-4 pt-4 border-t border-navy-100 space-y-3">
                            {comp.description && (
                              <p className="text-xs text-navy-600">{comp.description}</p>
                            )}
                            <div className="flex flex-wrap gap-3">
                              {comp.require_licence && (
                                <div className="flex items-center gap-1.5 text-xs text-navy-600 bg-navy-50 px-2.5 py-1.5 rounded-lg">
                                  <Shield size={11} className="text-primary-500" />
                                  Licence fédérale requise
                                </div>
                              )}
                              {comp.require_medical_cert && (
                                <div className="flex items-center gap-1.5 text-xs text-navy-600 bg-navy-50 px-2.5 py-1.5 rounded-lg">
                                  <FileText size={11} className="text-green-500" />
                                  Certificat médical requis
                                </div>
                              )}
                              {comp.contact_email && (
                                <div className="flex items-center gap-1.5 text-xs text-navy-600 bg-navy-50 px-2.5 py-1.5 rounded-lg">
                                  <Info size={11} className="text-navy-400" />
                                  {comp.contact_email}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="mt-4 flex justify-end">
                          <button
                            disabled={isFull || deadlinePassed}
                            onClick={() => {
                              setSelectedComp(comp);
                              setSelectedCategory(null);
                              setSelectedWeight('');
                              setSelectedForm('');
                              setStep('category');
                            }}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                              isFull || deadlinePassed
                                ? 'bg-navy-100 text-navy-400 cursor-not-allowed' :'bg-primary-600 text-white hover:bg-primary-700 shadow-sm shadow-primary-200'
                            }`}
                          >
                            {isFull ? 'Complet' : deadlinePassed ? 'Délai dépassé' : (
                              <>Choisir les catégories <ChevronRight size={14} /></>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-between">
              <button
                onClick={() => { setStep('discipline'); setSelectedComp(null); }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-navy-600 hover:text-navy-900 transition-colors"
              >
                <ArrowLeft size={14} />
                Changer de discipline
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 3: Category + Weight/Form ────────────────────────────── */}
        {step === 'category' && selectedComp && (
          <div className="space-y-5">
            {/* Competition recap */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center flex-shrink-0">
                  <Trophy size={18} className="text-primary-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-navy-900 text-sm truncate">{selectedComp.name}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <DisciplineBadge discipline={selectedComp.discipline} />
                    <span className="text-xs text-navy-500">{selectedComp.city} · {formatDate(selectedComp.date_start)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Category selection */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-6">
              <h2 className="text-base font-bold text-navy-900 mb-1">Sélectionnez votre catégorie</h2>
              <p className="text-xs text-navy-500 mb-5">
                {selectedComp.discipline === 'Kyorugi' && 'Choisissez votre catégorie de poids et de genre'}
                {selectedComp.discipline === 'Poomsae' && 'Choisissez votre catégorie d\'âge et de genre'}
                {selectedComp.discipline === 'Casse' && 'Choisissez votre catégorie selon votre niveau de ceinture'}
              </p>

              {compCategories.length === 0 ? (
                <div className="text-center py-8">
                  <AlertCircle size={28} className="text-navy-300 mx-auto mb-2" />
                  <p className="text-sm text-navy-500">Aucune catégorie disponible pour cette compétition</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {compCategories.map((cat) => {
                    const pct = capacityPct(cat.enrolled_count, cat.max_participants);
                    const isFull = cat.enrolled_count >= cat.max_participants;
                    const fees = calcFees(cat);
                    const isSelected = selectedCategory?.id === cat.id;

                    return (
                      <button
                        key={cat.id}
                        disabled={isFull}
                        onClick={() => {
                          setSelectedCategory(cat);
                          setSelectedWeight(cat.weight_class || '');
                          setSelectedForm(cat.form_name || '');
                        }}
                        className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                          isSelected
                            ? 'border-primary-500 bg-primary-50 shadow-sm'
                            : isFull
                            ? 'border-navy-100 bg-navy-50 opacity-60 cursor-not-allowed' :'border-navy-200 hover:border-primary-300 hover:bg-navy-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="font-semibold text-sm text-navy-900">{cat.name}</span>
                              {isFull && <span className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded-full">Complet</span>}
                            </div>
                            <div className="flex items-center gap-3 flex-wrap text-xs text-navy-500">
                              <span className="flex items-center gap-1">
                                <Users size={10} />
                                {cat.age_group}
                              </span>
                              <span className="flex items-center gap-1">
                                <Tag size={10} />
                                {cat.gender === 'M' ? 'Masculin' : cat.gender === 'F' ? 'Féminin' : 'Mixte'}
                              </span>
                              <span className="flex items-center gap-1">
                                <Award size={10} />
                                {cat.bracket_format}
                              </span>
                              {cat.weight_class && (
                                <span className="flex items-center gap-1 font-semibold text-primary-600">
                                  <Scale size={10} />
                                  {cat.weight_class}
                                </span>
                              )}
                              {cat.form_name && (
                                <span className="flex items-center gap-1 font-semibold text-violet-600">
                                  <Star size={10} />
                                  Forme : {cat.form_name}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="font-bold text-primary-700 text-sm">{formatFCFA(fees.total)}</p>
                            <p className="text-[10px] text-navy-400">dont 10% fédéral</p>
                          </div>
                        </div>
                        <div className="mt-3">
                          <CapBar enrolled={cat.enrolled_count} max={cat.max_participants} />
                        </div>
                        {isSelected && (
                          <div className="mt-2 flex items-center gap-1.5 text-xs text-primary-700 font-semibold">
                            <CheckCircle2 size={12} />
                            Catégorie sélectionnée
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Weight class override (Kyorugi) */}
            {selectedCategory && selectedComp.discipline === 'Kyorugi' && (
              <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-5">
                <h3 className="text-sm font-bold text-navy-900 mb-1 flex items-center gap-2">
                  <Scale size={14} className="text-primary-500" />
                  Catégorie de poids
                </h3>
                <p className="text-xs text-navy-500 mb-4">Confirmez ou ajustez votre catégorie de poids de compétition</p>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {WEIGHT_CLASSES['Kyorugi'].map((w) => (
                    <button
                      key={w}
                      onClick={() => setSelectedWeight(w)}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border-2 transition-all ${
                        selectedWeight === w
                          ? 'bg-primary-600 border-primary-600 text-white shadow-sm'
                          : 'bg-white border-navy-200 text-navy-700 hover:border-primary-300'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Form selection (Poomsae) */}
            {selectedCategory && selectedComp.discipline === 'Poomsae' && (
              <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-5">
                <h3 className="text-sm font-bold text-navy-900 mb-1 flex items-center gap-2">
                  <Star size={14} className="text-violet-500" />
                  Forme imposée / choisie
                </h3>
                <p className="text-xs text-navy-500 mb-4">Sélectionnez la forme que vous présenterez en compétition</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {POOMSAE_FORMS.map((f) => (
                    <button
                      key={f}
                      onClick={() => setSelectedForm(f)}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border-2 transition-all text-left ${
                        selectedForm === f
                          ? 'bg-violet-600 border-violet-600 text-white shadow-sm'
                          : 'bg-white border-navy-200 text-navy-700 hover:border-violet-300'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between">
              <button
                onClick={() => { setStep('competitions'); setSelectedCategory(null); }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-navy-600 hover:text-navy-900 transition-colors"
              >
                <ArrowLeft size={14} />
                Retour
              </button>
              <button
                disabled={!selectedCategory || (selectedComp.discipline === 'Kyorugi' && !selectedWeight) || (selectedComp.discipline === 'Poomsae' && !selectedForm)}
                onClick={() => setStep('review')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 text-white rounded-xl font-semibold text-sm hover:bg-primary-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-md shadow-primary-200"
              >
                Récapitulatif
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 4: Review ─────────────────────────────────────────────── */}
        {step === 'review' && selectedComp && selectedCategory && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-navy-100 bg-navy-50">
                <h2 className="font-bold text-navy-900 text-base">Récapitulatif de l'inscription</h2>
                <p className="text-xs text-navy-500 mt-0.5">Vérifiez les informations avant de confirmer</p>
              </div>

              <div className="divide-y divide-navy-100">
                {/* Athlete */}
                {athleteProfile && (
                  <div className="px-6 py-4">
                    <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">Athlète</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-xs text-navy-500">Nom complet</p>
                        <p className="text-sm font-semibold text-navy-900">{athleteProfile.full_name}</p>
                      </div>
                      {athleteProfile.tkd_code && (
                        <div>
                          <p className="text-xs text-navy-500">Code TKD</p>
                          <p className="text-sm font-semibold text-navy-900">{athleteProfile.tkd_code}</p>
                        </div>
                      )}
                      {athleteProfile.club_name && (
                        <div>
                          <p className="text-xs text-navy-500">Club</p>
                          <p className="text-sm font-semibold text-navy-900">{athleteProfile.club_name}</p>
                        </div>
                      )}
                      {athleteProfile.belt && (
                        <div>
                          <p className="text-xs text-navy-500">Ceinture</p>
                          <p className="text-sm font-semibold text-navy-900">{athleteProfile.belt}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Competition */}
                <div className="px-6 py-4">
                  <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">Compétition</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <p className="text-xs text-navy-500">Nom</p>
                      <p className="text-sm font-semibold text-navy-900">{selectedComp.name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-navy-500">Discipline</p>
                      <DisciplineBadge discipline={selectedComp.discipline} />
                    </div>
                    <div>
                      <p className="text-xs text-navy-500">Niveau</p>
                      <p className="text-sm font-semibold text-navy-900">{selectedComp.level}</p>
                    </div>
                    <div>
                      <p className="text-xs text-navy-500">Date</p>
                      <p className="text-sm font-semibold text-navy-900">{formatDate(selectedComp.date_start)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-navy-500">Lieu</p>
                      <p className="text-sm font-semibold text-navy-900">{selectedComp.venue}, {selectedComp.city}</p>
                    </div>
                  </div>
                </div>

                {/* Category */}
                <div className="px-6 py-4">
                  <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">Catégorie & Discipline</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <p className="text-xs text-navy-500">Catégorie</p>
                      <p className="text-sm font-semibold text-navy-900">{selectedCategory.name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-navy-500">Groupe d'âge</p>
                      <p className="text-sm font-semibold text-navy-900">{selectedCategory.age_group}</p>
                    </div>
                    <div>
                      <p className="text-xs text-navy-500">Format</p>
                      <p className="text-sm font-semibold text-navy-900">{selectedCategory.bracket_format}</p>
                    </div>
                    {selectedWeight && (
                      <div>
                        <p className="text-xs text-navy-500">Catégorie de poids</p>
                        <p className="text-sm font-bold text-primary-700 flex items-center gap-1">
                          <Scale size={12} />
                          {selectedWeight}
                        </p>
                      </div>
                    )}
                    {selectedForm && (
                      <div>
                        <p className="text-xs text-navy-500">Forme</p>
                        <p className="text-sm font-bold text-violet-700 flex items-center gap-1">
                          <Star size={12} />
                          {selectedForm}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Fees */}
                <div className="px-6 py-4">
                  <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">Frais d'inscription</p>
                  {(() => {
                    const fees = calcFees(selectedCategory);
                    return (
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-navy-600">Frais de base</span>
                          <span className="font-medium text-navy-900">{formatFCFA(fees.base)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-navy-600">Prélèvement fédéral (10%)</span>
                          <span className="font-medium text-navy-900">{formatFCFA(fees.levy)}</span>
                        </div>
                        <div className="flex justify-between text-sm font-bold border-t border-navy-100 pt-2 mt-2">
                          <span className="text-navy-900">Total</span>
                          <span className="text-primary-700 text-base">{formatFCFA(fees.total)}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Documents */}
                {(selectedComp.require_licence || selectedComp.require_medical_cert) && (
                  <div className="px-6 py-4">
                    <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">Documents requis</p>
                    <div className="space-y-2">
                      {selectedComp.require_licence && (
                        <div className="flex items-center gap-2 text-sm">
                          <Shield size={14} className="text-primary-500" />
                          <span className="text-navy-700">Licence fédérale en cours de validité</span>
                        </div>
                      )}
                      {selectedComp.require_medical_cert && (
                        <div className="flex items-center gap-2 text-sm">
                          <FileText size={14} className="text-green-500" />
                          <span className="text-navy-700">Certificat médical de non contre-indication</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Terms */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-5">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-500"
                />
                <span className="text-sm text-navy-700">
                  Je certifie que les informations fournies sont exactes, que je possède les documents requis, et j'accepte le règlement de la compétition et les conditions d'inscription de la Fédération TKD365.
                </span>
              </label>
            </div>

            {!athleteProfile && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={16} className="text-red-600 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-red-800 font-medium">
                    Inscription bloquée : aucun profil athlète n'est associé à votre compte. Créez votre profil athlète pour finaliser votre inscription.
                  </p>
                </div>
                <Link
                  href="/athlete-registration-profile"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-red-600 text-white rounded-xl text-xs font-semibold hover:bg-red-700 transition-colors flex-shrink-0"
                >
                  Créer mon profil athlète
                  <ChevronRight size={13} />
                </Link>
              </div>
            )}

            <div className="flex justify-between">
              <button
                onClick={() => setStep('category')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-navy-600 hover:text-navy-900 transition-colors"
              >
                <ArrowLeft size={14} />
                Modifier
              </button>
              <button
                disabled={!agreedToTerms || submitting || !athleteProfile}
                onClick={handleSubmit}
                className="inline-flex items-center gap-2 px-6 py-3 bg-green-600 text-white rounded-xl font-semibold text-sm hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-md shadow-green-200"
              >
                {submitting ? (
                  <><Loader2 size={15} className="animate-spin" />Envoi en cours…</>
                ) : (
                  <><CheckCircle2 size={15} />Confirmer l'inscription</>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ── SUCCESS ────────────────────────────────────────────────────── */}
        {step === 'success' && (
          <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-10 text-center">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-5">
              <CheckCircle2 size={32} className="text-green-600" />
            </div>
            <h2 className="text-xl font-bold text-navy-900 mb-2">Inscription soumise !</h2>
            <p className="text-navy-500 text-sm mb-2">Votre demande d'inscription a été enregistrée avec succès.</p>
            {enrollmentRef && (
              <div className="inline-flex items-center gap-2 bg-navy-50 border border-navy-200 rounded-xl px-4 py-2 mb-6">
                <Hash size={13} className="text-navy-400" />
                <span className="text-xs font-mono font-bold text-navy-700">{enrollmentRef}</span>
              </div>
            )}

            {selectedComp && selectedCategory && (
              <div className="bg-navy-50 rounded-xl p-4 mb-6 text-left space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-navy-500">Compétition</span>
                  <span className="font-semibold text-navy-900 text-right max-w-[60%]">{selectedComp.name}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-navy-500">Catégorie</span>
                  <span className="font-semibold text-navy-900">{selectedCategory.name}</span>
                </div>
                {selectedWeight && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-navy-500">Poids</span>
                    <span className="font-bold text-primary-700">{selectedWeight}</span>
                  </div>
                )}
                {selectedForm && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-navy-500">Forme</span>
                    <span className="font-bold text-violet-700">{selectedForm}</span>
                  </div>
                )}
              </div>
            )}

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-6 text-left">
              <div className="flex items-start gap-2">
                <AlertTriangle size={14} className="text-amber-600 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-amber-800">
                  Votre inscription est en attente de validation par l'administration. Vous serez notifié par email une fois votre dossier traité. Assurez-vous d'avoir vos documents prêts.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={resetPortal}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl font-semibold text-sm hover:bg-primary-700 transition-all"
              >
                <RefreshCw size={14} />
                Nouvelle inscription
              </button>
              <Link
                href="/athlete-competition-dashboard"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-white border border-navy-200 text-navy-700 rounded-xl font-semibold text-sm hover:bg-navy-50 transition-all"
              >
                Mon tableau de bord
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
