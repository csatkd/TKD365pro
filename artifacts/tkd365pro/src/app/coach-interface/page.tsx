'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Trophy, MapPin, BarChart2, Search, RefreshCw, Shield, ChevronDown, ChevronUp, Swords, Star, Target, Activity, Calendar, Clock, CheckCircle2, XCircle, TrendingUp, Medal, Layers, Hash, UserCheck, Dumbbell,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'teams' | 'roster' | 'schedule' | 'tatami' | 'metrics';

interface TeamAthlete {
  id: string;
  athleteId: string;
  name: string;
  licenseNo: string | null;
  club: string | null;
  belt: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  status: string | null;
  discipline: string | null;
  federalRank: number | null;
  points: number | null;
  assignedAt: string;
}

interface CompetitionSchedule {
  id: string;
  title: string;
  discipline: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  location: string | null;
  status: string;
  athleteCount: number;
  registrationStatus: string;
}

interface TatamiAssignment {
  id: string;
  athleteName: string;
  athleteId: string;
  competitionTitle: string;
  tatamiNumber: string | null;
  discipline: string | null;
  matchTime: string | null;
  category: string | null;
  status: string;
}

interface PerformanceMetric {
  athleteId: string;
  athleteName: string;
  belt: string | null;
  discipline: string | null;
  wins: number;
  losses: number;
  totalMatches: number;
  winRate: number;
  federalRank: number | null;
  points: number | null;
  trend: 'up' | 'down' | 'stable';
}

interface DashboardKPIs {
  totalAthletes: number;
  activeCompetitions: number;
  tatamiAssignments: number;
  avgWinRate: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const beltColors: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700 border border-gray-300',
  jaune: 'bg-yellow-100 text-yellow-800 border border-yellow-300',
  orange: 'bg-orange-100 text-orange-800 border border-orange-300',
  verte: 'bg-green-100 text-green-800 border border-green-300',
  bleue: 'bg-blue-100 text-blue-800 border border-blue-300',
  rouge: 'bg-red-100 text-red-800 border border-red-300',
  '1dan': 'bg-gray-900 text-white border border-gray-700',
  '2dan': 'bg-gray-900 text-white border border-gray-700',
  '3dan': 'bg-gray-900 text-white border border-gray-700',
  '4dan': 'bg-gray-900 text-white border border-gray-700',
};

const disciplineConfig: Record<string, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  Kyorugi: { icon: Swords, color: 'text-red-600', bg: 'bg-red-50', label: 'Kyorugi' },
  Poomsae: { icon: Star, color: 'text-purple-600', bg: 'bg-purple-50', label: 'Poomsae' },
  Cassé: { icon: Target, color: 'text-orange-600', bg: 'bg-orange-50', label: 'Casse' },
  Mixte: { icon: Activity, color: 'text-indigo-600', bg: 'bg-indigo-50', label: 'Mixte' },
};

const compStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  brouillon: { label: 'Brouillon', color: 'text-gray-600', bg: 'bg-gray-100', icon: Clock },
  publié: { label: 'Publié', color: 'text-green-700', bg: 'bg-green-100', icon: CheckCircle2 },
  en_cours: { label: 'En cours', color: 'text-blue-700', bg: 'bg-blue-100', icon: Activity },
  terminé: { label: 'Terminé', color: 'text-slate-600', bg: 'bg-slate-100', icon: CheckCircle2 },
  annulé: { label: 'Annulé', color: 'text-red-700', bg: 'bg-red-100', icon: XCircle },
  inscriptions_ouvertes: { label: 'Inscriptions ouvertes', color: 'text-teal-700', bg: 'bg-teal-100', icon: CheckCircle2 },
};

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value, sub, accent }: {
  icon: React.ElementType; label: string; value: number | string; sub?: string; accent: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-all duration-200">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-gray-900 leading-tight tabular-nums">{value}</p>
        <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function DisciplineBadge({ discipline }: { discipline: string | null }) {
  if (!discipline) return <span className="text-gray-400 text-xs">—</span>;
  const cfg = disciplineConfig[discipline] ?? disciplineConfig['Mixte'];
  const DIcon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      <DIcon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function WinRateBar({ rate }: { rate: number }) {
  const color = rate >= 70 ? 'bg-green-500' : rate >= 50 ? 'bg-amber-500' : 'bg-red-400';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${rate}%` }} />
      </div>
      <span className="text-xs font-semibold text-gray-700 w-10 text-right">{rate}%</span>
    </div>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function CoachInterfacePage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('teams');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data
  const [roster, setRoster] = useState<TeamAthlete[]>([]);
  const [schedule, setSchedule] = useState<CompetitionSchedule[]>([]);
  const [tatamiAssignments, setTatamiAssignments] = useState<TatamiAssignment[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetric[]>([]);
  const [kpis, setKpis] = useState<DashboardKPIs>({ totalAthletes: 0, activeCompetitions: 0, tatamiAssignments: 0, avgWinRate: 0 });

  // Filters
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterDiscipline, setRosterDiscipline] = useState('all');
  const [rosterBelt, setRosterBelt] = useState('all');
  const [scheduleSearch, setScheduleSearch] = useState('');
  const [scheduleDiscipline, setScheduleDiscipline] = useState('all');
  const [tatamiSearch, setTatamiSearch] = useState('');
  const [metricsDiscipline, setMetricsDiscipline] = useState('all');
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetchers ────────────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async () => {
    if (!user) return [];
    let query = supabase
      .from('coach_athlete_roster')
      .select(`id, athlete_id, assigned_at, is_active,
        athlete:athletes(id, name, license_no, club, belt, age, gender, category, weight, status)`)
      .eq('is_active', true)
      .order('assigned_at', { ascending: false });

    if (!isSuperAdmin && profile?.role === 'coach') {
      query = query.eq('coach_id', user.id);
    }

    const { data: rosterData } = await query;
    const athleteIds = (rosterData || []).map((r: any) => r.athlete_id).filter(Boolean);

    let rankMap: Record<string, { rank: number; discipline: string; points: number }> = {};
    if (athleteIds.length > 0) {
      const { data: rankData } = await supabase
        .from('athlete_federal_rankings')
        .select('athlete_id, rank_position, total_points')
        .in('athlete_id', athleteIds)
        .order('rank_position', { ascending: true });
      (rankData || []).forEach((r: any) => {
        if (!rankMap[r.athlete_id]) {
          rankMap[r.athlete_id] = { rank: r.rank_position, discipline: r.discipline, points: r.total_points };
        }
      });
    }

    const mapped: TeamAthlete[] = (rosterData || []).map((r: any) => ({
      id: r.id,
      athleteId: r.athlete_id,
      name: r.athlete?.name ?? '—',
      licenseNo: r.athlete?.license_no ?? null,
      club: r.athlete?.club ?? null,
      belt: r.athlete?.belt ?? null,
      age: r.athlete?.age ?? null,
      gender: r.athlete?.gender ?? null,
      category: r.athlete?.category ?? null,
      weight: r.athlete?.weight ?? null,
      status: r.athlete?.status ?? null,
      discipline: rankMap[r.athlete_id]?.discipline ?? null,
      federalRank: rankMap[r.athlete_id]?.rank ?? null,
      points: rankMap[r.athlete_id]?.points ?? null,
      assignedAt: r.assigned_at,
    }));
    setRoster(mapped);
    return mapped;
  }, [user, isSuperAdmin, profile?.role]);

  const fetchSchedule = useCallback(async (rosterData: TeamAthlete[]) => {
    const athleteIds = rosterData.map(a => a.athleteId);
    if (athleteIds.length === 0) { setSchedule([]); return; }

    // Fetch competitions where roster athletes are registered
    const { data: kyoRegs } = await supabase
      .from('kyorugi_registrations')
      .select('competition_id, status:registration_status')
      .in('athlete_id', athleteIds);

    const { data: compData } = await supabase
      .from('competitions')
      .select('id, title:name, discipline:comp_type, date_start, date_end, location, status')
      .order('date_start', { ascending: true })
      .limit(30);

    const regCompIds = new Set((kyoRegs || []).map((r: any) => r.competition_id));

    const mapped: CompetitionSchedule[] = (compData || []).map((c: any) => ({
      id: c.id,
      title: c.title ?? '—',
      discipline: c.discipline ?? null,
      dateStart: c.date_start ?? null,
      dateEnd: c.date_end ?? null,
      location: c.location ?? null,
      status: c.status ?? 'brouillon',
      athleteCount: rosterData.filter(a => regCompIds.has(c.id)).length,
      registrationStatus: regCompIds.has(c.id) ? 'inscrit' : 'non_inscrit',
    }));
    setSchedule(mapped);
  }, []);

  const fetchTatamiAssignments = useCallback(async (rosterData: TeamAthlete[]) => {
    const athleteIds = rosterData.map(a => a.athleteId);
    if (athleteIds.length === 0) { setTatamiAssignments([]); return; }

    const { data } = await supabase
      .from('athlete_tatami_assignments')
      .select(`id, tatami_number, discipline, match_time, category, status,
        competition:competitions(title:name)`)
      .in('athlete_name', rosterData.map(a => a.name))
      .order('match_time', { ascending: true })
      .limit(50);

    const athleteMap: Record<string, string> = {};
    rosterData.forEach(a => { athleteMap[a.athleteId] = a.name; });

    const mapped: TatamiAssignment[] = (data || []).map((d: any) => ({
      id: d.id,
      athleteId: d.athlete_id,
      athleteName: athleteMap[d.athlete_id] ?? '—',
      competitionTitle: d.competition?.title ?? '—',
      tatamiNumber: d.tatami_number ?? null,
      discipline: d.discipline ?? null,
      matchTime: d.match_time ?? null,
      category: d.category ?? null,
      status: d.status ?? 'planifié',
    }));
    setTatamiAssignments(mapped);
  }, []);

  const fetchMetrics = useCallback(async (rosterData: TeamAthlete[]) => {
    const athleteIds = rosterData.map(a => a.athleteId);
    if (athleteIds.length === 0) { setMetrics([]); return; }

    const { data: perfData } = await supabase
      .from('athlete_performance_metrics')
      .select('athlete_id, wins, losses, total_matches, win_rate, discipline, trend')
      .in('athlete_id', athleteIds);

    const perfMap: Record<string, any> = {};
    (perfData || []).forEach((p: any) => { perfMap[p.athlete_id] = p; });

    const mapped: PerformanceMetric[] = rosterData.map(a => {
      const perf = perfMap[a.athleteId];
      return {
        athleteId: a.athleteId,
        athleteName: a.name,
        belt: a.belt,
        discipline: perf?.discipline ?? a.discipline,
        wins: perf?.wins ?? 0,
        losses: perf?.losses ?? 0,
        totalMatches: perf?.total_matches ?? 0,
        winRate: perf?.win_rate ?? 0,
        federalRank: a.federalRank,
        points: a.points,
        trend: perf?.trend ?? 'stable',
      };
    });
    setMetrics(mapped);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const rosterData = await fetchRoster();
    if (rosterData) {
      await Promise.all([
        fetchSchedule(rosterData),
        fetchTatamiAssignments(rosterData),
        fetchMetrics(rosterData),
      ]);
    }
    setLoading(false);
  }, [fetchRoster, fetchSchedule, fetchTatamiAssignments, fetchMetrics]);

  useEffect(() => {
    if (!user || authLoading) return;
    loadAll();
  }, [user, authLoading]);

  // Update KPIs
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    const activeComps = schedule.filter(c => c.dateStart && c.dateStart >= today).length;
    const avgWin = metrics.length > 0
      ? Math.round(metrics.reduce((sum, m) => sum + m.winRate, 0) / metrics.length)
      : 0;
    setKpis({
      totalAthletes: roster.length,
      activeCompetitions: activeComps,
      tatamiAssignments: tatamiAssignments.length,
      avgWinRate: avgWin,
    });
  }, [roster, schedule, tatamiAssignments, metrics]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
    toastSuccess('Données actualisées');
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────────

  const filteredRoster = roster
    .filter(a =>
      a.name.toLowerCase().includes(rosterSearch.toLowerCase()) ||
      (a.club ?? '').toLowerCase().includes(rosterSearch.toLowerCase())
    )
    .filter(a => rosterDiscipline === 'all' || a.discipline === rosterDiscipline)
    .filter(a => rosterBelt === 'all' || a.belt?.toLowerCase() === rosterBelt)
    .sort((a, b) => (a.federalRank ?? 9999) - (b.federalRank ?? 9999));

  const filteredSchedule = schedule
    .filter(c =>
      c.title.toLowerCase().includes(scheduleSearch.toLowerCase()) ||
      (c.location ?? '').toLowerCase().includes(scheduleSearch.toLowerCase())
    )
    .filter(c => scheduleDiscipline === 'all' || c.discipline === scheduleDiscipline);

  const filteredTatami = tatamiAssignments.filter(t =>
    t.athleteName.toLowerCase().includes(tatamiSearch.toLowerCase()) ||
    (t.competitionTitle ?? '').toLowerCase().includes(tatamiSearch.toLowerCase()) ||
    (t.tatamiNumber ?? '').toLowerCase().includes(tatamiSearch.toLowerCase())
  );

  const filteredMetrics = metrics
    .filter(m => metricsDiscipline === 'all' || m.discipline === metricsDiscipline)
    .sort((a, b) => b.winRate - a.winRate);

  // Group roster by club for teams view
  const teamsByClub = filteredRoster.reduce<Record<string, TeamAthlete[]>>((acc, a) => {
    const club = a.club ?? 'Sans club';
    if (!acc[club]) acc[club] = [];
    acc[club].push(a);
    return acc;
  }, {});

  // ─── Guard ────────────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600" />
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center h-96 gap-4">
          <Shield className="w-16 h-16 text-gray-300" />
          <p className="text-lg font-semibold text-gray-600">Accès réservé aux coachs</p>
        </div>
      </div>
    );
  }

  const tabs: { id: ActiveTab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'teams', label: 'Équipes Assignées', icon: Users, count: Object.keys(teamsByClub).length },
    { id: 'roster', label: 'Roster Athlètes', icon: UserCheck, count: roster.length },
    { id: 'schedule', label: 'Calendrier Compétitions', icon: Calendar, count: schedule.length },
    { id: 'tatami', label: 'Assignations Tatamis', icon: Layers, count: tatamiAssignments.length },
    { id: 'metrics', label: 'Métriques Performance', icon: BarChart2, count: metrics.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-start justify-between mb-8 gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-600 to-primary-800 flex items-center justify-center">
                <Dumbbell className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Interface Coach</h1>
                <p className="text-sm text-gray-500">Équipes, roster, compétitions, tatamis & métriques</p>
              </div>
            </div>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors shadow-sm flex-shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard icon={Users} label="Athlètes dans l'équipe" value={kpis.totalAthletes} accent="bg-blue-100 text-blue-600" />
          <KpiCard icon={Trophy} label="Compétitions à venir" value={kpis.activeCompetitions} accent="bg-amber-100 text-amber-600" />
          <KpiCard icon={Layers} label="Assignations tatamis" value={kpis.tatamiAssignments} accent="bg-purple-100 text-purple-600" />
          <KpiCard icon={TrendingUp} label="Taux victoire moyen" value={`${kpis.avgWinRate}%`} sub="Toutes disciplines" accent="bg-green-100 text-green-600" />
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="border-b border-gray-100">
            <div className="flex overflow-x-auto">
              {tabs.map((tab) => {
                const TabIcon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-5 py-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                      isActive
                        ? 'border-primary-600 text-primary-700 bg-primary-50' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <TabIcon className="w-4 h-4" />
                    {tab.label}
                    {tab.count !== undefined && tab.count > 0 && (
                      <span className={`ml-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        isActive ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
              </div>
            ) : (
              <>
                {/* ── TAB: ÉQUIPES ASSIGNÉES ── */}
                {activeTab === 'teams' && (
                  <div>
                    <div className="flex items-center justify-between mb-5">
                      <h2 className="text-base font-semibold text-gray-800">Équipes par club</h2>
                      <span className="text-sm text-gray-500">{Object.keys(teamsByClub).length} club(s) · {roster.length} athlète(s)</span>
                    </div>

                    {Object.keys(teamsByClub).length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <Users className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune équipe assignée</p>
                        <p className="text-sm mt-1">Ajoutez des athlètes depuis l'Espace Coach</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {Object.entries(teamsByClub).map(([club, athletes]) => {
                          const disciplines = [...new Set(athletes.map(a => a.discipline).filter(Boolean))];
                          const isExpanded = expandedAthleteId === club;
                          return (
                            <div key={club} className="border border-gray-100 rounded-xl overflow-hidden">
                              <button
                                onClick={() => setExpandedAthleteId(isExpanded ? null : club)}
                                className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-gray-50 transition-colors"
                              >
                                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
                                  <Users className="w-5 h-5 text-primary-700" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="font-semibold text-gray-900">{club}</p>
                                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                                    <span className="text-xs text-gray-500">{athletes.length} athlète(s)</span>
                                    {disciplines.map(d => d && (
                                      <DisciplineBadge key={d} discipline={d} />
                                    ))}
                                  </div>
                                </div>
                                <div className="hidden sm:flex items-center gap-3 flex-shrink-0">
                                  <div className="text-right">
                                    <p className="text-xs text-gray-400">Classés</p>
                                    <p className="text-sm font-bold text-gray-700">{athletes.filter(a => a.federalRank !== null).length}</p>
                                  </div>
                                </div>
                                {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                              </button>

                              {isExpanded && (
                                <div className="border-t border-gray-100 divide-y divide-gray-50">
                                  {athletes.map(a => (
                                    <div key={a.id} className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50">
                                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center flex-shrink-0">
                                        <span className="text-xs font-bold text-slate-600">{a.name.charAt(0)}</span>
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-gray-900">{a.name}</p>
                                        <p className="text-xs text-gray-500">{[a.category, a.age ? `${a.age} ans` : null].filter(Boolean).join(' · ')}</p>
                                      </div>
                                      {a.belt && (
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltColors[a.belt.toLowerCase()] ?? 'bg-gray-100 text-gray-600'}`}>
                                          {a.belt}
                                        </span>
                                      )}
                                      <DisciplineBadge discipline={a.discipline} />
                                      {a.federalRank && (
                                        <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">
                                          #{a.federalRank}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: ROSTER ATHLÈTES ── */}
                {activeTab === 'roster' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher..."
                            value={rosterSearch}
                            onChange={(e) => setRosterSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-52"
                          />
                        </div>
                        <select
                          value={rosterDiscipline}
                          onChange={(e) => setRosterDiscipline(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Toutes disciplines</option>
                          {['Kyorugi', 'Poomsae', 'Cassé'].map(d => <option key={d} value={d}>{d === 'Cassé' ? 'Casse' : d}</option>)}
                        </select>
                        <select
                          value={rosterBelt}
                          onChange={(e) => setRosterBelt(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Toutes ceintures</option>
                          {['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan'].map(b => (
                            <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
                          ))}
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredRoster.length} athlète(s)</p>
                    </div>

                    {filteredRoster.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <UserCheck className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucun athlète trouvé</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-gray-100">
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Club</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Ceinture</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Discipline</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden lg:table-cell">Catégorie</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Rang</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Statut</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {filteredRoster.map((a) => (
                              <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
                                      <span className="text-xs font-bold text-primary-700">{a.name.charAt(0)}</span>
                                    </div>
                                    <div>
                                      <p className="font-medium text-gray-900">{a.name}</p>
                                      {a.licenseNo && <p className="text-xs text-gray-400">{a.licenseNo}</p>}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-gray-600 hidden sm:table-cell">{a.club ?? '—'}</td>
                                <td className="py-3 px-3">
                                  {a.belt ? (
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltColors[a.belt.toLowerCase()] ?? 'bg-gray-100 text-gray-600'}`}>
                                      {a.belt}
                                    </span>
                                  ) : <span className="text-gray-400">—</span>}
                                </td>
                                <td className="py-3 px-3 hidden md:table-cell">
                                  <DisciplineBadge discipline={a.discipline} />
                                </td>
                                <td className="py-3 px-3 text-gray-600 hidden lg:table-cell">{a.category ?? '—'}</td>
                                <td className="py-3 px-3">
                                  {a.federalRank ? (
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                                      a.federalRank <= 3 ? 'text-amber-600 bg-amber-50' : 'text-gray-600 bg-gray-100'
                                    }`}>
                                      {a.federalRank <= 3 && <Medal className="w-3 h-3" />}
                                      #{a.federalRank}
                                    </span>
                                  ) : <span className="text-gray-400 text-xs">—</span>}
                                </td>
                                <td className="py-3 px-3 hidden md:table-cell">
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                    a.status === 'actif' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                                  }`}>
                                    {a.status ?? '—'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: CALENDRIER COMPÉTITIONS ── */}
                {activeTab === 'schedule' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher une compétition..."
                            value={scheduleSearch}
                            onChange={(e) => setScheduleSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-56"
                          />
                        </div>
                        <select
                          value={scheduleDiscipline}
                          onChange={(e) => setScheduleDiscipline(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Toutes disciplines</option>
                          {['Kyorugi', 'Poomsae', 'Cassé'].map(d => <option key={d} value={d}>{d === 'Cassé' ? 'Casse' : d}</option>)}
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredSchedule.length} compétition(s)</p>
                    </div>

                    {filteredSchedule.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <Calendar className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune compétition planifiée</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredSchedule.map((comp) => {
                          const statusCfg = compStatusConfig[comp.status] ?? compStatusConfig['brouillon'];
                          const StatusIcon = statusCfg.icon;
                          return (
                            <div key={comp.id} className="border border-gray-100 rounded-xl p-4 hover:border-gray-200 hover:shadow-sm transition-all">
                              <div className="flex items-start gap-4">
                                <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0">
                                  <Trophy className="w-5 h-5 text-amber-600" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start justify-between gap-2 flex-wrap">
                                    <div>
                                      <p className="font-semibold text-gray-900">{comp.title}</p>
                                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                                        {comp.dateStart && (
                                          <span className="flex items-center gap-1 text-xs text-gray-500">
                                            <Calendar className="w-3 h-3" />
                                            {formatDate(comp.dateStart)}
                                            {comp.dateEnd && comp.dateEnd !== comp.dateStart && ` → ${formatDate(comp.dateEnd)}`}
                                          </span>
                                        )}
                                        {comp.location && (
                                          <span className="flex items-center gap-1 text-xs text-gray-500">
                                            <MapPin className="w-3 h-3" />
                                            {comp.location}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                                      <DisciplineBadge discipline={comp.discipline} />
                                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}>
                                        <StatusIcon className="w-3 h-3" />
                                        {statusCfg.label}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-3 mt-2">
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                      comp.athleteCount > 0 ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-500'
                                    }`}>
                                      <Users className="w-3 h-3" />
                                      {comp.athleteCount} athlète(s) inscrit(s)
                                    </span>
                                    {comp.registrationStatus === 'inscrit' && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700">
                                        <CheckCircle2 className="w-3 h-3" />
                                        Équipe inscrite
                                      </span>
                                    )}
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

                {/* ── TAB: ASSIGNATIONS TATAMIS ── */}
                {activeTab === 'tatami' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          type="text"
                          placeholder="Rechercher athlète, tatami..."
                          value={tatamiSearch}
                          onChange={(e) => setTatamiSearch(e.target.value)}
                          className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-60"
                        />
                      </div>
                      <p className="text-sm text-gray-500">{filteredTatami.length} assignation(s)</p>
                    </div>

                    {filteredTatami.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <Layers className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune assignation tatami</p>
                        <p className="text-sm mt-1">Les assignations apparaîtront lors des compétitions</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-gray-100">
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Compétition</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Tatami</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Discipline</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Heure</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden lg:table-cell">Catégorie</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {filteredTatami.map((t) => (
                              <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-2">
                                    <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                                      <span className="text-xs font-bold text-primary-700">{t.athleteName.charAt(0)}</span>
                                    </div>
                                    <span className="font-medium text-gray-900">{t.athleteName}</span>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-gray-600 max-w-[160px] truncate">{t.competitionTitle}</td>
                                <td className="py-3 px-3">
                                  {t.tatamiNumber ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700">
                                      <Hash className="w-3 h-3" />
                                      {t.tatamiNumber}
                                    </span>
                                  ) : <span className="text-gray-400">—</span>}
                                </td>
                                <td className="py-3 px-3 hidden md:table-cell">
                                  <DisciplineBadge discipline={t.discipline} />
                                </td>
                                <td className="py-3 px-3 text-gray-600 hidden sm:table-cell text-xs">
                                  {t.matchTime ? new Date(t.matchTime).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}
                                </td>
                                <td className="py-3 px-3 text-gray-600 hidden lg:table-cell">{t.category ?? '—'}</td>
                                <td className="py-3 px-3">
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                    t.status === 'confirmé' ? 'bg-green-50 text-green-700' :
                                    t.status === 'en_cours'? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-500'
                                  }`}>
                                    {t.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: MÉTRIQUES PERFORMANCE ── */}
                {activeTab === 'metrics' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3">
                        <select
                          value={metricsDiscipline}
                          onChange={(e) => setMetricsDiscipline(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Toutes disciplines</option>
                          {['Kyorugi', 'Poomsae', 'Cassé'].map(d => <option key={d} value={d}>{d === 'Cassé' ? 'Casse' : d}</option>)}
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredMetrics.length} athlète(s) · triés par taux de victoire</p>
                    </div>

                    {filteredMetrics.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <BarChart2 className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune métrique disponible</p>
                        <p className="text-sm mt-1">Les métriques s'affichent après les compétitions</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredMetrics.map((m, idx) => (
                          <div key={m.athleteId} className="border border-gray-100 rounded-xl p-4 hover:border-gray-200 hover:shadow-sm transition-all">
                            <div className="flex items-center gap-4">
                              {/* Rank */}
                              <div className="w-8 text-center flex-shrink-0">
                                <span className={`text-sm font-bold ${idx < 3 ? 'text-amber-600' : 'text-gray-400'}`}>
                                  {idx < 3 ? ['🥇', '🥈', '🥉'][idx] : `#${idx + 1}`}
                                </span>
                              </div>

                              {/* Avatar */}
                              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
                                <span className="text-sm font-bold text-primary-700">{m.athleteName.charAt(0)}</span>
                              </div>

                              {/* Info */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-gray-900 text-sm">{m.athleteName}</span>
                                  {m.belt && (
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltColors[m.belt.toLowerCase()] ?? 'bg-gray-100 text-gray-600'}`}>
                                      {m.belt}
                                    </span>
                                  )}
                                  <DisciplineBadge discipline={m.discipline} />
                                  {m.trend === 'up' && <span className="text-xs text-green-600 font-medium">↑ En hausse</span>}
                                  {m.trend === 'down' && <span className="text-xs text-red-500 font-medium">↓ En baisse</span>}
                                </div>
                                <div className="mt-2">
                                  <WinRateBar rate={m.winRate} />
                                </div>
                              </div>

                              {/* Stats */}
                              <div className="hidden sm:grid grid-cols-3 gap-4 flex-shrink-0 text-center">
                                <div>
                                  <p className="text-xs text-gray-400">Victoires</p>
                                  <p className="text-sm font-bold text-green-600">{m.wins}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-gray-400">Défaites</p>
                                  <p className="text-sm font-bold text-red-500">{m.losses}</p>
                                </div>
                                <div>
                                  <p className="text-xs text-gray-400">Total</p>
                                  <p className="text-sm font-bold text-gray-700">{m.totalMatches}</p>
                                </div>
                              </div>

                              {/* Federal rank */}
                              {m.federalRank && (
                                <div className="hidden md:block flex-shrink-0 text-center">
                                  <p className="text-xs text-gray-400">Rang fédéral</p>
                                  <p className="text-sm font-bold text-amber-600">#{m.federalRank}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
