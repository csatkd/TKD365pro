'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Clock, ChevronRight, ChevronLeft, CheckCircle2, Search, Scale, Loader2, Swords, Star, Layers, Check, AlertTriangle, User, Hash, Medal, LayoutGrid, X, Info, RefreshCw, Zap, Target, XCircle, Hourglass, Trash2, ListChecks } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  staging_status: string;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  venue: string;
  city: string;
  level: string;
  require_medical_cert: boolean;
  require_licence: boolean;
  organizer: string;
  description: string;
  is_public: boolean;
  tatami_count: number;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_min: number | null;
  weight_max: number | null;
  weight_label: string;
  max_participants: number;
  bracket_type: string;
  is_active: boolean;
}

interface AthleteProfile {
  id: string;
  full_name: string;
  license_no: string;
  belt: string;
  gender: string;
  age: number | null;
  weight: string;
}

interface BracketSlot {
  round: number;
  match_number: number;
  athlete_red: string;
  athlete_blue: string;
  tatami: number;
  scheduled_time: string;
}

type Step = 'search' | 'category' | 'confirm' | 'done';

type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';

interface MyRegistration {
  id: string;
  competition_id: string;
  category_id: string | null;
  category_name: string | null;
  age_category: string;
  weight_category: string;
  discipline: string;
  registration_status: RegistrationStatus;
  status_reason: string | null;
  created_at: string;
  competitions: { name: string; date_start: string; city: string } | null;
}

const STATUS_CONFIG: Record<RegistrationStatus, { label: string; badge: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', badge: 'text-amber-700 bg-amber-50 border-amber-200', icon: <Hourglass className="w-3 h-3" /> },
  approved: { label: 'Approuvée', badge: 'text-green-700 bg-green-50 border-green-200', icon: <CheckCircle2 className="w-3 h-3" /> },
  rejected: { label: 'Refusée', badge: 'text-red-700 bg-red-50 border-red-200', icon: <XCircle className="w-3 h-3" /> },
  waitlisted: { label: 'Liste d\'attente', badge: 'text-blue-700 bg-blue-50 border-blue-200', icon: <Clock className="w-3 h-3" /> },
};

const AGE_RANGES: Record<string, [number, number]> = {
  poussin: [6, 7],
  benjamin: [8, 9],
  minime: [10, 11],
  cadet: [12, 14],
  junior: [15, 17],
  senior: [18, 200],
  master: [30, 200],
};

function normalizeGender(g: string | null | undefined): 'H' | 'F' {
  const v = (g || 'H').trim().toUpperCase();
  return v === 'F' || v === 'FEMME' || v === 'FEMALE' ? 'F' : 'H';
}

/** Returns the reasons why the athlete profile does not match the category (empty = match). */
function getProfileMismatches(profile: AthleteProfile | null, cat: CompetitionCategory): string[] {
  if (!profile) return ['Profil athlète introuvable'];
  const reasons: string[] = [];

  if (cat.gender && cat.gender !== 'Mixte' && cat.gender !== normalizeGender(profile.gender)) {
    reasons.push('Genre différent de la catégorie');
  }

  const key = (cat.age_group || '').trim().toLowerCase();
  if (key && !['open', 'tous', 'all'].includes(key)) {
    const range = AGE_RANGES[key];
    if (!profile.age || profile.age <= 0) reasons.push('Âge du profil non renseigné');
    else if (range && (profile.age < range[0] || profile.age > range[1])) reasons.push(`Âge hors du groupe ${cat.age_group}`);
  }

  const isWeighted = (cat.weight_min ?? 0) > 0 || (cat.weight_max ?? 999) < 999;
  if (cat.comp_type?.toLowerCase() === 'kyorugi' && isWeighted) {
    const w = parseFloat((profile.weight || '').replace(',', '.').replace(/[^0-9.]/g, ''));
    if (!w || w <= 0) reasons.push('Poids du profil non renseigné');
    else if (w < (cat.weight_min ?? 0) || w > (cat.weight_max ?? 999)) reasons.push(`Poids hors de la catégorie ${cat.weight_label || ''}`.trim());
  }

  return reasons;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES = [
  {
    key: 'all',
    label: 'Toutes',
    icon: <LayoutGrid className="w-4 h-4" />,
    color: 'text-slate-600',
    bg: 'bg-slate-50',
    border: 'border-slate-200',
    activeBg: 'bg-slate-700',
    activeText: 'text-white',
  },
  {
    key: 'Kyorugi',
    label: 'Kyorugi',
    icon: <Swords className="w-4 h-4" />,
    color: 'text-orange-600',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    activeBg: 'bg-orange-600',
    activeText: 'text-white',
  },
  {
    key: 'Poomsae',
    label: 'Poomsae',
    icon: <Star className="w-4 h-4" />,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    activeBg: 'bg-blue-600',
    activeText: 'text-white',
  },
  {
    key: 'Casse',
    label: 'Casse',
    icon: <Layers className="w-4 h-4" />,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    activeBg: 'bg-purple-600',
    activeText: 'text-white',
  },
];

const DISCIPLINE_COLORS: Record<string, { badge: string; dot: string; ring: string }> = {
  Kyorugi: { badge: 'bg-orange-100 text-orange-700 border-orange-200', dot: 'bg-orange-500', ring: 'ring-orange-200' },
  Poomsae: { badge: 'bg-blue-100 text-blue-700 border-blue-200', dot: 'bg-blue-500', ring: 'ring-blue-200' },
  Casse: { badge: 'bg-purple-100 text-purple-700 border-purple-200', dot: 'bg-purple-500', ring: 'ring-purple-200' },
};

const WIZARD_STEPS: { key: Step; label: string; icon: React.ReactNode }[] = [
  { key: 'search', label: 'Recherche', icon: <Search className="w-4 h-4" /> },
  { key: 'category', label: 'Catégorie', icon: <Scale className="w-4 h-4" /> },
  { key: 'confirm', label: 'Confirmation', icon: <Check className="w-4 h-4" /> },
];

function formatDate(d: string) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function daysUntil(d: string): number {
  const diff = new Date(d).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function generateBracketPreview(athleteName: string, categoryName: string, tatamiCount: number): BracketSlot[] {
  const tatamis = Math.max(1, tatamiCount || 2);
  return [
    { round: 1, match_number: 1, athlete_red: athleteName, athlete_blue: 'Adversaire TBD', tatami: 1, scheduled_time: '09:00' },
    { round: 2, match_number: 5, athlete_red: athleteName, athlete_blue: 'Vainqueur R1', tatami: Math.min(2, tatamis), scheduled_time: '11:00' },
    { round: 3, match_number: 9, athlete_red: athleteName, athlete_blue: 'Vainqueur R2', tatami: 1, scheduled_time: '14:30' },
  ];
}

// ─── Step Indicator ───────────────────────────────────────────────────────────

function StepIndicator({ currentStep }: { currentStep: Step }) {
  const stepOrder: Step[] = ['search', 'category', 'confirm', 'done'];
  const currentIdx = stepOrder.indexOf(currentStep);

  return (
    <div className="flex items-center gap-0">
      {WIZARD_STEPS.map((s, i) => {
        const idx = stepOrder.indexOf(s.key);
        const isActive = s.key === currentStep;
        const isDone = idx < currentIdx;
        return (
          <React.Fragment key={s.key}>
            <div className="flex flex-col items-center gap-1">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all font-semibold text-sm
                ${isDone ? 'bg-green-500 border-green-500 text-white' : isActive ? 'bg-primary border-primary text-white shadow-md shadow-orange-200' : 'bg-white border-slate-200 text-slate-400'}`}>
                {isDone ? <Check className="w-4 h-4" /> : s.icon}
              </div>
              <span className={`text-xs font-medium ${isActive ? 'text-primary' : isDone ? 'text-green-600' : 'text-slate-400'}`}>{s.label}</span>
            </div>
            {i < WIZARD_STEPS.length - 1 && (
              <div className={`h-0.5 w-12 mb-4 mx-1 transition-all ${idx < currentIdx ? 'bg-green-400' : 'bg-slate-200'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Competition Card ─────────────────────────────────────────────────────────

interface CompetitionCardProps {
  comp: Competition;
  onSelect: (c: Competition) => void;
}

function CompetitionCard({ comp, onSelect }: CompetitionCardProps) {
  const dc = DISCIPLINE_COLORS[comp.comp_type] || DISCIPLINE_COLORS['Kyorugi'];
  const disc = DISCIPLINES.find(d => d.key === comp.comp_type);
  const days = daysUntil(comp.registration_deadline);
  const isUrgent = days >= 0 && days <= 5;

  return (
    <button
      onClick={() => onSelect(comp)}
      className="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-primary/40 hover:shadow-lg hover:shadow-orange-50 transition-all duration-200 p-5 group"
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${dc.badge}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${dc.dot}`} />
              {comp.comp_type}
            </span>
            <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full font-medium">{comp.level}</span>
            {isUrgent && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full animate-pulse">
                <Zap className="w-3 h-3" /> Clôture dans {days}j
              </span>
            )}
          </div>
          <h3 className="font-bold text-slate-800 text-base leading-tight group-hover:text-primary transition-colors">{comp.name}</h3>
        </div>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${disc?.bg || 'bg-slate-50'} ${disc?.color || 'text-slate-500'} group-hover:scale-110 transition-transform`}>
          {disc?.icon}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span>{formatDate(comp.date_start)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span className="truncate">{comp.city || comp.venue}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span>Clôture : {formatDate(comp.registration_deadline)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <User className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span className="truncate">{comp.organizer}</span>
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
        <div className="flex gap-2">
          {comp.require_medical_cert && (
            <span className="text-xs text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">Cert. médical requis</span>
          )}
          {comp.require_licence && (
            <span className="text-xs text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">Licence requise</span>
          )}
        </div>
        <span className="text-xs font-semibold text-primary flex items-center gap-1 group-hover:gap-2 transition-all">
          S'inscrire <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </button>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteCompetitionSearchRegister() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [step, setStep] = useState<Step>('search');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [athleteProfile, setAthleteProfile] = useState<AthleteProfile | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState<string>('all');

  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CompetitionCategory | null>(null);
  const [bracketPreview, setBracketPreview] = useState<BracketSlot[]>([]);
  const [confirmedEntryId, setConfirmedEntryId] = useState<string | null>(null);
  const [resultStatus, setResultStatus] = useState<RegistrationStatus>('pending');
  const [resultReason, setResultReason] = useState<string>('');
  const [myRegistrations, setMyRegistrations] = useState<MyRegistration[]>([]);
  const [loadingRegistrations, setLoadingRegistrations] = useState(false);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

  // ─── Load data ──────────────────────────────────────────────────────────────

  const loadAthleteProfile = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('athletes')
      .select('id, name, license_no, belt, gender, age, weight')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) {
      showToast(error.message || 'Erreur lors du chargement du profil athlète', 'error');
      return;
    }
    if (data) {
      setAthleteProfile({
        id: data.id,
        full_name: data.name,
        license_no: data.license_no,
        belt: data.belt ?? '',
        gender: data.gender ?? 'H',
        age: data.age ?? null,
        weight: data.weight ?? '',
      });
    }
  }, [user, supabase, showToast]);

  const loadMyRegistrations = useCallback(async () => {
    if (!user) return;
    setLoadingRegistrations(true);
    const { data, error } = await supabase
      .from('competition_athlete_registrations')
      .select('id, competition_id, category_id, category_name, age_category, weight_category, discipline, registration_status, status_reason, created_at, competitions(name, date_start, city)')
      .eq('registered_by', user.id)
      .order('created_at', { ascending: false });
    if (error) {
      showToast(error.message || 'Erreur lors du chargement de vos inscriptions', 'error');
    } else {
      setMyRegistrations((data as unknown as MyRegistration[]) || []);
    }
    setLoadingRegistrations(false);
  }, [user, supabase, showToast]);

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, staging_status, date_start, date_end, registration_deadline, venue, city, level, require_medical_cert, require_licence, organizer, description:instance_notes, is_public, tatami_count')
      .in('staging_status', ['open', 'staged'])
      .eq('is_public', true)
      .order('date_start', { ascending: true });
    if (error) showToast('Erreur lors du chargement des compétitions', 'error');
    else setCompetitions(data || []);
    setLoading(false);
  }, [supabase, showToast]);

  const loadCategories = useCallback(async (compId: string) => {
    setLoadingCategories(true);
    const { data, error } = await supabase
      .from('competition_categories')
      .select('id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, bracket_type, is_active')
      .eq('competition_id', compId)
      .eq('is_active', true)
      .order('weight_min', { ascending: true });
    if (!error && data) setCategories(data);
    setLoadingCategories(false);
  }, [supabase]);

  useEffect(() => {
    loadAthleteProfile();
    loadCompetitions();
    loadMyRegistrations();
  }, [loadAthleteProfile, loadCompetitions, loadMyRegistrations]);

  // Live status updates (approve / reject / waitlist) for the athlete's own rows
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`my_registrations_${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'competition_athlete_registrations', filter: `registered_by=eq.${user.id}` },
        () => {
          loadMyRegistrations();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, supabase, loadMyRegistrations]);

  // ─── Filtered competitions ──────────────────────────────────────────────────

  const filteredCompetitions = competitions.filter(c => {
    const matchesDiscipline = filterDiscipline === 'all' || c.comp_type === filterDiscipline;
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q || c.name.toLowerCase().includes(q) || c.city?.toLowerCase().includes(q) || c.organizer?.toLowerCase().includes(q);
    return matchesDiscipline && matchesSearch;
  });

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const handleSelectCompetition = async (comp: Competition) => {
    setSelectedComp(comp);
    setSelectedCategory(null);
    await loadCategories(comp.id);
    setStep('category');
  };

  const handleSelectCategory = (cat: CompetitionCategory) => {
    setSelectedCategory(cat);
    const preview = generateBracketPreview(
      athleteProfile?.full_name || 'Vous',
      cat.name,
      selectedComp?.tatami_count || 2
    );
    setBracketPreview(preview);
    setStep('confirm');
  };

  const handleSubmitRegistration = async () => {
    if (!selectedComp || !selectedCategory || !athleteProfile) {
      showToast('Profil athlète introuvable : complétez votre profil avant de vous inscrire', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) throw new Error('Veuillez vous connecter pour vous inscrire');

      const { data, error } = await supabase
        .from('competition_athlete_registrations')
        .insert({
          competition_id: selectedComp.id,
          athlete_id: athleteProfile.id,
          athlete_name: athleteProfile.full_name,
          category_id: selectedCategory.id,
          category_name: selectedCategory.name,
          age_category: selectedCategory.age_group,
          weight_category: selectedCategory.weight_label,
          discipline: (selectedCategory.comp_type || selectedComp.comp_type || 'kyorugi').toLowerCase(),
        })
        .select('id, registration_status, status_reason')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Vous êtes déjà inscrit à cette catégorie');
        }
        throw error;
      }
      setConfirmedEntryId(data?.id || null);
      setResultStatus((data?.registration_status as RegistrationStatus) || 'pending');
      setResultReason(data?.status_reason || '');
      showToast(
        data?.registration_status === 'approved' ?'Inscription approuvée automatiquement !' :'Inscription enregistrée',
        'success'
      );
      setStep('done');
      loadMyRegistrations();
    } catch (err: any) {
      showToast(err?.message || 'Erreur lors de l\'inscription', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (id: string) => {
    setWithdrawingId(id);
    const { error } = await supabase
      .from('competition_athlete_registrations')
      .delete()
      .eq('id', id);
    if (error) showToast(error.message || 'Impossible de retirer l\'inscription', 'error');
    else {
      showToast('Inscription retirée', 'success');
      setMyRegistrations(prev => prev.filter(r => r.id !== id));
    }
    setWithdrawingId(null);
  };

  const handleReset = () => {
    setStep('search');
    setSelectedComp(null);
    setSelectedCategory(null);
    setBracketPreview([]);
    setConfirmedEntryId(null);
    setResultStatus('pending');
    setResultReason('');
    setSearchQuery('');
    setFilterDiscipline('all');
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Inscription aux Compétitions</h1>
              <p className="text-sm text-slate-500">Recherchez, choisissez votre catégorie et confirmez votre inscription</p>
            </div>
          </div>
        </div>

        {/* Step Indicator */}
        {step !== 'done' && (
          <div className="flex justify-center mb-8">
            <StepIndicator currentStep={step} />
          </div>
        )}

        {/* ── STEP: SEARCH ─────────────────────────────────────────────────── */}
        {step === 'search' && (
          <div className="space-y-5">
            {/* Athlete info banner */}
            {athleteProfile && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <User className="w-5 h-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 text-sm">{athleteProfile.full_name}</p>
                  <p className="text-xs text-slate-500">Licence : {athleteProfile.license_no} · Ceinture : {athleteProfile.belt}</p>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-green-600 bg-green-50 border border-green-200 px-2.5 py-1 rounded-full font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Profil vérifié
                </div>
              </div>
            )}

            {/* Search & Filters */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, ville, organisateur…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-slate-50"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2">
                    <X className="w-4 h-4 text-slate-400 hover:text-slate-600" />
                  </button>
                )}
              </div>

              {/* Discipline filter pills */}
              <div className="flex gap-2 flex-wrap">
                {DISCIPLINES.map(d => (
                  <button
                    key={d.key}
                    onClick={() => setFilterDiscipline(d.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all
                      ${filterDiscipline === d.key
                        ? `${d.activeBg} ${d.activeText} border-transparent shadow-sm`
                        : `${d.bg} ${d.color} ${d.border} hover:opacity-80`
                      }`}
                  >
                    {d.icon} {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Results count */}
            <div className="flex items-center justify-between px-1">
              <p className="text-sm text-slate-500">
                <span className="font-semibold text-slate-700">{filteredCompetitions.length}</span> compétition{filteredCompetitions.length !== 1 ? 's' : ''} disponible{filteredCompetitions.length !== 1 ? 's' : ''}
              </p>
              <button onClick={loadCompetitions} className="text-xs text-primary hover:text-primary/80 flex items-center gap-1 font-medium">
                <RefreshCw className="w-3.5 h-3.5" /> Actualiser
              </button>
            </div>

            {/* My registrations (own rows only) */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-primary" />
                  Mes inscriptions
                </h3>
                <span className="text-xs text-slate-400">{myRegistrations.length}</span>
              </div>
              {loadingRegistrations ? (
                <div className="flex items-center justify-center py-6 gap-2">
                  <Loader2 className="w-4 h-4 text-primary animate-spin" />
                  <span className="text-xs text-slate-500">Chargement…</span>
                </div>
              ) : myRegistrations.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">Aucune inscription pour le moment.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {myRegistrations.map(r => {
                    const sc = STATUS_CONFIG[r.registration_status] || STATUS_CONFIG.pending;
                    return (
                      <li key={r.id} className="px-5 py-3 flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-slate-800 truncate">{r.competitions?.name || 'Compétition'}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {r.category_name || '—'}{r.weight_category ? ` · ${r.weight_category}` : ''}{r.age_category ? ` · ${r.age_category}` : ''}
                          </p>
                          {r.status_reason && (
                            <p className="text-xs text-slate-400 mt-0.5 truncate">{r.status_reason}</p>
                          )}
                        </div>
                        <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${sc.badge}`}>
                          {sc.icon} {sc.label}
                        </span>
                        {r.registration_status !== 'rejected' && (
                          <button
                            onClick={() => handleWithdraw(r.id)}
                            disabled={withdrawingId === r.id}
                            title="Retirer l'inscription"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                          >
                            {withdrawingId === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Competition list */}
            {loading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <p className="text-sm text-slate-500">Chargement des compétitions…</p>
              </div>
            ) : filteredCompetitions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 bg-white rounded-2xl border border-slate-200">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center">
                  <Trophy className="w-7 h-7 text-slate-400" />
                </div>
                <p className="font-semibold text-slate-700">Aucune compétition trouvée</p>
                <p className="text-sm text-slate-400 text-center max-w-xs">Modifiez vos filtres ou revenez plus tard pour voir les nouvelles compétitions disponibles.</p>
                <button onClick={() => { setSearchQuery(''); setFilterDiscipline('all'); }} className="text-sm text-primary font-medium hover:underline">
                  Réinitialiser les filtres
                </button>
              </div>
            ) : (
              <div className="grid gap-3">
                {filteredCompetitions.map(comp => (
                  <CompetitionCard key={comp.id} comp={comp} onSelect={handleSelectCompetition} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── STEP: CATEGORY ───────────────────────────────────────────────── */}
        {step === 'category' && selectedComp && (
          <div className="space-y-5">
            {/* Back button */}
            <button onClick={() => setStep('search')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 font-medium transition-colors">
              <ChevronLeft className="w-4 h-4" /> Retour aux compétitions
            </button>

            {/* Competition summary */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${DISCIPLINES.find(d => d.key === selectedComp.comp_type)?.bg || 'bg-slate-50'}`}>
                  {DISCIPLINES.find(d => d.key === selectedComp.comp_type)?.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${DISCIPLINE_COLORS[selectedComp.comp_type]?.badge || ''}`}>
                      {selectedComp.comp_type}
                    </span>
                    <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{selectedComp.level}</span>
                  </div>
                  <h2 className="font-bold text-slate-800 text-lg leading-tight">{selectedComp.name}</h2>
                  <div className="flex items-center gap-4 mt-2 text-xs text-slate-500 flex-wrap">
                    <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{formatDate(selectedComp.date_start)}</span>
                    <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{selectedComp.city}</span>
                    <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />Clôture : {formatDate(selectedComp.registration_deadline)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Category selection */}
            <div>
              <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
                <Scale className="w-4 h-4 text-primary" />
                Choisissez votre catégorie de poids / ceinture
              </h3>

              {loadingCategories ? (
                <div className="flex items-center justify-center py-12 gap-3">
                  <Loader2 className="w-6 h-6 text-primary animate-spin" />
                  <span className="text-sm text-slate-500">Chargement des catégories…</span>
                </div>
              ) : categories.length === 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center">
                  <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                  <p className="font-semibold text-amber-800">Aucune catégorie disponible</p>
                  <p className="text-sm text-amber-600 mt-1">Les catégories n'ont pas encore été configurées pour cette compétition.</p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {categories.map(cat => {
                    const mismatches = getProfileMismatches(athleteProfile, cat);
                    const isGenderMatch = !athleteProfile?.gender || !cat.gender || cat.gender === 'Mixte' || cat.gender === normalizeGender(athleteProfile.gender);
                    const isMatch = mismatches.length === 0;
                    return (
                      <button
                        key={cat.id}
                        onClick={() => handleSelectCategory(cat)}
                        disabled={!isGenderMatch}
                        className={`w-full text-left rounded-2xl border-2 p-4 transition-all group
                          ${isGenderMatch
                            ? 'bg-white border-slate-200 hover:border-primary/50 hover:shadow-md hover:shadow-orange-50 cursor-pointer'
                            : 'bg-slate-50 border-slate-100 opacity-50 cursor-not-allowed'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="font-bold text-slate-800 text-sm">{cat.name}</span>
                              {cat.gender && (
                                <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full capitalize">{cat.gender}</span>
                              )}
                              {cat.age_group && (
                                <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{cat.age_group}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-4 text-xs text-slate-500 flex-wrap">
                              {cat.weight_label && (
                                <span className="flex items-center gap-1">
                                  <Scale className="w-3.5 h-3.5 text-slate-400" />
                                  {cat.weight_label}
                                </span>
                              )}
                              {cat.weight_min != null && cat.weight_max != null && (
                                <span className="text-slate-400">{cat.weight_min}–{cat.weight_max} kg</span>
                              )}
                              {cat.max_participants > 0 && (
                                <span className="flex items-center gap-1">
                                  <Hash className="w-3.5 h-3.5 text-slate-400" />
                                  Max {cat.max_participants} athlètes
                                </span>
                              )}
                              {cat.bracket_type && (
                                <span className="flex items-center gap-1">
                                  <Target className="w-3.5 h-3.5 text-slate-400" />
                                  {cat.bracket_type}
                                </span>
                              )}
                            </div>
                          </div>
                          {isGenderMatch && (
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span
                                title={isMatch ? 'Votre profil correspond : approbation automatique' : mismatches.join(' ; ')}
                                className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${isMatch ? 'text-green-700 bg-green-50 border-green-200' : 'text-amber-700 bg-amber-50 border-amber-200'}`}
                              >
                                {isMatch ? 'Approbation auto' : 'Validation requise'}
                              </span>
                              <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center group-hover:bg-primary group-hover:text-white transition-all">
                                <ChevronRight className="w-4 h-4 text-primary group-hover:text-white" />
                              </div>
                            </div>
                          )}
                          {!isGenderMatch && (
                            <span className="text-xs text-slate-400 flex-shrink-0">Non compatible</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── STEP: CONFIRM ────────────────────────────────────────────────── */}
        {step === 'confirm' && selectedComp && selectedCategory && (
          <div className="space-y-5">
            <button onClick={() => setStep('category')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 font-medium transition-colors">
              <ChevronLeft className="w-4 h-4" /> Retour aux catégories
            </button>

            {/* Summary card */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="bg-gradient-to-r from-primary/10 to-orange-50 px-5 py-4 border-b border-slate-100">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-primary" />
                  Récapitulatif de l'inscription
                </h3>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-1">Compétition</p>
                    <p className="font-semibold text-slate-800 text-sm">{selectedComp.name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-1">Discipline</p>
                    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${DISCIPLINE_COLORS[selectedComp.comp_type]?.badge || ''}`}>
                      {DISCIPLINES.find(d => d.key === selectedComp.comp_type)?.icon}
                      {selectedComp.comp_type}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-1">Date</p>
                    <p className="font-semibold text-slate-800 text-sm">{formatDate(selectedComp.date_start)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-1">Lieu</p>
                    <p className="font-semibold text-slate-800 text-sm">{selectedComp.city || selectedComp.venue}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-1">Catégorie</p>
                    <p className="font-semibold text-slate-800 text-sm">{selectedCategory.name}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-1">Poids / Ceinture</p>
                    <p className="font-semibold text-slate-800 text-sm">{selectedCategory.weight_label || '—'}</p>
                  </div>
                </div>

                {athleteProfile && (
                  <div className="bg-slate-50 rounded-xl p-3 flex items-center gap-3 border border-slate-100">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <User className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Athlète inscrit</p>
                      <p className="font-semibold text-slate-800 text-sm">{athleteProfile.full_name}</p>
                    </div>
                    <div className="ml-auto text-right">
                      <p className="text-xs text-slate-500">Licence</p>
                      <p className="font-mono text-xs font-semibold text-slate-700">{athleteProfile.license_no}</p>
                    </div>
                  </div>
                )}

                {(selectedComp.require_medical_cert || selectedComp.require_licence) && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
                    <Info className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-700">
                      <p className="font-semibold mb-0.5">Documents requis</p>
                      <ul className="space-y-0.5">
                        {selectedComp.require_medical_cert && <li>• Certificat médical de non contre-indication</li>}
                        {selectedComp.require_licence && <li>• Licence fédérale en cours de validité</li>}
                      </ul>
                      <p className="mt-1 text-amber-600">Ces documents devront être fournis avant validation de votre dossier.</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bracket preview */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-primary" />
                  Aperçu du Bracket — Parcours préliminaire
                </h3>
                <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">Prévisionnel</span>
              </div>
              <div className="p-5">
                <p className="text-xs text-slate-500 mb-4 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  Le bracket définitif sera généré après la clôture des inscriptions et le tirage au sort.
                </p>
                <div className="space-y-3">
                  {bracketPreview.map((slot, i) => (
                    <div key={i} className="flex items-center gap-3">
                      {/* Round badge */}
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold
                        ${i === 0 ? 'bg-orange-100 text-orange-700' : i === 1 ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                        R{slot.round}
                      </div>
                      {/* Match */}
                      <div className="flex-1 bg-slate-50 rounded-xl border border-slate-100 px-3 py-2 flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700 flex-1 truncate">{slot.athlete_red}</span>
                        <span className="text-xs font-bold text-slate-400 px-1">VS</span>
                        <span className="text-xs text-slate-500 flex-1 truncate text-right">{slot.athlete_blue}</span>
                      </div>
                      {/* Meta */}
                      <div className="text-right flex-shrink-0">
                        <p className="text-xs font-semibold text-slate-600">{slot.scheduled_time}</p>
                        <p className="text-xs text-slate-400">Tatami {slot.tatami}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-400">
                  <Medal className="w-3.5 h-3.5" />
                  <span>Parcours jusqu'en finale si victoires consécutives</span>
                </div>
              </div>
            </div>

            {/* Submit button */}
            <div className="flex gap-3">
              <button
                onClick={() => setStep('category')}
                className="flex-1 py-3 rounded-xl border-2 border-slate-200 text-slate-600 font-semibold text-sm hover:bg-slate-50 transition-colors"
              >
                Modifier
              </button>
              <button
                onClick={handleSubmitRegistration}
                disabled={submitting}
                className="flex-1 py-3 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2 shadow-md shadow-orange-200"
              >
                {submitting ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Inscription en cours…</>
                ) : (
                  <><CheckCircle2 className="w-4 h-4" /> Confirmer l'inscription</>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ── STEP: DONE ───────────────────────────────────────────────────── */}
        {step === 'done' && selectedComp && selectedCategory && (
          <div className="space-y-5">
            {/* Success banner */}
            <div className={`border rounded-2xl p-8 text-center ${resultStatus === 'approved' ? 'bg-gradient-to-br from-green-50 to-emerald-50 border-green-200' : resultStatus === 'waitlisted' ? 'bg-gradient-to-br from-blue-50 to-sky-50 border-blue-200' : 'bg-gradient-to-br from-amber-50 to-orange-50 border-amber-200'}`}>
              <div className="w-16 h-16 rounded-2xl bg-white/70 flex items-center justify-center mx-auto mb-4">
                {resultStatus === 'approved' ? <CheckCircle2 className="w-8 h-8 text-green-600" /> : resultStatus === 'waitlisted' ? <Clock className="w-8 h-8 text-blue-600" /> : <Hourglass className="w-8 h-8 text-amber-600" />}
              </div>
              <h2 className="text-xl font-bold text-slate-800 mb-2">
                {resultStatus === 'approved' ? 'Inscription approuvée !' : resultStatus === 'waitlisted' ? 'Inscription en liste d\'attente' : 'Inscription soumise !'}
              </h2>
              <p className="text-sm text-slate-600 max-w-sm mx-auto">
                Votre inscription à <strong>{selectedComp.name}</strong> a été enregistrée.
                {resultReason ? ` ${resultReason}.` : ''}
              </p>
              {confirmedEntryId && (
                <p className="mt-3 text-xs text-slate-500 font-mono">Référence : {confirmedEntryId.slice(0, 8).toUpperCase()}</p>
              )}
            </div>

            {/* Confirmation details */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="font-bold text-slate-800 text-sm">Détails de l'inscription</h3>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-400 mb-0.5">Compétition</p>
                  <p className="font-semibold text-slate-700 text-xs">{selectedComp.name}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-400 mb-0.5">Discipline</p>
                  <p className="font-semibold text-slate-700 text-xs">{selectedComp.comp_type}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-400 mb-0.5">Catégorie</p>
                  <p className="font-semibold text-slate-700 text-xs">{selectedCategory.name}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-xs text-slate-400 mb-0.5">Statut</p>
                  <span className={`inline-flex items-center gap-1 text-xs font-semibold border px-2 py-0.5 rounded-full ${STATUS_CONFIG[resultStatus].badge}`}>
                    {STATUS_CONFIG[resultStatus].icon} {STATUS_CONFIG[resultStatus].label}
                  </span>
                </div>
              </div>
            </div>

            {/* Bracket preview in done state */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100">
                <h3 className="font-bold text-slate-800 flex items-center gap-2 text-sm">
                  <LayoutGrid className="w-4 h-4 text-primary" />
                  Aperçu du Bracket — Parcours préliminaire
                </h3>
              </div>
              <div className="p-5 space-y-3">
                {bracketPreview.map((slot, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold
                      ${i === 0 ? 'bg-orange-100 text-orange-700' : i === 1 ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                      R{slot.round}
                    </div>
                    <div className="flex-1 bg-slate-50 rounded-xl border border-slate-100 px-3 py-2 flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700 flex-1 truncate">{slot.athlete_red}</span>
                      <span className="text-xs font-bold text-slate-400 px-1">VS</span>
                      <span className="text-xs text-slate-500 flex-1 truncate text-right">{slot.athlete_blue}</span>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs font-semibold text-slate-600">{slot.scheduled_time}</p>
                      <p className="text-xs text-slate-400">Tatami {slot.tatami}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleReset}
                className="flex-1 py-3 rounded-xl border-2 border-slate-200 text-slate-600 font-semibold text-sm hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-4 h-4" /> Nouvelle inscription
              </button>
              <a
                href="/athlete-application-status"
                className="flex-1 py-3 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 shadow-md shadow-orange-200"
              >
                <Trophy className="w-4 h-4" /> Mes candidatures
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
