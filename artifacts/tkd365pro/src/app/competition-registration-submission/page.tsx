'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Clock, ChevronRight, ChevronLeft, CheckCircle2, FileText, Scale, User, Loader2, Search, Swords, Star, Layers, Shield, Check, AlertTriangle, RefreshCw, ClipboardList, Zap, Medal, Users, CreditCard, Info, BadgeCheck, XCircle,  } from 'lucide-react';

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
  is_public: boolean;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
  weight_label: string;
  max_participants: number;
  current_participants: number;
  bracket_type: string;
  is_active: boolean;
}

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string;
  belt: string;
  license_status: string;
  license_expiry_date: string | null;
  club: string;
  gender: string;
  age: number;
  weight: string;
}

interface FeeSchedule {
  id: string;
  competition_id: string;
  fee_label: string;
  amount: number;
  currency: string;
}

interface SubmittedEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  location: string;
  category_name: string | null;
  weight_category: string | null;
  entry_status: string;
  admin_approval_status: string;
  payment_status: string;
  fee_amount: number;
  submitted_by_role: string;
  belt_verified: boolean;
  fee_confirmed: boolean;
  created_at: string;
}

type Step = 'browse' | 'athlete-select' | 'category' | 'belt-check' | 'fee' | 'confirm' | 'done';
type SubmitterRole = 'athlete' | 'coach';

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_ORDER = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];

const BELT_COLORS: Record<string, { bg: string; text: string; border: string; label: string }> = {
  blanche:  { bg: 'bg-white',    text: 'text-slate-800', border: 'border-slate-300', label: 'Blanche' },
  jaune:    { bg: 'bg-yellow-400', text: 'text-yellow-900', border: 'border-yellow-500', label: 'Jaune' },
  orange:   { bg: 'bg-orange-400', text: 'text-orange-900', border: 'border-orange-500', label: 'Orange' },
  verte:    { bg: 'bg-green-500',  text: 'text-white',      border: 'border-green-600',  label: 'Verte' },
  bleue:    { bg: 'bg-blue-500',   text: 'text-white',      border: 'border-blue-600',   label: 'Bleue' },
  rouge:    { bg: 'bg-red-500',    text: 'text-white',      border: 'border-red-600',    label: 'Rouge' },
  '1dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  label: '1er Dan' },
  '2dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  label: '2e Dan' },
  '3dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  label: '3e Dan' },
  '4dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  label: '4e Dan' },
  '5dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  label: '5e Dan' },
  '6dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  label: '6e Dan' },
};

const DISC_META: Record<string, { icon: React.ReactNode; color: string; bg: string; border: string; label: string }> = {
  Kyorugi: { icon: <Swords className="w-4 h-4" />, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', label: 'Kyorugi — Combat' },
  Poomsae: { icon: <Star className="w-4 h-4" />,   color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200',   label: 'Poomsae — Formes' },
  Casse:   { icon: <Layers className="w-4 h-4" />, color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', label: 'Cassage' },
};

const APPROVAL_STATUS: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  pending:  { label: 'En attente admin', color: 'text-amber-700',   bg: 'bg-amber-50',   icon: <Clock className="w-3.5 h-3.5" /> },
  approved: { label: 'Approuvée',        color: 'text-emerald-700', bg: 'bg-emerald-50', icon: <BadgeCheck className="w-3.5 h-3.5" /> },
  rejected: { label: 'Rejetée',          color: 'text-red-700',     bg: 'bg-red-50',     icon: <XCircle className="w-3.5 h-3.5" /> },
};

const WIZARD_STEPS_ATHLETE: { key: Step; label: string }[] = [
  { key: 'browse',     label: 'Compétition' },
  { key: 'category',   label: 'Catégorie' },
  { key: 'belt-check', label: 'Ceinture' },
  { key: 'fee',        label: 'Frais' },
  { key: 'confirm',    label: 'Confirmation' },
];

const WIZARD_STEPS_COACH: { key: Step; label: string }[] = [
  { key: 'browse',         label: 'Compétition' },
  { key: 'athlete-select', label: 'Athlète' },
  { key: 'category',       label: 'Catégorie' },
  { key: 'belt-check',     label: 'Ceinture' },
  { key: 'fee',            label: 'Frais' },
  { key: 'confirm',        label: 'Confirmation' },
];

// ─── Belt Verification Logic ──────────────────────────────────────────────────

function getBeltLevel(belt: string): number {
  return BELT_ORDER.indexOf(belt);
}

function isBeltEligible(athleteBelt: string, categoryAgeGroup: string): { eligible: boolean; reason: string } {
  const level = getBeltLevel(athleteBelt);
  const ageGroup = categoryAgeGroup?.toLowerCase() || '';

  // Dan grades required for senior/elite
  if ((ageGroup.includes('senior') || ageGroup.includes('elite')) && level < 5) {
    return { eligible: false, reason: `Catégorie ${categoryAgeGroup} requiert ceinture rouge ou dan minimum` };
  }
  // Juniors: at least green belt
  if (ageGroup.includes('junior') && level < 4) {
    return { eligible: false, reason: `Catégorie ${categoryAgeGroup} requiert ceinture verte minimum` };
  }
  // Cadets: at least orange
  if ((ageGroup.includes('cadet') || ageGroup.includes('poussin') || ageGroup.includes('benjamin')) && level < 2) {
    return { eligible: false, reason: `Catégorie ${categoryAgeGroup} requiert ceinture orange minimum` };
  }
  return { eligible: true, reason: 'Ceinture validée pour cette catégorie' };
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CompetitionRegistrationSubmission() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  // Role & mode
  const [submitterRole, setSubmitterRole] = useState<SubmitterRole>('athlete');
  const [activeTab, setActiveTab] = useState<'register' | 'my-submissions'>('register');

  // Wizard state
  const [step, setStep] = useState<Step>('browse');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [feeSchedules, setFeeSchedules] = useState<FeeSchedule[]>([]);
  const [myAthletes, setMyAthletes] = useState<AthleteProfile[]>([]);
  const [mySubmissions, setMySubmissions] = useState<SubmittedEntry[]>([]);
  const [currentUserAthlete, setCurrentUserAthlete] = useState<AthleteProfile | null>(null);

  // Selections
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CompetitionCategory | null>(null);
  const [selectedAthlete, setSelectedAthlete] = useState<AthleteProfile | null>(null);
  const [feeConfirmed, setFeeConfirmed] = useState(false);
  const [confirmedEntry, setConfirmedEntry] = useState<SubmittedEntry | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState('all');
  const [athleteSearch, setAthleteSearch] = useState('');

  // Belt check result
  const [beltCheck, setBeltCheck] = useState<{ eligible: boolean; reason: string } | null>(null);

  // ─── Load data ──────────────────────────────────────────────────────────────

  const loadCurrentUserAthlete = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('athletes')
      .select('id, name, license_no, belt, license_status, license_expiry_date, club, gender, age, weight')
      .eq('user_id', user.id)
      .maybeSingle();
    if (data) setCurrentUserAthlete(data);
  }, [user, supabase]);

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, staging_status, date_start, date_end, registration_deadline, venue, city, level, require_medical_cert, require_licence, organizer, is_public')
      .in('staging_status', ['open', 'staged'])
      .order('date_start', { ascending: true });
    if (!error && data) setCompetitions(data);
    setLoading(false);
  }, [supabase]);

  const loadCategories = useCallback(async (competitionId: string) => {
    const { data, error } = await supabase
      .from('competition_categories')
      .select('id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, current_participants, bracket_type, is_active')
      .eq('competition_id', competitionId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    if (!error && data) setCategories(data);
  }, [supabase]);

  const loadFeeSchedules = useCallback(async (competitionId: string) => {
    const { data } = await supabase
      .from('competition_fee_schedules')
      .select('id, competition_id, fee_label, amount, currency')
      .eq('competition_id', competitionId)
      .eq('is_active', true);
    if (data) setFeeSchedules(data);
  }, [supabase]);

  const loadMyAthletes = useCallback(async () => {
    if (!user || submitterRole !== 'coach') return;
    const { data } = await supabase
      .from('athletes')
      .select('id, name, license_no, belt, license_status, license_expiry_date, club, gender, age, weight')
      .eq('created_by', user.id)
      .order('name', { ascending: true });
    if (data) setMyAthletes(data);
    else {
      // Fallback: load from coach_athlete_roster
      const { data: rosterData } = await supabase
        .from('coach_athlete_roster')
        .select('athlete_id, athletes(id, name, license_no, belt, license_status, license_expiry_date, club, gender, age, weight)')
        .eq('coach_id', user.id);
      if (rosterData) {
        const athletes = rosterData
          .map((r: any) => r.athletes)
          .filter(Boolean) as AthleteProfile[];
        setMyAthletes(athletes);
      }
    }
  }, [user, submitterRole, supabase]);

  const loadMySubmissions = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('athlete_competition_entries')
      .select('id, competition_name, competition_type, competition_date, location, category_name, weight_category, entry_status, admin_approval_status, payment_status, fee_amount, submitted_by_role, belt_verified, fee_confirmed, created_at')
      .eq('submitted_by_user_id', user.id)
      .order('created_at', { ascending: false });
    if (data) setMySubmissions(data);
  }, [user, supabase]);

  useEffect(() => {
    loadCurrentUserAthlete();
    loadCompetitions();
  }, [loadCurrentUserAthlete, loadCompetitions]);

  useEffect(() => {
    loadMySubmissions();
  }, [loadMySubmissions]);

  useEffect(() => {
    if (submitterRole === 'coach') loadMyAthletes();
  }, [submitterRole, loadMyAthletes]);

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const handleSelectCompetition = async (comp: Competition) => {
    setSelectedComp(comp);
    await loadCategories(comp.id);
    await loadFeeSchedules(comp.id);
    if (submitterRole === 'coach') {
      setStep('athlete-select');
    } else {
      setStep('category');
    }
  };

  const handleSelectAthlete = (athlete: AthleteProfile) => {
    setSelectedAthlete(athlete);
    setStep('category');
  };

  const handleSelectCategory = (cat: CompetitionCategory) => {
    setSelectedCategory(cat);
    const athlete = submitterRole === 'coach' ? selectedAthlete : currentUserAthlete;
    if (athlete?.belt) {
      const check = isBeltEligible(athlete.belt, cat.age_group);
      setBeltCheck(check);
    } else {
      setBeltCheck({ eligible: true, reason: 'Ceinture non renseignée — vérification manuelle requise' });
    }
    setStep('belt-check');
  };

  const handleSubmitRegistration = async () => {
    const athlete = submitterRole === 'coach' ? selectedAthlete : currentUserAthlete;
    if (!selectedComp || !selectedCategory || !athlete || !user) {
      showToast('Données manquantes pour l\'inscription', 'error');
      return;
    }
    if (!feeConfirmed) {
      showToast('Veuillez confirmer les frais d\'inscription', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const feeAmount = feeSchedules.length > 0 ? feeSchedules[0].amount : 0;
      const entryData = {
        athlete_id: athlete.id,
        competition_id: selectedComp.id,
        competition_name: selectedComp.name,
        competition_type: selectedComp.comp_type,
        competition_date: selectedComp.date_start,
        location: `${selectedComp.venue}, ${selectedComp.city}`,
        category_id: selectedCategory.id,
        category_name: selectedCategory.name,
        weight_category: selectedCategory.weight_label || `${selectedCategory.weight_min}–${selectedCategory.weight_max} kg`,
        entry_status: 'pending',
        payment_status: 'unpaid',
        entry_fee: feeAmount,
        fee_amount: feeAmount,
        submitted_by_role: submitterRole,
        submitted_by_user_id: user.id,
        belt_verified: beltCheck?.eligible ?? false,
        fee_confirmed: feeConfirmed,
        admin_approval_status: 'pending',
        submitted_at: new Date().toISOString(),
        licence_valid: athlete.license_status === 'active',
      };

      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .insert(entryData)
        .select()
        .single();

      if (error) throw error;

      setConfirmedEntry(data);
      setStep('done');
      await loadMySubmissions();
      showToast('Inscription soumise avec succès !', 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur lors de l\'inscription';
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep('browse');
    setSelectedComp(null);
    setSelectedCategory(null);
    setSelectedAthlete(null);
    setFeeConfirmed(false);
    setConfirmedEntry(null);
    setBeltCheck(null);
    setFeeSchedules([]);
  };

  // ─── Derived ─────────────────────────────────────────────────────────────────

  const activeAthlete = submitterRole === 'coach' ? selectedAthlete : currentUserAthlete;
  const beltInfo = activeAthlete?.belt ? BELT_COLORS[activeAthlete.belt] : null;
  const discMeta = (comp: Competition) => DISC_META[comp.comp_type] || DISC_META.Kyorugi;
  const filteredComps = competitions.filter((c) => {
    const matchSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.city?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchDisc = filterDiscipline === 'all' || c.comp_type === filterDiscipline;
    return matchSearch && matchDisc;
  });
  const filteredAthletes = myAthletes.filter((a) =>
    a.name?.toLowerCase().includes(athleteSearch.toLowerCase()) ||
    a.license_no?.toLowerCase().includes(athleteSearch.toLowerCase())
  );
  const wizardSteps = submitterRole === 'coach' ? WIZARD_STEPS_COACH : WIZARD_STEPS_ATHLETE;
  const stepIndex = wizardSteps.findIndex((s) => s.key === step);
  const totalFee = feeSchedules.reduce((sum, f) => sum + (f.amount || 0), 0);

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-700 flex items-center justify-center shadow-md">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Inscription aux Compétitions
              </h1>
              <p className="text-sm text-slate-500">Soumettez vos inscriptions — validation admin requise</p>
            </div>
          </div>

          {/* Role selector */}
          <div className="flex items-center gap-3 mt-5">
            <span className="text-sm font-medium text-slate-600">Je suis :</span>
            <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
              <button
                onClick={() => { setSubmitterRole('athlete'); handleReset(); }}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${submitterRole === 'athlete' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                <User className="w-4 h-4" />Athlète
              </button>
              <button
                onClick={() => { setSubmitterRole('coach'); handleReset(); }}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${submitterRole === 'coach' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                <Users className="w-4 h-4" />Coach
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4 bg-white border border-slate-200 rounded-xl p-1 w-fit shadow-sm">
            <button
              onClick={() => { setActiveTab('register'); handleReset(); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'register' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              <Zap className="w-4 h-4" />Nouvelle inscription
            </button>
            <button
              onClick={() => setActiveTab('my-submissions')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'my-submissions' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              <ClipboardList className="w-4 h-4" />
              Mes soumissions
              {mySubmissions.length > 0 && (
                <span className="bg-indigo-100 text-indigo-700 text-xs px-1.5 py-0.5 rounded-full">{mySubmissions.length}</span>
              )}
            </button>
          </div>
        </div>

        {/* ── MY SUBMISSIONS TAB ── */}
        {activeTab === 'my-submissions' && (
          <div className="space-y-4">
            {mySubmissions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                <ClipboardList className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucune soumission trouvée</p>
                <p className="text-slate-400 text-sm mt-1">Vos inscriptions soumises apparaîtront ici</p>
                <button onClick={() => setActiveTab('register')} className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors">
                  Soumettre une inscription
                </button>
              </div>
            ) : (
              mySubmissions.map((entry) => {
                const approvalCfg = APPROVAL_STATUS[entry.admin_approval_status] || APPROVAL_STATUS.pending;
                const disc = DISC_META[entry.competition_type] || DISC_META.Kyorugi;
                return (
                  <div key={entry.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-4">
                        <div className={`w-10 h-10 rounded-xl ${disc.bg} ${disc.border} border flex items-center justify-center flex-shrink-0`}>
                          <span className={disc.color}>{disc.icon}</span>
                        </div>
                        <div>
                          <h3 className="font-semibold text-slate-900">{entry.competition_name}</h3>
                          <p className="text-sm text-slate-500 mt-0.5">{entry.category_name || entry.weight_category || '—'}</p>
                          <div className="flex items-center gap-3 mt-2 flex-wrap">
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <Calendar className="w-3.5 h-3.5" />
                              {entry.competition_date ? new Date(entry.competition_date).toLocaleDateString('fr-FR') : '—'}
                            </span>
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <MapPin className="w-3.5 h-3.5" />{entry.location || '—'}
                            </span>
                            <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${entry.submitted_by_role === 'coach' ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-blue-700'}`}>
                              {entry.submitted_by_role === 'coach' ? <Users className="w-3 h-3" /> : <User className="w-3 h-3" />}
                              {entry.submitted_by_role === 'coach' ? 'Via coach' : 'Auto-inscription'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-2 flex-wrap">
                            {entry.belt_verified && (
                              <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200">
                                <Shield className="w-3 h-3" />Ceinture vérifiée
                              </span>
                            )}
                            {entry.fee_confirmed && (
                              <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                <CreditCard className="w-3 h-3" />Frais confirmés
                              </span>
                            )}
                            {entry.fee_amount > 0 && (
                              <span className="text-xs text-slate-500">{entry.fee_amount.toLocaleString()} XOF</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${approvalCfg.bg} ${approvalCfg.color}`}>
                          {approvalCfg.icon}{approvalCfg.label}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── REGISTRATION WIZARD ── */}
        {activeTab === 'register' && step !== 'done' && (
          <>
            {/* Progress bar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 shadow-sm">
              <div className="flex items-center gap-1 overflow-x-auto">
                {wizardSteps.map((s, i) => {
                  const isActive = s.key === step;
                  const isDone = i < stepIndex;
                  return (
                    <React.Fragment key={s.key}>
                      <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${isActive ? 'bg-indigo-600 text-white' : isDone ? 'bg-emerald-50 text-emerald-700' : 'text-slate-400'}`}>
                        {isDone ? <Check className="w-3.5 h-3.5" /> : <span className="w-4 h-4 rounded-full border-2 flex items-center justify-center text-xs">{i + 1}</span>}
                        {s.label}
                      </div>
                      {i < wizardSteps.length - 1 && (
                        <ChevronRight className={`w-3.5 h-3.5 flex-shrink-0 ${i < stepIndex ? 'text-emerald-400' : 'text-slate-300'}`} />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* ── STEP: Browse competitions ── */}
            {step === 'browse' && (
              <div>
                <div className="flex flex-col sm:flex-row gap-3 mb-5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Rechercher une compétition..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                    />
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {['all', 'Kyorugi', 'Poomsae', 'Casse'].map((d) => (
                      <button
                        key={d}
                        onClick={() => setFilterDiscipline(d)}
                        className={`px-3 py-2 rounded-xl text-sm font-medium border transition-all ${filterDiscipline === d ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'}`}
                      >
                        {d === 'all' ? 'Toutes' : d}
                      </button>
                    ))}
                  </div>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
                  </div>
                ) : filteredComps.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                    <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500 font-medium">Aucune compétition disponible</p>
                    <p className="text-slate-400 text-sm mt-1">Les compétitions ouvertes aux inscriptions apparaîtront ici</p>
                    <button onClick={loadCompetitions} className="mt-4 flex items-center gap-2 mx-auto px-4 py-2 bg-slate-100 text-slate-600 rounded-lg text-sm hover:bg-slate-200 transition-colors">
                      <RefreshCw className="w-4 h-4" />Actualiser
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {filteredComps.map((comp) => {
                      const meta = discMeta(comp);
                      const deadline = comp.registration_deadline ? new Date(comp.registration_deadline) : null;
                      const daysLeft = deadline ? Math.ceil((deadline.getTime() - Date.now()) / 86400000) : null;
                      return (
                        <div
                          key={comp.id}
                          className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:border-indigo-200 transition-all cursor-pointer group"
                          onClick={() => handleSelectCompetition(comp)}
                        >
                          <div className="p-5">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex items-start gap-4">
                                <div className={`w-12 h-12 rounded-xl ${meta.bg} ${meta.border} border flex items-center justify-center flex-shrink-0`}>
                                  <span className={`${meta.color} scale-125`}>{meta.icon}</span>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">{comp.name}</h3>
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${meta.bg} ${meta.color}`}>{comp.comp_type}</span>
                                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{comp.level}</span>
                                  </div>
                                  <div className="flex items-center gap-4 mt-2 flex-wrap">
                                    <span className="flex items-center gap-1.5 text-sm text-slate-500">
                                      <Calendar className="w-4 h-4 text-slate-400" />
                                      {new Date(comp.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                                    </span>
                                    <span className="flex items-center gap-1.5 text-sm text-slate-500">
                                      <MapPin className="w-4 h-4 text-slate-400" />{comp.venue}, {comp.city}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                                    {comp.require_medical_cert && (
                                      <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                        <FileText className="w-3 h-3" />Certificat médical requis
                                      </span>
                                    )}
                                    {comp.require_licence && (
                                      <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                        <Shield className="w-3 h-3" />Licence requise
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-2 flex-shrink-0">
                                {daysLeft !== null && (
                                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${daysLeft <= 3 ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'}`}>
                                    {daysLeft <= 0 ? 'Clôturé' : `${daysLeft}j restants`}
                                  </span>
                                )}
                                <span className="flex items-center gap-1 text-sm text-indigo-600 font-medium group-hover:gap-2 transition-all">
                                  Choisir <ChevronRight className="w-4 h-4" />
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── STEP: Select athlete (coach mode) ── */}
            {step === 'athlete-select' && submitterRole === 'coach' && (
              <div>
                <button onClick={() => setStep('browse')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour aux compétitions
                </button>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-5 shadow-sm">
                  <h2 className="font-semibold text-slate-900 mb-1">Sélectionner un athlète</h2>
                  <p className="text-sm text-slate-500">Choisissez l'athlète que vous souhaitez inscrire à <span className="font-medium">{selectedComp?.name}</span></p>
                </div>

                <div className="relative mb-4">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher un athlète..."
                    value={athleteSearch}
                    onChange={(e) => setAthleteSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  />
                </div>

                {filteredAthletes.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm">
                    <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500">Aucun athlète trouvé dans votre roster</p>
                    <p className="text-slate-400 text-sm mt-1">Ajoutez des athlètes à votre roster depuis l'espace coach</p>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {filteredAthletes.map((athlete) => {
                      const belt = BELT_COLORS[athlete.belt] || BELT_COLORS.blanche;
                      return (
                        <button
                          key={athlete.id}
                          onClick={() => handleSelectAthlete(athlete)}
                          className="bg-white rounded-2xl border border-slate-200 p-4 text-left hover:border-indigo-400 hover:shadow-md transition-all group"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center flex-shrink-0">
                              <User className="w-5 h-5 text-indigo-600" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors truncate">{athlete.name}</p>
                              <p className="text-xs text-slate-500 mt-0.5">Licence : {athlete.license_no || '—'}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${belt.bg} ${belt.text} ${belt.border}`}>
                                {belt.label}
                              </span>
                              <span className={`text-xs ${athlete.license_status === 'active' ? 'text-green-600' : 'text-red-500'}`}>
                                {athlete.license_status === 'active' ? '✓ Licence valide' : '✗ Licence invalide'}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── STEP: Select category ── */}
            {step === 'category' && selectedComp && (
              <div>
                <button onClick={() => setStep(submitterRole === 'coach' ? 'athlete-select' : 'browse')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour
                </button>

                {/* Competition + athlete summary */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 shadow-sm">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-xl ${discMeta(selectedComp).bg} flex items-center justify-center`}>
                        <span className={discMeta(selectedComp).color}>{discMeta(selectedComp).icon}</span>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">{selectedComp.name}</p>
                        <p className="text-xs text-slate-500">{new Date(selectedComp.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                      </div>
                    </div>
                    {activeAthlete && (
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-slate-400" />
                        <span className="text-sm font-medium text-slate-700">{activeAthlete.name}</span>
                        {activeAthlete.belt && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).bg} ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).text} ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).border}`}>
                            {(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).label}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <h2 className="text-lg font-semibold text-slate-900 mb-4">Choisissez une catégorie</h2>

                {categories.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm">
                    <Scale className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500">Aucune catégorie configurée pour cette compétition</p>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {categories.map((cat) => {
                      const spotsLeft = cat.max_participants - (cat.current_participants || 0);
                      const isFull = spotsLeft <= 0;
                      return (
                        <button
                          key={cat.id}
                          onClick={() => !isFull && handleSelectCategory(cat)}
                          disabled={isFull}
                          className={`bg-white rounded-2xl border p-4 text-left transition-all group ${isFull ? 'border-slate-200 opacity-60 cursor-not-allowed' : 'border-slate-200 hover:border-indigo-400 hover:shadow-md cursor-pointer'}`}
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <h3 className={`font-semibold ${isFull ? 'text-slate-500' : 'text-slate-900 group-hover:text-indigo-700'} transition-colors`}>{cat.name}</h3>
                              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{cat.age_group}</span>
                                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                  {cat.gender === 'H' ? '♂ Hommes' : cat.gender === 'F' ? '♀ Femmes' : '⚥ Mixte'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 mt-2 text-sm text-slate-500">
                                <Scale className="w-4 h-4 text-slate-400" />
                                {cat.weight_label || `${cat.weight_min} – ${cat.weight_max} kg`}
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${isFull ? 'bg-red-50 text-red-600' : spotsLeft <= 5 ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700'}`}>
                                {isFull ? 'Complet' : `${spotsLeft} places`}
                              </span>
                              {!isFull && <ChevronRight className="w-4 h-4 text-indigo-400 group-hover:translate-x-1 transition-transform" />}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── STEP: Belt verification ── */}
            {step === 'belt-check' && selectedComp && selectedCategory && (
              <div>
                <button onClick={() => setStep('category')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour aux catégories
                </button>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-6 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center">
                        <Shield className="w-5 h-5 text-indigo-600" />
                      </div>
                      <div>
                        <h2 className="font-semibold text-slate-900">Vérification de ceinture</h2>
                        <p className="text-sm text-slate-500">Éligibilité pour la catégorie <span className="font-medium">{selectedCategory.name}</span></p>
                      </div>
                    </div>
                  </div>

                  <div className="p-6 space-y-5">
                    {/* Athlete belt */}
                    <div className="bg-slate-50 rounded-xl p-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Ceinture actuelle de l'athlète</p>
                      {activeAthlete?.belt ? (
                        <div className="flex items-center gap-3">
                          <div className={`w-12 h-6 rounded-full border-2 ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).bg} ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).border}`} />
                          <div>
                            <p className="font-semibold text-slate-900">{(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).label}</p>
                            <p className="text-xs text-slate-500">{activeAthlete.name}</p>
                          </div>
                          <div className="ml-auto">
                            <div className="flex gap-1">
                              {BELT_ORDER.map((b, i) => {
                                const currentIdx = getBeltLevel(activeAthlete.belt);
                                return (
                                  <div
                                    key={b}
                                    className={`w-3 h-3 rounded-full border ${i <= currentIdx ? (BELT_COLORS[b] || BELT_COLORS.blanche).bg + ' ' + (BELT_COLORS[b] || BELT_COLORS.blanche).border : 'bg-slate-100 border-slate-200'}`}
                                  />
                                );
                              })}
                            </div>
                            <p className="text-xs text-slate-400 mt-1 text-right">Niveau {getBeltLevel(activeAthlete.belt) + 1}/12</p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-amber-700">
                          <AlertTriangle className="w-4 h-4" />
                          <p className="text-sm">Ceinture non renseignée dans le profil</p>
                        </div>
                      )}
                    </div>

                    {/* Category requirements */}
                    <div className="bg-slate-50 rounded-xl p-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Exigences de la catégorie</p>
                      <div className="grid sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-slate-500">Groupe d'âge</p>
                          <p className="font-medium text-slate-900">{selectedCategory.age_group}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Genre</p>
                          <p className="font-medium text-slate-900">{selectedCategory.gender === 'H' ? 'Hommes' : selectedCategory.gender === 'F' ? 'Femmes' : 'Mixte'}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Poids</p>
                          <p className="font-medium text-slate-900">{selectedCategory.weight_label || `${selectedCategory.weight_min}–${selectedCategory.weight_max} kg`}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Format</p>
                          <p className="font-medium text-slate-900">{selectedCategory.bracket_type?.replace('_', ' ') || '—'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Belt check result */}
                    {beltCheck && (
                      <div className={`rounded-xl p-4 flex items-start gap-3 ${beltCheck.eligible ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                        {beltCheck.eligible ? (
                          <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className={`text-sm font-semibold ${beltCheck.eligible ? 'text-green-800' : 'text-red-800'}`}>
                            {beltCheck.eligible ? 'Ceinture éligible ✓' : 'Ceinture insuffisante'}
                          </p>
                          <p className={`text-xs mt-0.5 ${beltCheck.eligible ? 'text-green-700' : 'text-red-700'}`}>{beltCheck.reason}</p>
                        </div>
                      </div>
                    )}

                    {/* Licence status */}
                    {activeAthlete && (
                      <div className={`rounded-xl p-4 flex items-center gap-3 ${activeAthlete.license_status === 'active' ? 'bg-green-50 border border-green-200' : 'bg-amber-50 border border-amber-200'}`}>
                        {activeAthlete.license_status === 'active' ? (
                          <BadgeCheck className="w-5 h-5 text-green-600 flex-shrink-0" />
                        ) : (
                          <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
                        )}
                        <div>
                          <p className={`text-sm font-medium ${activeAthlete.license_status === 'active' ? 'text-green-800' : 'text-amber-800'}`}>
                            Licence {activeAthlete.license_status === 'active' ? 'valide' : 'non valide'}
                          </p>
                          {activeAthlete.license_expiry_date && (
                            <p className="text-xs text-slate-500 mt-0.5">
                              Expiration : {new Date(activeAthlete.license_expiry_date).toLocaleDateString('fr-FR')}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {!beltCheck?.eligible && (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                        <Info className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                        <p className="text-sm text-amber-800">
                          La ceinture ne satisfait pas les critères recommandés. L'inscription sera soumise mais l'admin pourra la rejeter lors de la validation.
                        </p>
                      </div>
                    )}

                    <button
                      onClick={() => setStep('fee')}
                      className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 shadow-md"
                    >
                      Continuer vers les frais <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── STEP: Fee confirmation ── */}
            {step === 'fee' && selectedComp && selectedCategory && (
              <div>
                <button onClick={() => setStep('belt-check')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour
                </button>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-6 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                        <CreditCard className="w-5 h-5 text-emerald-600" />
                      </div>
                      <div>
                        <h2 className="font-semibold text-slate-900">Frais d'inscription</h2>
                        <p className="text-sm text-slate-500">Confirmez les frais avant de soumettre</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-6 space-y-5">
                    {/* Fee breakdown */}
                    <div className="bg-slate-50 rounded-xl p-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Détail des frais</p>
                      {feeSchedules.length > 0 ? (
                        <div className="space-y-2">
                          {feeSchedules.map((fee) => (
                            <div key={fee.id} className="flex items-center justify-between py-2 border-b border-slate-200 last:border-0">
                              <span className="text-sm text-slate-700">{fee.fee_label}</span>
                              <span className="font-semibold text-slate-900">{fee.amount.toLocaleString()} {fee.currency}</span>
                            </div>
                          ))}
                          <div className="flex items-center justify-between pt-2">
                            <span className="text-sm font-semibold text-slate-700">Total</span>
                            <span className="text-lg font-bold text-indigo-700">{totalFee.toLocaleString()} {feeSchedules[0]?.currency || 'XOF'}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 py-2">
                          <Info className="w-4 h-4 text-slate-400" />
                          <p className="text-sm text-slate-500">Frais non définis — à confirmer par l'administration</p>
                        </div>
                      )}
                    </div>

                    {/* Payment info */}
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
                      <Info className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                      <div className="text-sm text-blue-800">
                        <p className="font-medium mb-1">Modalités de paiement</p>
                        <p>Le paiement sera effectué après validation de votre inscription par l'administration. Vous recevrez les instructions de paiement par email.</p>
                      </div>
                    </div>

                    {/* Confirmation checkbox */}
                    <label className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${feeConfirmed ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:border-indigo-300'}`}>
                      <div className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 mt-0.5 border-2 transition-all ${feeConfirmed ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300'}`}>
                        {feeConfirmed && <Check className="w-3 h-3 text-white" />}
                      </div>
                      <input
                        type="checkbox"
                        checked={feeConfirmed}
                        onChange={(e) => setFeeConfirmed(e.target.checked)}
                        className="hidden"
                      />
                      <div>
                        <p className="text-sm font-medium text-slate-900">Je confirme avoir pris connaissance des frais d'inscription</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {totalFee > 0
                            ? `Montant total : ${totalFee.toLocaleString()} ${feeSchedules[0]?.currency || 'XOF'} — payable après validation admin`
                            : 'Les frais seront communiqués après validation de votre dossier'}
                        </p>
                      </div>
                    </label>

                    <button
                      onClick={() => setStep('confirm')}
                      disabled={!feeConfirmed}
                      className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-md"
                    >
                      Continuer <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── STEP: Final confirmation ── */}
            {step === 'confirm' && selectedComp && selectedCategory && (
              <div>
                <button onClick={() => setStep('fee')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour
                </button>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-6 border-b border-slate-100">
                    <h2 className="font-semibold text-slate-900 text-lg">Récapitulatif de l'inscription</h2>
                    <p className="text-sm text-slate-500 mt-1">Vérifiez toutes les informations avant de soumettre</p>
                  </div>

                  <div className="p-6 space-y-5">
                    {/* Competition */}
                    <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</h3>
                      <div className="grid sm:grid-cols-2 gap-3 text-sm">
                        <div><p className="text-slate-500">Nom</p><p className="font-medium text-slate-900">{selectedComp.name}</p></div>
                        <div><p className="text-slate-500">Discipline</p><p className="font-medium text-slate-900">{selectedComp.comp_type}</p></div>
                        <div><p className="text-slate-500">Date</p><p className="font-medium text-slate-900">{new Date(selectedComp.date_start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
                        <div><p className="text-slate-500">Lieu</p><p className="font-medium text-slate-900">{selectedComp.venue}, {selectedComp.city}</p></div>
                      </div>
                    </div>

                    {/* Category */}
                    <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</h3>
                      <div className="grid sm:grid-cols-2 gap-3 text-sm">
                        <div><p className="text-slate-500">Catégorie</p><p className="font-medium text-slate-900">{selectedCategory.name}</p></div>
                        <div><p className="text-slate-500">Poids</p><p className="font-medium text-slate-900">{selectedCategory.weight_label || `${selectedCategory.weight_min}–${selectedCategory.weight_max} kg`}</p></div>
                        <div><p className="text-slate-500">Groupe d'âge</p><p className="font-medium text-slate-900">{selectedCategory.age_group}</p></div>
                        <div><p className="text-slate-500">Genre</p><p className="font-medium text-slate-900">{selectedCategory.gender === 'H' ? 'Hommes' : selectedCategory.gender === 'F' ? 'Femmes' : 'Mixte'}</p></div>
                      </div>
                    </div>

                    {/* Athlete */}
                    {activeAthlete && (
                      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex items-center gap-3">
                        <User className="w-5 h-5 text-indigo-600 flex-shrink-0" />
                        <div className="flex-1">
                          <p className="text-sm font-medium text-indigo-900">{activeAthlete.name}</p>
                          <p className="text-xs text-indigo-600">Licence : {activeAthlete.license_no || 'Non renseignée'} · Club : {activeAthlete.club || '—'}</p>
                        </div>
                        {activeAthlete.belt && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).bg} ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).text} ${(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).border}`}>
                            {(BELT_COLORS[activeAthlete.belt] || BELT_COLORS.blanche).label}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Verification badges */}
                    <div className="grid sm:grid-cols-3 gap-3">
                      <div className={`rounded-xl p-3 flex items-center gap-2 ${beltCheck?.eligible ? 'bg-green-50 border border-green-200' : 'bg-amber-50 border border-amber-200'}`}>
                        <Shield className={`w-4 h-4 flex-shrink-0 ${beltCheck?.eligible ? 'text-green-600' : 'text-amber-600'}`} />
                        <div>
                          <p className={`text-xs font-medium ${beltCheck?.eligible ? 'text-green-800' : 'text-amber-800'}`}>Ceinture</p>
                          <p className={`text-xs ${beltCheck?.eligible ? 'text-green-600' : 'text-amber-600'}`}>{beltCheck?.eligible ? 'Éligible' : 'À vérifier'}</p>
                        </div>
                      </div>
                      <div className="bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-green-600 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-medium text-green-800">Frais</p>
                          <p className="text-xs text-green-600">Confirmés</p>
                        </div>
                      </div>
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-medium text-amber-800">Admin</p>
                          <p className="text-xs text-amber-600">En attente</p>
                        </div>
                      </div>
                    </div>

                    {/* Submitter role badge */}
                    <div className={`rounded-xl p-3 flex items-center gap-2 ${submitterRole === 'coach' ? 'bg-purple-50 border border-purple-200' : 'bg-blue-50 border border-blue-200'}`}>
                      {submitterRole === 'coach' ? <Users className="w-4 h-4 text-purple-600" /> : <User className="w-4 h-4 text-blue-600" />}
                      <p className={`text-sm ${submitterRole === 'coach' ? 'text-purple-800' : 'text-blue-800'}`}>
                        Soumis en tant que <span className="font-semibold">{submitterRole === 'coach' ? 'Coach' : 'Athlète'}</span>
                        {submitterRole === 'coach' && activeAthlete && ` pour ${activeAthlete.name}`}
                      </p>
                    </div>

                    <button
                      onClick={handleSubmitRegistration}
                      disabled={submitting}
                      className="w-full py-3 bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-xl font-semibold hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-md"
                    >
                      {submitting ? (
                        <><Loader2 className="w-5 h-5 animate-spin" />Soumission en cours...</>
                      ) : (
                        <><CheckCircle2 className="w-5 h-5" />Soumettre l'inscription</>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* ── DONE SCREEN ── */}
        {activeTab === 'register' && step === 'done' && confirmedEntry && (
          <div className="space-y-6">
            {/* Success banner */}
            <div className="bg-gradient-to-br from-indigo-600 to-blue-700 rounded-2xl p-6 text-white shadow-lg">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0">
                  <CheckCircle2 className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h2 className="text-xl font-bold">Inscription soumise !</h2>
                  <p className="text-indigo-200 mt-1">Votre demande est en attente de validation par l'administration</p>
                </div>
              </div>
              <div className="mt-4 grid sm:grid-cols-3 gap-3">
                <div className="bg-white/15 rounded-xl p-3">
                  <p className="text-xs text-indigo-200">Compétition</p>
                  <p className="font-semibold text-sm mt-0.5">{confirmedEntry.competition_name}</p>
                </div>
                <div className="bg-white/15 rounded-xl p-3">
                  <p className="text-xs text-indigo-200">Catégorie</p>
                  <p className="font-semibold text-sm mt-0.5">{confirmedEntry.category_name || confirmedEntry.weight_category || '—'}</p>
                </div>
                <div className="bg-white/15 rounded-xl p-3">
                  <p className="text-xs text-indigo-200">Statut</p>
                  <p className="font-semibold text-sm mt-0.5">En attente d'approbation admin</p>
                </div>
              </div>
            </div>

            {/* Next steps */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <h3 className="font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <Medal className="w-5 h-5 text-amber-500" />Prochaines étapes
              </h3>
              <div className="space-y-3">
                {[
                  { icon: <Shield className="w-4 h-4 text-indigo-500" />, title: 'Vérification du dossier', desc: 'L\'admin vérifiera votre licence, ceinture et certificat médical' },
                  { icon: <BadgeCheck className="w-4 h-4 text-green-500" />, title: 'Approbation admin', desc: 'Vous serez notifié(e) par email de la décision d\'approbation' },
                  { icon: <CreditCard className="w-4 h-4 text-blue-500" />, title: 'Paiement des frais', desc: `${totalFee > 0 ? `${totalFee.toLocaleString()} XOF` : 'Montant à confirmer'} — instructions envoyées après approbation` },
                  { icon: <Trophy className="w-4 h-4 text-amber-500" />, title: 'Jour J', desc: 'Présentez-vous avec votre licence et certificat médical' },
                ].map((item, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center flex-shrink-0 shadow-sm">
                      {item.icon}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleReset}
                className="flex-1 py-3 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
              >
                <Trophy className="w-4 h-4" />Nouvelle inscription
              </button>
              <button
                onClick={() => setActiveTab('my-submissions')}
                className="flex-1 py-3 bg-indigo-600 text-white rounded-xl text-sm font-medium hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2"
              >
                <ClipboardList className="w-4 h-4" />Voir mes soumissions
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
