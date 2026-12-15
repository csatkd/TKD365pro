'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Calendar, Clock, CheckCircle2, XCircle, Activity, Swords, Star, Target, MapPin, Medal, BarChart2, RefreshCw, AlertCircle, Shield, ChevronDown, ChevronUp, Search, Filter, TrendingUp, User } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface MyRegistration {
  id: string;
  competitionId: string;
  competitionTitle: string;
  discipline: string | null;
  competitionDate: string | null;
  dateEnd: string | null;
  location: string | null;
  city: string | null;
  regStatus: string;
  paymentStatus: string | null;
  category: string | null;
  weightCategory: string | null;
  ageCategory: string | null;
  createdAt: string;
  compStatus: string | null;
}

interface UpcomingEvent {
  id: string;
  title: string;
  discipline: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  location: string | null;
  city: string | null;
  status: string;
  myRegStatus: string | null;
  category: string | null;
}

interface CompetitionResult {
  id: string;
  competitionTitle: string;
  discipline: string | null;
  date: string | null;
  location: string | null;
  category: string | null;
  rankPosition: number | null;
  score: number | null;
  resultLabel: string | null;
  medalType: string | null;
}

interface MedalsByDiscipline {
  discipline: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
  participations: number;
}

interface AthleteStats {
  totalRegistrations: number;
  approvedRegistrations: number;
  pendingRegistrations: number;
  rejectedRegistrations: number;
  upcomingEvents: number;
  totalMedals: number;
  goldMedals: number;
  silverMedals: number;
  bronzeMedals: number;
}

type TabKey = 'upcoming' | 'registrations' | 'history' | 'medals';

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['athlete', 'federation', 'maitre', 'club', 'ligue', 'coach'];

const regStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: Clock },
  approved: { label: 'Approuvée', color: 'text-green-700', bg: 'bg-green-50 border-green-200', icon: CheckCircle2 },
  rejected: { label: 'Refusée', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: XCircle },
  confirmed: { label: 'Confirmée', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', icon: CheckCircle2 },
  waitlisted: { label: 'Liste attente', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200', icon: Clock },
};

const disciplineConfig: Record<string, { label: string; color: string; bg: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; accent: string }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-blue-700', bg: 'bg-blue-50', icon: Swords, accent: 'border-l-blue-500' },
  poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', icon: Star, accent: 'border-l-violet-500' },
  casse: { label: 'Casse', color: 'text-orange-700', bg: 'bg-orange-50', icon: Target, accent: 'border-l-orange-500' },
  Kyorugi: { label: 'Kyorugi', color: 'text-blue-700', bg: 'bg-blue-50', icon: Swords, accent: 'border-l-blue-500' },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', icon: Star, accent: 'border-l-violet-500' },
  Casse: { label: 'Casse', color: 'text-orange-700', bg: 'bg-orange-50', icon: Target, accent: 'border-l-orange-500' },
};

const medalConfig: Record<string, { label: string; color: string; bg: string; border: string }> = {
  gold: { label: 'Or', color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-300' },
  silver: { label: 'Argent', color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-300' },
  bronze: { label: 'Bronze', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300' },
};

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function getMedalFromRank(rank: number | null, label: string | null): string | null {
  if (label) {
    const l = label.toLowerCase();
    if (l.includes('or') || l.includes('gold') || l === '1er' || l === '1ère') return 'gold';
    if (l.includes('argent') || l.includes('silver') || l === '2ème' || l === '2e') return 'silver';
    if (l.includes('bronze') || l === '3ème' || l === '3e') return 'bronze';
  }
  if (rank === 1) return 'gold';
  if (rank === 2) return 'silver';
  if (rank === 3) return 'bronze';
  return null;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value, sub, color, accent }: {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; label: string; value: number | string; sub?: string; color: string; accent?: string;
}) {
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
  const cfg = disciplineConfig[discipline] ?? { label: discipline, color: 'text-gray-600', bg: 'bg-gray-50', icon: Activity, accent: '' };
  const DIcon = cfg.icon as React.ComponentType<React.SVGProps<SVGSVGElement>>;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      <DIcon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function MedalBadge({ rank, label }: { rank: number | null; label: string | null }) {
  const medal = getMedalFromRank(rank, label);
  if (!medal) {
    if (rank) return <span className="text-xs text-gray-500 font-medium">#{rank}</span>;
    return <span className="text-xs text-gray-400">—</span>;
  }
  const cfg = medalConfig[medal];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      <Medal className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function AthleteCompetitionEnrollmentsPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('upcoming');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [registrations, setRegistrations] = useState<MyRegistration[]>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingEvent[]>([]);
  const [history, setHistory] = useState<CompetitionResult[]>([]);
  const [medalsByDiscipline, setMedalsByDiscipline] = useState<MedalsByDiscipline[]>([]);
  const [stats, setStats] = useState<AthleteStats>({
    totalRegistrations: 0, approvedRegistrations: 0, pendingRegistrations: 0,
    rejectedRegistrations: 0, upcomingEvents: 0, totalMedals: 0,
    goldMedals: 0, silverMedals: 0, bronzeMedals: 0,
  });

  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState<string>('all');
  const [histSearch, setHistSearch] = useState('');
  const [histDisciplineFilter, setHistDisciplineFilter] = useState<string>('all');
  const [expandedRegId, setExpandedRegId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetch ────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Find athlete profile linked to this user
      const { data: athleteData } = await supabase
        .from('athletes')
        .select('id, name, license_no, club, belt, status')
        .eq('user_id', user.id)
        .maybeSingle();

      const athleteId = athleteData?.id ?? null;

      // Fetch my registrations
      let regsQuery = supabase
        .from('athlete_competition_entries')
        .select(`id, athlete_id, registration_status:entry_status, payment_status, category, weight_category, age_category:belt_category, created_at,
          competition:competitions(id, title:name, comp_type, date_start, date_end, location, city, status)`)
        .order('created_at', { ascending: false });

      if (athleteId) {
        regsQuery = regsQuery.eq('athlete_id', athleteId);
      } else {
        regsQuery = regsQuery.eq('athlete_id', user.id);
      }

      const { data: regsData } = await regsQuery;

      const myRegs: MyRegistration[] = (regsData ?? []).map((r: any) => {
        const comp = Array.isArray(r.competition) ? r.competition[0] : r.competition;
        return {
          id: r.id,
          competitionId: comp?.id ?? '',
          competitionTitle: comp?.title ?? '—',
          discipline: comp?.comp_type ?? null,
          competitionDate: comp?.date_start ?? null,
          dateEnd: comp?.date_end ?? null,
          location: comp?.location ?? null,
          city: comp?.city ?? null,
          regStatus: r.registration_status ?? 'pending',
          paymentStatus: r.payment_status ?? null,
          category: r.category ?? null,
          weightCategory: r.weight_category ?? null,
          ageCategory: r.age_category ?? null,
          createdAt: r.created_at,
          compStatus: comp?.status ?? null,
        };
      });

      setRegistrations(myRegs);

      // Fetch upcoming competitions (open/published)
      const today = new Date().toISOString().split('T')[0];
      const { data: upcomingData } = await supabase
        .from('competitions')
        .select('id, title:name, comp_type, date_start, date_end, location, city, status')
        .gte('date_start', today)
        .in('status', ['à venir', 'en cours'])
        .order('date_start', { ascending: true })
        .limit(20);

      const upcomingEvts: UpcomingEvent[] = (upcomingData ?? []).map((c: any) => {
        const myReg = myRegs.find(r => r.competitionId === c.id);
        return {
          id: c.id,
          title: c.title,
          discipline: c.comp_type ?? null,
          dateStart: c.date_start ?? null,
          dateEnd: c.date_end ?? null,
          location: c.location ?? null,
          city: c.city ?? null,
          status: c.status ?? 'brouillon',
          myRegStatus: myReg?.regStatus ?? null,
          category: myReg?.category ?? null,
        };
      });

      setUpcomingEvents(upcomingEvts);

      // Fetch competition results / history
      let resultsQuery = supabase
        .from('competition_final_results')
        .select(`id, competition_id, athlete_name, category:category_name, discipline:event_type, rank_position:final_rank,
          score:total_score, result_label:medal, published_at:recorded_at, created_at,
          competition:competitions(id, title:name, date_start, location)`)
        .eq('publish_status', 'published')
        .order('created_at', { ascending: false })
        .limit(50);

      if (athleteData?.name) {
        resultsQuery = resultsQuery.ilike('athlete_name', `%${athleteData.name}%`);
      }

      const { data: resultsData } = await resultsQuery;
      const resultsCompetitionIds = [...new Set((resultsData ?? []).map((result: any) => result.competition_id))];
      let publishedResults = resultsData ?? [];
      if (resultsCompetitionIds.length > 0) {
        const { data: workflowStates, error: workflowError } = await supabase
          .from('competition_workflow_states')
          .select('competition_id, phase')
          .in('competition_id', resultsCompetitionIds);
        if (workflowError) throw workflowError;
        const officiallyPublishedIds = new Set(
          (workflowStates ?? [])
            .filter((state: { competition_id: string; phase: string }) => state.phase === 'published')
            .map((state: { competition_id: string; phase: string }) => state.competition_id)
        );
        publishedResults = publishedResults.filter((result: any) => officiallyPublishedIds.has(result.competition_id));
      }

      const historyItems: CompetitionResult[] = publishedResults.map((r: any) => {
        const comp = Array.isArray(r.competition) ? r.competition[0] : r.competition;
        return {
          id: r.id,
          competitionTitle: comp?.title ?? '—',
          discipline: r.discipline ?? null,
          date: comp?.date_start ?? r.published_at ?? r.created_at ?? null,
          location: comp?.location ?? null,
          category: r.category ?? null,
          rankPosition: r.rank_position ?? null,
          score: r.score ?? null,
          resultLabel: r.result_label ?? null,
          medalType: getMedalFromRank(r.rank_position, r.result_label),
        };
      });

      setHistory(historyItems);

      // Compute medals by discipline
      const disciplines = ['kyorugi', 'poomsae', 'casse'];
      const medalMap: Record<string, MedalsByDiscipline> = {};
      for (const d of disciplines) {
        medalMap[d] = { discipline: d, gold: 0, silver: 0, bronze: 0, total: 0, participations: 0 };
      }

      for (const h of historyItems) {
        const disc = (h.discipline ?? '').toLowerCase();
        if (!medalMap[disc]) {
          medalMap[disc] = { discipline: disc, gold: 0, silver: 0, bronze: 0, total: 0, participations: 0 };
        }
        medalMap[disc].participations++;
        if (h.medalType === 'gold') { medalMap[disc].gold++; medalMap[disc].total++; }
        else if (h.medalType === 'silver') { medalMap[disc].silver++; medalMap[disc].total++; }
        else if (h.medalType === 'bronze') { medalMap[disc].bronze++; medalMap[disc].total++; }
      }

      setMedalsByDiscipline(Object.values(medalMap).filter(m => m.participations > 0 || disciplines.includes(m.discipline)));

      // Compute stats
      const approved = myRegs.filter(r => r.regStatus === 'approved' || r.regStatus === 'confirmed').length;
      const pending = myRegs.filter(r => r.regStatus === 'pending').length;
      const rejected = myRegs.filter(r => r.regStatus === 'rejected').length;
      const upcoming = myRegs.filter(r => {
        const d = r.competitionDate;
        return d && d >= today && (r.regStatus === 'approved' || r.regStatus === 'confirmed' || r.regStatus === 'pending');
      }).length;
      const allMedals = Object.values(medalMap);
      const gold = allMedals.reduce((s, m) => s + m.gold, 0);
      const silver = allMedals.reduce((s, m) => s + m.silver, 0);
      const bronze = allMedals.reduce((s, m) => s + m.bronze, 0);

      setStats({
        totalRegistrations: myRegs.length,
        approvedRegistrations: approved,
        pendingRegistrations: pending,
        rejectedRegistrations: rejected,
        upcomingEvents: upcoming,
        totalMedals: gold + silver + bronze,
        goldMedals: gold,
        silverMedals: silver,
        bronzeMedals: bronze,
      });

    } catch (err) {
      console.error('Error fetching athlete competition data:', err);
      toastError('Erreur lors du chargement des données');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, isSuperAdmin, profile]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleRefresh = () => { setRefreshing(true); fetchData(); };

  // ─── Filtered data ────────────────────────────────────────────────────────

  const filteredRegs = registrations.filter(r => {
    const matchSearch = !regSearch || r.competitionTitle.toLowerCase().includes(regSearch.toLowerCase());
    const matchStatus = regStatusFilter === 'all' || r.regStatus === regStatusFilter;
    return matchSearch && matchStatus;
  });

  const filteredHistory = history.filter(h => {
    const matchSearch = !histSearch || h.competitionTitle.toLowerCase().includes(histSearch.toLowerCase());
    const matchDisc = histDisciplineFilter === 'all' || (h.discipline ?? '').toLowerCase() === histDisciplineFilter;
    return matchSearch && matchDisc;
  });

  // ─── Loading / Auth ───────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-500 text-sm">Chargement…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="text-center">
            <Shield className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Accès réservé aux athlètes</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Tabs ─────────────────────────────────────────────────────────────────

  const tabs: { key: TabKey; label: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; count?: number }[] = [
    { key: 'upcoming', label: 'Événements à venir', icon: Calendar, count: stats.upcomingEvents },
    { key: 'registrations', label: 'Mes Inscriptions', icon: Activity, count: stats.totalRegistrations },
    { key: 'history', label: 'Historique', icon: Trophy, count: history.length },
    { key: 'medals', label: 'Médailles', icon: Medal, count: stats.totalMedals },
  ];

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <User className="w-7 h-7 text-blue-600" />
              Mon Espace Compétition
            </h1>
            <p className="text-gray-500 text-sm mt-1">Inscriptions, statuts, événements à venir, historique & médailles par discipline</p>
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

        {/* KPI Summary */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-gray-100 p-5 h-24 animate-pulse">
                <div className="flex gap-4">
                  <div className="w-12 h-12 bg-gray-100 rounded-xl" />
                  <div className="flex-1 space-y-2 pt-1">
                    <div className="h-5 bg-gray-100 rounded w-1/2" />
                    <div className="h-3 bg-gray-100 rounded w-3/4" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <KpiCard icon={Activity} label="Total inscriptions" value={stats.totalRegistrations} sub={`${stats.approvedRegistrations} approuvées`} color="bg-blue-50 text-blue-600" accent="border-l-blue-500" />
            <KpiCard icon={Calendar} label="Événements à venir" value={stats.upcomingEvents} sub="avec inscription active" color="bg-green-50 text-green-600" accent="border-l-green-500" />
            <KpiCard icon={Clock} label="En attente" value={stats.pendingRegistrations} sub="en cours de traitement" color="bg-amber-50 text-amber-600" accent="border-l-amber-500" />
            <KpiCard icon={Medal} label="Médailles totales" value={stats.totalMedals} sub={`🥇${stats.goldMedals} 🥈${stats.silverMedals} 🥉${stats.bronzeMedals}`} color="bg-yellow-50 text-yellow-600" accent="border-l-yellow-500" />
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-gray-200 rounded-2xl p-1 mb-6 shadow-sm overflow-x-auto">
          {tabs.map(tab => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 whitespace-nowrap flex-1 justify-center ${
                  activeTab === tab.key
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                <TabIcon className="w-4 h-4" />
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-12 flex items-center justify-center shadow-sm">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-gray-400 text-sm">Chargement des données…</p>
            </div>
          </div>
        ) : (
          <>
            {/* ── Tab: Upcoming Events ─────────────────────────────────────── */}
            {activeTab === 'upcoming' && (
              <div className="space-y-4">
                {upcomingEvents.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center shadow-sm">
                    <Calendar className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucun événement à venir</p>
                    <p className="text-gray-400 text-sm mt-1">Les compétitions ouvertes apparaîtront ici</p>
                  </div>
                ) : (
                  upcomingEvents.map(evt => {
                    const discCfg = disciplineConfig[(evt.discipline ?? '').toLowerCase()] ?? disciplineConfig[evt.discipline ?? ''] ?? null;
                    const DiscIcon = discCfg?.icon as React.ComponentType<React.SVGProps<SVGSVGElement>> | undefined;
                    return (
                      <div key={evt.id} className={`bg-white rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-md transition-all duration-200 ${discCfg ? `border-l-4 ${discCfg.accent}` : ''}`}>
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-2">
                              {discCfg && DiscIcon && (
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${discCfg.bg} ${discCfg.color}`}>
                                  <DiscIcon className="w-3 h-3" />
                                  {discCfg.label}
                                </span>
                              )}
                              {evt.myRegStatus && <RegistrationStatusBadge status={evt.myRegStatus} />}
                              {evt.category && (
                                <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{evt.category}</span>
                              )}
                            </div>
                            <h3 className="font-semibold text-gray-900 text-base leading-tight">{evt.title}</h3>
                            <div className="flex items-center gap-4 mt-2 text-sm text-gray-500 flex-wrap">
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5" />
                                {formatDate(evt.dateStart)}{evt.dateEnd && evt.dateEnd !== evt.dateStart ? ` → ${formatDate(evt.dateEnd)}` : ''}
                              </span>
                              {(evt.location || evt.city) && (
                                <span className="flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5" />
                                  {[evt.city, evt.location].filter(Boolean).join(', ')}
                                </span>
                              )}
                            </div>
                          </div>
                          {!evt.myRegStatus && (
                            <span className="text-xs bg-blue-50 text-blue-600 border border-blue-200 px-3 py-1 rounded-full font-medium self-start">
                              Non inscrit
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ── Tab: My Registrations ────────────────────────────────────── */}
            {activeTab === 'registrations' && (
              <div className="space-y-4">
                {/* Filters */}
                <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher une compétition…"
                      value={regSearch}
                      onChange={e => setRegSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                    />
                  </div>
                  <div className="relative">
                    <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <select
                      value={regStatusFilter}
                      onChange={e => setRegStatusFilter(e.target.value)}
                      className="pl-9 pr-8 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 bg-white appearance-none"
                    >
                      <option value="all">Tous les statuts</option>
                      <option value="pending">En attente</option>
                      <option value="approved">Approuvée</option>
                      <option value="confirmed">Confirmée</option>
                      <option value="rejected">Refusée</option>
                      <option value="waitlisted">Liste attente</option>
                    </select>
                  </div>
                </div>

                {/* Registration status overview */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Approuvées', count: stats.approvedRegistrations, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
                    { label: 'En attente', count: stats.pendingRegistrations, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
                    { label: 'Refusées', count: stats.rejectedRegistrations, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
                    { label: 'Total', count: stats.totalRegistrations, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
                  ].map(s => (
                    <div key={s.label} className={`${s.bg} border ${s.border} rounded-xl p-3 text-center`}>
                      <p className={`text-xl font-bold ${s.color}`}>{s.count}</p>
                      <p className={`text-xs font-medium ${s.color} opacity-80`}>{s.label}</p>
                    </div>
                  ))}
                </div>

                {/* Registrations list */}
                {filteredRegs.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center shadow-sm">
                    <Activity className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucune inscription trouvée</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredRegs.map(reg => {
                      const isExpanded = expandedRegId === reg.id;
                      return (
                        <div key={reg.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                          <button
                            onClick={() => setExpandedRegId(isExpanded ? null : reg.id)}
                            className="w-full p-5 flex items-start justify-between gap-3 hover:bg-gray-50/50 transition-colors text-left"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                                <DisciplineBadge discipline={reg.discipline} />
                                <RegistrationStatusBadge status={reg.regStatus} />
                                {reg.category && <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{reg.category}</span>}
                              </div>
                              <p className="font-semibold text-gray-900 text-sm leading-tight">{reg.competitionTitle}</p>
                              <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-400 flex-wrap">
                                <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{formatDate(reg.competitionDate)}</span>
                                {reg.location && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{reg.location}</span>}
                              </div>
                            </div>
                            {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0 mt-1" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0 mt-1" />}
                          </button>
                          {isExpanded && (
                            <div className="border-t border-gray-100 px-5 py-4 bg-gray-50/50">
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                                {reg.weightCategory && (
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Catégorie poids</p>
                                    <p className="font-medium text-gray-700">{reg.weightCategory}</p>
                                  </div>
                                )}
                                {reg.ageCategory && (
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Catégorie âge</p>
                                    <p className="font-medium text-gray-700">{reg.ageCategory}</p>
                                  </div>
                                )}
                                {reg.paymentStatus && (
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Paiement</p>
                                    <p className="font-medium text-gray-700 capitalize">{reg.paymentStatus}</p>
                                  </div>
                                )}
                                <div>
                                  <p className="text-xs text-gray-400 mb-0.5">Inscrit le</p>
                                  <p className="font-medium text-gray-700">{formatDate(reg.createdAt)}</p>
                                </div>
                                {reg.dateEnd && (
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Fin compétition</p>
                                    <p className="font-medium text-gray-700">{formatDate(reg.dateEnd)}</p>
                                  </div>
                                )}
                                {reg.compStatus && (
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Statut compétition</p>
                                    <p className="font-medium text-gray-700 capitalize">{reg.compStatus}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: History ─────────────────────────────────────────────── */}
            {activeTab === 'history' && (
              <div className="space-y-4">
                {/* Filters */}
                <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher dans l'historique…"
                      value={histSearch}
                      onChange={e => setHistSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                    />
                  </div>
                  <div className="relative">
                    <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <select
                      value={histDisciplineFilter}
                      onChange={e => setHistDisciplineFilter(e.target.value)}
                      className="pl-9 pr-8 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 bg-white appearance-none"
                    >
                      <option value="all">Toutes disciplines</option>
                      <option value="kyorugi">Kyorugi</option>
                      <option value="poomsae">Poomsae</option>
                      <option value="casse">Casse</option>
                    </select>
                  </div>
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center shadow-sm">
                    <Trophy className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucun résultat dans l'historique</p>
                    <p className="text-gray-400 text-sm mt-1">Vos résultats de compétition apparaîtront ici</p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50/50">
                            <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Compétition</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Discipline</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Catégorie</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Date</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Résultat</th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Score</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {filteredHistory.map(h => (
                            <tr key={h.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="px-5 py-3.5">
                                <p className="font-medium text-gray-900 leading-tight">{h.competitionTitle}</p>
                                {h.location && <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1"><MapPin className="w-3 h-3" />{h.location}</p>}
                              </td>
                              <td className="px-4 py-3.5"><DisciplineBadge discipline={h.discipline} /></td>
                              <td className="px-4 py-3.5 text-gray-600">{h.category ?? '—'}</td>
                              <td className="px-4 py-3.5 text-gray-500 whitespace-nowrap">{formatDate(h.date)}</td>
                              <td className="px-4 py-3.5"><MedalBadge rank={h.rankPosition} label={h.resultLabel} /></td>
                              <td className="px-4 py-3.5 text-gray-600 font-mono">{h.score !== null ? h.score : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Medals by Discipline ────────────────────────────────── */}
            {activeTab === 'medals' && (
              <div className="space-y-6">
                {/* Medal summary */}
                <div className="grid grid-cols-3 gap-4">
                  {[
                    { type: 'gold', label: 'Médailles d\'Or', count: stats.goldMedals, emoji: '🥇', color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-200', accent: 'border-l-yellow-500' },
                    { type: 'silver', label: 'Médailles d\'Argent', count: stats.silverMedals, emoji: '🥈', color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', accent: 'border-l-slate-400' },
                    { type: 'bronze', label: 'Médailles de Bronze', count: stats.bronzeMedals, emoji: '🥉', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', accent: 'border-l-orange-500' },
                  ].map(m => (
                    <div key={m.type} className={`${m.bg} border ${m.border} border-l-4 ${m.accent} rounded-2xl p-5 text-center`}>
                      <p className="text-3xl mb-2">{m.emoji}</p>
                      <p className={`text-3xl font-bold ${m.color}`}>{m.count}</p>
                      <p className={`text-xs font-medium ${m.color} opacity-80 mt-1`}>{m.label}</p>
                    </div>
                  ))}
                </div>

                {/* Medals by discipline */}
                <div className="space-y-4">
                  <h2 className="text-base font-semibold text-gray-800 flex items-center gap-2">
                    <BarChart2 className="w-5 h-5 text-blue-500" />
                    Répartition par discipline
                  </h2>
                  {medalsByDiscipline.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center shadow-sm">
                      <Medal className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                      <p className="text-gray-500 font-medium">Aucune médaille enregistrée</p>
                      <p className="text-gray-400 text-sm mt-1">Vos médailles par discipline apparaîtront ici</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {medalsByDiscipline.map(m => {
                        const discKey = m.discipline.toLowerCase();
                        const discCfg = disciplineConfig[discKey] ?? { label: m.discipline, color: 'text-gray-700', bg: 'bg-gray-50', icon: Activity, accent: 'border-l-gray-400' };
                        const DiscIcon = discCfg.icon as React.ComponentType<React.SVGProps<SVGSVGElement>>;
                        const maxMedals = Math.max(m.gold, m.silver, m.bronze, 1);
                        return (
                          <div key={m.discipline} className={`bg-white rounded-2xl border border-gray-100 border-l-4 ${discCfg.accent} p-5 shadow-sm`}>
                            <div className="flex items-center gap-2 mb-4">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${discCfg.bg}`}>
                                <DiscIcon className={`w-5 h-5 ${discCfg.color}`} />
                              </div>
                              <div>
                                <p className="font-semibold text-gray-900 text-sm">{discCfg.label}</p>
                                <p className="text-xs text-gray-400">{m.participations} participation{m.participations > 1 ? 's' : ''}</p>
                              </div>
                            </div>
                            <div className="space-y-2.5">
                              {[
                                { label: '🥇 Or', count: m.gold, color: 'bg-yellow-400' },
                                { label: '🥈 Argent', count: m.silver, color: 'bg-slate-400' },
                                { label: '🥉 Bronze', count: m.bronze, color: 'bg-orange-400' },
                              ].map(bar => (
                                <div key={bar.label} className="flex items-center gap-2">
                                  <span className="text-xs text-gray-500 w-16 flex-shrink-0">{bar.label}</span>
                                  <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${bar.color} transition-all duration-500`}
                                      style={{ width: `${(bar.count / maxMedals) * 100}%` }}
                                    />
                                  </div>
                                  <span className="text-xs font-semibold text-gray-700 w-4 text-right">{bar.count}</span>
                                </div>
                              ))}
                            </div>
                            <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                              <span className="text-xs text-gray-400">Total médailles</span>
                              <span className="text-sm font-bold text-gray-900">{m.total}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Performance trend */}
                {history.length > 0 && (
                  <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
                    <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2 mb-4">
                      <TrendingUp className="w-4 h-4 text-blue-500" />
                      Derniers résultats
                    </h3>
                    <div className="space-y-2">
                      {history.slice(0, 5).map(h => (
                        <div key={h.id} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
                          <div className="flex items-center gap-3 min-w-0">
                            <DisciplineBadge discipline={h.discipline} />
                            <span className="text-sm text-gray-700 truncate">{h.competitionTitle}</span>
                          </div>
                          <div className="flex items-center gap-3 flex-shrink-0">
                            <span className="text-xs text-gray-400">{formatDate(h.date)}</span>
                            <MedalBadge rank={h.rankPosition} label={h.resultLabel} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
