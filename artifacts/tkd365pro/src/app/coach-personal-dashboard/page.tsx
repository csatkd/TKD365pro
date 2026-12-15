'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Trophy, Calendar, TrendingUp, Search, RefreshCw, Clock, CheckCircle2, XCircle, Activity, Swords, Star, Target, MapPin, Medal, BarChart2, ChevronDown, ChevronUp, Shield, AlertCircle, Award, Zap } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';



// ─── Types ────────────────────────────────────────────────────────────────────

interface EnrolledAthlete {
  rosterId: string;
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
  registrations: AthleteRegistration[];
}

interface AthleteRegistration {
  id: string;
  competitionTitle: string;
  discipline: string | null;
  competitionDate: string | null;
  location: string | null;
  regStatus: string;
  paymentStatus: string | null;
  category: string | null;
}

interface UpcomingCompetition {
  id: string;
  title: string;
  discipline: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  location: string | null;
  status: string;
  enrolledCount: number;
}

interface TeamMetrics {
  totalAthletes: number;
  activeRegistrations: number;
  approvedRegistrations: number;
  pendingRegistrations: number;
  rejectedRegistrations: number;
  upcomingCompetitions: number;
  totalMedals: number;
  goldMedals: number;
  silverMedals: number;
  bronzeMedals: number;
  disciplineBreakdown: DisciplineBreakdown[];
}

interface DisciplineBreakdown {
  discipline: string;
  count: number;
  medals: number;
}

type TabKey = 'athletes' | 'registrations' | 'competitions' | 'metrics';

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const beltStyle: Record<string, string> = {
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
  '5dan': 'bg-gray-900 text-white border border-gray-700',
  '6dan': 'bg-gray-900 text-white border border-gray-700',
};

const regStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  approved: { label: 'Approuvée', color: 'text-green-700', bg: 'bg-green-50 border-green-200', icon: CheckCircle2 },
  rejected: { label: 'Refusée', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  confirmed: { label: 'Confirmée', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: CheckCircle2 },
  waitlisted: { label: 'Liste attente', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200', icon: Clock },
};

const disciplineConfig: Record<string, { label: string; color: string; bg: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-blue-700', bg: 'bg-blue-50', icon: Swords },
  poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', icon: Star },
  casse: { label: 'Casse', color: 'text-orange-700', bg: 'bg-orange-50', icon: Target },
  Kyorugi: { label: 'Kyorugi', color: 'text-blue-700', bg: 'bg-blue-50', icon: Swords },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', icon: Star },
  Casse: { label: 'Casse', color: 'text-orange-700', bg: 'bg-orange-50', icon: Target },
};

const compStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  brouillon: { label: 'Brouillon', color: 'text-gray-600', bg: 'bg-gray-100' },
  publié: { label: 'Publié', color: 'text-green-700', bg: 'bg-green-100' },
  en_cours: { label: 'En cours', color: 'text-blue-700', bg: 'bg-blue-100' },
  terminé: { label: 'Terminé', color: 'text-slate-600', bg: 'bg-slate-100' },
  annulé: { label: 'Annulé', color: 'text-red-700', bg: 'bg-red-100' },
  open: { label: 'Ouvert', color: 'text-green-700', bg: 'bg-green-100' },
  closed: { label: 'Fermé', color: 'text-slate-600', bg: 'bg-slate-100' },
  draft: { label: 'Brouillon', color: 'text-gray-600', bg: 'bg-gray-100' },
};

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon: IconComp, label, value, sub, color, accent }: {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; label: string; value: number | string; sub?: string; color: string; accent?: string;
}) {
  const Icon = IconComp as React.ElementType;
  return (
    <div className={`bg-white rounded-2xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-all duration-200 ${accent ? `border-l-4 ${accent}` : ''}`}>
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
        <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function RegistrationStatusBadge({ status }: { status: string }) {
  const cfg = regStatusConfig[status] ?? { label: status, color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200', icon: AlertCircle };
  const StatusIcon = cfg.icon as React.ComponentType<React.SVGProps<SVGSVGElement>>;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color}`}>
      <StatusIcon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function DisciplineBadge({ discipline }: { discipline: string | null }) {
  if (!discipline) return <span className="text-gray-400 text-xs">—</span>;
  const cfg = disciplineConfig[discipline] ?? { label: discipline, color: 'text-gray-600', bg: 'bg-gray-50', icon: Activity };
  const DIcon = cfg.icon as React.ComponentType<React.SVGProps<SVGSVGElement>>;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      <DIcon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function CoachPersonalDashboardPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('athletes');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [athletes, setAthletes] = useState<EnrolledAthlete[]>([]);
  const [competitions, setCompetitions] = useState<UpcomingCompetition[]>([]);
  const [metrics, setMetrics] = useState<TeamMetrics>({
    totalAthletes: 0, activeRegistrations: 0, approvedRegistrations: 0,
    pendingRegistrations: 0, rejectedRegistrations: 0, upcomingCompetitions: 0,
    totalMedals: 0, goldMedals: 0, silverMedals: 0, bronzeMedals: 0,
    disciplineBreakdown: [],
  });

  const [athleteSearch, setAthleteSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState<string>('all');
  const [compSearch, setCompSearch] = useState('');
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetch ────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Fetch coach's roster
      let rosterQuery = supabase
        .from('coach_athlete_roster')
        .select(`id, athlete_id, assigned_at, is_active,
          athlete:athletes(id, name, license_no, club, belt, status, age, gender, category, weight)`)
        .eq('is_active', true)
        .order('assigned_at', { ascending: false });

      if (!isSuperAdmin && profile?.role === 'coach') {
        rosterQuery = rosterQuery.eq('coach_id', user.id);
      }

      const { data: rosterData, error: rosterErr } = await rosterQuery;
      if (rosterErr) throw rosterErr;

      const athleteIds: string[] = (rosterData ?? []).map((r: any) => r.athlete_id).filter(Boolean);

      // Fetch registrations for these athletes
      let regsData: any[] = [];
      if (athleteIds.length > 0) {
        const { data: rd } = await supabase
          .from('athlete_competition_entries')
          .select(`id, athlete_id, registration_status:entry_status, payment_status, category,
            competition:competitions(id, title:name, comp_type, date_start, date_end, location, status)`)
          .in('athlete_id', athleteIds)
          .order('created_at', { ascending: false });
        regsData = rd ?? [];
      }

      // Build enrolled athletes with their registrations
      const enrolledAthletes: EnrolledAthlete[] = (rosterData ?? []).map((r: any) => {
        const ath = Array.isArray(r.athlete) ? r.athlete[0] : r.athlete;
        const athRegs = regsData
          .filter((reg: any) => reg.athlete_id === r.athlete_id)
          .map((reg: any) => {
            const comp = Array.isArray(reg.competition) ? reg.competition[0] : reg.competition;
            return {
              id: reg.id,
              competitionTitle: comp?.title ?? '—',
              discipline: comp?.comp_type ?? null,
              competitionDate: comp?.date_start ?? null,
              location: comp?.location ?? null,
              regStatus: reg.registration_status ?? 'pending',
              paymentStatus: reg.payment_status ?? null,
              category: reg.category ?? null,
            } as AthleteRegistration;
          });

        return {
          rosterId: r.id,
          athleteId: r.athlete_id,
          name: ath?.name ?? 'Athlète inconnu',
          licenseNo: ath?.license_no ?? null,
          club: ath?.club ?? null,
          belt: ath?.belt ?? null,
          age: ath?.age ?? null,
          gender: ath?.gender ?? null,
          category: ath?.category ?? null,
          weight: ath?.weight ?? null,
          status: ath?.status ?? null,
          registrations: athRegs,
        };
      });

      setAthletes(enrolledAthletes);

      // Fetch upcoming competitions
      const today = new Date().toISOString().split('T')[0];
      const { data: compData } = await supabase
        .from('competitions')
        .select('id, title:name, comp_type, date_start, date_end, location, status')
        .gte('date_start', today)
        .in('status', ['à venir', 'en cours'])
        .order('date_start', { ascending: true })
        .limit(20);

      const upcomingComps: UpcomingCompetition[] = (compData ?? []).map((c: any) => {
        const enrolled = regsData.filter((r: any) => {
          const comp = Array.isArray(r.competition) ? r.competition[0] : r.competition;
          return comp?.id === c.id;
        }).length;
        return {
          id: c.id,
          title: c.title,
          discipline: c.comp_type ?? null,
          dateStart: c.date_start ?? null,
          dateEnd: c.date_end ?? null,
          location: c.location ?? null,
          status: c.status ?? 'brouillon',
          enrolledCount: enrolled,
        };
      });

      setCompetitions(upcomingComps);

      // Compute metrics
      const allRegs = enrolledAthletes.flatMap(a => a.registrations);
      const approved = allRegs.filter(r => r.regStatus === 'approved' || r.regStatus === 'confirmed').length;
      const pending = allRegs.filter(r => r.regStatus === 'pending').length;
      const rejected = allRegs.filter(r => r.regStatus === 'rejected').length;

      // Fetch medal results
      let medalData: any[] = [];
      if (athleteIds.length > 0) {
        const { data: md } = await supabase
          .from('athlete_competition_entries')
          .select('athlete_id, rank:rank_position, medal:result, discipline')
          .in('athlete_id', athleteIds);
        medalData = md ?? [];
      }

      const gold = medalData.filter(m => m.medal === 'gold' || m.rank === 1).length;
      const silver = medalData.filter(m => m.medal === 'silver' || m.rank === 2).length;
      const bronze = medalData.filter(m => m.medal === 'bronze' || m.rank === 3).length;

      // Discipline breakdown
      const disciplineMap: Record<string, { count: number; medals: number }> = {};
      allRegs.forEach(r => {
        const d = r.discipline ?? 'Autre';
        if (!disciplineMap[d]) disciplineMap[d] = { count: 0, medals: 0 };
        disciplineMap[d].count++;
      });
      medalData.forEach(m => {
        const d = m.discipline ?? 'Autre';
        if (!disciplineMap[d]) disciplineMap[d] = { count: 0, medals: 0 };
        disciplineMap[d].medals++;
      });
      const disciplineBreakdown: DisciplineBreakdown[] = Object.entries(disciplineMap).map(([discipline, v]) => ({
        discipline, count: v.count, medals: v.medals,
      }));

      setMetrics({
        totalAthletes: enrolledAthletes.length,
        activeRegistrations: allRegs.length,
        approvedRegistrations: approved,
        pendingRegistrations: pending,
        rejectedRegistrations: rejected,
        upcomingCompetitions: upcomingComps.length,
        totalMedals: gold + silver + bronze,
        goldMedals: gold,
        silverMedals: silver,
        bronzeMedals: bronze,
        disciplineBreakdown,
      });
    } catch (err: any) {
      toastError(err?.message ?? 'Erreur lors du chargement');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, isSuperAdmin, profile, supabase, toastError]);

  useEffect(() => {
    if (!authLoading && isAllowed) fetchData();
  }, [authLoading, isAllowed, fetchData]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────

  const filteredAthletes = athletes.filter(a => {
    const q = athleteSearch.toLowerCase();
    const matchSearch = !q || a.name.toLowerCase().includes(q) || (a.club ?? '').toLowerCase().includes(q) || (a.licenseNo ?? '').toLowerCase().includes(q);
    const matchStatus = regStatusFilter === 'all' || a.registrations.some(r => r.regStatus === regStatusFilter);
    return matchSearch && matchStatus;
  });

  const filteredCompetitions = competitions.filter(c => {
    const q = compSearch.toLowerCase();
    return !q || c.title.toLowerCase().includes(q) || (c.location ?? '').toLowerCase().includes(q);
  });

  // ─── All registrations flat list ──────────────────────────────────────────
  const allRegistrations = athletes.flatMap(a =>
    a.registrations.map(r => ({ ...r, athleteName: a.name, athleteId: a.athleteId }))
  );
  const filteredRegistrations = allRegistrations.filter(r =>
    regStatusFilter === 'all' || r.regStatus === regStatusFilter
  );

  // ─── Guards ───────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-gray-500">Chargement…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="text-center">
            <Shield className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Accès non autorisé</p>
          </div>
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'athletes', label: 'Mes Athlètes', icon: Users, count: metrics.totalAthletes },
    { key: 'registrations', label: 'Inscriptions', icon: CheckCircle2, count: metrics.activeRegistrations },
    { key: 'competitions', label: 'Compétitions', icon: Trophy, count: metrics.upcomingCompetitions },
    { key: 'metrics', label: 'Performance Équipe', icon: BarChart2 },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Tableau de Bord Personnel — Coach</h1>
            <p className="text-sm text-gray-500 mt-1">
              Athlètes inscrits, statuts d'inscription, compétitions à venir & métriques d'équipe
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard icon={Users} label="Athlètes inscrits" value={metrics.totalAthletes} sub="dans mon roster" color="bg-blue-100 text-blue-700" accent="border-l-blue-500" />
          <KpiCard icon={Activity} label="Inscriptions actives" value={metrics.activeRegistrations} sub={`${metrics.approvedRegistrations} approuvées`} color="bg-green-100 text-green-700" accent="border-l-green-500" />
          <KpiCard icon={Calendar} label="Compétitions à venir" value={metrics.upcomingCompetitions} sub="prochains événements" color="bg-orange-100 text-orange-700" accent="border-l-orange-500" />
          <KpiCard icon={Medal} label="Médailles équipe" value={metrics.totalMedals} sub={`🥇${metrics.goldMedals} 🥈${metrics.silverMedals} 🥉${metrics.bronzeMedals}`} color="bg-amber-100 text-amber-700" accent="border-l-amber-500" />
        </div>

        {/* ── Registration Status Summary ── */}
        {metrics.activeRegistrations > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-8">
            <h2 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
              <Activity className="w-4 h-4 text-gray-400" />
              Statuts d'inscription — Vue d'ensemble
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Approuvées', value: metrics.approvedRegistrations, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200', icon: CheckCircle2 },
                { label: 'En attente', value: metrics.pendingRegistrations, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: Clock },
                { label: 'Refusées', value: metrics.rejectedRegistrations, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: XCircle },
                { label: 'Total', value: metrics.activeRegistrations, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', icon: Activity },
              ].map(item => {
                const ItemIcon = item.icon;
                return (
                  <div key={item.label} className={`rounded-xl border p-3 flex items-center gap-3 ${item.bg} ${item.border}`}>
                    <ItemIcon className={`w-5 h-5 flex-shrink-0 ${item.color}`} />
                    <div>
                      <p className={`text-lg font-bold ${item.color}`}>{item.value}</p>
                      <p className="text-xs text-gray-500">{item.label}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl mb-6 overflow-x-auto">
          {tabs.map(tab => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all duration-150 ${
                  activeTab === tab.key
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <TabIcon className="w-4 h-4" />
                {tab.label}
                {tab.count !== undefined && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                    activeTab === tab.key ? 'bg-blue-100 text-blue-700' : 'bg-gray-200 text-gray-500'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── Loading ── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-gray-400">Chargement des données…</p>
            </div>
          </div>
        ) : (
          <>
            {/* ── Tab: Athletes ── */}
            {activeTab === 'athletes' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher un athlète, club, licence…"
                      value={athleteSearch}
                      onChange={e => setAthleteSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <select
                    value={regStatusFilter}
                    onChange={e => setRegStatusFilter(e.target.value)}
                    className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="approved">Approuvées</option>
                    <option value="pending">En attente</option>
                    <option value="rejected">Refusées</option>
                    <option value="confirmed">Confirmées</option>
                  </select>
                </div>

                {filteredAthletes.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
                    <Users className="w-10 h-10 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-400 text-sm">Aucun athlète trouvé</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredAthletes.map(athlete => {
                      const isExpanded = expandedAthleteId === athlete.athleteId;
                      const beltKey = (athlete.belt ?? '').toLowerCase();
                      const beltClass = beltStyle[beltKey] ?? 'bg-gray-100 text-gray-600 border border-gray-200';
                      return (
                        <div key={athlete.rosterId} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                          <div
                            className="flex items-center gap-4 p-4 cursor-pointer hover:bg-gray-50 transition-colors"
                            onClick={() => setExpandedAthleteId(isExpanded ? null : athlete.athleteId)}
                          >
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                              {athlete.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-semibold text-gray-900 text-sm">{athlete.name}</p>
                                {athlete.belt && (
                                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${beltClass}`}>
                                    {athlete.belt}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                {athlete.club && <span className="text-xs text-gray-400">{athlete.club}</span>}
                                {athlete.licenseNo && <span className="text-xs text-gray-400">#{athlete.licenseNo}</span>}
                                {athlete.age && <span className="text-xs text-gray-400">{athlete.age} ans</span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 flex-shrink-0">
                              <div className="text-right hidden sm:block">
                                <p className="text-sm font-semibold text-gray-900">{athlete.registrations.length}</p>
                                <p className="text-xs text-gray-400">inscription{athlete.registrations.length !== 1 ? 's' : ''}</p>
                              </div>
                              {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="border-t border-gray-100 px-4 pb-4 pt-3 bg-gray-50">
                              {athlete.registrations.length === 0 ? (
                                <p className="text-xs text-gray-400 text-center py-4">Aucune inscription pour cet athlète</p>
                              ) : (
                                <div className="space-y-2">
                                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Inscriptions aux compétitions</p>
                                  {athlete.registrations.map(reg => (
                                    <div key={reg.id} className="bg-white rounded-xl border border-gray-100 p-3 flex items-start justify-between gap-3">
                                      <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-gray-800 truncate">{reg.competitionTitle}</p>
                                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                                          <DisciplineBadge discipline={reg.discipline} />
                                          {reg.category && <span className="text-xs text-gray-400">{reg.category}</span>}
                                          {reg.competitionDate && (
                                            <span className="text-xs text-gray-400 flex items-center gap-1">
                                              <Calendar className="w-3 h-3" />
                                              {formatDate(reg.competitionDate)}
                                            </span>
                                          )}
                                          {reg.location && (
                                            <span className="text-xs text-gray-400 flex items-center gap-1">
                                              <MapPin className="w-3 h-3" />
                                              {reg.location}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <RegistrationStatusBadge status={reg.regStatus} />
                                    </div>
                                  ))}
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

            {/* ── Tab: Registrations ── */}
            {activeTab === 'registrations' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <select
                    value={regStatusFilter}
                    onChange={e => setRegStatusFilter(e.target.value)}
                    className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="approved">Approuvées</option>
                    <option value="pending">En attente</option>
                    <option value="rejected">Refusées</option>
                    <option value="confirmed">Confirmées</option>
                    <option value="waitlisted">Liste d'attente</option>
                  </select>
                  <p className="text-sm text-gray-500 self-center">{filteredRegistrations.length} inscription{filteredRegistrations.length !== 1 ? 's' : ''}</p>
                </div>

                {filteredRegistrations.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
                    <CheckCircle2 className="w-10 h-10 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-400 text-sm">Aucune inscription trouvée</p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50">
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Compétition</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Discipline</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Date</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {filteredRegistrations.map(reg => (
                            <tr key={reg.id} className="hover:bg-gray-50 transition-colors">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-400 to-violet-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                                    {(reg as any).athleteName?.charAt(0)?.toUpperCase() ?? '?'}
                                  </div>
                                  <span className="font-medium text-gray-800">{(reg as any).athleteName}</span>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-gray-800 max-w-[200px] truncate">{reg.competitionTitle}</p>
                                {reg.location && <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{reg.location}</p>}
                              </td>
                              <td className="px-4 py-3"><DisciplineBadge discipline={reg.discipline} /></td>
                              <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(reg.competitionDate)}</td>
                              <td className="px-4 py-3"><RegistrationStatusBadge status={reg.regStatus} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Competitions ── */}
            {activeTab === 'competitions' && (
              <div className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une compétition, lieu…"
                    value={compSearch}
                    onChange={e => setCompSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  />
                </div>

                {filteredCompetitions.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
                    <Trophy className="w-10 h-10 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-400 text-sm">Aucune compétition à venir</p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredCompetitions.map(comp => {
                      const statusCfg = compStatusConfig[comp.status] ?? { label: comp.status, color: 'text-gray-600', bg: 'bg-gray-100' };
                      return (
                        <div key={comp.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 hover:shadow-md transition-all duration-200">
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <h3 className="font-semibold text-gray-900 text-sm leading-tight flex-1">{comp.title}</h3>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${statusCfg.bg} ${statusCfg.color}`}>
                              {statusCfg.label}
                            </span>
                          </div>

                          <div className="space-y-1.5 mb-4">
                            <DisciplineBadge discipline={comp.discipline} />
                            {comp.dateStart && (
                              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                                <Calendar className="w-3.5 h-3.5 text-gray-400" />
                                {formatDate(comp.dateStart)}
                                {comp.dateEnd && comp.dateEnd !== comp.dateStart && ` → ${formatDate(comp.dateEnd)}`}
                              </div>
                            )}
                            {comp.location && (
                              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                                <MapPin className="w-3.5 h-3.5 text-gray-400" />
                                {comp.location}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                            <div className="flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-blue-500" />
                              <span className="text-xs font-semibold text-blue-700">{comp.enrolledCount}</span>
                              <span className="text-xs text-gray-400">athlète{comp.enrolledCount !== 1 ? 's' : ''} inscrit{comp.enrolledCount !== 1 ? 's' : ''}</span>
                            </div>
                            {comp.enrolledCount > 0 && (
                              <span className="text-xs text-green-600 font-medium flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Mon équipe
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Metrics ── */}
            {activeTab === 'metrics' && (
              <div className="space-y-6">
                {/* Medal breakdown */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                  <h2 className="text-sm font-semibold text-gray-700 mb-5 flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-500" />
                    Palmarès de l'équipe
                  </h2>
                  <div className="grid grid-cols-3 gap-4">
                    {[
                      { label: 'Or', value: metrics.goldMedals, emoji: '🥇', color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-200' },
                      { label: 'Argent', value: metrics.silverMedals, emoji: '🥈', color: 'text-gray-600', bg: 'bg-gray-50', border: 'border-gray-200' },
                      { label: 'Bronze', value: metrics.bronzeMedals, emoji: '🥉', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
                    ].map(m => (
                      <div key={m.label} className={`rounded-2xl border p-5 text-center ${m.bg} ${m.border}`}>
                        <p className="text-3xl mb-2">{m.emoji}</p>
                        <p className={`text-3xl font-bold ${m.color}`}>{m.value}</p>
                        <p className="text-xs text-gray-500 mt-1">{m.label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Discipline breakdown */}
                {metrics.disciplineBreakdown.length > 0 && (
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                    <h2 className="text-sm font-semibold text-gray-700 mb-5 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-blue-500" />
                      Répartition par discipline
                    </h2>
                    <div className="space-y-3">
                      {metrics.disciplineBreakdown.map(d => {
                        const maxCount = Math.max(...metrics.disciplineBreakdown.map(x => x.count), 1);
                        const pct = Math.round((d.count / maxCount) * 100);
                        const cfg = disciplineConfig[d.discipline] ?? { label: d.discipline, color: 'text-gray-600', bg: 'bg-gray-100', icon: Activity };
                        const DIcon = cfg.icon;
                        return (
                          <div key={d.discipline} className="flex items-center gap-4">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${cfg.bg}`}>
                              <DIcon className={`w-4 h-4 ${cfg.color}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-sm font-medium text-gray-700">{cfg.label}</span>
                                <div className="flex items-center gap-3 text-xs text-gray-500">
                                  <span>{d.count} inscription{d.count !== 1 ? 's' : ''}</span>
                                  {d.medals > 0 && <span className="text-amber-600 font-medium">🏅 {d.medals}</span>}
                                </div>
                              </div>
                              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-violet-500 transition-all duration-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Registration funnel */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                  <h2 className="text-sm font-semibold text-gray-700 mb-5 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-green-500" />
                    Entonnoir des inscriptions
                  </h2>
                  {metrics.activeRegistrations === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-4">Aucune inscription enregistrée</p>
                  ) : (
                    <div className="space-y-3">
                      {[
                        { label: 'Total inscriptions', value: metrics.activeRegistrations, color: 'bg-blue-500', pct: 100 },
                        { label: 'Approuvées / Confirmées', value: metrics.approvedRegistrations, color: 'bg-green-500', pct: Math.round((metrics.approvedRegistrations / metrics.activeRegistrations) * 100) },
                        { label: 'En attente', value: metrics.pendingRegistrations, color: 'bg-amber-400', pct: Math.round((metrics.pendingRegistrations / metrics.activeRegistrations) * 100) },
                        { label: 'Refusées', value: metrics.rejectedRegistrations, color: 'bg-red-400', pct: Math.round((metrics.rejectedRegistrations / metrics.activeRegistrations) * 100) },
                      ].map(item => (
                        <div key={item.label} className="flex items-center gap-4">
                          <span className="text-sm text-gray-600 w-44 flex-shrink-0">{item.label}</span>
                          <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${item.color} transition-all duration-500`} style={{ width: `${item.pct}%` }} />
                          </div>
                          <span className="text-sm font-semibold text-gray-800 w-8 text-right">{item.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
