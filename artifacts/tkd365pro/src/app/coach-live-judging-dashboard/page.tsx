'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Trophy, Gavel, Search, RefreshCw, Shield, ChevronDown, ChevronUp, CheckCircle2, Clock, XCircle, AlertCircle, Star, Target, Swords, Medal, BarChart2, Plus, Trash2, Eye, Activity, ClipboardList, Zap, Calendar, MapPin, Hash } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';



// ─── Types ────────────────────────────────────────────────────────────────────

type DashTab = 'athletes' | 'submissions' | 'roles';

interface RosterAthlete {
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
  federalRank: number | null;
  discipline: string | null;
  points: number | null;
}

interface Submission {
  id: string;
  athleteName: string;
  athleteId: string;
  competitionTitle: string;
  competitionId: string;
  competitionDate: string | null;
  location: string | null;
  discipline: string;
  category: string | null;
  regStatus: string;
  paymentStatus: string | null;
  submittedAt: string | null;
}

interface Competition {
  id: string;
  title: string;
  date: string | null;
  location: string | null;
  discipline: string | null;
  status: string | null;
}

interface JudgeRoleAssignment {
  id: string;
  athleteId: string;
  athleteName: string;
  competitionId: string;
  competitionTitle: string;
  role: string;
  tatami: string | null;
  assignedAt: string;
  status: string;
}

interface KPIs {
  totalAthletes: number;
  pendingSubmissions: number;
  activeRoles: number;
  upcomingCompetitions: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const JUDGE_ROLES = [
  { value: 'juge_central', label: 'Juge Central', icon: Gavel, color: 'text-purple-600 bg-purple-50' },
  { value: 'juge_lateral', label: 'Juge Latéral', icon: Eye, color: 'text-blue-600 bg-blue-50' },
  { value: 'arbitre', label: 'Arbitre', icon: Shield, color: 'text-red-600 bg-red-50' },
  { value: 'scoreur', label: 'Scoreur', icon: Hash, color: 'text-green-600 bg-green-50' },
  { value: 'chronometreur', label: 'Chronométreur', icon: Clock, color: 'text-amber-600 bg-amber-50' },
  { value: 'superviseur', label: 'Superviseur Tatami', icon: Activity, color: 'text-indigo-600 bg-indigo-50' },
];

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

const submissionStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  approved: { label: 'Approuvée', color: 'text-green-700', bg: 'bg-green-50 border-green-200', icon: CheckCircle2 },
  rejected: { label: 'Refusée', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  confirmed: { label: 'Confirmée', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: CheckCircle2 },
  waitlisted: { label: 'Liste attente', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200', icon: AlertCircle },
};

const disciplineIcons: Record<string, React.ElementType> = {
  Kyorugi: Swords,
  Poomsae: Star,
  'Cassé': Target,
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

function RankBadge({ rank }: { rank: number | null }) {
  if (!rank) return <span className="text-gray-400 text-xs">—</span>;
  const color = rank === 1 ? 'text-yellow-600 bg-yellow-50' : rank <= 3 ? 'text-orange-600 bg-orange-50' : rank <= 10 ? 'text-blue-600 bg-blue-50' : 'text-gray-600 bg-gray-50';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${color}`}>
      {rank <= 3 && <Medal className="w-3 h-3" />}
      #{rank}
    </span>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function CoachLiveJudgingDashboard() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<DashTab>('athletes');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data
  const [roster, setRoster] = useState<RosterAthlete[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [roleAssignments, setRoleAssignments] = useState<JudgeRoleAssignment[]>([]);
  const [kpis, setKpis] = useState<KPIs>({ totalAthletes: 0, pendingSubmissions: 0, activeRoles: 0, upcomingCompetitions: 0 });

  // Filters
  const [athleteSearch, setAthleteSearch] = useState('');
  const [beltFilter, setBeltFilter] = useState('all');
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState('all');
  const [submissionDisciplineFilter, setSubmissionDisciplineFilter] = useState('all');
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);

  // Role assignment form
  const [showRoleForm, setShowRoleForm] = useState(false);
  const [roleForm, setRoleForm] = useState({
    athleteId: '',
    competitionId: '',
    role: 'juge_lateral',
    tatami: '',
  });
  const [savingRole, setSavingRole] = useState(false);
  const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetchers ────────────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async () => {
    if (!user) return [];
    let query = supabase
      .from('coach_athlete_roster')
      .select(`id, athlete_id, athlete:athletes(id, name, license_no, club, belt, age, gender, category, weight, status)`)
      .eq('is_active', true);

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

    const mapped: RosterAthlete[] = (rosterData || []).map((r: any) => ({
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
      federalRank: rankMap[r.athlete_id]?.rank ?? null,
      discipline: rankMap[r.athlete_id]?.discipline ?? null,
      points: rankMap[r.athlete_id]?.points ?? null,
    }));
    setRoster(mapped);
    return mapped;
  }, [user, isSuperAdmin, profile?.role]);

  const fetchSubmissions = useCallback(async (rosterData: RosterAthlete[]) => {
    const athleteIds = rosterData.map(r => r.athleteId);
    const athleteLicenses = rosterData.map((a: any) => a.licenseNo).filter(Boolean) as string[];
    if (athleteIds.length === 0) { setSubmissions([]); return; }

    const [kyoRes, pooRes, casRes] = await Promise.all([
      supabase.from('kyorugi_registrations')
        .select(`id, athlete_id, status:registration_status, payment_status, category:weight_category, competition_id, created_at,
          athlete:athletes(name), competition:competitions(title:name, date_start, location)`)
        .in('athlete_id', athleteIds).order('created_at', { ascending: false }).limit(60),
      supabase.from('poomsae_registrations')
        .select(`id, status:registration_status, payment_status, competition_id, created_at,
          athlete_name, athlete_license, competition:competitions(title:name, date_start, location)`)
        .in('athlete_license', athleteLicenses).order('created_at', { ascending: false }).limit(60),
      supabase.from('casse_registrations')
        .select(`id, status:registration_status, payment_status, competition_id, created_at,
          athlete_name, athlete_license, competition:competitions(title:name, date_start, location)`)
        .in('athlete_license', athleteLicenses).order('created_at', { ascending: false }).limit(60),
    ]);

    const mapSub = (d: any[], discipline: string): Submission[] =>
      (d || []).map((r: any) => ({
        id: r.id,
        athleteName: r.athlete?.name ?? r.athlete_name ?? '—',
        athleteId: r.athlete_id,
        competitionTitle: r.competition?.title ?? '—',
        competitionId: r.competition_id,
        competitionDate: r.competition?.date_start ?? null,
        location: r.competition?.location ?? null,
        discipline,
        category: r.category ?? null,
        regStatus: r.status ?? 'pending',
        paymentStatus: r.payment_status ?? null,
        submittedAt: r.created_at ?? null,
      }));

    setSubmissions([
      ...mapSub(kyoRes.data ?? [], 'Kyorugi'),
      ...mapSub(pooRes.data ?? [], 'Poomsae'),
      ...mapSub(casRes.data ?? [], 'Cassé'),
    ].sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')));
  }, []);

  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, title:name, date_start, location, discipline:comp_type, status')
      .in('status', ['à venir', 'en cours'])
      .order('date_start', { ascending: true })
      .limit(30);
    setCompetitions((data || []).map((c: any) => ({
      id: c.id,
      title: c.title,
      date: c.date_start,
      location: c.location,
      discipline: c.discipline,
      status: c.status,
    })));
  }, []);

  const fetchRoleAssignments = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('coach_judge_role_assignments')
      .select(`id, athlete_id, competition_id, role, tatami, assigned_at, status,
        athlete:athletes(name), competition:competitions(title:name)`)
      .eq('coach_id', user.id)
      .order('assigned_at', { ascending: false })
      .limit(50);

    setRoleAssignments((data || []).map((r: any) => ({
      id: r.id,
      athleteId: r.athlete_id,
      athleteName: r.athlete?.name ?? r.athlete_name ?? '—',
      competitionId: r.competition_id,
      competitionTitle: r.competition?.title ?? '—',
      role: r.role,
      tatami: r.tatami,
      assignedAt: r.assigned_at,
      status: r.status ?? 'active',
    })));
  }, [user]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const rosterData = await fetchRoster();
    await Promise.all([
      fetchSubmissions(rosterData ?? []),
      fetchCompetitions(),
      fetchRoleAssignments(),
    ]);
    setLoading(false);
  }, [fetchRoster, fetchSubmissions, fetchCompetitions, fetchRoleAssignments]);

  useEffect(() => {
    if (!user || authLoading) return;
    loadAll();
  }, [user, authLoading]);

  // Update KPIs
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    setKpis({
      totalAthletes: roster.length,
      pendingSubmissions: submissions.filter(s => s.regStatus === 'pending').length,
      activeRoles: roleAssignments.filter(r => r.status === 'active').length,
      upcomingCompetitions: [...new Set(submissions.filter(s => s.competitionDate && s.competitionDate >= today).map(s => s.competitionId))].length,
    });
  }, [roster, submissions, roleAssignments]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
    toastSuccess('Données actualisées');
  };

  // ─── Role Assignment ──────────────────────────────────────────────────────────

  const saveRoleAssignment = async () => {
    if (!roleForm.athleteId || !roleForm.competitionId || !roleForm.role) {
      toastError('Athlète, compétition et rôle sont obligatoires');
      return;
    }
    setSavingRole(true);
    const { error } = await supabase.from('coach_judge_role_assignments').insert({
      coach_id: user?.id,
      athlete_id: roleForm.athleteId,
      competition_id: roleForm.competitionId,
      role: roleForm.role,
      tatami: roleForm.tatami || null,
      status: 'active',
    });

    if (error) {
      toastError('Erreur lors de l\'assignation du rôle');
    } else {
      toastSuccess('Rôle assigné avec succès');
      setRoleForm({ athleteId: '', competitionId: '', role: 'juge_lateral', tatami: '' });
      setShowRoleForm(false);
      await fetchRoleAssignments();
    }
    setSavingRole(false);
  };

  const deleteRoleAssignment = async (id: string) => {
    setDeletingRoleId(id);
    const { error } = await supabase.from('coach_judge_role_assignments').delete().eq('id', id);
    if (error) {
      toastError('Erreur lors de la suppression');
    } else {
      toastSuccess('Assignation supprimée');
      setRoleAssignments(prev => prev.filter(r => r.id !== id));
    }
    setDeletingRoleId(null);
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────────

  const filteredAthletes = roster
    .filter(a =>
      a.name.toLowerCase().includes(athleteSearch.toLowerCase()) ||
      (a.club ?? '').toLowerCase().includes(athleteSearch.toLowerCase()) ||
      (a.category ?? '').toLowerCase().includes(athleteSearch.toLowerCase())
    )
    .filter(a => beltFilter === 'all' || a.belt?.toLowerCase() === beltFilter)
    .sort((a, b) => (a.federalRank ?? 9999) - (b.federalRank ?? 9999));

  const filteredSubmissions = submissions
    .filter(s =>
      s.athleteName.toLowerCase().includes(submissionSearch.toLowerCase()) ||
      s.competitionTitle.toLowerCase().includes(submissionSearch.toLowerCase())
    )
    .filter(s => submissionStatusFilter === 'all' || s.regStatus === submissionStatusFilter)
    .filter(s => submissionDisciplineFilter === 'all' || s.discipline === submissionDisciplineFilter);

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

  const tabs: { id: DashTab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'athletes', label: 'Athlètes Assignés', icon: Users, count: kpis.totalAthletes },
    { id: 'submissions', label: 'Suivi Soumissions', icon: ClipboardList, count: submissions.length },
    { id: 'roles', label: 'Rôles Jugement & Notation', icon: Gavel, count: roleAssignments.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-start justify-between mb-8 gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-700 flex items-center justify-center">
                <Gavel className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Dashboard Coach — Jugement & Notation</h1>
                <p className="text-sm text-gray-500 mt-0.5">Gérez vos athlètes, suivez les soumissions et assignez les rôles de jugement en direct</p>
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

        {/* KPI Bento Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard icon={Users} label="Athlètes assignés" value={kpis.totalAthletes} sub="Dans votre roster" accent="bg-blue-100 text-blue-600" />
          <KpiCard icon={AlertCircle} label="Soumissions en attente" value={kpis.pendingSubmissions} sub="Nécessitent attention" accent="bg-amber-100 text-amber-600" />
          <KpiCard icon={Gavel} label="Rôles actifs assignés" value={kpis.activeRoles} sub="Jugement & notation" accent="bg-purple-100 text-purple-600" />
          <KpiCard icon={Trophy} label="Compétitions à venir" value={kpis.upcomingCompetitions} sub="Avec inscriptions" accent="bg-green-100 text-green-600" />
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
                        ? 'border-indigo-600 text-indigo-700 bg-indigo-50' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <TabIcon className="w-4 h-4" />
                    {tab.label}
                    {tab.count !== undefined && tab.count > 0 && (
                      <span className={`ml-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        isActive ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'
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
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
              </div>
            ) : (
              <>
                {/* ── TAB: ATHLÈTES ASSIGNÉS ── */}
                {activeTab === 'athletes' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher un athlète..."
                            value={athleteSearch}
                            onChange={(e) => setAthleteSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
                          />
                        </div>
                        <select
                          value={beltFilter}
                          onChange={(e) => setBeltFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="all">Toutes ceintures</option>
                          {['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan'].map(b => (
                            <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
                          ))}
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredAthletes.length} athlète(s) — triés par classement</p>
                    </div>

                    {filteredAthletes.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <Users className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucun athlète dans le roster</p>
                        <p className="text-sm mt-1">Ajoutez des athlètes depuis l'Espace Coach</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredAthletes.map((athlete, idx) => {
                          const isExpanded = expandedAthleteId === athlete.athleteId;
                          const beltKey = athlete.belt?.toLowerCase() ?? '';
                          const athleteRoles = roleAssignments.filter(r => r.athleteId === athlete.athleteId);
                          const athleteSubmissions = submissions.filter(s => s.athleteId === athlete.athleteId);
                          return (
                            <div key={athlete.id} className="border border-gray-100 rounded-xl overflow-hidden hover:border-gray-200 transition-colors">
                              <button
                                onClick={() => setExpandedAthleteId(isExpanded ? null : athlete.athleteId)}
                                className="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-gray-50 transition-colors"
                              >
                                <div className="w-8 text-center flex-shrink-0">
                                  {athlete.federalRank ? (
                                    <RankBadge rank={athlete.federalRank} />
                                  ) : (
                                    <span className="text-xs text-gray-300 font-mono">{idx + 1}</span>
                                  )}
                                </div>
                                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-100 to-indigo-200 flex items-center justify-center flex-shrink-0">
                                  <span className="text-sm font-bold text-indigo-700">{athlete.name.charAt(0).toUpperCase()}</span>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-gray-900 text-sm">{athlete.name}</span>
                                    {athlete.belt && (
                                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltColors[beltKey] ?? 'bg-gray-100 text-gray-600'}`}>
                                        {athlete.belt}
                                      </span>
                                    )}
                                    {athlete.status === 'actif' && (
                                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700">Actif</span>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-500 mt-0.5 truncate">
                                    {[athlete.club, athlete.category, athlete.age ? `${athlete.age} ans` : null].filter(Boolean).join(' · ')}
                                  </p>
                                </div>
                                <div className="hidden sm:flex items-center gap-3 flex-shrink-0">
                                  {athleteSubmissions.length > 0 && (
                                    <span className="flex items-center gap-1 text-xs text-gray-500">
                                      <ClipboardList className="w-3.5 h-3.5" />
                                      {athleteSubmissions.length} inscription(s)
                                    </span>
                                  )}
                                  {athleteRoles.length > 0 && (
                                    <span className="flex items-center gap-1 text-xs text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full">
                                      <Gavel className="w-3 h-3" />
                                      {athleteRoles.length} rôle(s)
                                    </span>
                                  )}
                                  {athlete.points && (
                                    <span className="flex items-center gap-1 text-xs text-gray-500">
                                      <BarChart2 className="w-3.5 h-3.5" />
                                      <span className="font-semibold text-gray-700">{athlete.points} pts</span>
                                    </span>
                                  )}
                                </div>
                                {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                              </button>

                              {isExpanded && (
                                <div className="px-4 pb-4 pt-2 bg-gray-50 border-t border-gray-100">
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                                    {[
                                      { label: 'Licence', value: athlete.licenseNo ?? '—' },
                                      { label: 'Genre', value: athlete.gender ?? '—' },
                                      { label: 'Poids', value: athlete.weight ?? '—' },
                                      { label: 'Classement fédéral', value: athlete.federalRank ? `#${athlete.federalRank}` : 'Non classé' },
                                    ].map(({ label, value }) => (
                                      <div key={label} className="bg-white rounded-lg p-3 border border-gray-100">
                                        <p className="text-xs text-gray-400 mb-0.5">{label}</p>
                                        <p className="text-sm font-semibold text-gray-800">{value}</p>
                                      </div>
                                    ))}
                                  </div>

                                  {/* Athlete's role assignments */}
                                  {athleteRoles.length > 0 && (
                                    <div>
                                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Rôles assignés</p>
                                      <div className="flex flex-wrap gap-2">
                                        {athleteRoles.map(role => {
                                          const roleCfg = JUDGE_ROLES.find(r => r.value === role.role);
                                          return (
                                            <span key={role.id} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${roleCfg?.color ?? 'text-gray-600 bg-gray-50'}`}>
                                              {roleCfg && <roleCfg.icon className="w-3 h-3" />}
                                              {roleCfg?.label ?? role.role}
                                              {role.tatami && <span className="opacity-70">· Tatami {role.tatami}</span>}
                                            </span>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: SUIVI SOUMISSIONS ── */}
                {activeTab === 'submissions' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Athlète ou compétition..."
                            value={submissionSearch}
                            onChange={(e) => setSubmissionSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
                          />
                        </div>
                        <select
                          value={submissionStatusFilter}
                          onChange={(e) => setSubmissionStatusFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="all">Tous statuts</option>
                          <option value="pending">En attente</option>
                          <option value="approved">Approuvée</option>
                          <option value="confirmed">Confirmée</option>
                          <option value="rejected">Refusée</option>
                          <option value="waitlisted">Liste attente</option>
                        </select>
                        <select
                          value={submissionDisciplineFilter}
                          onChange={(e) => setSubmissionDisciplineFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="all">Toutes disciplines</option>
                          <option value="Kyorugi">Kyorugi</option>
                          <option value="Poomsae">Poomsae</option>
                          <option value="Cassé">Casse</option>
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredSubmissions.length} soumission(s)</p>
                    </div>

                    {/* Status summary strip */}
                    {submissions.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5">
                        {Object.entries(submissionStatusConfig).map(([key, cfg]) => {
                          const count = submissions.filter(s => s.regStatus === key).length;
                          if (count === 0) return null;
                          const StatusIcon = cfg.icon;
                          return (
                            <button
                              key={key}
                              onClick={() => setSubmissionStatusFilter(submissionStatusFilter === key ? 'all' : key)}
                              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                                submissionStatusFilter === key ? `${cfg.bg} ${cfg.color} border-current` : 'bg-white border-gray-100 text-gray-600 hover:bg-gray-50'
                              }`}
                            >
                              <StatusIcon className="w-3.5 h-3.5" />
                              <span>{cfg.label}</span>
                              <span className="ml-auto font-bold">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {filteredSubmissions.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune soumission trouvée</p>
                        <p className="text-sm mt-1">Les inscriptions de vos athlètes apparaîtront ici</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredSubmissions.map((sub) => {
                          const statusCfg = submissionStatusConfig[sub.regStatus] ?? submissionStatusConfig['pending'];
                          const StatusIcon = statusCfg.icon;
                          const DisciplineIcon = disciplineIcons[sub.discipline] ?? Trophy;
                          return (
                            <div key={`${sub.discipline}-${sub.id}`} className={`flex items-start gap-4 p-4 rounded-xl border ${statusCfg.bg} transition-all`}>
                              {/* Discipline icon */}
                              <div className="w-9 h-9 rounded-xl bg-white border border-gray-100 flex items-center justify-center flex-shrink-0 shadow-sm">
                                <DisciplineIcon className="w-4 h-4 text-gray-500" />
                              </div>

                              {/* Content */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2 flex-wrap">
                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-semibold text-gray-900 text-sm">{sub.athleteName}</span>
                                      <span className="text-xs text-gray-400">·</span>
                                      <span className="text-xs font-medium text-gray-600">{sub.discipline}</span>
                                      {sub.category && <span className="text-xs text-gray-400">{sub.category}</span>}
                                    </div>
                                    <p className="text-sm text-gray-700 mt-0.5 font-medium">{sub.competitionTitle}</p>
                                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                                      {sub.competitionDate && (
                                        <span className="flex items-center gap-1 text-xs text-gray-500">
                                          <Calendar className="w-3 h-3" />
                                          {formatDate(sub.competitionDate)}
                                        </span>
                                      )}
                                      {sub.location && (
                                        <span className="flex items-center gap-1 text-xs text-gray-500">
                                          <MapPin className="w-3 h-3" />
                                          {sub.location}
                                        </span>
                                      )}
                                      {sub.submittedAt && (
                                        <span className="text-xs text-gray-400">
                                          Soumis le {formatDate(sub.submittedAt)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 flex-shrink-0">
                                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${statusCfg.color} bg-white border`}>
                                      <StatusIcon className="w-3 h-3" />
                                      {statusCfg.label}
                                    </span>
                                    {sub.paymentStatus && (
                                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                                        sub.paymentStatus === 'paid' ? 'bg-green-100 text-green-700' :
                                        sub.paymentStatus === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'
                                      }`}>
                                        {sub.paymentStatus === 'paid' ? '✓ Payé' : sub.paymentStatus === 'pending' ? 'Paiement en attente' : sub.paymentStatus}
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

                {/* ── TAB: RÔLES JUGEMENT & NOTATION ── */}
                {activeTab === 'roles' && (
                  <div>
                    {/* Role type legend */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-6">
                      {JUDGE_ROLES.map(role => {
                        const RoleIcon = role.icon;
                        const count = roleAssignments.filter(r => r.role === role.value && r.status === 'active').length;
                        return (
                          <div key={role.value} className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border bg-white text-center`}>
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${role.color}`}>
                              <RoleIcon className="w-4 h-4" />
                            </div>
                            <p className="text-xs font-medium text-gray-700 leading-tight">{role.label}</p>
                            <span className="text-lg font-bold text-gray-900 tabular-nums">{count}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Add role button */}
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-sm font-semibold text-gray-700">Assignations actives</h3>
                      <button
                        onClick={() => setShowRoleForm(!showRoleForm)}
                        className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm"
                      >
                        <Plus className="w-4 h-4" />
                        Assigner un rôle
                      </button>
                    </div>

                    {/* Role assignment form */}
                    {showRoleForm && (
                      <div className="mb-6 p-5 bg-indigo-50 border border-indigo-100 rounded-2xl">
                        <div className="flex items-center gap-2 mb-4">
                          <Zap className="w-4 h-4 text-indigo-600" />
                          <h4 className="text-sm font-semibold text-indigo-900">Nouvelle assignation de rôle</h4>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1.5">Athlète *</label>
                            <select
                              value={roleForm.athleteId}
                              onChange={(e) => setRoleForm(f => ({ ...f, athleteId: e.target.value }))}
                              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                            >
                              <option value="">Sélectionner un athlète</option>
                              {roster.map(a => (
                                <option key={a.athleteId} value={a.athleteId}>{a.name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1.5">Compétition *</label>
                            <select
                              value={roleForm.competitionId}
                              onChange={(e) => setRoleForm(f => ({ ...f, competitionId: e.target.value }))}
                              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                            >
                              <option value="">Sélectionner une compétition</option>
                              {competitions.map(c => (
                                <option key={c.id} value={c.id}>{c.title}{c.date ? ` — ${formatDate(c.date)}` : ''}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1.5">Rôle *</label>
                            <select
                              value={roleForm.role}
                              onChange={(e) => setRoleForm(f => ({ ...f, role: e.target.value }))}
                              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                            >
                              {JUDGE_ROLES.map(r => (
                                <option key={r.value} value={r.value}>{r.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1.5">Tatami (optionnel)</label>
                            <input
                              type="text"
                              placeholder="Ex: T1, T2..."
                              value={roleForm.tatami}
                              onChange={(e) => setRoleForm(f => ({ ...f, tatami: e.target.value }))}
                              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-3 mt-4">
                          <button
                            onClick={saveRoleAssignment}
                            disabled={savingRole || !roleForm.athleteId || !roleForm.competitionId}
                            className="flex items-center gap-2 px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                          >
                            {savingRole ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" /> : <CheckCircle2 className="w-4 h-4" />}
                            {savingRole ? 'Enregistrement...' : 'Confirmer l\'assignation'}
                          </button>
                          <button
                            onClick={() => setShowRoleForm(false)}
                            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
                          >
                            Annuler
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Role assignments list */}
                    {roleAssignments.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <Gavel className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucun rôle assigné</p>
                        <p className="text-sm mt-1">Assignez des rôles de jugement et notation à vos athlètes</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-gray-100">
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Athlète</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Compétition</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Rôle</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider hidden sm:table-cell">Tatami</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider hidden md:table-cell">Assigné le</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Statut</th>
                              <th className="py-3 px-3 w-10"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {roleAssignments.map((assignment) => {
                              const roleCfg = JUDGE_ROLES.find(r => r.value === assignment.role);
                              const RoleIcon = roleCfg?.icon ?? Gavel;
                              return (
                                <tr key={assignment.id} className="hover:bg-gray-50 transition-colors">
                                  <td className="py-3 px-3">
                                    <div className="flex items-center gap-2">
                                      <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
                                        <span className="text-xs font-bold text-indigo-700">{assignment.athleteName.charAt(0)}</span>
                                      </div>
                                      <span className="font-medium text-gray-900 truncate max-w-[120px]">{assignment.athleteName}</span>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3">
                                    <p className="font-medium text-gray-800 truncate max-w-[160px]">{assignment.competitionTitle}</p>
                                  </td>
                                  <td className="py-3 px-3">
                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${roleCfg?.color ?? 'text-gray-600 bg-gray-50'}`}>
                                      <RoleIcon className="w-3 h-3" />
                                      {roleCfg?.label ?? assignment.role}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 hidden sm:table-cell">
                                    {assignment.tatami ? (
                                      <span className="px-2 py-0.5 rounded-lg bg-gray-100 text-gray-700 text-xs font-mono font-semibold">{assignment.tatami}</span>
                                    ) : <span className="text-gray-300">—</span>}
                                  </td>
                                  <td className="py-3 px-3 hidden md:table-cell text-gray-500 text-xs">{formatDate(assignment.assignedAt)}</td>
                                  <td className="py-3 px-3">
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                      assignment.status === 'active' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                                    }`}>
                                      <span className={`w-1.5 h-1.5 rounded-full ${assignment.status === 'active' ? 'bg-green-500' : 'bg-gray-400'}`} />
                                      {assignment.status === 'active' ? 'Actif' : assignment.status}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3">
                                    <button
                                      onClick={() => deleteRoleAssignment(assignment.id)}
                                      disabled={deletingRoleId === assignment.id}
                                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors disabled:opacity-50"
                                      title="Supprimer l'assignation"
                                    >
                                      {deletingRoleId === assignment.id ? (
                                        <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-red-500" />
                                      ) : (
                                        <Trash2 className="w-3.5 h-3.5" />
                                      )}
                                    </button>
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
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
