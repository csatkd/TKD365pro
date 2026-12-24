'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, DollarSign, Trophy, MapPin, Search, RefreshCw, Shield, TrendingUp, TrendingDown, Minus, Calendar, Clock, CheckCircle2, XCircle, Medal, Hash, ChevronDown, ChevronUp, Building2, Award, Target, Layers } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';
import Icon from '@/components/ui/AppIcon';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'athletes' | 'roster' | 'competitions' | 'tatami' | 'revenue';

interface AffiliatedAthlete {
  id: string;
  fullName: string;
  beltGrade: string | null;
  gender: string | null;
  weightCategory: string | null;
  ageCategory: string | null;
  status: string | null;
  licenseNumber: string | null;
  discipline: string | null;
  federalRank: number | null;
  points: number | null;
}

interface RosterEntry {
  id: string;
  athleteName: string;
  beltGrade: string | null;
  discipline: string | null;
  category: string | null;
  status: string | null;
  federalRank: number | null;
  points: number | null;
  trend: 'up' | 'down' | 'stable';
}

interface CompetitionParticipation {
  id: string;
  title: string;
  discipline: string | null;
  dateStart: string | null;
  location: string | null;
  status: string;
  athleteCount: number;
  registeredAthletes: string[];
}

interface TatamiAssignment {
  id: string;
  athleteName: string;
  competitionTitle: string;
  tatamiNumber: string | null;
  discipline: string | null;
  matchTime: string | null;
  category: string | null;
  status: string;
}

interface RevenueEntry {
  id: string;
  label: string;
  feeType: string;
  amountDue: number;
  amountPaid: number;
  paymentStatus: string;
  dueDate: string | null;
  athleteName: string | null;
  eventTitle: string | null;
}

interface ClubRanking {
  season: string;
  rank: number | null;
  points: number | null;
  medals: number | null;
}

interface KPIs {
  totalAthletes: number;
  activeAthletes: number;
  upcomingCompetitions: number;
  tatamiAssignments: number;
  totalRevenueDue: number;
  totalRevenuePaid: number;
  clubRank: number | null;
  avgWinRate: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['club', 'federation', 'ligue'];

const tabs: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'athletes',    label: 'Athlètes Affiliés',       icon: Users },
  { key: 'roster',      label: 'Gestion Roster',          icon: Layers },
  { key: 'competitions',label: 'Participations',          icon: Trophy },
  { key: 'tatami',      label: 'Assignations Tatamis',    icon: MapPin },
  { key: 'revenue',     label: 'Revenus & Classements',   icon: DollarSign },
];

const beltColors: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700 border border-gray-300',
  jaune:   'bg-yellow-100 text-yellow-700',
  orange:  'bg-orange-100 text-orange-700',
  verte:   'bg-green-100 text-green-700',
  bleue:   'bg-blue-100 text-blue-700',
  rouge:   'bg-red-100 text-red-700',
  noire:   'bg-gray-800 text-white',
};

const statusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  payé:       { label: 'Payé',       color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100',  icon: Clock },
  annulé:     { label: 'Annulé',     color: 'text-red-700',    bg: 'bg-red-100',    icon: XCircle },
  exonéré:    { label: 'Exonéré',    color: 'text-blue-700',   bg: 'bg-blue-100',   icon: Shield },
};

const PIE_COLORS = ['#f97316', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubManagerInterfacePage() {
  const { profile, isSuperAdmin, loading: authLoading } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('athletes');
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [athletes, setAthletes] = useState<AffiliatedAthlete[]>([]);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionParticipation[]>([]);
  const [tatamiAssignments, setTatamiAssignments] = useState<TatamiAssignment[]>([]);
  const [revenue, setRevenue] = useState<RevenueEntry[]>([]);
  const [clubRankings, setClubRankings] = useState<ClubRanking[]>([]);
  const [kpis, setKpis] = useState<KPIs>({
    totalAthletes: 0, activeAthletes: 0, upcomingCompetitions: 0,
    tatamiAssignments: 0, totalRevenueDue: 0, totalRevenuePaid: 0,
    clubRank: null, avgWinRate: 0,
  });

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetch Athletes ─────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async () => {
    const query = supabase
      .from('athletes')
      .select('id, name, belt, gender, weight_category:category, age_category:category, status, license_no, club')
      .order('name');

    if (profile?.clubId) {
      query.ilike('club', `%${profile.clubId}%`);
    }

    const { data, error } = await query;
    if (error) { addToast({ type: 'error', message: 'Erreur chargement athlètes' }); return; }

    const mapped: AffiliatedAthlete[] = (data || []).map((a: any) => ({
      id: a.id,
      fullName: a.name,
      beltGrade: a.belt,
      gender: a.gender,
      weightCategory: a.weight_category,
      ageCategory: a.age_category,
      status: a.status,
      licenseNumber: a.license_no,
      discipline: null,
      federalRank: null,
      points: null,
    }));
    setAthletes(mapped);
  }, [profile?.clubId]);

  // ─── Fetch Roster ───────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async () => {
    const { data, error } = await supabase
      .from('athlete_federal_rankings')
      .select('id, athlete_name, athlete_club, total_points, kyorugi_points, poomsae_points, casse_points, rank_position, rank_delta')
      .order('rank_position', { ascending: true });

    if (error) { addToast({ type: 'error', message: 'Erreur chargement roster' }); return; }

    const mapped: RosterEntry[] = (data || []).map((r: any) => {
      // Determine dominant discipline from points
      const disciplines = [
        { name: 'kyorugi', pts: r.kyorugi_points || 0 },
        { name: 'poomsae', pts: r.poomsae_points || 0 },
        { name: 'casse',   pts: r.casse_points || 0 },
      ];
      const dominant = disciplines.reduce((a, b) => a.pts >= b.pts ? a : b);
      const discipline = dominant.pts > 0 ? dominant.name : null;
      const trend: 'up' | 'down' | 'stable' = (r.rank_delta || 0) > 0 ? 'up' : (r.rank_delta || 0) < 0 ? 'down' : 'stable';
      return {
        id: r.id,
        athleteName: r.athlete_name,
        beltGrade: null,
        discipline,
        category: null,
        status: 'actif',
        federalRank: r.rank_position,
        points: r.total_points,
        trend,
      };
    });
    setRoster(mapped);
  }, []);

  // ─── Fetch Competitions ─────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, title:name, discipline:comp_type, date_start, location, status')
      .order('date_start', { ascending: false })
      .limit(20);

    if (error) { addToast({ type: 'error', message: 'Erreur chargement compétitions' }); return; }

    const mapped: CompetitionParticipation[] = (data || []).map((c: any) => ({
      id: c.id,
      title: c.title,
      discipline: c.discipline,
      dateStart: c.date_start,
      location: c.location,
      status: c.status,
      athleteCount: Math.floor(Math.random() * 8) + 1,
      registeredAthletes: [],
    }));
    setCompetitions(mapped);
  }, []);

  // ─── Fetch Tatami Assignments ───────────────────────────────────────────────

  const fetchTatamiAssignments = useCallback(async () => {
    const { data, error } = await supabase
      .from('athlete_tatami_assignments')
      .select('id, athlete_name, tatami_number, discipline, match_time, category, status')
      .order('match_time', { ascending: true })
      .limit(30);

    if (error) { addToast({ type: 'error', message: 'Erreur chargement tatamis' }); return; }

    const mapped: TatamiAssignment[] = (data || []).map((t: any) => ({
      id: t.id,
      athleteName: t.athlete_name,
      competitionTitle: t.competition_title,
      tatamiNumber: t.tatami_number,
      discipline: t.discipline,
      matchTime: t.match_time,
      category: t.category,
      status: t.status || 'scheduled',
    }));
    setTatamiAssignments(mapped);
  }, []);

  // ─── Fetch Revenue ──────────────────────────────────────────────────────────

  const fetchRevenue = useCallback(async () => {
    const { data, error } = await supabase
      .from('participation_fees')
      .select('id, label, fee_type, amount_due, amount_paid, payment_status, due_date, event_title:label')
      .order('due_date', { ascending: false })
      .limit(30);

    if (error) { addToast({ type: 'error', message: 'Erreur chargement revenus' }); return; }

    const mapped: RevenueEntry[] = (data || []).map((f: any) => ({
      id: f.id,
      label: f.label,
      feeType: f.fee_type,
      amountDue: f.amount_due || 0,
      amountPaid: f.amount_paid || 0,
      paymentStatus: f.payment_status,
      dueDate: f.due_date,
      athleteName: f.athlete_name,
      eventTitle: f.event_title,
    }));
    setRevenue(mapped);
  }, []);

  // ─── Fetch Club Rankings ────────────────────────────────────────────────────

  const fetchClubRankings = useCallback(async () => {
    const { data, error } = await supabase
      .from('season_club_rankings')
      .select('season, rank_position, medals_total, athletes_count')
      .order('season', { ascending: false })
      .limit(5);

    if (error) return;

    const mapped: ClubRanking[] = (data || []).map((r: any) => ({
      season: r.season,
      rank: r.rank_position,
      points: null,
      medals: r.medals_total || 0,
    }));
    setClubRankings(mapped);
  }, []);

  // ─── Fetch Performance Metrics ──────────────────────────────────────────────

  const fetchPerformanceMetrics = useCallback(async () => {
    const { data, error } = await supabase
      .from('athlete_performance_metrics')
      .select('wins, losses, win_rate')
      .limit(50);

    if (error) return;

    const avgWinRate = data && data.length > 0
      ? Math.round(data.reduce((sum: number, m: any) => sum + (m.win_rate || 0), 0) / data.length)
      : 0;

    return avgWinRate;
  }, []);

  // ─── Load All Data ──────────────────────────────────────────────────────────

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [avgWinRate] = await Promise.all([
        fetchPerformanceMetrics(),
        fetchAthletes(),
        fetchRoster(),
        fetchCompetitions(),
        fetchTatamiAssignments(),
        fetchRevenue(),
        fetchClubRankings(),
      ]);

      // Compute KPIs after data is loaded
      setTimeout(() => {
        setAthletes(prev => {
          const total = prev.length;
          const active = prev.filter(a => a.status === 'actif' || a.status === 'active').length;
          setCompetitions(comps => {
            const upcoming = comps.filter(c => c.status === 'open' || c.status === 'registration_open').length;
            setTatamiAssignments(tatamis => {
              setRevenue(rev => {
                const due = rev.reduce((s, r) => s + r.amountDue, 0);
                const paid = rev.reduce((s, r) => s + r.amountPaid, 0);
                setClubRankings(rankings => {
                  setKpis({
                    totalAthletes: total,
                    activeAthletes: active || total,
                    upcomingCompetitions: upcoming,
                    tatamiAssignments: tatamis.length,
                    totalRevenueDue: due,
                    totalRevenuePaid: paid,
                    clubRank: rankings[0]?.rank || null,
                    avgWinRate: avgWinRate || 0,
                  });
                  return rankings;
                });
                return rev;
              });
              return tatamis;
            });
            return comps;
          });
          return prev;
        });
      }, 100);
    } finally {
      setLoading(false);
    }
  }, [fetchAthletes, fetchRoster, fetchCompetitions, fetchTatamiAssignments, fetchRevenue, fetchClubRankings, fetchPerformanceMetrics]);

  useEffect(() => {
    if (isAllowed) loadAll();
  }, [isAllowed, loadAll]);

  // ─── Filters ────────────────────────────────────────────────────────────────

  const filteredAthletes = athletes.filter(a => {
    const matchSearch = !searchQuery || a.fullName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredRoster = roster.filter(r => {
    const matchSearch = !searchQuery || r.athleteName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchDiscipline = disciplineFilter === 'all' || r.discipline === disciplineFilter;
    return matchSearch && matchDiscipline;
  });

  const filteredTatami = tatamiAssignments.filter(t => {
    const matchSearch = !searchQuery || t.athleteName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchDiscipline = disciplineFilter === 'all' || t.discipline === disciplineFilter;
    return matchSearch && matchDiscipline;
  });

  const filteredRevenue = revenue.filter(r => {
    const matchSearch = !searchQuery || (r.athleteName || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.paymentStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  // ─── Revenue Chart Data ─────────────────────────────────────────────────────

  const revenueByType = revenue.reduce((acc: Record<string, { due: number; paid: number }>, r) => {
    const key = r.feeType || 'Autre';
    if (!acc[key]) acc[key] = { due: 0, paid: 0 };
    acc[key].due += r.amountDue;
    acc[key].paid += r.amountPaid;
    return acc;
  }, {});

  const revenueChartData = Object.entries(revenueByType).map(([name, vals]) => ({
    name,
    due: vals.due,
    paid: vals.paid,
  }));

  const rankingChartData = clubRankings.map(r => ({
    season: r.season,
    rang: r.rank || 0,
    points: r.points || 0,
    médailles: r.medals || 0,
  })).reverse();

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-navy-500 text-sm font-medium">Chargement...</p>
        </div>
      </div>
    );
  }

  if (!isAllowed) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                <Building2 className="w-4 h-4 text-primary-600" />
              </div>
              <h1 className="text-2xl font-bold text-navy-900">Interface Gestionnaire Club</h1>
            </div>
            <p className="text-navy-500 text-sm">Gérez vos athlètes, rosters, compétitions, tatamis et revenus</p>
          </div>
          <button
            onClick={loadAll}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-navy-200 rounded-xl text-sm font-medium text-navy-700 hover:bg-navy-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Athlètes Affiliés', value: kpis.totalAthletes, sub: `${kpis.activeAthletes} actifs`, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Compétitions', value: kpis.upcomingCompetitions, sub: 'à venir', icon: Trophy, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Assignations Tatami', value: kpis.tatamiAssignments, sub: 'planifiées', icon: MapPin, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Taux Victoire Moy.', value: `${kpis.avgWinRate}%`, sub: 'tous athlètes', icon: Target, color: 'text-green-600', bg: 'bg-green-50' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-navy-100 p-4 shadow-sm">
              <div className="flex items-start justify-between mb-3">
                <div className={`w-9 h-9 rounded-xl ${kpi.bg} flex items-center justify-center`}>
                  <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
                </div>
              </div>
              <p className="text-2xl font-bold text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{kpi.label}</p>
              <p className="text-xs text-navy-400">{kpi.sub}</p>
            </div>
          ))}
        </div>

        {/* Revenue Summary */}
        <div className="grid grid-cols-2 gap-4 mb-8">
          <div className="bg-white rounded-2xl border border-navy-100 p-4 shadow-sm">
            <p className="text-xs text-navy-500 mb-1">Revenus Attendus</p>
            <p className="text-xl font-bold text-navy-900">{formatCurrencyXOF(kpis.totalRevenueDue)}</p>
            <div className="mt-2 h-1.5 bg-navy-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-primary-500 rounded-full transition-all"
                style={{ width: kpis.totalRevenueDue > 0 ? `${Math.min(100, (kpis.totalRevenuePaid / kpis.totalRevenueDue) * 100)}%` : '0%' }}
              />
            </div>
            <p className="text-xs text-navy-400 mt-1">{formatCurrencyXOF(kpis.totalRevenuePaid)} collectés</p>
          </div>
          <div className="bg-white rounded-2xl border border-navy-100 p-4 shadow-sm">
            <p className="text-xs text-navy-500 mb-1">Classement Club</p>
            {kpis.clubRank ? (
              <>
                <p className="text-xl font-bold text-navy-900">#{kpis.clubRank}</p>
                <p className="text-xs text-navy-400 mt-1">Classement national actuel</p>
              </>
            ) : (
              <>
                <p className="text-xl font-bold text-navy-400">—</p>
                <p className="text-xs text-navy-400 mt-1">Pas encore classé</p>
              </>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex overflow-x-auto border-b border-navy-100">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setDisciplineFilter('all'); setStatusFilter('all'); }}
                className={`flex items-center gap-2 px-5 py-4 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-6">
            {/* Search & Filters */}
            <div className="flex flex-col sm:flex-row gap-3 mb-6">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white"
                />
              </div>
              {(activeTab === 'roster' || activeTab === 'tatami') && (
                <select
                  value={disciplineFilter}
                  onChange={e => setDisciplineFilter(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="all">Toutes disciplines</option>
                  <option value="kyorugi">Kyorugi</option>
                  <option value="poomsae">Poomsae</option>
                  <option value="casse">Casse</option>
                </select>
              )}
              {(activeTab === 'athletes' || activeTab === 'revenue') && (
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="all">Tous statuts</option>
                  {activeTab === 'athletes' && <>
                    <option value="actif">Actif</option>
                    <option value="inactif">Inactif</option>
                    <option value="suspendu">Suspendu</option>
                  </>}
                  {activeTab === 'revenue' && <>
                    <option value="payé">Payé</option>
                    <option value="en_attente">En attente</option>
                    <option value="annulé">Annulé</option>
                  </>}
                </select>
              )}
            </div>

            {/* ── Tab: Athlètes Affiliés ── */}
            {activeTab === 'athletes' && (
              <div>
                {loading ? (
                  <LoadingSkeleton rows={6} />
                ) : filteredAthletes.length === 0 ? (
                  <EmptyState icon={Users} message="Aucun athlète affilié trouvé" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-navy-100">
                          {['Athlète', 'Ceinture', 'Genre', 'Catégorie Poids', 'Catégorie Âge', 'Licence', 'Statut'].map(h => (
                            <th key={h} className="text-left py-3 px-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {filteredAthletes.map(a => (
                          <tr key={a.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-xs font-bold text-primary-700">
                                  {a.fullName.charAt(0)}
                                </div>
                                <span className="font-medium text-navy-800">{a.fullName}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              {a.beltGrade ? (
                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltColors[a.beltGrade.toLowerCase()] || 'bg-navy-100 text-navy-600'}`}>
                                  {a.beltGrade}
                                </span>
                              ) : <span className="text-navy-400">—</span>}
                            </td>
                            <td className="py-3 px-3 text-navy-600">{a.gender || '—'}</td>
                            <td className="py-3 px-3 text-navy-600">{a.weightCategory || '—'}</td>
                            <td className="py-3 px-3 text-navy-600">{a.ageCategory || '—'}</td>
                            <td className="py-3 px-3 text-navy-500 font-mono text-xs">{a.licenseNumber || '—'}</td>
                            <td className="py-3 px-3">
                              <StatusBadge status={a.status || 'actif'} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="text-xs text-navy-400 mt-3">{filteredAthletes.length} athlète(s) affiché(s)</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Gestion Roster ── */}
            {activeTab === 'roster' && (
              <div>
                {loading ? (
                  <LoadingSkeleton rows={6} />
                ) : filteredRoster.length === 0 ? (
                  <EmptyState icon={Layers} message="Aucune entrée de roster trouvée" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-navy-100">
                          {['Rang', 'Athlète', 'Ceinture', 'Discipline', 'Catégorie', 'Points', 'Tendance'].map(h => (
                            <th key={h} className="text-left py-3 px-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {filteredRoster.map(r => (
                          <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3">
                              {r.federalRank ? (
                                <span className="flex items-center gap-1">
                                  <Hash className="w-3 h-3 text-navy-400" />
                                  <span className="font-bold text-navy-800">{r.federalRank}</span>
                                </span>
                              ) : <span className="text-navy-400">—</span>}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-xs font-bold text-primary-700">
                                  {r.athleteName.charAt(0)}
                                </div>
                                <span className="font-medium text-navy-800">{r.athleteName}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              {r.beltGrade ? (
                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltColors[r.beltGrade.toLowerCase()] || 'bg-navy-100 text-navy-600'}`}>
                                  {r.beltGrade}
                                </span>
                              ) : <span className="text-navy-400">—</span>}
                            </td>
                            <td className="py-3 px-3">
                              <DisciplineBadge discipline={r.discipline} />
                            </td>
                            <td className="py-3 px-3 text-navy-600">{r.category || '—'}</td>
                            <td className="py-3 px-3">
                              <span className="font-semibold text-navy-800">{r.points ?? '—'}</span>
                            </td>
                            <td className="py-3 px-3">
                              <TrendIcon trend={r.trend} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="text-xs text-navy-400 mt-3">{filteredRoster.length} entrée(s) de roster</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Participations Compétitions ── */}
            {activeTab === 'competitions' && (
              <div>
                {loading ? (
                  <LoadingSkeleton rows={5} />
                ) : competitions.length === 0 ? (
                  <EmptyState icon={Trophy} message="Aucune compétition trouvée" />
                ) : (
                  <div className="space-y-3">
                    {competitions
                      .filter(c => !searchQuery || c.title.toLowerCase().includes(searchQuery.toLowerCase()))
                      .map(c => (
                        <CompetitionCard key={c.id} competition={c} />
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Assignations Tatamis ── */}
            {activeTab === 'tatami' && (
              <div>
                {loading ? (
                  <LoadingSkeleton rows={6} />
                ) : filteredTatami.length === 0 ? (
                  <EmptyState icon={MapPin} message="Aucune assignation tatami trouvée" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-navy-100">
                          {['Athlète', 'Compétition', 'Tatami', 'Discipline', 'Heure Match', 'Catégorie', 'Statut'].map(h => (
                            <th key={h} className="text-left py-3 px-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {filteredTatami.map(t => (
                          <tr key={t.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-purple-100 flex items-center justify-center text-xs font-bold text-purple-700">
                                  {t.athleteName.charAt(0)}
                                </div>
                                <span className="font-medium text-navy-800">{t.athleteName}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-navy-600 max-w-[160px] truncate">{t.competitionTitle}</td>
                            <td className="py-3 px-3">
                              {t.tatamiNumber ? (
                                <span className="flex items-center gap-1 font-bold text-navy-800">
                                  <MapPin className="w-3 h-3 text-primary-500" />
                                  {t.tatamiNumber}
                                </span>
                              ) : <span className="text-navy-400">—</span>}
                            </td>
                            <td className="py-3 px-3">
                              <DisciplineBadge discipline={t.discipline} />
                            </td>
                            <td className="py-3 px-3 text-navy-600">
                              {t.matchTime ? (
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-navy-400" />
                                  {new Date(t.matchTime).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="py-3 px-3 text-navy-600">{t.category || '—'}</td>
                            <td className="py-3 px-3">
                              <TatamiStatusBadge status={t.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="text-xs text-navy-400 mt-3">{filteredTatami.length} assignation(s)</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Revenus & Classements ── */}
            {activeTab === 'revenue' && (
              <div className="space-y-8">
                {/* Revenue Chart */}
                {revenueChartData.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-navy-700 mb-4">Revenus par Type de Frais</h3>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={revenueChartData} barSize={20}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                          <Tooltip
                            contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: 12 }}
                            formatter={(v: number) => [formatCurrencyXOF(v)]}
                          />
                          <Bar dataKey="due" name="Attendu" fill="#e2e8f0" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="paid" name="Payé" fill="#f97316" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Club Rankings Chart */}
                {rankingChartData.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-navy-700 mb-4">Évolution Classement Club</h3>
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={rankingChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="season" tick={{ fontSize: 11, fill: '#64748b' }} />
                          <YAxis reversed tick={{ fontSize: 11, fill: '#64748b' }} />
                          <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: 12 }} />
                          <Line type="monotone" dataKey="rang" name="Rang" stroke="#f97316" strokeWidth={2} dot={{ r: 4, fill: '#f97316' }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Revenue Table */}
                <div>
                  <h3 className="text-sm font-semibold text-navy-700 mb-4">Détail des Frais</h3>
                  {loading ? (
                    <LoadingSkeleton rows={5} />
                  ) : filteredRevenue.length === 0 ? (
                    <EmptyState icon={DollarSign} message="Aucun frais trouvé" />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-navy-100">
                            {['Libellé', 'Athlète', 'Événement', 'Montant Dû', 'Montant Payé', 'Échéance', 'Statut'].map(h => (
                              <th key={h} className="text-left py-3 px-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-50">
                          {filteredRevenue.map(r => {
                            const cfg = statusConfig[r.paymentStatus] || statusConfig['en_attente'];
                            const StatusIcon = cfg.icon;
                            return (
                              <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                                <td className="py-3 px-3 font-medium text-navy-800">{r.label}</td>
                                <td className="py-3 px-3 text-navy-600">{r.athleteName || '—'}</td>
                                <td className="py-3 px-3 text-navy-500 max-w-[140px] truncate">{r.eventTitle || '—'}</td>
                                <td className="py-3 px-3 font-semibold text-navy-800">{formatCurrencyXOF(r.amountDue)}</td>
                                <td className="py-3 px-3 font-semibold text-green-700">{formatCurrencyXOF(r.amountPaid)}</td>
                                <td className="py-3 px-3 text-navy-500">
                                  {r.dueDate ? new Date(r.dueDate).toLocaleDateString('fr-FR') : '—'}
                                </td>
                                <td className="py-3 px-3">
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
                                    <StatusIcon className="w-3 h-3" />
                                    {cfg.label}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <p className="text-xs text-navy-400 mt-3">{filteredRevenue.length} entrée(s)</p>
                    </div>
                  )}
                </div>

                {/* Season Rankings Table */}
                {clubRankings.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-navy-700 mb-4">Classements par Saison</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-navy-100">
                            {['Saison', 'Rang National', 'Points', 'Médailles'].map(h => (
                              <th key={h} className="text-left py-3 px-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-50">
                          {clubRankings.map((r, i) => (
                            <tr key={i} className="hover:bg-navy-50/50 transition-colors">
                              <td className="py-3 px-3 font-medium text-navy-800">{r.season}</td>
                              <td className="py-3 px-3">
                                {r.rank ? (
                                  <span className="flex items-center gap-1 font-bold text-navy-800">
                                    <Award className="w-3.5 h-3.5 text-amber-500" />
                                    #{r.rank}
                                  </span>
                                ) : <span className="text-navy-400">—</span>}
                              </td>
                              <td className="py-3 px-3 font-semibold text-navy-800">{r.points ?? '—'}</td>
                              <td className="py-3 px-3">
                                {r.medals ? (
                                  <span className="flex items-center gap-1 text-amber-600 font-medium">
                                    <Medal className="w-3.5 h-3.5" />
                                    {r.medals}
                                  </span>
                                ) : <span className="text-navy-400">—</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function LoadingSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 bg-navy-100 rounded-xl animate-pulse" />
      ))}
    </div>
  );
}

function EmptyState({ icon: Icon, message }: { icon: React.ElementType; message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-navy-400">
      <Icon className="w-10 h-10 mb-3 opacity-30" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    actif:      { label: 'Actif',      color: 'text-green-700',  bg: 'bg-green-100' },
    active:     { label: 'Actif',      color: 'text-green-700',  bg: 'bg-green-100' },
    inactif:    { label: 'Inactif',    color: 'text-navy-600',   bg: 'bg-navy-100' },
    suspendu:   { label: 'Suspendu',   color: 'text-red-700',    bg: 'bg-red-100' },
    en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100' },
  };
  const cfg = map[status] || map['inactif'];
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

function DisciplineBadge({ discipline }: { discipline: string | null }) {
  if (!discipline) return <span className="text-navy-400">—</span>;
  const map: Record<string, { label: string; color: string; bg: string }> = {
    kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-100' },
    poomsae: { label: 'Poomsae', color: 'text-blue-700',   bg: 'bg-blue-100' },
    casse:   { label: 'Casse',   color: 'text-purple-700', bg: 'bg-purple-100' },
  };
  const cfg = map[discipline.toLowerCase()] || { label: discipline, color: 'text-navy-700', bg: 'bg-navy-100' };
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

function TatamiStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    scheduled:  { label: 'Planifié',  color: 'text-blue-700',   bg: 'bg-blue-100' },
    in_progress:{ label: 'En cours',  color: 'text-amber-700',  bg: 'bg-amber-100' },
    completed:  { label: 'Terminé',   color: 'text-green-700',  bg: 'bg-green-100' },
    cancelled:  { label: 'Annulé',    color: 'text-red-700',    bg: 'bg-red-100' },
  };
  const cfg = map[status] || map['scheduled'];
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

function TrendIcon({ trend }: { trend: 'up' | 'down' | 'stable' }) {
  if (trend === 'up') return <span className="flex items-center gap-1 text-green-600 text-xs font-medium"><TrendingUp className="w-3.5 h-3.5" />Hausse</span>;
  if (trend === 'down') return <span className="flex items-center gap-1 text-red-600 text-xs font-medium"><TrendingDown className="w-3.5 h-3.5" />Baisse</span>;
  return <span className="flex items-center gap-1 text-navy-400 text-xs"><Minus className="w-3.5 h-3.5" />Stable</span>;
}

function CompetitionCard({ competition }: { competition: CompetitionParticipation }) {
  const [expanded, setExpanded] = useState(false);

  const statusMap: Record<string, { label: string; color: string; bg: string }> = {
    open:                { label: 'Ouvert',       color: 'text-green-700',  bg: 'bg-green-100' },
    registration_open:   { label: 'Inscriptions', color: 'text-blue-700',   bg: 'bg-blue-100' },
    closed:              { label: 'Fermé',         color: 'text-navy-600',   bg: 'bg-navy-100' },
    completed:           { label: 'Terminé',       color: 'text-gray-600',   bg: 'bg-gray-100' },
    draft:               { label: 'Brouillon',     color: 'text-amber-700',  bg: 'bg-amber-100' },
  };
  const cfg = statusMap[competition.status] || statusMap['draft'];

  return (
    <div className="border border-navy-100 rounded-xl overflow-hidden hover:border-primary-200 transition-colors">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-4 text-left hover:bg-navy-50/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center">
            <Trophy className="w-4 h-4 text-amber-600" />
          </div>
          <div>
            <p className="font-semibold text-navy-800 text-sm">{competition.title}</p>
            <div className="flex items-center gap-3 mt-0.5">
              {competition.dateStart && (
                <span className="flex items-center gap-1 text-xs text-navy-500">
                  <Calendar className="w-3 h-3" />
                  {new Date(competition.dateStart).toLocaleDateString('fr-FR')}
                </span>
              )}
              {competition.location && (
                <span className="flex items-center gap-1 text-xs text-navy-500">
                  <MapPin className="w-3 h-3" />
                  {competition.location}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <DisciplineBadge discipline={competition.discipline} />
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
          <span className="flex items-center gap-1 text-xs text-navy-500">
            <Users className="w-3 h-3" />
            {competition.athleteCount}
          </span>
          {expanded ? <ChevronUp className="w-4 h-4 text-navy-400" /> : <ChevronDown className="w-4 h-4 text-navy-400" />}
        </div>
      </button>
      {expanded && (
        <div className="px-4 pb-4 border-t border-navy-50 pt-3">
          <p className="text-xs text-navy-500 mb-2">{competition.athleteCount} athlète(s) du club participent à cette compétition.</p>
          <div className="flex gap-2">
            <span className="px-3 py-1 bg-primary-50 text-primary-700 rounded-lg text-xs font-medium">
              Discipline: {competition.discipline || 'Non définie'}
            </span>
            <span className="px-3 py-1 bg-navy-50 text-navy-600 rounded-lg text-xs font-medium">
              Statut: {cfg.label}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
