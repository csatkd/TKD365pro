'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Calendar, TrendingUp, ClipboardList, Search, RefreshCw, CheckCircle2, Clock, XCircle, AlertCircle, Shield, Star, Swords, BarChart2, MapPin, Award, Filter, UserCheck, Medal, Trophy,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell,  } from 'recharts';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'team' | 'registrations' | 'calendar' | 'performance';

interface TeamAthlete {
  id: string;
  name: string;
  licenseNo: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
}

interface EventRegistration {
  id: string;
  fullName: string;
  email: string;
  clubName: string | null;
  beltGrade: string | null;
  weightCategory: string | null;
  ageCategory: string | null;
  registrationStatus: string;
  submittedAt: string;
  eventTitle: string | null;
  eventDate: string | null;
  eventType: string | null;
}

interface CalendarEvent {
  id: string;
  title: string;
  eventType: string;
  eventStatus: string;
  dateStart: string;
  dateEnd: string | null;
  venue: string | null;
  city: string | null;
  description: string | null;
  maxParticipants: number | null;
}

interface PerformanceEntry {
  athleteId: string;
  athleteName: string;
  wins: number;
  losses: number;
  totalMatches: number;
  winRate: number;
  category: string | null;
  belt: string | null;
}

interface AthleteQueryRow {
  id: string;
  name: string | null;
  license_no: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: number | null;
}

interface RegistrationQueryRow {
  id: string;
  full_name: string | null;
  email: string | null;
  club_name: string | null;
  belt_grade: string | null;
  weight_category: string | null;
  age_category: string | null;
  registration_status: string | null;
  submitted_at: string | null;
  tkd_events: { title: string | null; event_type: string | null; date_start: string | null } | null;
}

interface CalendarEventQueryRow {
  id: string;
  title: string | null;
  event_type: string | null;
  event_status: string | null;
  date_start: string | null;
  date_end: string | null;
  venue: string | null;
  city: string | null;
  description: string | null;
  max_participants: number | null;
}

interface PerformanceQueryRow {
  athlete_id: string;
  competition_name: string | null;
  result: string | null;
  rank: number | null;
}

interface AthleteSummaryRow {
  id: string;
  name: string | null;
  category: string | null;
  belt: string | null;
}

interface KpiCard {
  label: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  bg: string;
  trend?: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'club', 'federation', 'ligue', 'maitre'];

const tabs: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'team',          label: 'Équipe & Athlètes',     icon: Users },
  { key: 'registrations', label: 'Inscriptions',           icon: ClipboardList },
  { key: 'calendar',      label: 'Calendrier Événements',  icon: Calendar },
  { key: 'performance',   label: 'Performances',           icon: TrendingUp },
];

const beltColors: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700 border-gray-200',
  jaune:   'bg-yellow-50 text-yellow-700 border-yellow-200',
  orange:  'bg-orange-50 text-orange-700 border-orange-200',
  verte:   'bg-green-50 text-green-700 border-green-200',
  bleue:   'bg-blue-50 text-blue-700 border-blue-200',
  rouge:   'bg-red-50 text-red-700 border-red-200',
  noire:   'bg-gray-800 text-white border-gray-700',
  '1dan':  'bg-gray-900 text-white border-gray-800',
  '2dan':  'bg-gray-900 text-white border-gray-800',
  '3dan':  'bg-gray-900 text-white border-gray-800',
};

const regStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending:    { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-50',  icon: Clock },
  approved:   { label: 'Approuvée',  color: 'text-green-700',  bg: 'bg-green-50',  icon: CheckCircle2 },
  rejected:   { label: 'Rejetée',    color: 'text-red-700',    bg: 'bg-red-50',    icon: XCircle },
  waitlisted: { label: 'Liste att.', color: 'text-blue-700',   bg: 'bg-blue-50',   icon: AlertCircle },
};

const eventTypeConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  competition:  { label: 'Compétition', color: 'text-red-700',    bg: 'bg-red-50',    icon: Swords },
  formation:    { label: 'Formation',   color: 'text-blue-700',   bg: 'bg-blue-50',   icon: Award },
  stage:        { label: 'Stage',       color: 'text-purple-700', bg: 'bg-purple-50', icon: Star },
  passage_grade:{ label: 'Passage Grade', color: 'text-amber-700', bg: 'bg-amber-50', icon: Shield },
  autre:        { label: 'Autre',       color: 'text-navy-600',   bg: 'bg-navy-50',   icon: Calendar },
};

const eventStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  draft:      { label: 'Brouillon',  color: 'text-gray-600',   bg: 'bg-gray-100' },
  published:  { label: 'Publié',     color: 'text-green-700',  bg: 'bg-green-100' },
  ongoing:    { label: 'En cours',   color: 'text-blue-700',   bg: 'bg-blue-100' },
  completed:  { label: 'Terminé',    color: 'text-navy-600',   bg: 'bg-navy-100' },
  cancelled:  { label: 'Annulé',     color: 'text-red-700',    bg: 'bg-red-100' },
};

const PIE_COLORS = ['#f97316', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];

// ─── Component ────────────────────────────────────────────────────────────────

export default function CoachClubAdminPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('team');
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  // Data
  const [teamAthletes, setTeamAthletes] = useState<TeamAthlete[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [performanceData, setPerformanceData] = useState<PerformanceEntry[]>([]);

  // KPIs
  const [kpis, setKpis] = useState({
    totalAthletes: 0,
    activeAthletes: 0,
    pendingRegistrations: 0,
    upcomingEvents: 0,
    avgWinRate: 0,
    totalMatches: 0,
  });

  // Add athlete modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [allAthletes, setAllAthletes] = useState<TeamAthlete[]>([]);
  const [addSearch, setAddSearch] = useState('');
  const [addingAthlete, setAddingAthlete] = useState(false);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchTeamAthletes = useCallback(async () => {
    const { data, error } = await supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, status, age, gender, category, weight')
      .order('name');
    if (error) { toastError('Erreur chargement athlètes'); return; }
    const mapped: TeamAthlete[] = ((data ?? []) as AthleteQueryRow[]).map(a => ({
      id: a.id,
      name: a.name ?? '',
      licenseNo: a.license_no,
      club: a.club,
      belt: a.belt,
      status: a.status,
      age: a.age,
      gender: a.gender,
      category: a.category,
      weight: a.weight === null ? null : String(a.weight),
    }));
    setTeamAthletes(mapped);
    setKpis(prev => ({
      ...prev,
      totalAthletes: mapped.length,
      activeAthletes: mapped.filter(a => a.status === 'actif').length,
    }));
  }, []);

  const fetchRegistrations = useCallback(async () => {
    const { data, error } = await supabase
      .from('event_registrations')
      .select(`
        id, full_name, email, club_name, belt_grade, weight_category, age_category,
        registration_status, submitted_at,
        tkd_events!event_registrations_event_id_fkey(title, event_type, date_start)`)
      .order('submitted_at', { ascending: false })
      .limit(100);
    if (error) { toastError('Erreur chargement inscriptions'); return; }
    const mapped: EventRegistration[] = ((data ?? []) as unknown as RegistrationQueryRow[]).map(r => ({
      id: r.id,
      fullName: r.full_name ?? '',
      email: r.email ?? '',
      clubName: r.club_name,
      beltGrade: r.belt_grade,
      weightCategory: r.weight_category,
      ageCategory: r.age_category,
      registrationStatus: r.registration_status ?? '',
      submittedAt: r.submitted_at ?? '',
      eventTitle: r.tkd_events?.title ?? null,
      eventDate: r.tkd_events?.date_start ?? null,
      eventType: r.tkd_events?.event_type ?? null,
    }));
    setRegistrations(mapped);
    setKpis(prev => ({
      ...prev,
      pendingRegistrations: mapped.filter(r => r.registrationStatus === 'pending').length,
    }));
  }, []);

  const fetchCalendarEvents = useCallback(async () => {
    const today = new Date().toISOString().split('T')[0];
    const { data, error } = await supabase
      .from('tkd_events')
      .select('id, title, event_type, event_status, date_start, date_end, venue, city, description, max_participants')
      .gte('date_start', today)
      .order('date_start', { ascending: true })
      .limit(50);
    if (error) { toastError('Erreur chargement calendrier'); return; }
    const mapped: CalendarEvent[] = ((data ?? []) as CalendarEventQueryRow[]).map(e => ({
      id: e.id,
      title: e.title ?? '',
      eventType: e.event_type ?? '',
      eventStatus: e.event_status ?? '',
      dateStart: e.date_start ?? '',
      dateEnd: e.date_end,
      venue: e.venue,
      city: e.city,
      description: e.description,
      maxParticipants: e.max_participants,
    }));
    setCalendarEvents(mapped);
    setKpis(prev => ({
      ...prev,
      upcomingEvents: mapped.filter(e => e.eventStatus === 'published').length,
    }));
  }, []);

  const fetchPerformance = useCallback(async () => {
    const { data, error } = await supabase
      .from('athlete_competition_entries')
      .select('athlete_id, competition_name, result, rank:rank_position')
      // only entries that already have an outcome (a rank or a result label)
      .or('rank_position.not.is.null,result.neq.')
      .limit(200);
    if (error) { toastError('Erreur chargement performances'); return; }

    // Aggregate by athlete
    const map: Record<string, { wins: number; losses: number; total: number }> = {};
    ((data ?? []) as PerformanceQueryRow[]).forEach(row => {
      if (!map[row.athlete_id]) map[row.athlete_id] = { wins: 0, losses: 0, total: 0 };
      map[row.athlete_id].total++;
      if (row.rank === 1 || row.result?.toLowerCase().includes('victoire') || row.result?.toLowerCase().includes('or')) {
        map[row.athlete_id].wins++;
      } else {
        map[row.athlete_id].losses++;
      }
    });

    // Join with athletes
    const athleteIds = Object.keys(map);
    if (athleteIds.length === 0) { setPerformanceData([]); return; }
    const { data: athletes } = await supabase
      .from('athletes')
      .select('id, name, category, belt')
      .in('id', athleteIds.slice(0, 50));

    const perf: PerformanceEntry[] = ((athletes ?? []) as AthleteSummaryRow[]).map(a => {
      const stats = map[a.id] || { wins: 0, losses: 0, total: 0 };
      return {
        athleteId: a.id,
        athleteName: a.name ?? '',
        wins: stats.wins,
        losses: stats.losses,
        totalMatches: stats.total,
        winRate: stats.total > 0 ? Math.round((stats.wins / stats.total) * 100) : 0,
        category: a.category,
        belt: a.belt,
      };
    }).sort((a, b) => b.winRate - a.winRate);

    setPerformanceData(perf);
    const avg = perf.length > 0 ? Math.round(perf.reduce((s, p) => s + p.winRate, 0) / perf.length) : 0;
    setKpis(prev => ({
      ...prev,
      avgWinRate: avg,
      totalMatches: perf.reduce((s, p) => s + p.totalMatches, 0),
    }));
  }, []);

  const fetchAllAthletes = useCallback(async () => {
    const { data } = await supabase
      .from('athletes')
      .select('id, name, license_no, club, belt, status, age, gender, category, weight')
      .eq('status', 'actif')
      .order('name');
    setAllAthletes((data || []).map((a: any) => ({
      id: a.id, name: a.name, licenseNo: a.license_no, club: a.club,
      belt: a.belt, status: a.status, age: a.age, gender: a.gender,
      category: a.category, weight: a.weight,
    })));
  }, []);

  useEffect(() => {
    if (authLoading) return;
    const load = async () => {
      setLoading(true);
      await Promise.all([
        fetchTeamAthletes(),
        fetchRegistrations(),
        fetchCalendarEvents(),
        fetchPerformance(),
      ]);
      setLoading(false);
    };
    load();
  }, [authLoading, fetchTeamAthletes, fetchRegistrations, fetchCalendarEvents, fetchPerformance]);

  const handleRefresh = async () => {
    setLoading(true);
    await Promise.all([fetchTeamAthletes(), fetchRegistrations(), fetchCalendarEvents(), fetchPerformance()]);
    setLoading(false);
    toastSuccess('Données actualisées');
  };

  // ─── Derived Data ───────────────────────────────────────────────────────────

  const filteredAthletes = teamAthletes.filter(a => {
    const q = searchQuery.toLowerCase();
    const matchQ = !q || a.name?.toLowerCase().includes(q) || a.licenseNo?.toLowerCase().includes(q) || a.club?.toLowerCase().includes(q);
    const matchS = statusFilter === 'all' || a.status === statusFilter;
    return matchQ && matchS;
  });

  const filteredRegistrations = registrations.filter(r => {
    const q = searchQuery.toLowerCase();
    const matchQ = !q || r.fullName?.toLowerCase().includes(q) || r.eventTitle?.toLowerCase().includes(q);
    const matchS = statusFilter === 'all' || r.registrationStatus === statusFilter;
    return matchQ && matchS;
  });

  const filteredEvents = calendarEvents.filter(e => {
    const q = searchQuery.toLowerCase();
    const matchQ = !q || e.title?.toLowerCase().includes(q) || e.city?.toLowerCase().includes(q);
    const matchT = typeFilter === 'all' || e.eventType === typeFilter;
    return matchQ && matchT;
  });

  const filteredPerformance = performanceData.filter(p => {
    const q = searchQuery.toLowerCase();
    return !q || p.athleteName?.toLowerCase().includes(q) || p.category?.toLowerCase().includes(q);
  });

  // Chart data
  const beltDistribution = Object.entries(
    teamAthletes.reduce((acc, a) => {
      const b = a.belt || 'inconnue';
      acc[b] = (acc[b] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)
  ).map(([name, value]) => ({ name, value }));

  const winRateChartData = filteredPerformance.slice(0, 8).map(p => ({
    name: p.athleteName.split(' ').slice(-1)[0],
    winRate: p.winRate,
    matches: p.totalMatches,
  }));

  const regByStatus = Object.entries(
    registrations.reduce((acc, r) => {
      acc[r.registrationStatus] = (acc[r.registrationStatus] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)
  ).map(([name, value]) => ({ name: regStatusConfig[name]?.label || name, value }));

  // ─── Access Guard ───────────────────────────────────────────────────────────

  if (!authLoading && !isAllowed) {
    return (
      <div className="min-h-screen bg-navy-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center p-8 bg-white rounded-2xl shadow-sm border border-navy-100 max-w-md">
            <Shield className="w-12 h-12 text-red-400 mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-navy-800 mb-2">Accès Restreint</h2>
            <p className="text-navy-500 text-sm">Cette section est réservée aux coachs et gestionnaires de club.</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── KPI Cards ──────────────────────────────────────────────────────────────

  const kpiCards: KpiCard[] = [
    { label: 'Athlètes Équipe',    value: kpis.totalAthletes,         icon: Users,         color: 'text-primary-600',  bg: 'bg-primary-50',  trend: kpis.activeAthletes },
    { label: 'Actifs',             value: kpis.activeAthletes,        icon: UserCheck,     color: 'text-green-600',    bg: 'bg-green-50' },
    { label: 'Inscriptions Att.',  value: kpis.pendingRegistrations,  icon: ClipboardList, color: 'text-amber-600',    bg: 'bg-amber-50' },
    { label: 'Événements à venir', value: kpis.upcomingEvents,        icon: Calendar,      color: 'text-blue-600',     bg: 'bg-blue-50' },
    { label: 'Taux Victoire Moy.', value: `${kpis.avgWinRate}%`,      icon: TrendingUp,    color: 'text-purple-600',   bg: 'bg-purple-50' },
    { label: 'Total Matchs',       value: kpis.totalMatches,          icon: Swords,        color: 'text-red-600',      bg: 'bg-red-50' },
  ];

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 tracking-tight">
              Administration Coach & Club
            </h1>
            <p className="text-sm text-navy-500 mt-0.5">
              Gestion autonome de votre équipe, inscriptions, calendrier et performances
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-navy-200 text-sm font-medium text-navy-700 hover:bg-navy-50 transition-colors disabled:opacity-50 shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Row ─────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {kpiCards.map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className="bg-white rounded-2xl border border-navy-100 p-4 shadow-sm flex flex-col gap-2">
                <div className={`w-9 h-9 rounded-xl ${k.bg} flex items-center justify-center`}>
                  <Icon className={`w-4.5 h-4.5 ${k.color}`} />
                </div>
                <div>
                  <p className="text-xl font-bold text-navy-900 leading-none">{k.value}</p>
                  <p className="text-xs text-navy-500 mt-1 leading-tight">{k.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Tabs ────────────────────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          {/* Tab Bar */}
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setStatusFilter('all'); setTypeFilter('all'); }}
                  className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                    active
                      ? 'border-primary-500 text-primary-600 bg-primary-50/40' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search & Filter Bar */}
          <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-navy-50">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
              />
            </div>

            {activeTab === 'team' && (
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            )}

            {activeTab === 'registrations' && (
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="pending">En attente</option>
                <option value="approved">Approuvée</option>
                <option value="rejected">Rejetée</option>
                <option value="waitlisted">Liste d'attente</option>
              </select>
            )}

            {activeTab === 'calendar' && (
              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous les types</option>
                <option value="competition">Compétition</option>
                <option value="formation">Formation</option>
                <option value="stage">Stage</option>
                <option value="passage_grade">Passage de Grade</option>
              </select>
            )}
          </div>

          {/* ── Tab Content ─────────────────────────────────────────────── */}
          <div className="p-4">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw className="w-6 h-6 text-primary-400 animate-spin" />
                <span className="ml-3 text-navy-500 text-sm">Chargement...</span>
              </div>
            ) : (
              <>
                {/* ── TEAM TAB ──────────────────────────────────────────── */}
                {activeTab === 'team' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-navy-500">{filteredAthletes.length} athlète(s) trouvé(s)</p>
                    </div>

                    {filteredAthletes.length === 0 ? (
                      <div className="text-center py-12 text-navy-400">
                        <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucun athlète trouvé</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {filteredAthletes.map((athlete) => {
                          const beltClass = beltColors[athlete.belt?.toLowerCase() || ''] || 'bg-gray-100 text-gray-700 border-gray-200';
                          const isActive = athlete.status === 'actif';
                          return (
                            <div key={athlete.id} className="bg-navy-50/50 rounded-xl border border-navy-100 p-4 hover:border-primary-200 hover:bg-primary-50/20 transition-all group">
                              <div className="flex items-start justify-between mb-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-sm">
                                    {athlete.name?.charAt(0)?.toUpperCase() || '?'}
                                  </div>
                                  <div>
                                    <p className="font-semibold text-navy-800 text-sm leading-tight">{athlete.name}</p>
                                    <p className="text-xs text-navy-400">{athlete.licenseNo || '—'}</p>
                                  </div>
                                </div>
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-green-500' : 'bg-gray-400'}`} />
                                  {isActive ? 'Actif' : athlete.status || '—'}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {athlete.belt && (
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${beltClass}`}>
                                    Ceinture {athlete.belt}
                                  </span>
                                )}
                                {athlete.category && (
                                  <span className="px-2 py-0.5 rounded-full text-xs bg-blue-50 text-blue-700 border border-blue-100">
                                    {athlete.category}
                                  </span>
                                )}
                                {athlete.gender && (
                                  <span className="px-2 py-0.5 rounded-full text-xs bg-navy-100 text-navy-600">
                                    {athlete.gender}
                                  </span>
                                )}
                              </div>
                              {athlete.club && (
                                <p className="mt-2 text-xs text-navy-400 flex items-center gap-1">
                                  <Shield className="w-3 h-3" />
                                  {athlete.club}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Belt distribution mini chart */}
                    {beltDistribution.length > 0 && (
                      <div className="mt-6 bg-navy-50/50 rounded-xl border border-navy-100 p-4">
                        <h3 className="text-sm font-semibold text-navy-700 mb-3 flex items-center gap-2">
                          <BarChart2 className="w-4 h-4 text-primary-500" />
                          Répartition par Ceinture
                        </h3>
                        <ResponsiveContainer width="100%" height={160}>
                          <BarChart data={beltDistribution} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                            <Bar dataKey="value" fill="#f97316" radius={[4, 4, 0, 0]} name="Athlètes" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                )}

                {/* ── REGISTRATIONS TAB ─────────────────────────────────── */}
                {activeTab === 'registrations' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-navy-500">{filteredRegistrations.length} inscription(s)</p>
                      <div className="flex gap-2">
                        {(['pending', 'approved', 'rejected'] as const).map(s => (
                          <span key={s} className={`px-2.5 py-1 rounded-full text-xs font-medium ${regStatusConfig[s].bg} ${regStatusConfig[s].color}`}>
                            {registrations.filter(r => r.registrationStatus === s).length} {regStatusConfig[s].label}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Registrations by status chart */}
                    {regByStatus.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-2">
                        <div className="bg-navy-50/50 rounded-xl border border-navy-100 p-4">
                          <h3 className="text-sm font-semibold text-navy-700 mb-3">Répartition des Inscriptions</h3>
                          <ResponsiveContainer width="100%" height={140}>
                            <PieChart>
                              <Pie data={regByStatus} cx="50%" cy="50%" outerRadius={55} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
                                {regByStatus.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                              </Pie>
                              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="bg-navy-50/50 rounded-xl border border-navy-100 p-4">
                          <h3 className="text-sm font-semibold text-navy-700 mb-3">Résumé</h3>
                          <div className="space-y-2">
                            {regByStatus.map((item, i) => (
                              <div key={i} className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                                  <span className="text-sm text-navy-600">{item.name}</span>
                                </div>
                                <span className="text-sm font-semibold text-navy-800">{item.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {filteredRegistrations.length === 0 ? (
                      <div className="text-center py-12 text-navy-400">
                        <ClipboardList className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucune inscription trouvée</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-navy-100">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-navy-50 border-b border-navy-100">
                              <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Athlète</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Événement</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Catégorie</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Statut</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-navy-50">
                            {filteredRegistrations.map((reg) => {
                              const sc = regStatusConfig[reg.registrationStatus] || regStatusConfig['pending'];
                              const StatusIcon = sc.icon;
                              return (
                                <tr key={reg.id} className="hover:bg-navy-50/50 transition-colors">
                                  <td className="px-4 py-3">
                                    <div>
                                      <p className="font-medium text-navy-800">{reg.fullName}</p>
                                      <p className="text-xs text-navy-400">{reg.clubName || '—'}</p>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div>
                                      <p className="text-navy-700">{reg.eventTitle || '—'}</p>
                                      {reg.eventDate && (
                                        <p className="text-xs text-navy-400">
                                          {new Date(reg.eventDate).toLocaleDateString('fr-FR')}
                                        </p>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex flex-col gap-0.5">
                                      {reg.ageCategory && <span className="text-xs text-navy-600">{reg.ageCategory}</span>}
                                      {reg.weightCategory && <span className="text-xs text-navy-400">{reg.weightCategory}</span>}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                                      <StatusIcon className="w-3 h-3" />
                                      {sc.label}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-xs text-navy-400">
                                    {new Date(reg.submittedAt).toLocaleDateString('fr-FR')}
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

                {/* ── CALENDAR TAB ──────────────────────────────────────── */}
                {activeTab === 'calendar' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-navy-500">{filteredEvents.length} événement(s) à venir</p>
                    </div>

                    {filteredEvents.length === 0 ? (
                      <div className="text-center py-12 text-navy-400">
                        <Calendar className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="text-sm">Aucun événement à venir</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredEvents.map((event) => {
                          const typeConf = eventTypeConfig[event.eventType] || eventTypeConfig['autre'];
                          const statusConf = eventStatusConfig[event.eventStatus] || eventStatusConfig['draft'];
                          const TypeIcon = typeConf.icon;
                          const dateStart = new Date(event.dateStart);
                          const month = dateStart.toLocaleDateString('fr-FR', { month: 'short' }).toUpperCase();
                          const day = dateStart.getDate();

                          return (
                            <div key={event.id} className="flex gap-4 bg-navy-50/40 rounded-xl border border-navy-100 p-4 hover:border-primary-200 hover:bg-primary-50/10 transition-all">
                              {/* Date badge */}
                              <div className="flex-shrink-0 w-14 h-14 rounded-xl bg-white border border-navy-100 flex flex-col items-center justify-center shadow-sm">
                                <span className="text-xs font-semibold text-primary-500 uppercase leading-none">{month}</span>
                                <span className="text-xl font-bold text-navy-800 leading-none mt-0.5">{day}</span>
                              </div>

                              {/* Content */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <h3 className="font-semibold text-navy-800 text-sm leading-tight">{event.title}</h3>
                                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${typeConf.bg} ${typeConf.color}`}>
                                        <TypeIcon className="w-3 h-3" />
                                        {typeConf.label}
                                      </span>
                                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusConf.bg} ${statusConf.color}`}>
                                        {statusConf.label}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-3 mt-2 text-xs text-navy-500">
                                  {(event.venue || event.city) && (
                                    <span className="flex items-center gap-1">
                                      <MapPin className="w-3 h-3" />
                                      {[event.venue, event.city].filter(Boolean).join(', ')}
                                    </span>
                                  )}
                                  {event.dateEnd && (
                                    <span className="flex items-center gap-1">
                                      <Clock className="w-3 h-3" />
                                      Jusqu'au {new Date(event.dateEnd).toLocaleDateString('fr-FR')}
                                    </span>
                                  )}
                                  {event.maxParticipants && (
                                    <span className="flex items-center gap-1">
                                      <Users className="w-3 h-3" />
                                      Max {event.maxParticipants} participants
                                    </span>
                                  )}
                                </div>
                                {event.description && (
                                  <p className="mt-1.5 text-xs text-navy-400 line-clamp-2">{event.description}</p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── PERFORMANCE TAB ───────────────────────────────────── */}
                {activeTab === 'performance' && (
                  <div className="space-y-6">
                    {/* Charts row */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Win rate chart */}
                      <div className="bg-navy-50/50 rounded-xl border border-navy-100 p-4">
                        <h3 className="text-sm font-semibold text-navy-700 mb-3 flex items-center gap-2">
                          <TrendingUp className="w-4 h-4 text-primary-500" />
                          Taux de Victoire par Athlète (Top 8)
                        </h3>
                        {winRateChartData.length > 0 ? (
                          <ResponsiveContainer width="100%" height={180}>
                            <BarChart data={winRateChartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={[0, 100]} />
                              <Tooltip
                                contentStyle={{ fontSize: 12, borderRadius: 8 }}
                                formatter={(v: any) => [`${v}%`, 'Taux Victoire']}
                              />
                              <Bar dataKey="winRate" fill="#f97316" radius={[4, 4, 0, 0]} name="Taux Victoire %" />
                            </BarChart>
                          </ResponsiveContainer>
                        ) : (
                          <div className="flex items-center justify-center h-[180px] text-navy-400 text-sm">Aucune donnée</div>
                        )}
                      </div>

                      {/* Matches chart */}
                      <div className="bg-navy-50/50 rounded-xl border border-navy-100 p-4">
                        <h3 className="text-sm font-semibold text-navy-700 mb-3 flex items-center gap-2">
                          <Swords className="w-4 h-4 text-red-500" />
                          Matchs Disputés par Athlète
                        </h3>
                        {winRateChartData.length > 0 ? (
                          <ResponsiveContainer width="100%" height={180}>
                            <BarChart data={winRateChartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                              <Bar dataKey="matches" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Matchs" />
                            </BarChart>
                          </ResponsiveContainer>
                        ) : (
                          <div className="flex items-center justify-center h-[180px] text-navy-400 text-sm">Aucune donnée</div>
                        )}
                      </div>
                    </div>

                    {/* Performance table */}
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-semibold text-navy-700 flex items-center gap-2">
                          <Trophy className="w-4 h-4 text-amber-500" />
                          Classement des Performances
                        </h3>
                        <p className="text-xs text-navy-400">{filteredPerformance.length} athlète(s)</p>
                      </div>

                      {filteredPerformance.length === 0 ? (
                        <div className="text-center py-12 text-navy-400">
                          <TrendingUp className="w-10 h-10 mx-auto mb-3 opacity-40" />
                          <p className="text-sm">Aucune donnée de performance disponible</p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-navy-100">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-navy-50 border-b border-navy-100">
                                <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">#</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Athlète</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Catégorie</th>
                                <th className="text-center px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Victoires</th>
                                <th className="text-center px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Défaites</th>
                                <th className="text-center px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Total</th>
                                <th className="text-center px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Taux</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-navy-50">
                              {filteredPerformance.map((p, idx) => {
                                const beltClass = beltColors[p.belt?.toLowerCase() || ''] || 'bg-gray-100 text-gray-700 border-gray-200';
                                const isTop3 = idx < 3;
                                return (
                                  <tr key={p.athleteId} className={`hover:bg-navy-50/50 transition-colors ${isTop3 ? 'bg-amber-50/30' : ''}`}>
                                    <td className="px-4 py-3">
                                      {idx === 0 ? <Trophy className="w-4 h-4 text-amber-500" /> :
                                       idx === 1 ? <Medal className="w-4 h-4 text-gray-400" /> :
                                       idx === 2 ? <Medal className="w-4 h-4 text-amber-700" /> :
                                       <span className="text-xs text-navy-400 font-medium">{idx + 1}</span>}
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-xs">
                                          {p.athleteName.charAt(0)}
                                        </div>
                                        <div>
                                          <p className="font-medium text-navy-800">{p.athleteName}</p>
                                          {p.belt && (
                                            <span className={`px-1.5 py-0.5 rounded text-xs border ${beltClass}`}>
                                              {p.belt}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 text-xs text-navy-500">{p.category || '—'}</td>
                                    <td className="px-4 py-3 text-center">
                                      <span className="font-semibold text-green-600">{p.wins}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <span className="font-semibold text-red-500">{p.losses}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center text-navy-600 font-medium">{p.totalMatches}</td>
                                    <td className="px-4 py-3 text-center">
                                      <div className="flex items-center justify-center gap-1.5">
                                        <div className="w-16 h-1.5 rounded-full bg-navy-100 overflow-hidden">
                                          <div
                                            className="h-full rounded-full bg-primary-500 transition-all"
                                            style={{ width: `${p.winRate}%` }}
                                          />
                                        </div>
                                        <span className={`text-xs font-semibold ${p.winRate >= 60 ? 'text-green-600' : p.winRate >= 40 ? 'text-amber-600' : 'text-red-500'}`}>
                                          {p.winRate}%
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
