'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import EventSponsorsPanel from '@/components/EventSponsorsPanel';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Users, Shield, GitBranch, ChevronDown, ChevronRight, Search, RefreshCw, Loader2, Swords, Star, Zap, AlertCircle, CheckCircle, ExternalLink, Tag, BarChart2, ArrowRight, Info, BookOpen, ListChecks, Handshake } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type RuleType = 'eligibility' | 'registration' | 'conduct' | 'weigh_in' | 'bracket' | 'protest' | 'general';

interface Competition {
  id: string;
  name: string;
  comp_type: CompType | null;
  status: CompStatus | null;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  venue: string | null;
  city: string | null;
  capacity: number | null;
  organizer: string | null;
  level: string | null;
  registration_deadline: string | null;
  entry_fee: number | null;
  participants_count: number | null;
  created_at: string;
}

interface CompetitionRule {
  id: string;
  competition_id: string | null;
  rule_type: RuleType;
  title: string;
  description: string;
  is_mandatory: boolean;
  sort_order: number;
  created_at: string;
}

interface CompetitionCategory {
  id: string;
  competition_id: string | null;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
  weight_label: string;
  max_participants: number;
  bracket_type: string;
  is_active: boolean;
  sort_order: number;
  current_participants: number | null;
  weight_class: string | null;
  category_difficulty: string;
}

interface AthleteRegistration {
  id: string;
  competition_id: string;
  athlete_id: string | null;
  athlete_name: string;
  athlete_license: string | null;
  athlete_club: string;
  belt_level: string;
  age_category: string;
  weight_category: string;
  gender: string;
  discipline: Discipline;
  registration_status: RegStatus;
  notes: string;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const COMP_TYPE_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ElementType }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: Swords },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: Star },
  Casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: Zap },
};

const STATUS_CONFIG: Record<string, { label: string; color: string; dot: string }> = {
  'à venir':  { label: 'À venir',  color: 'text-blue-700 bg-blue-50 border-blue-200',     dot: 'bg-blue-500' },
  'en cours': { label: 'En cours', color: 'text-emerald-700 bg-emerald-50 border-emerald-200', dot: 'bg-emerald-500' },
  'terminée': { label: 'Terminée', color: 'text-slate-600 bg-slate-100 border-slate-200',  dot: 'bg-slate-400' },
};

const RULE_TYPE_CONFIG: Record<RuleType, { label: string; color: string; bg: string }> = {
  eligibility:  { label: 'Éligibilité',    color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200' },
  registration: { label: 'Inscription',    color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200' },
  conduct:      { label: 'Conduite',       color: 'text-slate-700',  bg: 'bg-slate-50 border-slate-200' },
  weigh_in:     { label: 'Pesée',          color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200' },
  bracket:      { label: 'Tableau',        color: 'text-emerald-700',bg: 'bg-emerald-50 border-emerald-200' },
  protest:      { label: 'Protestation',   color: 'text-red-700',    bg: 'bg-red-50 border-red-200' },
  general:      { label: 'Général',        color: 'text-gray-700',   bg: 'bg-gray-50 border-gray-200' },
};

const REG_STATUS_CONFIG: Record<RegStatus, { label: string; color: string }> = {
  pending:    { label: 'En attente', color: 'text-amber-700 bg-amber-50 border-amber-200' },
  approved:   { label: 'Approuvé',   color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  rejected:   { label: 'Rejeté',     color: 'text-red-700 bg-red-50 border-red-200' },
  waitlisted: { label: 'Liste d\'attente', color: 'text-blue-700 bg-blue-50 border-blue-200' },
};

const DISCIPLINE_LABELS: Record<Discipline, string> = {
  kyorugi: 'Kyorugi',
  poomsae: 'Poomsae',
  casse:   'Casse',
};

type ActiveTab = 'overview' | 'rules' | 'schedule' | 'teams' | 'sponsors';

// ─── Component ────────────────────────────────────────────────────────────────

export default function EventDetailsPage() {
  const supabase = createClient();
  const { role, isSuperAdmin } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const canManageSponsors = isSuperAdmin || role === 'federation' || role === 'ligue' || role === 'club' || role === 'organisateur';

  // State
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [rules, setRules] = useState<CompetitionRule[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [registrations, setRegistrations] = useState<AthleteRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [searchComp, setSearchComp] = useState('');
  const [searchTeam, setSearchTeam] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [ruleTypeFilter, setRuleTypeFilter] = useState<string>('all');
  const [expandedRules, setExpandedRules] = useState<Set<string>>(new Set());

  // Load competitions list
  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('*')
        .order('date_start', { ascending: false });
      if (error) throw error;
      setCompetitions(data || []);
      if (data && data.length > 0 && !selectedComp) {
        setSelectedComp(data[0]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur chargement compétitions';
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, addToast, selectedComp]);

  // Load details for selected competition
  const loadDetails = useCallback(async (compId: string) => {
    setDetailLoading(true);
    try {
      const [rulesRes, catsRes, regsRes] = await Promise.all([
        supabase.from('competition_rules').select('*').eq('competition_id', compId).order('sort_order'),
        supabase.from('competition_categories').select('*').eq('competition_id', compId).order('sort_order'),
        supabase.from('competition_athlete_registrations').select('*').eq('competition_id', compId).order('created_at', { ascending: false }),
      ]);
      if (rulesRes.error) throw rulesRes.error;
      if (catsRes.error) throw catsRes.error;
      if (regsRes.error) throw regsRes.error;
      setRules(rulesRes.data || []);
      setCategories(catsRes.data || []);
      setRegistrations(regsRes.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur chargement détails';
      addToast(msg, 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [supabase, addToast]);

  useEffect(() => { loadCompetitions(); }, []);

  useEffect(() => {
    if (selectedComp) loadDetails(selectedComp.id);
  }, [selectedComp]);

  // Derived data
  const filteredComps = competitions.filter(c =>
    c.name.toLowerCase().includes(searchComp.toLowerCase()) ||
    (c.city || '').toLowerCase().includes(searchComp.toLowerCase())
  );

  const filteredRules = rules.filter(r =>
    ruleTypeFilter === 'all' || r.rule_type === ruleTypeFilter
  );

  const categoriesByDiscipline = categories.reduce<Record<string, CompetitionCategory[]>>((acc, cat) => {
    const key = cat.comp_type;
    if (!acc[key]) acc[key] = [];
    acc[key].push(cat);
    return acc;
  }, {});

  const filteredRegistrations = registrations.filter(r => {
    const matchDiscipline = disciplineFilter === 'all' || r.discipline === disciplineFilter;
    const matchSearch = !searchTeam ||
      r.athlete_name.toLowerCase().includes(searchTeam.toLowerCase()) ||
      r.athlete_club.toLowerCase().includes(searchTeam.toLowerCase());
    return matchDiscipline && matchSearch;
  });

  const regsByDiscipline = filteredRegistrations.reduce<Record<string, AthleteRegistration[]>>((acc, r) => {
    if (!acc[r.discipline]) acc[r.discipline] = [];
    acc[r.discipline].push(r);
    return acc;
  }, {});

  const toggleRule = (id: string) => {
    setExpandedRules(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const tabs: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
    { key: 'overview', label: 'Vue d\'ensemble', icon: Info },
    { key: 'rules',    label: 'Règlement',       icon: BookOpen },
    { key: 'schedule', label: 'Programme',        icon: Calendar },
    { key: 'teams',    label: 'Équipes & Inscrits', icon: Users },
    ...(canManageSponsors ? [{ key: 'sponsors' as const, label: 'Sponsors', icon: Handshake }] : []),
  ];

  const compTypeConf = selectedComp?.comp_type ? COMP_TYPE_CONFIG[selectedComp.comp_type] : null;
  const statusConf = selectedComp?.status ? STATUS_CONFIG[selectedComp.status] : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Détails Événement</h1>
            <p className="text-sm text-slate-500 mt-0.5">Règlement, programme, équipes & gestion des inscriptions</p>
          </div>
          <button
            onClick={() => { loadCompetitions(); if (selectedComp) loadDetails(selectedComp.id); }}
            className="flex items-center gap-2 px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Actualiser
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">

          {/* Left: Competition Selector */}
          <div className="lg:col-span-1 space-y-3">
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="p-3 border-b border-slate-100">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher..."
                    value={searchComp}
                    onChange={e => setSearchComp(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                </div>
              ) : filteredComps.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-400">Aucune compétition</div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[calc(100vh-280px)] overflow-y-auto">
                  {filteredComps.map(comp => {
                    const conf = comp.comp_type ? COMP_TYPE_CONFIG[comp.comp_type] : null;
                    const Icon = conf?.icon ?? Trophy;
                    const isSelected = selectedComp?.id === comp.id;
                    return (
                      <button
                        key={comp.id}
                        onClick={() => { setSelectedComp(comp); setActiveTab('overview'); }}
                        className={`w-full text-left px-3 py-3 transition-colors ${isSelected ? 'bg-blue-50 border-l-2 border-blue-500' : 'hover:bg-slate-50'}`}
                      >
                        <div className="flex items-start gap-2">
                          <div className={`mt-0.5 p-1.5 rounded-md ${conf?.bg ?? 'bg-slate-100'}`}>
                            <Icon className={`w-3.5 h-3.5 ${conf?.color ?? 'text-slate-600'}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-medium truncate ${isSelected ? 'text-blue-700' : 'text-slate-800'}`}>{comp.name}</p>
                            <p className="text-xs text-slate-400 mt-0.5 truncate">{comp.city || comp.location || '—'}</p>
                            {comp.date_start && (
                              <p className="text-xs text-slate-400">{comp.date_start}</p>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Detail Panel */}
          <div className="lg:col-span-3 space-y-4">
            {!selectedComp ? (
              <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center justify-center py-20 text-center">
                <Trophy className="w-12 h-12 text-slate-200 mb-3" />
                <p className="text-slate-500 font-medium">Sélectionnez une compétition</p>
                <p className="text-sm text-slate-400 mt-1">Choisissez une compétition dans la liste</p>
              </div>
            ) : (
              <>
                {/* Competition Header Card */}
                <div className={`bg-white rounded-xl border ${compTypeConf?.border ?? 'border-slate-200'} p-5`}>
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-start gap-3">
                      {compTypeConf && (
                        <div className={`p-2.5 rounded-xl ${compTypeConf.bg}`}>
                          <compTypeConf.icon className={`w-6 h-6 ${compTypeConf.color}`} />
                        </div>
                      )}
                      <div>
                        <h2 className="text-xl font-bold text-slate-900">{selectedComp.name}</h2>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          {compTypeConf && (
                            <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${compTypeConf.bg} ${compTypeConf.color} ${compTypeConf.border}`}>
                              {compTypeConf.label}
                            </span>
                          )}
                          {statusConf && (
                            <span className={`flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border ${statusConf.color}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${statusConf.dot}`} />
                              {statusConf.label}
                            </span>
                          )}
                          {selectedComp.level && (
                            <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{selectedComp.level}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Action Links */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={`/competition-registration-brackets?comp=${selectedComp.id}`}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Inscriptions
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <Link
                        href={`/bracket-visual-editor?comp=${selectedComp.id}`}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 transition-colors"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                        Brackets
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <Link
                        href={`/live-match-score-recorder?comp=${selectedComp.id}`}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                      >
                        <BarChart2 className="w-3.5 h-3.5" />
                        Scores Live
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>

                  {/* Meta info row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100">
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedComp.date_start || '—'}{selectedComp.date_end && selectedComp.date_end !== selectedComp.date_start ? ` → ${selectedComp.date_end}` : ''}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedComp.venue || selectedComp.location || selectedComp.city || '—'}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <Users className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{selectedComp.participants_count ?? 0} / {selectedComp.capacity ?? '∞'} athlètes</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <Tag className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{selectedComp.entry_fee != null ? formatCurrencyXOF(selectedComp.entry_fee) : 'Gratuit'}</span>
                    </div>
                  </div>
                </div>

                {/* Tabs */}
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="flex border-b border-slate-100 overflow-x-auto">
                    {tabs.map(tab => (
                      <button
                        key={tab.key}
                        onClick={() => setActiveTab(tab.key)}
                        className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                          activeTab === tab.key
                            ? 'border-blue-500 text-blue-600 bg-blue-50/50' :'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <tab.icon className="w-4 h-4" />
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {detailLoading ? (
                    <div className="flex items-center justify-center py-16">
                      <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                    </div>
                  ) : (
                    <div className="p-5">

                      {/* ── Overview Tab ── */}
                      {activeTab === 'overview' && (
                        <div className="space-y-5">
                          {/* Stats row */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {[
                              { label: 'Règles', value: rules.length, icon: BookOpen, color: 'text-blue-600', bg: 'bg-blue-50' },
                              { label: 'Catégories', value: categories.length, icon: ListChecks, color: 'text-violet-600', bg: 'bg-violet-50' },
                              { label: 'Inscrits', value: registrations.length, icon: Users, color: 'text-emerald-600', bg: 'bg-emerald-50' },
                              { label: 'Approuvés', value: registrations.filter(r => r.registration_status === 'approved').length, icon: CheckCircle, color: 'text-amber-600', bg: 'bg-amber-50' },
                            ].map(stat => (
                              <div key={stat.label} className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                                <div className={`inline-flex p-2 rounded-lg ${stat.bg} mb-2`}>
                                  <stat.icon className={`w-4 h-4 ${stat.color}`} />
                                </div>
                                <p className="text-2xl font-bold text-slate-900">{stat.value}</p>
                                <p className="text-xs text-slate-500 mt-0.5">{stat.label}</p>
                              </div>
                            ))}
                          </div>

                          {/* Categories summary */}
                          {categories.length > 0 && (
                            <div>
                              <h3 className="text-sm font-semibold text-slate-700 mb-3">Catégories par discipline</h3>
                              <div className="space-y-3">
                                {Object.entries(categoriesByDiscipline).map(([discipline, cats]) => {
                                  const conf = COMP_TYPE_CONFIG[discipline];
                                  const Icon = conf?.icon ?? Trophy;
                                  return (
                                    <div key={discipline} className={`rounded-xl border p-4 ${conf?.bg ?? 'bg-slate-50'} ${conf?.border ?? 'border-slate-200'}`}>
                                      <div className="flex items-center gap-2 mb-3">
                                        <Icon className={`w-4 h-4 ${conf?.color ?? 'text-slate-600'}`} />
                                        <span className={`text-sm font-semibold ${conf?.color ?? 'text-slate-700'}`}>{conf?.label ?? discipline} — {cats.length} catégorie{cats.length > 1 ? 's' : ''}</span>
                                      </div>
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {cats.map(cat => (
                                          <div key={cat.id} className="bg-white rounded-lg px-3 py-2 border border-white/80 flex items-center justify-between">
                                            <div>
                                              <p className="text-sm font-medium text-slate-800">{cat.name}</p>
                                              <p className="text-xs text-slate-400">{cat.age_group} · {cat.gender} · {cat.weight_label || `${cat.weight_min}–${cat.weight_max} kg`}</p>
                                            </div>
                                            <div className="text-right">
                                              <p className="text-xs font-medium text-slate-700">{cat.current_participants ?? 0}/{cat.max_participants}</p>
                                              <p className="text-xs text-slate-400">inscrits</p>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Quick links */}
                          <div>
                            <h3 className="text-sm font-semibold text-slate-700 mb-3">Accès rapide</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {[
                                { href: '/competition-registration-brackets', label: 'Gérer les inscriptions', desc: 'Approuver, rejeter, gérer les dossiers', icon: Users, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
                                { href: '/bracket-visual-editor', label: 'Éditeur de brackets', desc: 'Créer et modifier les tableaux', icon: GitBranch, color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200' },
                                { href: '/live-match-score-recorder', label: 'Saisie scores live', desc: 'Enregistrer les résultats en direct', icon: BarChart2, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                                { href: '/referee-judge-assignments', label: 'Arbitres & Juges', desc: 'Assignations et disponibilités', icon: Shield, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
                              ].map(link => (
                                <Link
                                  key={link.href}
                                  href={link.href}
                                  className={`flex items-center gap-3 p-4 rounded-xl border ${link.border} ${link.bg} hover:opacity-80 transition-opacity group`}
                                >
                                  <div className="p-2 bg-white rounded-lg shadow-sm">
                                    <link.icon className={`w-5 h-5 ${link.color}`} />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className={`text-sm font-semibold ${link.color}`}>{link.label}</p>
                                    <p className="text-xs text-slate-500 mt-0.5">{link.desc}</p>
                                  </div>
                                  <ArrowRight className={`w-4 h-4 ${link.color} opacity-0 group-hover:opacity-100 transition-opacity`} />
                                </Link>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* ── Rules Tab ── */}
                      {activeTab === 'rules' && (
                        <div className="space-y-4">
                          {/* Filter */}
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm text-slate-500">Filtrer :</span>
                            {(['all', 'eligibility', 'registration', 'conduct', 'weigh_in', 'bracket', 'protest', 'general'] as const).map(type => (
                              <button
                                key={type}
                                onClick={() => setRuleTypeFilter(type)}
                                className={`px-3 py-1 text-xs font-medium rounded-full border transition-colors ${
                                  ruleTypeFilter === type
                                    ? 'bg-blue-600 text-white border-blue-600' :'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                {type === 'all' ? 'Tous' : RULE_TYPE_CONFIG[type as RuleType].label}
                              </button>
                            ))}
                          </div>

                          {filteredRules.length === 0 ? (
                            <div className="text-center py-12">
                              <BookOpen className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                              <p className="text-slate-500 font-medium">Aucune règle définie</p>
                              <p className="text-sm text-slate-400 mt-1">Le règlement de cette compétition n'a pas encore été saisi.</p>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {filteredRules.map(rule => {
                                const conf = RULE_TYPE_CONFIG[rule.rule_type];
                                const isExpanded = expandedRules.has(rule.id);
                                return (
                                  <div key={rule.id} className={`rounded-xl border ${conf.bg} overflow-hidden`}>
                                    <button
                                      onClick={() => toggleRule(rule.id)}
                                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:opacity-80 transition-opacity"
                                    >
                                      <div className="flex items-center gap-2 flex-1 min-w-0">
                                        {rule.is_mandatory ? (
                                          <AlertCircle className={`w-4 h-4 shrink-0 ${conf.color}`} />
                                        ) : (
                                          <Info className={`w-4 h-4 shrink-0 ${conf.color}`} />
                                        )}
                                        <span className={`text-sm font-semibold ${conf.color} truncate`}>{rule.title}</span>
                                        <span className={`text-xs px-2 py-0.5 rounded-full border ${conf.bg} ${conf.color} shrink-0`}>{conf.label}</span>
                                        {rule.is_mandatory && (
                                          <span className="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200 shrink-0">Obligatoire</span>
                                        )}
                                      </div>
                                      {isExpanded ? (
                                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                      )}
                                    </button>
                                    {isExpanded && rule.description && (
                                      <div className="px-4 pb-4">
                                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{rule.description}</p>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* ── Schedule Tab ── */}
                      {activeTab === 'schedule' && (
                        <div className="space-y-5">
                          {categories.length === 0 ? (
                            <div className="text-center py-12">
                              <Calendar className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                              <p className="text-slate-500 font-medium">Aucune catégorie définie</p>
                              <p className="text-sm text-slate-400 mt-1">Le programme sera disponible une fois les catégories créées.</p>
                            </div>
                          ) : (
                            Object.entries(categoriesByDiscipline).map(([discipline, cats]) => {
                              const conf = COMP_TYPE_CONFIG[discipline];
                              const Icon = conf?.icon ?? Trophy;
                              return (
                                <div key={discipline}>
                                  <div className="flex items-center gap-2 mb-3">
                                    <div className={`p-1.5 rounded-lg ${conf?.bg ?? 'bg-slate-100'}`}>
                                      <Icon className={`w-4 h-4 ${conf?.color ?? 'text-slate-600'}`} />
                                    </div>
                                    <h3 className={`text-base font-bold ${conf?.color ?? 'text-slate-700'}`}>{conf?.label ?? discipline}</h3>
                                    <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{cats.length} catégorie{cats.length > 1 ? 's' : ''}</span>
                                  </div>

                                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                                    <table className="w-full text-sm">
                                      <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200">
                                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Groupe d'âge</th>
                                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Genre</th>
                                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Poids</th>
                                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Format</th>
                                          <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Inscrits</th>
                                          <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Difficulté</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {cats.map((cat, idx) => (
                                          <tr key={cat.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                                            <td className="px-4 py-3 font-medium text-slate-800">{cat.name}</td>
                                            <td className="px-4 py-3 text-slate-600">{cat.age_group}</td>
                                            <td className="px-4 py-3 text-slate-600">{cat.gender}</td>
                                            <td className="px-4 py-3 text-slate-600">{cat.weight_label || `${cat.weight_min}–${cat.weight_max} kg`}</td>
                                            <td className="px-4 py-3">
                                              <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                                                {cat.bracket_type === 'single_elimination' ? 'Élim. directe' :
                                                 cat.bracket_type === 'double_elimination' ? 'Double élim.' :
                                                 cat.bracket_type === 'round_robin' ? 'Round-robin' : cat.bracket_type}
                                              </span>
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                              <span className={`text-sm font-semibold ${(cat.current_participants ?? 0) >= cat.max_participants ? 'text-red-600' : 'text-emerald-600'}`}>
                                                {cat.current_participants ?? 0}
                                              </span>
                                              <span className="text-slate-400">/{cat.max_participants}</span>
                                            </td>
                                            <td className="px-4 py-3">
                                              <span className="text-xs capitalize text-slate-500">{cat.category_difficulty}</span>
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}

                      {/* ── Teams Tab ── */}
                      {activeTab === 'teams' && (
                        <div className="space-y-4">
                          {/* Filters */}
                          <div className="flex items-center gap-3 flex-wrap">
                            <div className="relative flex-1 min-w-48">
                              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                              <input
                                type="text"
                                placeholder="Rechercher athlète ou club..."
                                value={searchTeam}
                                onChange={e => setSearchTeam(e.target.value)}
                                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                            <select
                              value={disciplineFilter}
                              onChange={e => setDisciplineFilter(e.target.value)}
                              className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                            >
                              <option value="all">Toutes disciplines</option>
                              <option value="kyorugi">Kyorugi</option>
                              <option value="poomsae">Poomsae</option>
                              <option value="casse">Casse</option>
                            </select>
                          </div>

                          {/* Summary badges */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {(['pending', 'approved', 'rejected', 'waitlisted'] as RegStatus[]).map(status => {
                              const count = filteredRegistrations.filter(r => r.registration_status === status).length;
                              if (count === 0) return null;
                              const conf = REG_STATUS_CONFIG[status];
                              return (
                                <span key={status} className={`text-xs font-medium px-2.5 py-1 rounded-full border ${conf.color}`}>
                                  {conf.label} : {count}
                                </span>
                              );
                            })}
                            {filteredRegistrations.length > 0 && (
                              <span className="text-xs text-slate-500 ml-1">{filteredRegistrations.length} inscrit{filteredRegistrations.length > 1 ? 's' : ''} au total</span>
                            )}
                          </div>

                          {filteredRegistrations.length === 0 ? (
                            <div className="text-center py-12">
                              <Users className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                              <p className="text-slate-500 font-medium">Aucun inscrit trouvé</p>
                              <p className="text-sm text-slate-400 mt-1">Aucune inscription ne correspond aux filtres sélectionnés.</p>
                            </div>
                          ) : (
                            <div className="space-y-5">
                              {Object.entries(regsByDiscipline).map(([discipline, regs]) => {
                                const conf = COMP_TYPE_CONFIG[discipline.charAt(0).toUpperCase() + discipline.slice(1)] ??
                                             { label: DISCIPLINE_LABELS[discipline as Discipline] ?? discipline, color: 'text-slate-700', bg: 'bg-slate-50', border: 'border-slate-200', icon: Trophy };
                                const Icon = conf.icon;
                                return (
                                  <div key={discipline}>
                                    <div className="flex items-center gap-2 mb-3">
                                      <div className={`p-1.5 rounded-lg ${conf.bg}`}>
                                        <Icon className={`w-4 h-4 ${conf.color}`} />
                                      </div>
                                      <h3 className={`text-sm font-bold ${conf.color}`}>{DISCIPLINE_LABELS[discipline as Discipline] ?? discipline}</h3>
                                      <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{regs.length} inscrit{regs.length > 1 ? 's' : ''}</span>
                                    </div>

                                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                                      <table className="w-full text-sm">
                                        <thead>
                                          <tr className="bg-slate-50 border-b border-slate-200">
                                            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                                            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                                            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Ceinture</th>
                                            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                                            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Poids</th>
                                            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {regs.map((reg, idx) => {
                                            const statusConf = REG_STATUS_CONFIG[reg.registration_status];
                                            return (
                                              <tr key={reg.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                                                <td className="px-4 py-3">
                                                  <p className="font-medium text-slate-800">{reg.athlete_name}</p>
                                                  {reg.athlete_license && <p className="text-xs text-slate-400">{reg.athlete_license}</p>}
                                                </td>
                                                <td className="px-4 py-3 text-slate-600">{reg.athlete_club || '—'}</td>
                                                <td className="px-4 py-3 text-slate-600 capitalize">{reg.belt_level}</td>
                                                <td className="px-4 py-3 text-slate-600">{reg.age_category || '—'}</td>
                                                <td className="px-4 py-3 text-slate-600">{reg.weight_category || '—'}</td>
                                                <td className="px-4 py-3">
                                                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statusConf.color}`}>
                                                    {statusConf.label}
                                                  </span>
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {activeTab === 'sponsors' && selectedComp && (
                        <EventSponsorsPanel
                          eventType="competition"
                          eventId={selectedComp.id}
                          eventName={selectedComp.name}
                          canManage={canManageSponsors}
                        />
                      )}

                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
