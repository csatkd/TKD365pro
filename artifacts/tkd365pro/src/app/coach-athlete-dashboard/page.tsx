'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Users, Calendar, BarChart2, Activity, Search, RefreshCw, Shield, ChevronDown, ChevronUp, Swords, Star, Target, Medal, TrendingUp, Clock, CheckCircle2, XCircle, MapPin, Trophy, Zap,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface RosterAthlete {
  id: string;
  athleteId: string;
  name: string;
  belt: string | null;
  club: string | null;
  category: string | null;
  age: number | null;
  gender: string | null;
  status: string | null;
  licenseNo: string | null;
}

interface EventRegistration {
  id: string;
  athleteName: string;
  athleteId: string;
  eventTitle: string;
  eventId: string;
  discipline: string | null;
  eventDate: string | null;
  location: string | null;
  regStatus: string;
  paymentStatus: string | null;
  category: string | null;
}

interface LiveMatchResult {
  id: string;
  athleteName: string;
  competitionTitle: string;
  discipline: string;
  category: string | null;
  rank: number | null;
  totalPoints: number | null;
  medal: string | null;
  publishedAt: string | null;
  competitionDate: string | null;
}

interface DisciplineStats {
  discipline: string;
  totalAthletes: number;
  totalResults: number;
  gold: number;
  silver: number;
  bronze: number;
  avgPoints: number;
  topAthlete: string | null;
}

interface KPIs {
  totalAthletes: number;
  activeRegistrations: number;
  recentResults: number;
  totalMedals: number;
}

type TabKey = 'athletes' | 'registrations' | 'results' | 'stats';

// ─── Constants ────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const DISCIPLINE_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', icon: <Swords size={14} /> },
  poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={14} /> },
  casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <Target size={14} /> },
};

const BELT_STYLE: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700 border border-gray-300',
  jaune:   'bg-yellow-100 text-yellow-800 border border-yellow-300',
  orange:  'bg-orange-100 text-orange-800 border border-orange-300',
  verte:   'bg-green-100 text-green-800 border border-green-300',
  bleue:   'bg-blue-100 text-blue-800 border border-blue-300',
  rouge:   'bg-red-100 text-red-800 border border-red-300',
  '1dan':  'bg-gray-900 text-white border border-gray-700',
  '2dan':  'bg-gray-900 text-white border border-gray-700',
  '3dan':  'bg-gray-900 text-white border border-gray-700',
  '4dan':  'bg-gray-900 text-white border border-gray-700',
};

const REG_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  pending:   { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50',  icon: <Clock size={12} /> },
  approved:  { label: 'Approuvé',   color: 'text-green-700', bg: 'bg-green-50',  icon: <CheckCircle2 size={12} /> },
  rejected:  { label: 'Rejeté',     color: 'text-red-700',   bg: 'bg-red-50',    icon: <XCircle size={12} /> },
  confirmed: { label: 'Confirmé',   color: 'text-blue-700',  bg: 'bg-blue-50',   icon: <CheckCircle2 size={12} /> },
  cancelled: { label: 'Annulé',     color: 'text-gray-600',  bg: 'bg-gray-100',  icon: <XCircle size={12} /> },
};

const MEDAL_CONFIG: Record<string, { label: string; color: string; emoji: string }> = {
  or:     { label: 'Or',     color: 'text-yellow-600', emoji: '🥇' },
  argent: { label: 'Argent', color: 'text-gray-500',   emoji: '🥈' },
  bronze: { label: 'Bronze', color: 'text-amber-700',  emoji: '🥉' },
};

function getBeltStyle(belt: string | null): string {
  if (!belt) return 'bg-gray-100 text-gray-500 border border-gray-200';
  return BELT_STYLE[belt.toLowerCase()] ?? 'bg-gray-100 text-gray-600 border border-gray-300';
}

function formatDate(d: string | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getDisciplineConfig(disc: string | null) {
  if (!disc) return null;
  return DISCIPLINE_CONFIG[disc.toLowerCase()] ?? null;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value, sub, colorClass }: {
  icon: React.ElementType; label: string; value: number | string; sub?: string; colorClass: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${colorClass}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
        <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function DisciplineBadge({ discipline }: { discipline: string | null }) {
  const cfg = getDisciplineConfig(discipline);
  if (!cfg) return <span className="text-xs text-gray-400">—</span>;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function CoachAthleteDashboardPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('athletes');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [roster, setRoster] = useState<RosterAthlete[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [liveResults, setLiveResults] = useState<LiveMatchResult[]>([]);
  const [disciplineStats, setDisciplineStats] = useState<DisciplineStats[]>([]);
  const [kpis, setKpis] = useState<KPIs>({ totalAthletes: 0, activeRegistrations: 0, recentResults: 0, totalMedals: 0 });

  // Filters
  const [athleteSearch, setAthleteSearch] = useState('');
  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState('all');
  const [regDisciplineFilter, setRegDisciplineFilter] = useState('all');
  const [resultSearch, setResultSearch] = useState('');
  const [resultDisciplineFilter, setResultDisciplineFilter] = useState('all');
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetchers ────────────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async () => {
    if (!user) return [];
    let query = supabase
      .from('coach_athlete_roster')
      .select(`id, athlete_id, assigned_at, is_active,
        athlete:athletes(id, name, belt, club, category, age, gender, status, license_no)`)
      .eq('is_active', true)
      .order('assigned_at', { ascending: false });

    if (!isSuperAdmin && profile?.role === 'coach') {
      query = query.eq('coach_id', user.id);
    }

    const { data, error } = await query;
    if (error) { toastError('Erreur chargement roster'); return []; }
    const mapped: RosterAthlete[] = (data || []).map((r: any) => ({
      id: r.id,
      athleteId: r.athlete_id,
      name: r.athlete?.name ?? '—',
      belt: r.athlete?.belt ?? null,
      club: r.athlete?.club ?? null,
      category: r.athlete?.category ?? null,
      age: r.athlete?.age ?? null,
      gender: r.athlete?.gender ?? null,
      status: r.athlete?.status ?? null,
      licenseNo: r.athlete?.license_no ?? null,
    }));
    setRoster(mapped);
    return mapped;
  }, [user, isSuperAdmin, profile?.role]);

  const fetchRegistrations = useCallback(async (rosterData: RosterAthlete[]) => {
    if (rosterData.length === 0) { setRegistrations([]); return; }
    const athleteIds = rosterData.map(a => a.athleteId);
    const athleteLicenses = rosterData.map((a: any) => a.licenseNo).filter(Boolean) as string[];

    // Fetch from kyorugi_registrations
    const { data: kyoData } = await supabase
      .from('kyorugi_registrations')
      .select(`id, athlete_id, status:registration_status, payment_status, created_at,
        competition:competitions(id, title:name, date_start, location),
        athlete:athletes(name)`)
      .in('athlete_id', athleteIds)
      .order('created_at', { ascending: false })
      .limit(50);

    // Fetch from poomsae_registrations
    const { data: pooData } = await supabase
      .from('poomsae_registrations')
      .select(`id, status:registration_status, payment_status, created_at,
        competition:competitions(id, title:name, date_start, location),
        athlete_name, athlete_license`)
      .in('athlete_license', athleteLicenses)
      .order('created_at', { ascending: false })
      .limit(50);

    // Fetch from casse_registrations
    const { data: casseData } = await supabase
      .from('casse_registrations')
      .select(`id, status:registration_status, payment_status, created_at,
        competition:competitions(id, title:name, date_start, location),
        athlete_name, athlete_license`)
      .in('athlete_license', athleteLicenses)
      .order('created_at', { ascending: false })
      .limit(50);

    const mapReg = (items: any[], discipline: string): EventRegistration[] =>
      (items || []).map((r: any) => ({
        id: r.id,
        athleteName: r.athlete?.name ?? r.athlete_name ?? '—',
        athleteId: r.athlete_id,
        eventTitle: r.competition?.title ?? '—',
        eventId: r.competition?.id ?? '',
        discipline,
        eventDate: r.competition?.date_start ?? null,
        location: r.competition?.location ?? null,
        regStatus: r.status ?? 'pending',
        paymentStatus: r.payment_status ?? null,
        category: r.category_id ?? null,
      }));

    const all = [
      ...mapReg(kyoData ?? [], 'kyorugi'),
      ...mapReg(pooData ?? [], 'poomsae'),
      ...mapReg(casseData ?? [], 'casse'),
    ].sort((a, b) => (b.eventDate ?? '').localeCompare(a.eventDate ?? ''));

    setRegistrations(all);
  }, []);

  const fetchLiveResults = useCallback(async (rosterData: RosterAthlete[]) => {
    if (rosterData.length === 0) { setLiveResults([]); return; }
    const athleteNames = rosterData.map(a => a.name);

    const [kyoRes, pooRes, casseRes] = await Promise.all([
      supabase
        .from('kyorugi_final_results')
        .select('id, athlete_name, category:category_name, rank:final_rank, medal, published_at')
        .in('athlete_name', athleteNames)
        .order('published_at', { ascending: false })
        .limit(30),
      supabase
        .from('poomsae_final_results')
        .select('id, athlete_name, category:category_name, rank:final_rank, medal, published_at')
        .in('athlete_name', athleteNames)
        .order('published_at', { ascending: false })
        .limit(30),
      supabase
        .from('casse_final_results')
        .select('id, athlete_name, category:category_name, rank:final_rank, medal, published_at')
        .in('athlete_name', athleteNames)
        .order('published_at', { ascending: false })
        .limit(30),
    ]);

    const mapResult = (items: any[], discipline: string): LiveMatchResult[] =>
      (items || []).map((r: any) => ({
        id: r.id,
        athleteName: r.athlete_name ?? '—',
        competitionTitle: r.competition_title ?? '—',
        discipline,
        category: r.category ?? null,
        rank: r.rank ?? null,
        totalPoints: r.total_points ?? null,
        medal: r.medal ?? null,
        publishedAt: r.published_at ?? null,
        competitionDate: r.competition_date ?? null,
      }));

    const all = [
      ...mapResult(kyoRes.data ?? [], 'kyorugi'),
      ...mapResult(pooRes.data ?? [], 'poomsae'),
      ...mapResult(casseRes.data ?? [], 'casse'),
    ].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));

    setLiveResults(all);
  }, []);

  const computeStats = useCallback((results: LiveMatchResult[], rosterData: RosterAthlete[]) => {
    const disciplines = ['kyorugi', 'poomsae', 'casse'];
    const stats: DisciplineStats[] = disciplines.map(disc => {
      const discResults = results.filter(r => r.discipline === disc);
      const discAthletes = new Set(discResults.map(r => r.athleteName)).size;
      const gold = discResults.filter(r => r.medal === 'or').length;
      const silver = discResults.filter(r => r.medal === 'argent').length;
      const bronze = discResults.filter(r => r.medal === 'bronze').length;
      const pts = discResults.filter(r => r.totalPoints !== null).map(r => r.totalPoints!);
      const avgPoints = pts.length > 0 ? Math.round(pts.reduce((a, b) => a + b, 0) / pts.length) : 0;
      const topResult = discResults.filter(r => r.rank !== null).sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))[0];
      return {
        discipline: disc,
        totalAthletes: discAthletes,
        totalResults: discResults.length,
        gold, silver, bronze,
        avgPoints,
        topAthlete: topResult?.athleteName ?? null,
      };
    });
    setDisciplineStats(stats);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const rosterData = await fetchRoster();
    await Promise.all([
      fetchRegistrations(rosterData),
      fetchLiveResults(rosterData),
    ]);
    setLoading(false);
  }, [fetchRoster, fetchRegistrations, fetchLiveResults]);

  useEffect(() => {
    if (!user || authLoading) return;
    loadAll();
  }, [user, authLoading]);

  useEffect(() => {
    computeStats(liveResults, roster);
  }, [liveResults, roster, computeStats]);

  useEffect(() => {
    const medals = liveResults.filter(r => r.medal).length;
    setKpis({
      totalAthletes: roster.length,
      activeRegistrations: registrations.filter(r => ['pending', 'approved', 'confirmed'].includes(r.regStatus)).length,
      recentResults: liveResults.length,
      totalMedals: medals,
    });
  }, [roster, registrations, liveResults]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────────

  const filteredRoster = roster.filter(a =>
    a.name.toLowerCase().includes(athleteSearch.toLowerCase()) ||
    (a.club ?? '').toLowerCase().includes(athleteSearch.toLowerCase()) ||
    (a.category ?? '').toLowerCase().includes(athleteSearch.toLowerCase())
  );

  const filteredRegistrations = registrations
    .filter(r => regStatusFilter === 'all' || r.regStatus === regStatusFilter)
    .filter(r => regDisciplineFilter === 'all' || r.discipline === regDisciplineFilter)
    .filter(r =>
      r.athleteName.toLowerCase().includes(regSearch.toLowerCase()) ||
      r.eventTitle.toLowerCase().includes(regSearch.toLowerCase())
    );

  const filteredResults = liveResults
    .filter(r => resultDisciplineFilter === 'all' || r.discipline === resultDisciplineFilter)
    .filter(r =>
      r.athleteName.toLowerCase().includes(resultSearch.toLowerCase()) ||
      r.competitionTitle.toLowerCase().includes(resultSearch.toLowerCase())
    );

  // ─── Guard ────────────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center h-96 gap-4">
          <Shield className="w-16 h-16 text-gray-300" />
          <p className="text-gray-500 font-medium">Accès réservé aux coachs</p>
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'athletes',      label: 'Athlètes Assignés',    icon: Users,     count: roster.length },
    { key: 'registrations', label: 'Inscriptions Événements', icon: Calendar, count: registrations.length },
    { key: 'results',       label: 'Résultats Matchs',     icon: Trophy,    count: liveResults.length },
    { key: 'stats',         label: 'Stats par Discipline', icon: BarChart2 },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Zap className="w-6 h-6 text-blue-600" />
              Tableau de Bord Coach
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Suivi athlètes, inscriptions, résultats & progression par discipline
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* KPI Strip */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-gray-100 p-5 h-24 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <KpiCard icon={Users}     label="Athlètes Assignés"    value={kpis.totalAthletes}       sub="dans le roster"          colorClass="bg-blue-100 text-blue-600" />
            <KpiCard icon={Calendar}  label="Inscriptions Actives"  value={kpis.activeRegistrations} sub="en attente / confirmées"  colorClass="bg-violet-100 text-violet-600" />
            <KpiCard icon={Activity}  label="Résultats Enregistrés" value={kpis.recentResults}       sub="toutes disciplines"       colorClass="bg-green-100 text-green-600" />
            <KpiCard icon={Medal}     label="Médailles Totales"     value={kpis.totalMedals}         sub="or, argent, bronze"       colorClass="bg-amber-100 text-amber-600" />
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-gray-200 rounded-xl p-1 mb-6 overflow-x-auto shadow-sm">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
              {tab.count !== undefined && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                  activeTab === tab.key ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-600'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Tab: Athletes ── */}
        {activeTab === 'athletes' && (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher un athlète, club, catégorie..."
                  value={athleteSearch}
                  onChange={e => setAthleteSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-gray-400">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-3" />
                Chargement...
              </div>
            ) : filteredRoster.length === 0 ? (
              <div className="p-12 text-center">
                <Users className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucun athlète dans le roster</p>
                <p className="text-sm text-gray-400 mt-1">Ajoutez des athlètes depuis l'Espace Coach</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {filteredRoster.map(athlete => (
                  <div key={athlete.id} className="hover:bg-gray-50 transition-colors">
                    <div
                      className="flex items-center gap-4 p-4 cursor-pointer"
                      onClick={() => setExpandedAthleteId(expandedAthleteId === athlete.id ? null : athlete.id)}
                    >
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                        {athlete.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-900 truncate">{athlete.name}</p>
                        <p className="text-xs text-gray-500 truncate">{athlete.club ?? '—'} · {athlete.category ?? '—'}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {athlete.belt && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium border capitalize ${getBeltStyle(athlete.belt)}`}>
                            {athlete.belt}
                          </span>
                        )}
                        {athlete.gender && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                            {athlete.gender}
                          </span>
                        )}
                        {expandedAthleteId === athlete.id
                          ? <ChevronUp className="w-4 h-4 text-gray-400" />
                          : <ChevronDown className="w-4 h-4 text-gray-400" />
                        }
                      </div>
                    </div>

                    {expandedAthleteId === athlete.id && (
                      <div className="px-4 pb-4 pt-0">
                        <div className="bg-gray-50 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Âge</p>
                            <p className="font-medium text-gray-800">{athlete.age ?? '—'} ans</p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Licence</p>
                            <p className="font-medium text-gray-800 truncate">{athlete.licenseNo ?? '—'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Statut</p>
                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
                              athlete.status === 'actif' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                            }`}>
                              {athlete.status ?? '—'}
                            </span>
                          </div>
                          <div>
                            <p className="text-xs text-gray-400 mb-1">Résultats récents</p>
                            <p className="font-medium text-gray-800">
                              {liveResults.filter(r => r.athleteName === athlete.name).length} résultat(s)
                            </p>
                          </div>
                        </div>

                        {/* Mini results for this athlete */}
                        {liveResults.filter(r => r.athleteName === athlete.name).length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Derniers résultats</p>
                            <div className="flex flex-wrap gap-2">
                              {liveResults.filter(r => r.athleteName === athlete.name).slice(0, 3).map(res => (
                                <div key={res.id} className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-xs">
                                  <DisciplineBadge discipline={res.discipline} />
                                  <span className="text-gray-700 font-medium truncate max-w-[120px]">{res.competitionTitle}</span>
                                  {res.medal && <span>{MEDAL_CONFIG[res.medal]?.emoji ?? ''}</span>}
                                  {res.rank && <span className="text-gray-500">#{res.rank}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Registrations ── */}
        {activeTab === 'registrations' && (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher athlète ou événement..."
                  value={regSearch}
                  onChange={e => setRegSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={regDisciplineFilter}
                  onChange={e => setRegDisciplineFilter(e.target.value)}
                  className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="all">Toutes disciplines</option>
                  <option value="kyorugi">Kyorugi</option>
                  <option value="poomsae">Poomsae</option>
                  <option value="casse">Casse</option>
                </select>
                <select
                  value={regStatusFilter}
                  onChange={e => setRegStatusFilter(e.target.value)}
                  className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="all">Tous statuts</option>
                  <option value="pending">En attente</option>
                  <option value="approved">Approuvé</option>
                  <option value="confirmed">Confirmé</option>
                  <option value="rejected">Rejeté</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-gray-400">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-3" />
                Chargement...
              </div>
            ) : filteredRegistrations.length === 0 ? (
              <div className="p-12 text-center">
                <Calendar className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucune inscription trouvée</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Événement</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Discipline</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Date</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Lieu</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {filteredRegistrations.map(reg => {
                      const statusCfg = REG_STATUS_CONFIG[reg.regStatus] ?? REG_STATUS_CONFIG.pending;
                      return (
                        <tr key={reg.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                                {reg.athleteName.charAt(0).toUpperCase()}
                              </div>
                              <span className="font-medium text-gray-900 truncate max-w-[120px]">{reg.athleteName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-gray-800 font-medium truncate max-w-[160px] block">{reg.eventTitle}</span>
                          </td>
                          <td className="px-4 py-3">
                            <DisciplineBadge discipline={reg.discipline} />
                          </td>
                          <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{formatDate(reg.eventDate)}</td>
                          <td className="px-4 py-3">
                            {reg.location ? (
                              <span className="flex items-center gap-1 text-gray-600 text-xs">
                                <MapPin className="w-3 h-3" />{reg.location}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}>
                              {statusCfg.icon}
                              {statusCfg.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Live Results ── */}
        {activeTab === 'results' && (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher athlète ou compétition..."
                  value={resultSearch}
                  onChange={e => setResultSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={resultDisciplineFilter}
                onChange={e => setResultDisciplineFilter(e.target.value)}
                className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="all">Toutes disciplines</option>
                <option value="kyorugi">Kyorugi</option>
                <option value="poomsae">Poomsae</option>
                <option value="casse">Casse</option>
              </select>
            </div>

            {loading ? (
              <div className="p-8 text-center text-gray-400">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-3" />
                Chargement...
              </div>
            ) : filteredResults.length === 0 ? (
              <div className="p-12 text-center">
                <Trophy className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucun résultat disponible</p>
                <p className="text-sm text-gray-400 mt-1">Les résultats apparaîtront après publication par le staff</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {filteredResults.map(result => {
                  const medalCfg = result.medal ? MEDAL_CONFIG[result.medal] : null;
                  return (
                    <div key={result.id} className="flex items-center gap-4 p-4 hover:bg-gray-50 transition-colors">
                      {/* Medal / Rank */}
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 bg-gray-50 border border-gray-100">
                        {medalCfg ? (
                          <span className="text-2xl">{medalCfg.emoji}</span>
                        ) : result.rank ? (
                          <span className="text-lg font-bold text-gray-600">#{result.rank}</span>
                        ) : (
                          <Trophy className="w-5 h-5 text-gray-300" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-gray-900">{result.athleteName}</p>
                          <DisciplineBadge discipline={result.discipline} />
                          {result.category && (
                            <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{result.category}</span>
                          )}
                        </div>
                        <p className="text-sm text-gray-600 mt-0.5 truncate">{result.competitionTitle}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{formatDate(result.competitionDate ?? result.publishedAt)}</p>
                      </div>

                      <div className="text-right flex-shrink-0">
                        {result.totalPoints !== null && (
                          <p className="text-lg font-bold text-gray-900">{result.totalPoints}</p>
                        )}
                        {result.rank && (
                          <p className="text-xs text-gray-500">Rang #{result.rank}</p>
                        )}
                        {medalCfg && (
                          <p className={`text-xs font-semibold ${medalCfg.color}`}>{medalCfg.label}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Stats by Discipline ── */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            {/* Discipline stat cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {disciplineStats.map(stat => {
                const cfg = DISCIPLINE_CONFIG[stat.discipline];
                if (!cfg) return null;
                return (
                  <div key={stat.discipline} className={`bg-white rounded-xl border shadow-sm overflow-hidden`}>
                    <div className={`px-5 py-4 border-b ${cfg.bg} ${cfg.border}`}>
                      <div className="flex items-center gap-2">
                        <span className={`${cfg.color}`}>{cfg.icon}</span>
                        <h3 className={`font-bold text-base ${cfg.color}`}>{cfg.label}</h3>
                      </div>
                    </div>
                    <div className="p-5 space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="bg-gray-50 rounded-lg p-3 text-center">
                          <p className="text-2xl font-bold text-gray-900">{stat.totalAthletes}</p>
                          <p className="text-xs text-gray-500 mt-0.5">Athlètes actifs</p>
                        </div>
                        <div className="bg-gray-50 rounded-lg p-3 text-center">
                          <p className="text-2xl font-bold text-gray-900">{stat.totalResults}</p>
                          <p className="text-xs text-gray-500 mt-0.5">Résultats</p>
                        </div>
                      </div>

                      {/* Medals */}
                      <div className="flex items-center justify-around py-2 border-t border-gray-100">
                        <div className="text-center">
                          <p className="text-xl">🥇</p>
                          <p className="text-lg font-bold text-yellow-600">{stat.gold}</p>
                          <p className="text-xs text-gray-400">Or</p>
                        </div>
                        <div className="text-center">
                          <p className="text-xl">🥈</p>
                          <p className="text-lg font-bold text-gray-500">{stat.silver}</p>
                          <p className="text-xs text-gray-400">Argent</p>
                        </div>
                        <div className="text-center">
                          <p className="text-xl">🥉</p>
                          <p className="text-lg font-bold text-amber-700">{stat.bronze}</p>
                          <p className="text-xs text-gray-400">Bronze</p>
                        </div>
                      </div>

                      {/* Avg points */}
                      <div className="flex items-center justify-between text-sm border-t border-gray-100 pt-3">
                        <span className="text-gray-500">Points moyens</span>
                        <span className="font-bold text-gray-900">{stat.avgPoints > 0 ? stat.avgPoints : '—'}</span>
                      </div>

                      {/* Top athlete */}
                      {stat.topAthlete && (
                        <div className="flex items-center gap-2 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                          <TrendingUp className="w-4 h-4 text-amber-600 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-amber-600 font-medium">Meilleur classement</p>
                            <p className="text-sm font-semibold text-gray-900 truncate">{stat.topAthlete}</p>
                          </div>
                        </div>
                      )}

                      {stat.totalResults === 0 && (
                        <p className="text-center text-sm text-gray-400 py-2">Aucun résultat pour cette discipline</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Progress overview table */}
            {liveResults.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100">
                  <h3 className="font-bold text-gray-900 flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-blue-600" />
                    Progression des Athlètes par Discipline
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Athlète</th>
                        <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Kyorugi</th>
                        <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Poomsae</th>
                        <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Casse</th>
                        <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs uppercase tracking-wide">Total Médailles</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {roster.slice(0, 15).map(athlete => {
                        const athleteResults = liveResults.filter(r => r.athleteName === athlete.name);
                        const byDisc = (disc: string) => athleteResults.filter(r => r.discipline === disc);
                        const medals = athleteResults.filter(r => r.medal).length;
                        return (
                          <tr key={athlete.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                                  {athlete.name.charAt(0).toUpperCase()}
                                </div>
                                <span className="font-medium text-gray-900">{athlete.name}</span>
                              </div>
                            </td>
                            {['kyorugi', 'poomsae', 'casse'].map(disc => {
                              const discRes = byDisc(disc);
                              const best = discRes.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))[0];
                              return (
                                <td key={disc} className="px-4 py-3 text-center">
                                  {best ? (
                                    <div className="flex flex-col items-center gap-0.5">
                                      {best.medal && <span className="text-base">{MEDAL_CONFIG[best.medal]?.emoji}</span>}
                                      {best.rank && <span className="text-xs text-gray-500">#{best.rank}</span>}
                                      {!best.medal && !best.rank && <span className="text-xs text-gray-400">{discRes.length} rés.</span>}
                                    </div>
                                  ) : (
                                    <span className="text-gray-300 text-xs">—</span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="px-4 py-3 text-center">
                              {medals > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold border border-amber-200">
                                  <Medal className="w-3 h-3" />{medals}
                                </span>
                              ) : (
                                <span className="text-gray-300 text-xs">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
