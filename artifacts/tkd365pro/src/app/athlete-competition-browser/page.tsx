'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import {
  Trophy, Calendar, MapPin, Users, Search, Filter, Swords, Star, Zap,
  ChevronDown, ChevronUp, Clock, CheckCircle2, AlertCircle, XCircle,
  CreditCard, ExternalLink, Loader2, RefreshCw, Info, Shield, Hash,
  ArrowRight, Tag, Building2, Globe,
} from 'lucide-react';
import Link from '@/lib/next-compat/link';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';

interface Competition {
  id: string;
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  capacity: number | null;
  participants_count: number | null;
  organizer: string | null;
  organizer_level: string | null;
  level: string | null;
  registration_deadline: string | null;
  entry_fee: number | null;
  published: boolean;
  athlete_limit: number | null;
  categories: string[] | null;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_label: string;
  max_participants: number;
  is_active: boolean;
}

interface AthleteRegistration {
  id: string;
  competition_id: string;
  registration_status: string;
  payment_status: string;
  weight_category: string | null;
  age_category: string | null;
  created_at: string;
}

interface RegistrationForm {
  categoryId: string;
  categoryName: string;
  weightCategory: string;
  ageCategory: string;
  gender: string;
  notes: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const COMP_TYPE_CONFIG: Record<CompType, { label: string; color: string; bg: string; border: string; icon: React.ElementType; accent: string; gradient: string }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: Swords, accent: 'bg-red-600', gradient: 'from-red-600 to-red-700' },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: Star, accent: 'bg-violet-600', gradient: 'from-violet-600 to-violet-700' },
  Casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: Zap, accent: 'bg-amber-500', gradient: 'from-amber-500 to-amber-600' },
};

const STATUS_CONFIG: Record<CompStatus, { label: string; color: string; dot: string }> = {
  'à venir':  { label: 'À venir',  color: 'text-blue-700 bg-blue-50 border-blue-200',    dot: 'bg-blue-500' },
  'en cours': { label: 'En cours', color: 'text-emerald-700 bg-emerald-50 border-emerald-200', dot: 'bg-emerald-500' },
  'terminée': { label: 'Terminée', color: 'text-slate-600 bg-slate-100 border-slate-200', dot: 'bg-slate-400' },
};

const REG_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  pending:    { label: 'En attente',       color: 'text-amber-700 bg-amber-50 border-amber-200',   icon: Clock },
  approved:   { label: 'Approuvée',        color: 'text-green-700 bg-green-50 border-green-200',   icon: CheckCircle2 },
  rejected:   { label: 'Rejetée',          color: 'text-red-700 bg-red-50 border-red-200',         icon: XCircle },
  waitlisted: { label: 'Liste d\'attente', color: 'text-blue-700 bg-blue-50 border-blue-200',      icon: Info },
};

const PAY_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700 bg-amber-50 border-amber-200',    icon: AlertCircle },
  'payé':     { label: 'Payé',       color: 'text-green-700 bg-green-50 border-green-200',    icon: CheckCircle2 },
  exonéré:    { label: 'Exonéré',    color: 'text-violet-700 bg-violet-50 border-violet-200', icon: Shield },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

function fmtAmount(n: number | null): string {
  if (n === null || n === undefined) return '—';
  if (n === 0) return 'Gratuit';
  return formatCurrencyXOF(n);
}

function daysUntil(d: string | null): number | null {
  if (!d) return null;
  const diff = new Date(d).getTime() - Date.now();
  return Math.ceil(diff / 86400000);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: CompStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG['à venir'];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function TypeBadge({ type }: { type: CompType }) {
  const cfg = COMP_TYPE_CONFIG[type] ?? COMP_TYPE_CONFIG['Kyorugi'];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteCompetitionBrowserPage() {
  const { profile } = useAuth();
  const supabase = createClient();
  const { addToast, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<Record<string, CompetitionCategory[]>>({});
  const [myRegistrations, setMyRegistrations] = useState<AthleteRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<CompType | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<CompStatus | 'all'>('à venir');

  // UI state
  const [expandedComp, setExpandedComp] = useState<string | null>(null);
  const [registeringComp, setRegisteringComp] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<RegistrationForm>({
    categoryId: '', categoryName: '', weightCategory: '', ageCategory: '', gender: 'H', notes: '',
  });

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Fetch published competitions
      const { data: comps, error: compsErr } = await supabase
        .from('competitions')
        .select('id,name,comp_type,status,date_start,date_end,location,city,capacity,participants_count,organizer,organizer_level,level,registration_deadline,entry_fee,published,athlete_limit,categories')
        .eq('published', true)
        .order('date_start', { ascending: true });

      if (compsErr) throw compsErr;
      setCompetitions(comps ?? []);

      // Fetch categories for all competitions
      if (comps && comps.length > 0) {
        const compIds = comps.map((c: Competition) => c.id);
        const { data: cats } = await supabase
          .from('competition_categories')
          .select('id,competition_id,name,comp_type,gender,age_group,weight_label,max_participants,is_active')
          .in('competition_id', compIds)
          .eq('is_active', true);

        if (cats) {
          const grouped: Record<string, CompetitionCategory[]> = {};
          cats.forEach((cat: CompetitionCategory) => {
            if (!grouped[cat.competition_id]) grouped[cat.competition_id] = [];
            grouped[cat.competition_id].push(cat);
          });
          setCategories(grouped);
        }
      }

      // Fetch athlete's own registrations
      if (profile?.id) {
        const { data: regs } = await supabase
          .from('kyorugi_registrations')
          .select('id,competition_id,registration_status,payment_status,weight_category,age_category,created_at')
          .eq('submitted_by', profile.id);
        setMyRegistrations(regs ?? []);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erreur de chargement';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [supabase, profile?.id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Derived ────────────────────────────────────────────────────────────────

  const filtered = competitions.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.city ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (c.organizer ?? '').toLowerCase().includes(search.toLowerCase());
    const matchType = filterType === 'all' || c.comp_type === filterType;
    const matchStatus = filterStatus === 'all' || c.status === filterStatus;
    return matchSearch && matchType && matchStatus;
  });

  const myRegMap = new Map(myRegistrations.map(r => [r.competition_id, r]));

  // ─── Register ───────────────────────────────────────────────────────────────

  function openRegister(comp: Competition) {
    const cats = categories[comp.id] ?? [];
    setForm({
      categoryId: cats[0]?.id ?? '',
      categoryName: cats[0]?.name ?? '',
      weightCategory: cats[0]?.weight_label ?? '',
      ageCategory: cats[0]?.age_group ?? '',
      gender: 'H',
      notes: '',
    });
    setRegisteringComp(comp.id);
  }

  async function handleRegister(comp: Competition) {
    if (!profile?.id) {
      addToast('Vous devez être connecté pour vous inscrire.', 'error');
      return;
    }
    if (!form.categoryId) {
      addToast('Veuillez sélectionner une catégorie.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      // Resolve athlete id
      let athleteId: string | null = null;
      const { data: athleteRow } = await supabase
        .from('athletes')
        .select('id,name,license_no')
        .or(`license_no.eq.${profile.tkdCode ?? ''},name.ilike.%${profile.fullName ?? ''}%`)
        .limit(1)
        .maybeSingle();
      if (athleteRow) athleteId = athleteRow.id;

      const { error: regErr } = await supabase.from('kyorugi_registrations').insert({
        competition_id: comp.id,
        athlete_id: athleteId,
        athlete_name: profile.fullName ?? profile.email ?? 'Athlète',
        athlete_license: profile.tkdCode ?? '',
        weight_category: form.weightCategory,
        age_category: form.ageCategory,
        athlete_gender: form.gender,
        belt_grade: '',
        registration_status: 'pending',
        payment_status: 'en_attente',
        notes: form.notes,
        submitted_by: profile.id,
      });

      if (regErr) throw regErr;

      // Create participation fee record
      await supabase.from('participation_fees').insert({
        event_id: comp.id,
        athlete_id: athleteId,
        user_id: profile.id,
        fee_type: 'inscription_evenement',
        label: `Inscription — ${comp.name} (${form.categoryName})`,
        amount_due: comp.entry_fee ?? 0,
        amount_paid: 0,
        payment_status: 'en_attente',
      });

      addToast('Inscription soumise avec succès ! En attente de validation.', 'success');
      setRegisteringComp(null);
      fetchData();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erreur lors de l\'inscription';
      addToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-6xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shadow-sm">
              <Trophy size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Compétitions — Espace Athlète
              </h1>
              <p className="text-sm text-slate-500">Parcourez les compétitions planifiées, inscrivez-vous par catégorie et suivez vos paiements</p>
            </div>
          </div>
        </div>

        {/* My Registrations Summary */}
        {myRegistrations.length > 0 && (
          <div className="mb-6 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <Hash size={14} className="text-blue-500" />
                Mes inscriptions ({myRegistrations.length})
              </span>
              <Link href="/athlete-competition-hub" className="text-xs text-blue-600 hover:text-blue-700 flex items-center gap-1 font-medium">
                Voir tout <ArrowRight size={12} />
              </Link>
            </div>
            <div className="divide-y divide-slate-50">
              {myRegistrations.slice(0, 3).map(reg => {
                const comp = competitions.find(c => c.id === reg.competition_id);
                const regCfg = REG_STATUS_CONFIG[reg.registration_status] ?? REG_STATUS_CONFIG.pending;
                const payCfg = PAY_STATUS_CONFIG[reg.payment_status] ?? PAY_STATUS_CONFIG.en_attente;
                const RegIcon = regCfg.icon;
                const PayIcon = payCfg.icon;
                return (
                  <div key={reg.id} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{comp?.name ?? 'Compétition'}</p>
                      <p className="text-xs text-slate-500">{reg.weight_category} · {reg.age_category}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${regCfg.color}`}>
                        <RegIcon size={11} /> {regCfg.label}
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${payCfg.color}`}>
                        <PayIcon size={11} /> {payCfg.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 mb-6">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher une compétition, ville..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-slate-400" />
              <select
                value={filterType}
                onChange={e => setFilterType(e.target.value as CompType | 'all')}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="all">Tous types</option>
                <option value="Kyorugi">Kyorugi</option>
                <option value="Poomsae">Poomsae</option>
                <option value="Casse">Casse</option>
              </select>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value as CompStatus | 'all')}
                className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="all">Tous statuts</option>
                <option value="à venir">À venir</option>
                <option value="en cours">En cours</option>
                <option value="terminée">Terminée</option>
              </select>
              <button
                onClick={fetchData}
                className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 hover:text-slate-700 transition-colors"
                title="Actualiser"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 size={28} className="animate-spin text-blue-500" />
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-center">
            <AlertCircle size={24} className="text-red-500 mx-auto mb-2" />
            <p className="text-red-700 font-medium">{error}</p>
            <button onClick={fetchData} className="mt-3 text-sm text-red-600 hover:text-red-700 underline">Réessayer</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Trophy size={36} className="text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucune compétition trouvée</p>
            <p className="text-slate-400 text-sm mt-1">Modifiez vos filtres ou revenez plus tard</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(comp => {
              const typeCfg = COMP_TYPE_CONFIG[comp.comp_type] ?? COMP_TYPE_CONFIG.Kyorugi;
              const TypeIcon = typeCfg.icon;
              const compCats = categories[comp.id] ?? [];
              const myReg = myRegMap.get(comp.id);
              const isExpanded = expandedComp === comp.id;
              const isRegistering = registeringComp === comp.id;
              const daysLeft = daysUntil(comp.registration_deadline);
              const spotsLeft = comp.athlete_limit ? comp.athlete_limit - (comp.participants_count ?? 0) : null;
              const isFull = spotsLeft !== null && spotsLeft <= 0;
              const deadlinePassed = daysLeft !== null && daysLeft < 0;
              const canRegister = !myReg && !isFull && !deadlinePassed && comp.status !== 'terminée';

              return (
                <div key={comp.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  {/* Card Header */}
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${typeCfg.gradient} flex items-center justify-center shrink-0 shadow-sm`}>
                          <TypeIcon size={20} className="text-white" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h2 className="text-base font-bold text-slate-900 truncate" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                              {comp.name}
                            </h2>
                            <TypeBadge type={comp.comp_type} />
                            <StatusBadge status={comp.status} />
                          </div>
                          <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                            {(comp.date_start || comp.date_end) && (
                              <span className="flex items-center gap-1">
                                <Calendar size={12} />
                                {fmtDate(comp.date_start)}{comp.date_end && comp.date_end !== comp.date_start ? ` — ${fmtDate(comp.date_end)}` : ''}
                              </span>
                            )}
                            {(comp.city || comp.location) && (
                              <span className="flex items-center gap-1">
                                <MapPin size={12} />
                                {[comp.city, comp.location].filter(Boolean).join(', ')}
                              </span>
                            )}
                            {comp.organizer && (
                              <span className="flex items-center gap-1">
                                <Building2 size={12} />
                                {comp.organizer}
                              </span>
                            )}
                            {comp.level && (
                              <span className="flex items-center gap-1">
                                <Globe size={12} />
                                {comp.level}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right side: fee + actions */}
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="text-right">
                          <div className="text-lg font-bold text-slate-900">{fmtAmount(comp.entry_fee)}</div>
                          <div className="text-xs text-slate-400">Frais d'inscription</div>
                        </div>
                        <div className="flex items-center gap-2">
                          {myReg ? (
                            <div className="flex items-center gap-1.5">
                              {(() => {
                                const regCfg = REG_STATUS_CONFIG[myReg.registration_status] ?? REG_STATUS_CONFIG.pending;
                                const RegIcon = regCfg.icon;
                                return (
                                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${regCfg.color}`}>
                                    <RegIcon size={11} /> {regCfg.label}
                                  </span>
                                );
                              })()}
                            </div>
                          ) : canRegister ? (
                            <button
                              onClick={() => openRegister(comp)}
                              className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors shadow-sm"
                            >
                              S'inscrire
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 italic">
                              {isFull ? 'Complet' : deadlinePassed ? 'Clôturé' : comp.status === 'terminée' ? 'Terminée' : ''}
                            </span>
                          )}
                          <button
                            onClick={() => setExpandedComp(isExpanded ? null : comp.id)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                          >
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Quick stats row */}
                    <div className="mt-4 flex flex-wrap gap-3">
                      {comp.registration_deadline && (
                        <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border ${
                          daysLeft !== null && daysLeft <= 3 && daysLeft >= 0
                            ? 'bg-red-50 border-red-200 text-red-700'
                            : daysLeft !== null && daysLeft < 0
                            ? 'bg-slate-50 border-slate-200 text-slate-500' :'bg-amber-50 border-amber-200 text-amber-700'
                        }`}>
                          <Clock size={11} />
                          {daysLeft !== null && daysLeft < 0
                            ? 'Inscriptions clôturées'
                            : daysLeft === 0
                            ? 'Clôture aujourd\'hui'
                            : `Clôture dans ${daysLeft}j — ${fmtDate(comp.registration_deadline)}`}
                        </div>
                      )}
                      {spotsLeft !== null && (
                        <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border ${
                          isFull ? 'bg-red-50 border-red-200 text-red-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}>
                          <Users size={11} />
                          {isFull ? 'Complet' : `${spotsLeft} place${spotsLeft > 1 ? 's' : ''} restante${spotsLeft > 1 ? 's' : ''}`}
                        </div>
                      )}
                      {compCats.length > 0 && (
                        <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border bg-slate-50 border-slate-200 text-slate-600">
                          <Tag size={11} />
                          {compCats.length} catégorie{compCats.length > 1 ? 's' : ''}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* ── Registration Deadline Reminder Banners (J-7 / J-3) ── */}
                  {comp.registration_deadline && daysLeft !== null && daysLeft >= 0 && daysLeft <= 7 && !deadlinePassed && (
                    <div className={`mx-5 mb-4 rounded-lg border px-4 py-3 flex items-start gap-3 ${
                      daysLeft <= 3
                        ? 'bg-red-50 border-red-300' :'bg-amber-50 border-amber-300'
                    }`}>
                      <div className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
                        daysLeft <= 3 ? 'bg-red-100' : 'bg-amber-100'
                      }`}>
                        <Clock size={14} className={daysLeft <= 3 ? 'text-red-600' : 'text-amber-600'} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold ${daysLeft <= 3 ? 'text-red-800' : 'text-amber-800'}`}>
                          {daysLeft === 0
                            ? '⚠️ Clôture des inscriptions aujourd\'hui !'
                            : daysLeft <= 3
                            ? `🔴 Rappel J-${daysLeft} — Clôture des inscriptions imminente`
                            : `🟡 Rappel J-${daysLeft} — Clôture des inscriptions dans ${daysLeft} jour${daysLeft > 1 ? 's' : ''}`}
                        </p>
                        <p className={`text-xs mt-0.5 ${daysLeft <= 3 ? 'text-red-700' : 'text-amber-700'}`}>
                          {myReg
                            ? `Vous êtes inscrit(e). Date limite : ${fmtDate(comp.registration_deadline)}.`
                            : `Inscrivez-vous avant le ${fmtDate(comp.registration_deadline)} pour participer à cette compétition.`}
                        </p>
                      </div>
                      {!myReg && canRegister && (
                        <button
                          onClick={() => openRegister(comp)}
                          className={`shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
                            daysLeft <= 3
                              ? 'bg-red-600 hover:bg-red-700 text-white' :'bg-amber-500 hover:bg-amber-600 text-white'
                          }`}
                        >
                          S'inscrire
                        </button>
                      )}
                    </div>
                  )}

                  {/* Expanded: Categories + Payment + Registration Form */}
                  {isExpanded && (
                    <div className="border-t border-slate-100">
                      {/* Categories */}
                      {compCats.length > 0 && (
                        <div className="px-5 py-4">
                          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Catégories disponibles</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {compCats.map(cat => (
                              <div key={cat.id} className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-lg border border-slate-200">
                                <div>
                                  <p className="text-sm font-medium text-slate-800">{cat.name}</p>
                                  <p className="text-xs text-slate-500">{cat.age_group} · {cat.gender === 'H' ? 'Hommes' : cat.gender === 'F' ? 'Femmes' : 'Mixte'} · {cat.weight_label}</p>
                                </div>
                                <div className="text-right">
                                  <p className="text-xs text-slate-400">{cat.max_participants} max</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Payment Info */}
                      <div className="px-5 py-4 bg-slate-50 border-t border-slate-100">
                        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <CreditCard size={12} />
                          Frais de participation & Paiement
                        </h3>
                        <div className="flex flex-wrap gap-4 items-start">
                          <div className="bg-white rounded-lg border border-slate-200 px-4 py-3 min-w-40">
                            <p className="text-xs text-slate-500 mb-0.5">Montant dû</p>
                            <p className="text-xl font-bold text-slate-900">{fmtAmount(comp.entry_fee)}</p>
                            <p className="text-xs text-slate-400 mt-0.5">par athlète</p>
                          </div>
                          <div className="flex-1 min-w-48">
                            <p className="text-xs text-slate-600 mb-2">
                              Après validation de votre inscription, un lien de paiement vous sera communiqué par la fédération.
                              Vous pouvez également régler directement auprès de votre club ou par virement bancaire.
                            </p>
                            {myReg && (
                              <div className="flex flex-wrap gap-2">
                                <Link
                                  href="/member-invoices"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors"
                                >
                                  <CreditCard size={12} />
                                  Voir mes factures
                                  <ExternalLink size={11} />
                                </Link>
                                <Link
                                  href="/frais-participation"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg border border-slate-200 transition-colors"
                                >
                                  <CreditCard size={12} />
                                  Frais de participation
                                  <ExternalLink size={11} />
                                </Link>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* My Registration Status (if registered) */}
                      {myReg && (
                        <div className="px-5 py-4 border-t border-slate-100">
                          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Mon inscription</h3>
                          <div className="flex flex-wrap gap-3 items-center">
                            {(() => {
                              const regCfg = REG_STATUS_CONFIG[myReg.registration_status] ?? REG_STATUS_CONFIG.pending;
                              const payCfg = PAY_STATUS_CONFIG[myReg.payment_status] ?? PAY_STATUS_CONFIG.en_attente;
                              const RegIcon = regCfg.icon;
                              const PayIcon = payCfg.icon;
                              return (
                                <>
                                  <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                                    <p className="text-xs text-slate-400 mb-1">Statut inscription</p>
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${regCfg.color}`}>
                                      <RegIcon size={11} /> {regCfg.label}
                                    </span>
                                  </div>
                                  <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                                    <p className="text-xs text-slate-400 mb-1">Statut paiement</p>
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${payCfg.color}`}>
                                      <PayIcon size={11} /> {payCfg.label}
                                    </span>
                                  </div>
                                  <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                                    <p className="text-xs text-slate-400 mb-1">Catégorie</p>
                                    <p className="text-sm font-medium text-slate-700">{myReg.weight_category || myReg.age_category || '—'}</p>
                                  </div>
                                  {myReg.payment_status === 'en_attente' && myReg.registration_status === 'approved' && (
                                    <Link
                                      href="/frais-participation"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg transition-colors shadow-sm"
                                    >
                                      <CreditCard size={12} />
                                      Confirmer le paiement
                                      <ExternalLink size={11} />
                                    </Link>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Registration Form */}
                  {isRegistering && (
                    <div className="border-t border-blue-100 bg-blue-50 px-5 py-5">
                      <h3 className="text-sm font-bold text-blue-900 mb-4 flex items-center gap-2">
                        <Trophy size={14} />
                        Inscription — {comp.name}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                        {/* Category selector */}
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Catégorie *</label>
                          {compCats.length > 0 ? (
                            <select
                              value={form.categoryId}
                              onChange={e => {
                                const cat = compCats.find(c => c.id === e.target.value);
                                setForm(f => ({
                                  ...f,
                                  categoryId: e.target.value,
                                  categoryName: cat?.name ?? '',
                                  weightCategory: cat?.weight_label ?? '',
                                  ageCategory: cat?.age_group ?? '',
                                }));
                              }}
                              className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                            >
                              {compCats.map(cat => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.name} — {cat.age_group} · {cat.gender === 'H' ? 'H' : cat.gender === 'F' ? 'F' : 'Mixte'} · {cat.weight_label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              placeholder="Ex: Senior -68kg"
                              value={form.categoryName}
                              onChange={e => setForm(f => ({ ...f, categoryName: e.target.value }))}
                              className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                            />
                          )}
                        </div>

                        {/* Gender */}
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Genre</label>
                          <select
                            value={form.gender}
                            onChange={e => setForm(f => ({ ...f, gender: e.target.value }))}
                            className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                          >
                            <option value="H">Homme</option>
                            <option value="F">Femme</option>
                          </select>
                        </div>

                        {/* Weight category */}
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Catégorie de poids</label>
                          <input
                            type="text"
                            placeholder="Ex: -68kg"
                            value={form.weightCategory}
                            onChange={e => setForm(f => ({ ...f, weightCategory: e.target.value }))}
                            className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                          />
                        </div>

                        {/* Age category */}
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Catégorie d'âge</label>
                          <input
                            type="text"
                            placeholder="Ex: Senior, Junior, Cadet"
                            value={form.ageCategory}
                            onChange={e => setForm(f => ({ ...f, ageCategory: e.target.value }))}
                            className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                          />
                        </div>
                      </div>

                      {/* Notes */}
                      <div className="mb-4">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Notes (optionnel)</label>
                        <textarea
                          rows={2}
                          placeholder="Informations complémentaires..."
                          value={form.notes}
                          onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                          className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white resize-none"
                        />
                      </div>

                      {/* Fee reminder */}
                      {(comp.entry_fee ?? 0) > 0 && (
                        <div className="flex items-start gap-2 mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                          <CreditCard size={14} className="text-amber-600 shrink-0 mt-0.5" />
                          <p className="text-xs text-amber-800">
                            Frais d'inscription : <strong>{fmtAmount(comp.entry_fee)}</strong>. Un lien de confirmation de paiement vous sera envoyé après validation de votre inscription.
                          </p>
                        </div>
                      )}

                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => handleRegister(comp)}
                          disabled={submitting}
                          className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors shadow-sm"
                        >
                          {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                          Confirmer l'inscription
                        </button>
                        <button
                          onClick={() => setRegisteringComp(null)}
                          disabled={submitting}
                          className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 font-medium transition-colors"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
