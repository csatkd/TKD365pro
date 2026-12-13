'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Swords, Star, Layers, Trophy, Calendar, MapPin, Clock, ChevronRight, CheckCircle2, AlertTriangle, ArrowLeft, Search, Shield, Tag, Loader2, CheckCheck, Building2, Scale, RefreshCw, Lock, FileText, Send, Plus, Minus, Info, ChevronDown, ChevronUp, CreditCard,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'open' | 'closed' | 'live' | 'completed' | 'draft';
type PortalStep = 'discipline' | 'competitions' | 'categories' | 'review' | 'success';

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

interface ClubProfile {
  id: string;
  name: string;
  code: string | null;
  city: string | null;
  ligue: string | null;
  contact_email: string | null;
  contact_phone: string | null;
}

interface EnrolledCategory {
  category: CompetitionCategory;
  athleteCount: number;
  coachCount: number;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: {
  id: Discipline; label: string; desc: string; icon: React.ReactNode;
  color: string; bg: string; border: string; activeBg: string; activeBorder: string;
}[] = [
  {
    id: 'Kyorugi', label: 'Kyorugi', desc: 'Combat sportif — catégories de poids',
    icon: <Swords className="w-6 h-6" />,
    color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200',
    activeBg: 'bg-red-600', activeBorder: 'border-red-600',
  },
  {
    id: 'Poomsae', label: 'Poomsae', desc: "Formes techniques — catégories d'âge",
    icon: <Star className="w-6 h-6" />,
    color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200',
    activeBg: 'bg-violet-600', activeBorder: 'border-violet-600',
  },
  {
    id: 'Casse', label: 'Cassé', desc: 'Techniques de bris — niveaux de ceinture',
    icon: <Layers className="w-6 h-6" />,
    color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200',
    activeBg: 'bg-amber-600', activeBorder: 'border-amber-600',
  },
];

// ─── Mock fallback data ───────────────────────────────────────────────────────

const MOCK_COMPETITIONS: Competition[] = [
  {
    id: 'comp-1', name: 'Championnat National Kyorugi 2026', discipline: 'Kyorugi', level: 'National',
    date_start: '2026-06-15', date_end: '2026-06-16', registration_deadline: '2026-06-01',
    venue: 'Palais des Sports', city: 'Yaoundé', status: 'open', global_capacity: 200, enrolled_count: 143,
    organizer: 'Fédération Nationale de Taekwondo',
    description: 'Championnat national regroupant les meilleurs clubs du pays.',
    require_medical_cert: true, require_licence: true, contact_email: 'competition@tkd365.pro',
  },
  {
    id: 'comp-2', name: 'Open Régional Poomsae — Littoral', discipline: 'Poomsae', level: 'Régional',
    date_start: '2026-07-05', date_end: '2026-07-05', registration_deadline: '2026-06-25',
    venue: 'Salle Omnisports', city: 'Douala', status: 'open', global_capacity: 80, enrolled_count: 52,
    organizer: 'Ligue du Littoral',
    description: 'Open régional ouvert à tous les clubs licenciés.',
    require_medical_cert: true, require_licence: true, contact_email: 'ligue.littoral@tkd365.pro',
  },
  {
    id: 'comp-3', name: 'Interclubs Cassé — Adamaoua', discipline: 'Casse', level: 'Interclubs',
    date_start: '2026-08-10', date_end: '2026-08-10', registration_deadline: '2026-07-30',
    venue: 'Gymnase Municipal', city: 'Ngaoundéré', status: 'open', global_capacity: 50, enrolled_count: 12,
    organizer: "Ligue de l'Adamaoua",
    description: 'Compétition interclubs de cassé ouverte aux ceintures noires.',
    require_medical_cert: false, require_licence: true, contact_email: null,
  },
];

const MOCK_CATEGORIES: CompetitionCategory[] = [
  { id: 'cat-1', competition_id: 'comp-1', name: '-58 kg Masculin Senior', gender: 'M', age_group: 'Senior', bracket_format: 'Élimination directe', max_participants: 32, entry_fee: 5000, registration_deadline: null, enrolled_count: 24, weight_class: '-58 kg' },
  { id: 'cat-2', competition_id: 'comp-1', name: '-68 kg Masculin Senior', gender: 'M', age_group: 'Senior', bracket_format: 'Élimination directe', max_participants: 32, entry_fee: 5000, registration_deadline: null, enrolled_count: 31, weight_class: '-68 kg' },
  { id: 'cat-3', competition_id: 'comp-1', name: '-49 kg Féminin Senior', gender: 'F', age_group: 'Senior', bracket_format: 'Élimination directe', max_participants: 24, entry_fee: 5000, registration_deadline: null, enrolled_count: 18, weight_class: '-49 kg' },
  { id: 'cat-4', competition_id: 'comp-1', name: '-45 kg Cadet Masculin', gender: 'M', age_group: 'Cadet', bracket_format: 'Poules + Élimination', max_participants: 20, entry_fee: 3000, registration_deadline: null, enrolled_count: 15, weight_class: '-45 kg' },
  { id: 'cat-5', competition_id: 'comp-2', name: 'Poomsae Individuel Senior M', gender: 'M', age_group: 'Senior', bracket_format: 'Individuel classé', max_participants: 20, entry_fee: 4000, registration_deadline: null, enrolled_count: 19, form_name: 'Koryo' },
  { id: 'cat-6', competition_id: 'comp-2', name: 'Poomsae Individuel Senior F', gender: 'F', age_group: 'Senior', bracket_format: 'Individuel classé', max_participants: 20, entry_fee: 4000, registration_deadline: null, enrolled_count: 17, form_name: 'Taegeuk 8 Jang' },
  { id: 'cat-7', competition_id: 'comp-3', name: 'Cassé Créativité 1er Dan', gender: 'Mixte', age_group: 'Tous', bracket_format: 'Individuel classé', max_participants: 15, entry_fee: 2500, registration_deadline: null, enrolled_count: 6 },
  { id: 'cat-8', competition_id: 'comp-3', name: 'Cassé Puissance 2e Dan+', gender: 'Mixte', age_group: 'Tous', bracket_format: 'Individuel classé', max_participants: 15, entry_fee: 2500, registration_deadline: null, enrolled_count: 6 },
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
    { key: 'categories', label: 'Catégories' },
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
      {d.icon && React.cloneElement(d.icon as React.ReactElement, { className: 'w-3 h-3' })}
      {d.label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ClubsCompetitionPortalPage() {
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(['club', 'coach', 'federation', 'ligue']);
  const { user, profile } = useAuth();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  // ── State ──────────────────────────────────────────────────────────────────
  const [step, setStep] = useState<PortalStep>('discipline');
  const [selectedDiscipline, setSelectedDiscipline] = useState<Discipline | null>(null);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [enrolledCategories, setEnrolledCategories] = useState<EnrolledCategory[]>([]);
  const [clubProfile, setClubProfile] = useState<ClubProfile | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [globalNotes, setGlobalNotes] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expandedCat, setExpandedCat] = useState<string | null>(null);

  // ── Load club profile ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!user || !isAuthorized) return;
    const fetchClub = async () => {
      const { data } = await supabase
        .from('clubs')
        .select('id, name, code, city, ligue:ligue_name, contact_email:email, contact_phone:phone')
        .eq('created_by', user.id)
        .maybeSingle();
      if (data) {
        setClubProfile(data as ClubProfile);
        setContactEmail(data.contact_email ?? '');
        setContactPhone(data.contact_phone ?? '');
        setContactName(profile?.full_name ?? '');
      } else {
        setContactName(profile?.full_name ?? '');
        setContactEmail(user.email ?? '');
      }
    };
    fetchClub();
  }, [user, isAuthorized, profile]);

  // ── Load competitions ──────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async (discipline: Discipline) => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, location, registration_deadline, status, global_capacity:capacity, enrolled_count:participants_count, organizer, description:instance_notes, require_medical_cert, require_licence, contact_email, level, venue, city')
        .eq('status', 'à venir')
        .order('date_start', { ascending: true });

      if (error || !data || data.length === 0) {
        const filtered = MOCK_COMPETITIONS.filter((c) => c.discipline === discipline);
        setCompetitions(filtered);
      } else {
        const mapped = (data as Record<string, unknown>[]).map((d) => ({
          id: d.id as string,
          name: d.name as string,
          discipline: (d.comp_type ?? discipline) as Discipline,
          level: (d.level ?? 'National') as string,
          date_start: d.date_start as string,
          date_end: (d.date_end ?? d.date_start) as string,
          registration_deadline: (d.registration_deadline ?? '') as string,
          venue: (d.venue ?? d.location ?? '') as string,
          city: (d.city ?? '') as string,
          status: (d.status ?? 'open') as CompStatus,
          global_capacity: (d.global_capacity ?? 100) as number,
          enrolled_count: (d.enrolled_count ?? 0) as number,
          organizer: (d.organizer ?? '') as string,
          description: d.description as string | null,
          require_medical_cert: (d.require_medical_cert ?? false) as boolean,
          require_licence: (d.require_licence ?? true) as boolean,
          contact_email: d.contact_email as string | null,
        })).filter((c) => c.discipline === discipline);
        setCompetitions(mapped.length > 0 ? mapped : MOCK_COMPETITIONS.filter((c) => c.discipline === discipline));
      }
    } catch {
      setCompetitions(MOCK_COMPETITIONS.filter((c) => c.discipline === discipline));
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  // ── Load categories ────────────────────────────────────────────────────────
  const loadCategories = useCallback(async (competitionId: string) => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competition_categories')
        .select('id, competition_id, name, gender, age_group, bracket_format:bracket_type, max_participants, weight_class')
        .eq('competition_id', competitionId)
        .order('name', { ascending: true });

      if (error || !data || data.length === 0) {
        setCategories(MOCK_CATEGORIES.filter((c) => c.competition_id === competitionId));
      } else {
        setCategories(data as CompetitionCategory[]);
      }
    } catch {
      setCategories(MOCK_CATEGORIES.filter((c) => c.competition_id === competitionId));
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleSelectDiscipline = (d: Discipline) => {
    setSelectedDiscipline(d);
    setSelectedComp(null);
    setEnrolledCategories([]);
    loadCompetitions(d);
    setStep('competitions');
  };

  const handleSelectComp = (comp: Competition) => {
    if (isDeadlinePassed(comp.registration_deadline)) return;
    setSelectedComp(comp);
    setEnrolledCategories([]);
    loadCategories(comp.id);
    setStep('categories');
  };

  const handleToggleCategory = (cat: CompetitionCategory) => {
    const isFull = cat.enrolled_count >= cat.max_participants;
    if (isFull) return;
    setEnrolledCategories((prev) => {
      const exists = prev.find((e) => e.category.id === cat.id);
      if (exists) return prev.filter((e) => e.category.id !== cat.id);
      return [...prev, { category: cat, athleteCount: 1, coachCount: 0, notes: '' }];
    });
  };

  const handleUpdateEnrolled = (catId: string, field: 'athleteCount' | 'coachCount' | 'notes', value: number | string) => {
    setEnrolledCategories((prev) =>
      prev.map((e) => e.category.id === catId ? { ...e, [field]: value } : e)
    );
  };

  const handleProceedToReview = () => {
    if (enrolledCategories.length === 0) {
      toastError('Veuillez sélectionner au moins une catégorie.');
      return;
    }
    setStep('review');
  };

  const totalFee = enrolledCategories.reduce((sum, e) => sum + e.category.entry_fee * e.athleteCount, 0);
  const federalLevy = Math.round(totalFee * 0.1);
  const grandTotal = totalFee + federalLevy;

  const handleSubmit = async () => {
    if (!termsAccepted) {
      toastError('Veuillez accepter les conditions d\'inscription.');
      return;
    }
    setSubmitting(true);
    try {
      const { data: dossier, error: dossierErr } = await supabase
        .from('club_competition_dossiers')
        .insert({
          competition_id: selectedComp?.id,
          club_id: clubProfile?.id ?? null,
          club_name: clubProfile?.name ?? contactName,
          contact_name: contactName,
          contact_email: contactEmail,
          contact_phone: contactPhone,
          notes: globalNotes,
          dossier_status: 'soumis',
          payment_status: 'en_attente',
          total_fee: grandTotal,
          amount_paid: 0,
          submitted_by: user?.id,
          submitted_at: new Date().toISOString(),
        })
        .select('id')
        .single();

      if (dossierErr || !dossier) throw dossierErr ?? new Error('Dossier creation failed');

      // Per-category summary lines (table created by supabase/fixes/20261213_competition_missing_tables.sql)
      if (enrolledCategories.length > 0) {
        const { error: participantsErr } = await supabase.from('club_registration_participants').insert(
          enrolledCategories.map((enrolled) => ({
            dossier_id: dossier.id,
            competition_id: selectedComp?.id,
            category_id: enrolled.category.id,
            category_name: enrolled.category.name,
            athlete_count: enrolled.athleteCount,
            coach_count: enrolled.coachCount,
            fee_amount: enrolled.category.entry_fee * enrolled.athleteCount,
            notes: enrolled.notes,
            reg_status: 'soumis',
          })),
        );
        if (participantsErr) throw participantsErr;
      }

      toastSuccess('Dossier d\'inscription soumis avec succès !');
      setStep('success');
    } catch {
      toastError('Erreur lors de la soumission. Veuillez réessayer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep('discipline');
    setSelectedDiscipline(null);
    setSelectedComp(null);
    setEnrolledCategories([]);
    setTermsAccepted(false);
    setGlobalNotes('');
    setSearchQuery('');
  };

  // ── Guard ──────────────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-600" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  const filteredComps = competitions.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.city.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shadow-md">
              <Building2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-navy-900">Portail d'Inscription Club</h1>
              <p className="text-sm text-navy-500">Inscrivez votre club aux compétitions par discipline, catégorie et poids/forme</p>
            </div>
          </div>
          {clubProfile && (
            <div className="mt-3 flex items-center gap-2 px-3 py-2 bg-white rounded-lg border border-navy-100 w-fit">
              <Building2 className="w-4 h-4 text-primary-600" />
              <span className="text-sm font-semibold text-navy-800">{clubProfile.name}</span>
              {clubProfile.city && <span className="text-xs text-navy-400">· {clubProfile.city}</span>}
              {clubProfile.code && <span className="text-xs text-navy-400">· {clubProfile.code}</span>}
            </div>
          )}
        </div>

        {/* Step bar (not shown on success) */}
        {step !== 'success' && <StepBar step={step} />}

        {/* ── STEP 1: Discipline ─────────────────────────────────────────── */}
        {step === 'discipline' && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-navy-800 mb-4">Choisissez une discipline</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {DISCIPLINES.map((d) => (
                <button
                  key={d.id}
                  onClick={() => handleSelectDiscipline(d.id)}
                  className={`group relative flex flex-col items-center gap-3 p-6 rounded-2xl border-2 transition-all hover:shadow-lg ${d.bg} ${d.border} hover:${d.activeBorder}`}
                >
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${d.bg} border-2 ${d.border} group-hover:${d.activeBg} group-hover:text-white transition-all ${d.color}`}>
                    {d.icon}
                  </div>
                  <div className="text-center">
                    <p className={`font-bold text-base ${d.color}`}>{d.label}</p>
                    <p className="text-xs text-navy-500 mt-0.5">{d.desc}</p>
                  </div>
                  <ChevronRight className={`absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 ${d.color} opacity-0 group-hover:opacity-100 transition-opacity`} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── STEP 2: Competitions ───────────────────────────────────────── */}
        {step === 'competitions' && selectedDiscipline && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <button onClick={() => setStep('discipline')} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-base font-bold text-navy-800">
                Compétitions ouvertes — <DisciplineBadge discipline={selectedDiscipline} />
              </h2>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher par nom ou ville..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>

            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
              </div>
            ) : filteredComps.length === 0 ? (
              <div className="text-center py-12 text-navy-400">
                <Trophy className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Aucune compétition ouverte pour cette discipline.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredComps.map((comp) => {
                  const deadlinePassed = isDeadlinePassed(comp.registration_deadline);
                  const pct = capacityPct(comp.enrolled_count, comp.global_capacity);
                  return (
                    <button
                      key={comp.id}
                      onClick={() => handleSelectComp(comp)}
                      disabled={deadlinePassed}
                      className={`w-full text-left p-4 rounded-2xl border-2 transition-all ${
                        deadlinePassed
                          ? 'bg-navy-50 border-navy-100 opacity-60 cursor-not-allowed' :'bg-white border-navy-100 hover:border-primary-400 hover:shadow-md cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-bold text-navy-900 text-sm">{comp.name}</span>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-navy-100 text-navy-600 font-medium">{comp.level}</span>
                            {deadlinePassed && (
                              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">
                                <Lock className="w-3 h-3" /> Délai expiré
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-navy-500 flex-wrap">
                            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{formatDate(comp.date_start)}</span>
                            <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{comp.venue}, {comp.city}</span>
                            <span className="flex items-center gap-1"><Clock className="w-3 h-3" />Clôture : {formatDate(comp.registration_deadline)}</span>
                          </div>
                          <div className="mt-2">
                            <CapBar enrolled={comp.enrolled_count} max={comp.global_capacity} />
                          </div>
                        </div>
                        {!deadlinePassed && (
                          <ChevronRight className="w-5 h-5 text-primary-400 flex-shrink-0 mt-1" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── STEP 3: Categories ────────────────────────────────────────── */}
        {step === 'categories' && selectedComp && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <button onClick={() => setStep('competitions')} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h2 className="text-base font-bold text-navy-800">{selectedComp.name}</h2>
                <p className="text-xs text-navy-500">Sélectionnez les catégories pour votre club</p>
              </div>
            </div>

            {/* Competition info banner */}
            <div className="bg-primary-50 border border-primary-200 rounded-xl p-3 flex items-start gap-3">
              <Info className="w-4 h-4 text-primary-600 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-primary-800 space-y-0.5">
                <p><strong>Date :</strong> {formatDate(selectedComp.date_start)} — {formatDate(selectedComp.date_end)}</p>
                <p><strong>Lieu :</strong> {selectedComp.venue}, {selectedComp.city}</p>
                <p><strong>Clôture inscriptions :</strong> {formatDate(selectedComp.registration_deadline)}</p>
                {selectedComp.require_licence && <p className="flex items-center gap-1"><Shield className="w-3 h-3" /> Licence sportive requise</p>}
                {selectedComp.require_medical_cert && <p className="flex items-center gap-1"><FileText className="w-3 h-3" /> Certificat médical requis</p>}
              </div>
            </div>

            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
              </div>
            ) : (
              <div className="space-y-3">
                {categories.map((cat) => {
                  const isFull = cat.enrolled_count >= cat.max_participants;
                  const pct = capacityPct(cat.enrolled_count, cat.max_participants);
                  const isSelected = enrolledCategories.some((e) => e.category.id === cat.id);
                  const enrolled = enrolledCategories.find((e) => e.category.id === cat.id);
                  const isExpanded = expandedCat === cat.id;

                  return (
                    <div
                      key={cat.id}
                      className={`rounded-2xl border-2 transition-all overflow-hidden ${
                        isFull ? 'border-navy-100 bg-navy-50 opacity-60' : isSelected ?'border-primary-400 bg-primary-50 shadow-md': 'border-navy-100 bg-white hover:border-navy-300'
                      }`}
                    >
                      <div className="p-4">
                        <div className="flex items-start gap-3">
                          {/* Checkbox */}
                          <button
                            onClick={() => handleToggleCategory(cat)}
                            disabled={isFull}
                            className={`w-5 h-5 rounded flex-shrink-0 mt-0.5 border-2 flex items-center justify-center transition-all ${
                              isSelected ? 'bg-primary-600 border-primary-600' : 'border-navy-300 bg-white'
                            } ${isFull ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="font-bold text-navy-900 text-sm">{cat.name}</span>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                cat.gender === 'M' ? 'bg-blue-100 text-blue-700' :
                                cat.gender === 'F'? 'bg-pink-100 text-pink-700' : 'bg-purple-100 text-purple-700'
                              }`}>
                                {cat.gender === 'M' ? 'Masculin' : cat.gender === 'F' ? 'Féminin' : 'Mixte'}
                              </span>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-navy-100 text-navy-600">{cat.age_group}</span>
                              {isFull && <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold">Complet</span>}
                            </div>

                            <div className="flex items-center gap-3 text-xs text-navy-500 flex-wrap mb-2">
                              <span className="flex items-center gap-1"><Tag className="w-3 h-3" />{cat.bracket_format}</span>
                              {cat.weight_class && <span className="flex items-center gap-1"><Scale className="w-3 h-3" />{cat.weight_class}</span>}
                              {cat.form_name && <span className="flex items-center gap-1"><Star className="w-3 h-3" />{cat.form_name}</span>}
                              <span className="flex items-center gap-1 font-semibold text-primary-700"><CreditCard className="w-3 h-3" />{formatFCFA(cat.entry_fee)}/athlète</span>
                            </div>

                            <CapBar enrolled={cat.enrolled_count} max={cat.max_participants} />
                          </div>

                          {isSelected && (
                            <button
                              onClick={() => setExpandedCat(isExpanded ? null : cat.id)}
                              className="p-1.5 rounded-lg hover:bg-primary-100 text-primary-600 transition-colors flex-shrink-0"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          )}
                        </div>

                        {/* Expanded: athlete/coach count */}
                        {isSelected && isExpanded && enrolled && (
                          <div className="mt-3 pt-3 border-t border-primary-200 space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="text-xs font-semibold text-navy-600 mb-1 block">Nb. athlètes</label>
                                <div className="flex items-center gap-2">
                                  <button
                                    onClick={() => handleUpdateEnrolled(cat.id, 'athleteCount', Math.max(1, enrolled.athleteCount - 1))}
                                    className="w-7 h-7 rounded-lg bg-navy-100 hover:bg-navy-200 flex items-center justify-center transition-colors"
                                  >
                                    <Minus className="w-3 h-3 text-navy-600" />
                                  </button>
                                  <span className="w-8 text-center font-bold text-navy-900 text-sm">{enrolled.athleteCount}</span>
                                  <button
                                    onClick={() => handleUpdateEnrolled(cat.id, 'athleteCount', enrolled.athleteCount + 1)}
                                    className="w-7 h-7 rounded-lg bg-primary-100 hover:bg-primary-200 flex items-center justify-center transition-colors"
                                  >
                                    <Plus className="w-3 h-3 text-primary-700" />
                                  </button>
                                </div>
                              </div>
                              <div>
                                <label className="text-xs font-semibold text-navy-600 mb-1 block">Nb. coaches</label>
                                <div className="flex items-center gap-2">
                                  <button
                                    onClick={() => handleUpdateEnrolled(cat.id, 'coachCount', Math.max(0, enrolled.coachCount - 1))}
                                    className="w-7 h-7 rounded-lg bg-navy-100 hover:bg-navy-200 flex items-center justify-center transition-colors"
                                  >
                                    <Minus className="w-3 h-3 text-navy-600" />
                                  </button>
                                  <span className="w-8 text-center font-bold text-navy-900 text-sm">{enrolled.coachCount}</span>
                                  <button
                                    onClick={() => handleUpdateEnrolled(cat.id, 'coachCount', enrolled.coachCount + 1)}
                                    className="w-7 h-7 rounded-lg bg-primary-100 hover:bg-primary-200 flex items-center justify-center transition-colors"
                                  >
                                    <Plus className="w-3 h-3 text-primary-700" />
                                  </button>
                                </div>
                              </div>
                            </div>
                            <div>
                              <label className="text-xs font-semibold text-navy-600 mb-1 block">Notes (optionnel)</label>
                              <input
                                type="text"
                                value={enrolled.notes}
                                onChange={(e) => handleUpdateEnrolled(cat.id, 'notes', e.target.value)}
                                placeholder="Noms des athlètes, remarques..."
                                className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
                              />
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-navy-500">Sous-total catégorie</span>
                              <span className="font-bold text-primary-700">{formatFCFA(cat.entry_fee * enrolled.athleteCount)}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Selection summary + proceed */}
            {enrolledCategories.length > 0 && (
              <div className="sticky bottom-4 bg-white border-2 border-primary-300 rounded-2xl p-4 shadow-xl flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-navy-500">{enrolledCategories.length} catégorie{enrolledCategories.length > 1 ? 's' : ''} sélectionnée{enrolledCategories.length > 1 ? 's' : ''}</p>
                  <p className="font-bold text-primary-700 text-sm">{formatFCFA(totalFee)} (hors prélèvement)</p>
                </div>
                <button
                  onClick={handleProceedToReview}
                  className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-md"
                >
                  Récapitulatif <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── STEP 4: Review ────────────────────────────────────────────── */}
        {step === 'review' && selectedComp && (
          <div className="space-y-5">
            <div className="flex items-center gap-3 mb-2">
              <button onClick={() => setStep('categories')} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-base font-bold text-navy-800">Récapitulatif de l'inscription</h2>
            </div>

            {/* Competition recap */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4">
              <h3 className="text-xs font-bold text-navy-500 uppercase tracking-wider mb-3">Compétition</h3>
              <p className="font-bold text-navy-900">{selectedComp.name}</p>
              <div className="flex items-center gap-3 text-xs text-navy-500 mt-1 flex-wrap">
                <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{formatDate(selectedComp.date_start)}</span>
                <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{selectedComp.venue}, {selectedComp.city}</span>
                <DisciplineBadge discipline={selectedComp.discipline} />
              </div>
            </div>

            {/* Categories recap */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4">
              <h3 className="text-xs font-bold text-navy-500 uppercase tracking-wider mb-3">Catégories sélectionnées</h3>
              <div className="space-y-2">
                {enrolledCategories.map((e) => (
                  <div key={e.category.id} className="flex items-center justify-between py-2 border-b border-navy-50 last:border-0">
                    <div>
                      <p className="text-sm font-semibold text-navy-800">{e.category.name}</p>
                      <p className="text-xs text-navy-500">{e.athleteCount} athlète{e.athleteCount > 1 ? 's' : ''} · {e.coachCount} coach{e.coachCount > 1 ? 's' : ''}</p>
                    </div>
                    <span className="text-sm font-bold text-primary-700">{formatFCFA(e.category.entry_fee * e.athleteCount)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Fee breakdown */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4">
              <h3 className="text-xs font-bold text-navy-500 uppercase tracking-wider mb-3">Détail des frais</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-navy-700">
                  <span>Frais d'inscription</span>
                  <span className="font-semibold">{formatFCFA(totalFee)}</span>
                </div>
                <div className="flex justify-between text-navy-700">
                  <span>Prélèvement fédéral (10%)</span>
                  <span className="font-semibold">{formatFCFA(federalLevy)}</span>
                </div>
                <div className="flex justify-between text-navy-900 font-bold text-base border-t border-navy-100 pt-2 mt-2">
                  <span>Total à régler</span>
                  <span className="text-primary-700">{formatFCFA(grandTotal)}</span>
                </div>
              </div>
            </div>

            {/* Contact info */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4 space-y-3">
              <h3 className="text-xs font-bold text-navy-500 uppercase tracking-wider">Contact du club</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-navy-600 mb-1 block">Nom du responsable *</label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="Nom complet"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-navy-600 mb-1 block">Email *</label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="email@club.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-navy-600 mb-1 block">Téléphone</label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="+237 6XX XXX XXX"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-navy-600 mb-1 block">Notes (optionnel)</label>
                  <input
                    type="text"
                    value={globalNotes}
                    onChange={(e) => setGlobalNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                    placeholder="Informations complémentaires..."
                  />
                </div>
              </div>
            </div>

            {/* Documents required */}
            {(selectedComp.require_licence || selectedComp.require_medical_cert) && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-amber-800">
                  <p className="font-bold mb-1">Documents requis à fournir :</p>
                  {selectedComp.require_licence && <p>• Licences sportives de tous les athlètes inscrits</p>}
                  {selectedComp.require_medical_cert && <p>• Certificats médicaux de moins de 3 mois</p>}
                </div>
              </div>
            )}

            {/* Terms */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-400"
              />
              <span className="text-xs text-navy-600">
                Je certifie que les informations fournies sont exactes et que les athlètes inscrits sont en règle avec la fédération (licences valides, certificats médicaux à jour). J'accepte les conditions d'inscription à cette compétition.
              </span>
            </label>

            {/* Submit */}
            <button
              onClick={handleSubmit}
              disabled={submitting || !termsAccepted || !contactName || !contactEmail}
              className="w-full flex items-center justify-center gap-2 py-3.5 bg-primary-600 hover:bg-primary-700 disabled:bg-navy-200 disabled:text-navy-400 text-white rounded-2xl font-bold text-sm transition-colors shadow-md"
            >
              {submitting ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Soumission en cours...</>
              ) : (
                <><Send className="w-4 h-4" /> Soumettre le dossier d'inscription</>
              )}
            </button>
          </div>
        )}

        {/* ── STEP 5: Success ───────────────────────────────────────────── */}
        {step === 'success' && (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-5">
            <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center shadow-lg">
              <CheckCircle2 className="w-10 h-10 text-green-600" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-navy-900 mb-2">Dossier soumis avec succès !</h2>
              <p className="text-sm text-navy-500 max-w-sm">
                Votre dossier d'inscription a été transmis à l'organisateur. Vous recevrez une confirmation par email une fois le dossier validé.
              </p>
            </div>
            {selectedComp && (
              <div className="bg-white border border-navy-100 rounded-2xl p-4 w-full max-w-sm text-left space-y-1">
                <p className="text-xs text-navy-500 font-semibold uppercase tracking-wider">Récapitulatif</p>
                <p className="font-bold text-navy-900 text-sm">{selectedComp.name}</p>
                <p className="text-xs text-navy-500">{enrolledCategories.length} catégorie{enrolledCategories.length > 1 ? 's' : ''} · {formatFCFA(grandTotal)}</p>
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={handleReset}
                className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-semibold text-sm transition-colors"
              >
                <RefreshCw className="w-4 h-4" /> Nouvelle inscription
              </button>
              <a
                href="/club-competition-registration"
                className="flex items-center gap-2 px-5 py-2.5 bg-white border border-navy-200 hover:bg-navy-50 text-navy-700 rounded-xl font-semibold text-sm transition-colors"
              >
                <FileText className="w-4 h-4" /> Mes dossiers
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
