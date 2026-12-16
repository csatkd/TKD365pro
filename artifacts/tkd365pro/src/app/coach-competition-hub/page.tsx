'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Trophy, Calendar, TrendingUp, Shield, Search, RefreshCw, Clock, CheckCircle2, Medal, ArrowUp, ArrowDown, Minus, Filter, Dumbbell, Target, Star, MapPin, ChevronDown, ChevronUp, Swords, BookOpen, UserCheck,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'roster' | 'schedules' | 'registrations' | 'progress';

interface RosterAthlete {
  id: string;
  athleteId: string;
  name: string;
  licenseNo: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  mentorshipType: string;
  assignedAt: string;
  expanded?: boolean;
}

interface TrainingSession {
  id: string;
  title: string;
  sessionDate: string;
  sessionTime: string | null;
  location: string | null;
  sessionType: string;
  discipline: string | null;
  athleteCount: number;
  notes: string | null;
  status: string;
}

interface CompetitionRegistration {
  id: string;
  athleteName: string;
  competitionTitle: string;
  competitionDate: string | null;
  location: string | null;
  discipline: string | null;
  category: string | null;
  status: string;
  paymentStatus: string | null;
  result: string | null;
  rankPosition: number | null;
}

interface ProgressRecord {
  id: string;
  athleteId: string;
  athleteName: string;
  periodLabel: string;
  wins: number;
  losses: number;
  draws: number;
  totalMatches: number;
  winRate: number;
  avgScore: number;
  poomsaeAvg: number;
  trend: 'up' | 'down' | 'stable';
}

interface CoachKPIs {
  totalAthletes: number;
  activeAthletes: number;
  upcomingCompetitions: number;
  totalRegistrations: number;
  avgWinRate: number;
  totalMedals: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const beltStyles: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700',
  jaune: 'bg-yellow-100 text-yellow-700',
  orange: 'bg-orange-100 text-orange-700',
  verte: 'bg-green-100 text-green-700',
  bleue: 'bg-blue-100 text-blue-700',
  rouge: 'bg-red-100 text-red-700',
  '1dan': 'bg-gray-900 text-white',
  '2dan': 'bg-gray-900 text-white',
  '3dan': 'bg-gray-900 text-white',
  '4dan': 'bg-gray-900 text-white',
  '5dan': 'bg-gray-900 text-white',
};

const sessionTypeConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  technique:    { label: 'Technique',    color: 'text-blue-700',   bg: 'bg-blue-50',   icon: Target },
  sparring:     { label: 'Sparring',     color: 'text-red-700',    bg: 'bg-red-50',    icon: Swords },
  poomsae:      { label: 'Poomsae',      color: 'text-purple-700', bg: 'bg-purple-50', icon: Star },
  physique:     { label: 'Physique',     color: 'text-orange-700', bg: 'bg-orange-50', icon: Dumbbell },
  tactique:     { label: 'Tactique',     color: 'text-teal-700',   bg: 'bg-teal-50',   icon: BookOpen },
  preparation:  { label: 'Préparation',  color: 'text-green-700',  bg: 'bg-green-50',  icon: CheckCircle2 },
};

const regStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  pending:   { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50' },
  approved:  { label: 'Approuvé',   color: 'text-green-700',  bg: 'bg-green-50' },
  rejected:  { label: 'Refusé',     color: 'text-red-700',    bg: 'bg-red-50' },
  confirmed: { label: 'Confirmé',   color: 'text-blue-700',   bg: 'bg-blue-50' },
  cancelled: { label: 'Annulé',     color: 'text-gray-600',   bg: 'bg-gray-100' },
};

const payStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  paid:    { label: 'Payé',      color: 'text-green-700', bg: 'bg-green-50' },
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50' },
  unpaid:  { label: 'Impayé',    color: 'text-red-700',   bg: 'bg-red-50' },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CoachCompetitionHubPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('roster');
  const [roster, setRoster] = useState<RosterAthlete[]>([]);
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [registrations, setRegistrations] = useState<CompetitionRegistration[]>([]);
  const [progress, setProgress] = useState<ProgressRecord[]>([]);
  const [kpis, setKpis] = useState<CoachKPIs>({
    totalAthletes: 0,
    activeAthletes: 0,
    upcomingCompetitions: 0,
    totalRegistrations: 0,
    avgWinRate: 0,
    totalMedals: 0,
  });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [beltFilter, setBeltFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedAthletes, setExpandedAthletes] = useState<Set<string>>(new Set());

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async () => {
    const { data, error } = await supabase
      .from('coach_athlete_roster')
      .select(`
        id, athlete_id, assigned_at, is_active, mentorship_type, notes,
        athlete:athletes(id, name, license_no, club, belt, status, age, gender, category, weight)`)
      .eq('is_active', true)
      .order('assigned_at', { ascending: false });
    if (error) { toastError('Erreur chargement effectif'); return; }
    setRoster((data || []).map((r: any) => ({
      id: r.id,
      athleteId: r.athlete_id,
      name: r.athlete?.name ?? '—',
      licenseNo: r.athlete?.license_no ?? null,
      club: r.athlete?.club ?? null,
      belt: r.athlete?.belt ?? null,
      status: r.athlete?.status ?? null,
      age: r.athlete?.age ?? null,
      gender: r.athlete?.gender ?? null,
      category: r.athlete?.category ?? null,
      weight: r.athlete?.weight ?? null,
      mentorshipType: r.mentorship_type ?? 'entrainement',
      assignedAt: r.assigned_at,
    })));
  }, []);

  const fetchSessions = useCallback(async () => {
    // Use competitions as training schedule proxy (upcoming events/competitions)
    const { data, error } = await supabase
      .from('competitions')
      .select('id, title:name, discipline:comp_type, date_start, date_end, location, status')
      .in('status', ['à venir', 'en cours'])
      .order('date_start', { ascending: true })
      .limit(20);
    if (error) { toastError('Erreur chargement programme'); return; }

    // Also fetch training events if available
    const { data: eventData } = await supabase
      .from('tkd_events')
      .select('id, title, event_date:date_start, location:venue, event_type, description, status:event_status')
      .gte('date_start', new Date().toISOString().split('T')[0])
      .order('date_start', { ascending: true })
      .limit(20);

    const sessionList: TrainingSession[] = [];

    (data || []).forEach((c: any) => {
      sessionList.push({
        id: `comp-${c.id}`,
        title: c.title,
        sessionDate: c.date_start ?? '',
        sessionTime: null,
        location: c.location,
        sessionType: 'preparation',
        discipline: c.discipline,
        athleteCount: 0,
        notes: null,
        status: c.status,
      });
    });

    (eventData || []).forEach((e: any) => {
      sessionList.push({
        id: `event-${e.id}`,
        title: e.title,
        sessionDate: e.event_date ?? '',
        sessionTime: null,
        location: e.location,
        sessionType: e.event_type ?? 'technique',
        discipline: null,
        athleteCount: 0,
        notes: e.description,
        status: e.status ?? 'planifié',
      });
    });

    sessionList.sort((a, b) => new Date(a.sessionDate).getTime() - new Date(b.sessionDate).getTime());
    setSessions(sessionList);
  }, []);

  const fetchRegistrations = useCallback(async () => {
    const { data, error } = await supabase
      .from('athlete_competition_entries')
      .select(`
        id, competition_name, competition_date, location, category,
        result, rank_position, athlete_id,
        athlete:athletes!athlete_competition_entries_athlete_id_fkey(name)`)
      .order('competition_date', { ascending: false })
      .limit(60);
    if (error) { toastError('Erreur chargement inscriptions'); return; }

    // Also fetch kyorugi registrations
    const { data: kyoData } = await supabase
      .from('kyorugi_registrations')
      .select(`
        id, status:registration_status, payment_status, category:weight_category, created_at,
        athlete:athletes(name),
        competition:competitions(title:name, date_start, location, discipline:comp_type)`)
      .order('created_at', { ascending: false })
      .limit(40);

    const regList: CompetitionRegistration[] = [];

    (data || []).forEach((e: any) => {
      regList.push({
        id: `entry-${e.id}`,
        athleteName: e.athlete?.name ?? '—',
        competitionTitle: e.competition_name ?? '—',
        competitionDate: e.competition_date,
        location: e.location,
        discipline: null,
        category: e.category,
        status: 'confirmed',
        paymentStatus: null,
        result: e.result,
        rankPosition: e.rank_position,
      });
    });

    (kyoData || []).forEach((k: any) => {
      regList.push({
        id: `kyo-${k.id}`,
        athleteName: k.athlete?.name ?? '—',
        competitionTitle: k.competition?.title ?? '—',
        competitionDate: k.competition?.date_start ?? null,
        location: k.competition?.location ?? null,
        discipline: k.competition?.discipline ?? 'kyorugi',
        category: k.category,
        status: k.status ?? 'pending',
        paymentStatus: k.payment_status,
        result: null,
        rankPosition: null,
      });
    });

    regList.sort((a, b) => {
      const da = a.competitionDate ? new Date(a.competitionDate).getTime() : 0;
      const db = b.competitionDate ? new Date(b.competitionDate).getTime() : 0;
      return db - da;
    });
    setRegistrations(regList);
  }, []);

  const fetchProgress = useCallback(async () => {
    const { data, error } = await supabase
      .from('athlete_performance_metrics')
      .select(`
        id, athlete_id, period_label, period_month, period_year,
        wins, losses, draws, total_matches, win_rate, avg_score, poomsae_avg,
        athlete:athletes(name)`)
      .order('period_year', { ascending: false })
      .order('period_month', { ascending: false })
      .limit(60);
    if (error) { toastError('Erreur chargement progression'); return; }

    // Group by athlete, compute trend from last 2 periods
    const byAthlete: Record<string, any[]> = {};
    (data || []).forEach((m: any) => {
      if (!byAthlete[m.athlete_id]) byAthlete[m.athlete_id] = [];
      byAthlete[m.athlete_id].push(m);
    });

    const progressList: ProgressRecord[] = [];
    Object.values(byAthlete).forEach((records) => {
      const latest = records[0];
      const prev = records[1];
      let trend: 'up' | 'down' | 'stable' = 'stable';
      if (prev) {
        const diff = Number(latest.win_rate) - Number(prev.win_rate);
        if (diff > 5) trend = 'up';
        else if (diff < -5) trend = 'down';
      }
      progressList.push({
        id: latest.id,
        athleteId: latest.athlete_id,
        athleteName: latest.athlete?.name ?? '—',
        periodLabel: latest.period_label ?? '—',
        wins: latest.wins || 0,
        losses: latest.losses || 0,
        draws: latest.draws || 0,
        totalMatches: latest.total_matches || 0,
        winRate: Number(latest.win_rate) || 0,
        avgScore: Number(latest.avg_score) || 0,
        poomsaeAvg: Number(latest.poomsae_avg) || 0,
        trend,
      });
    });

    progressList.sort((a, b) => b.winRate - a.winRate);
    setProgress(progressList);
  }, []);

  const computeKPIs = useCallback((
    ros: RosterAthlete[],
    sess: TrainingSession[],
    regs: CompetitionRegistration[],
    prog: ProgressRecord[],
  ) => {
    const active = ros.filter((a) => a.status === 'actif').length;
    const upcoming = sess.filter((s) => s.status === 'publié' || s.status === 'en_cours' || s.status === 'planifié').length;
    const medals = regs.filter((r) => r.rankPosition !== null && r.rankPosition <= 3).length;
    const avgWR = prog.length > 0
      ? Math.round(prog.reduce((acc, p) => acc + p.winRate, 0) / prog.length)
      : 0;
    setKpis({
      totalAthletes: ros.length,
      activeAthletes: active,
      upcomingCompetitions: upcoming,
      totalRegistrations: regs.length,
      avgWinRate: avgWR,
      totalMedals: medals,
    });
  }, []);

  useEffect(() => {
    if (authLoading) return;
    const load = async () => {
      setLoading(true);
      await Promise.all([fetchRoster(), fetchSessions(), fetchRegistrations(), fetchProgress()]);
      setLoading(false);
    };
    load();
  }, [authLoading, fetchRoster, fetchSessions, fetchRegistrations, fetchProgress]);

  useEffect(() => {
    computeKPIs(roster, sessions, registrations, progress);
  }, [roster, sessions, registrations, progress, computeKPIs]);

  // ─── Helpers ────────────────────────────────────────────────────────────────

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const toggleExpand = (id: string) => {
    setExpandedAthletes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const uniqueBelts = Array.from(new Set(roster.map((a) => a.belt).filter(Boolean))) as string[];

  const filteredRoster = roster.filter((a) => {
    const matchSearch = !searchQuery ||
      a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (a.licenseNo ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (a.club ?? '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchBelt = beltFilter === 'all' || a.belt === beltFilter;
    return matchSearch && matchBelt;
  });

  const filteredSessions = sessions.filter((s) => {
    const matchSearch = !searchQuery ||
      s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (s.location ?? '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || s.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredRegistrations = registrations.filter((r) => {
    const matchSearch = !searchQuery ||
      r.athleteName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.competitionTitle.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredProgress = progress.filter((p) =>
    !searchQuery || p.athleteName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // ─── Access Guard ────────────────────────────────────────────────────────────

  if (!authLoading && !isAllowed) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Shield className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Accès réservé aux coachs et staff fédéral</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <UserCheck className="w-6 h-6 text-primary-600" />
              Espace Coach — Compétitions
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Effectif · Programme d'entraînement · Inscriptions · Suivi progression
            </p>
          </div>
          <button
            onClick={() => {
              setLoading(true);
              Promise.all([fetchRoster(), fetchSessions(), fetchRegistrations(), fetchProgress()])
                .finally(() => setLoading(false));
            }}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Athlètes effectif', value: kpis.totalAthletes,        icon: Users,        color: 'text-blue-600',   bg: 'bg-blue-50' },
            { label: 'Actifs',            value: kpis.activeAthletes,        icon: CheckCircle2, color: 'text-green-600',  bg: 'bg-green-50' },
            { label: 'Séances / Compét.', value: kpis.upcomingCompetitions,  icon: Calendar,     color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Inscriptions',      value: kpis.totalRegistrations,    icon: Trophy,       color: 'text-orange-600', bg: 'bg-orange-50' },
            { label: 'Taux victoire moy.', value: `${kpis.avgWinRate}%`,     icon: TrendingUp,   color: 'text-teal-600',   bg: 'bg-teal-50' },
            { label: 'Médailles',         value: kpis.totalMedals,           icon: Medal,        color: 'text-amber-600',  bg: 'bg-amber-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col gap-2">
              <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
              </div>
              <div>
                <p className="text-xl font-bold text-gray-900">{loading ? '—' : kpi.value}</p>
                <p className="text-xs text-gray-500 leading-tight">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {/* Tab Bar */}
          <div className="border-b border-gray-200 px-4">
            <div className="flex gap-1 overflow-x-auto">
              {([
                { key: 'roster',        label: 'Effectif',       icon: Users },
                { key: 'schedules',     label: 'Programme',      icon: Calendar },
                { key: 'registrations', label: 'Inscriptions',   icon: Trophy },
                { key: 'progress',      label: 'Progression',    icon: TrendingUp },
              ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setStatusFilter('all'); }}
                  className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                    activeTab === tab.key
                      ? 'border-primary-600 text-primary-700' :'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <tab.icon className="w-4 h-4" />
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Search + Filter Bar */}
          <div className="px-4 py-3 border-b border-gray-100 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
            {activeTab === 'roster' && (
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-gray-400 shrink-0" />
                <select
                  value={beltFilter}
                  onChange={(e) => setBeltFilter(e.target.value)}
                  className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="all">Toutes ceintures</option>
                  {uniqueBelts.map((b) => (
                    <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
                  ))}
                </select>
              </div>
            )}
            {(activeTab === 'schedules' || activeTab === 'registrations') && (
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-gray-400 shrink-0" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="all">Tous statuts</option>
                  {activeTab === 'registrations' ? (
                    <>
                      <option value="pending">En attente</option>
                      <option value="approved">Approuvé</option>
                      <option value="confirmed">Confirmé</option>
                      <option value="rejected">Refusé</option>
                    </>
                  ) : (
                    <>
                      <option value="publié">Publié</option>
                      <option value="en_cours">En cours</option>
                      <option value="brouillon">Brouillon</option>
                      <option value="planifié">Planifié</option>
                    </>
                  )}
                </select>
              </div>
            )}
          </div>

          {/* Tab Content */}
          <div className="p-4">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw className="w-6 h-6 text-gray-400 animate-spin" />
                <span className="ml-2 text-gray-500 text-sm">Chargement…</span>
              </div>
            ) : (
              <>
                {/* ── Roster Tab ── */}
                {activeTab === 'roster' && (
                  <div className="space-y-2">
                    {filteredRoster.length === 0 ? (
                      <div className="text-center py-12">
                        <Users className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                        <p className="text-gray-500 text-sm">Aucun athlète dans l'effectif</p>
                      </div>
                    ) : (
                      filteredRoster.map((athlete) => {
                        const isExpanded = expandedAthletes.has(athlete.id);
                        const beltStyle = beltStyles[athlete.belt ?? ''] ?? 'bg-gray-100 text-gray-600';
                        return (
                          <div key={athlete.id} className="border border-gray-200 rounded-xl overflow-hidden">
                            <button
                              onClick={() => toggleExpand(athlete.id)}
                              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left"
                            >
                              <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                                <span className="text-sm font-bold text-primary-700">
                                  {athlete.name.charAt(0).toUpperCase()}
                                </span>
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-gray-900 text-sm">{athlete.name}</span>
                                  {athlete.belt && (
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${beltStyle}`}>
                                      {athlete.belt.charAt(0).toUpperCase() + athlete.belt.slice(1)}
                                    </span>
                                  )}
                                  {athlete.status && (
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                      athlete.status === 'actif' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                                    }`}>
                                      {athlete.status}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-gray-500 mt-0.5 truncate">
                                  {[athlete.club, athlete.category, athlete.licenseNo].filter(Boolean).join(' · ')}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs text-gray-400 hidden sm:block">
                                  Assigné {formatDate(athlete.assignedAt)}
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4 text-gray-400" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-gray-400" />
                                )}
                              </div>
                            </button>
                            {isExpanded && (
                              <div className="px-4 pb-4 pt-1 bg-gray-50 border-t border-gray-100">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Âge</p>
                                    <p className="font-medium text-gray-800">{athlete.age ?? '—'} ans</p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Genre</p>
                                    <p className="font-medium text-gray-800 capitalize">{athlete.gender ?? '—'}</p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Poids</p>
                                    <p className="font-medium text-gray-800">{athlete.weight ?? '—'}</p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-gray-400 mb-0.5">Type suivi</p>
                                    <p className="font-medium text-gray-800 capitalize">{athlete.mentorshipType}</p>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* ── Schedules Tab ── */}
                {activeTab === 'schedules' && (
                  <div className="space-y-3">
                    {filteredSessions.length === 0 ? (
                      <div className="text-center py-12">
                        <Calendar className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                        <p className="text-gray-500 text-sm">Aucune séance ou compétition planifiée</p>
                      </div>
                    ) : (
                      filteredSessions.map((session) => {
                        const typeConf = sessionTypeConfig[session.sessionType] ?? sessionTypeConfig['technique'];
                        const TypeIcon = typeConf.icon;
                        return (
                          <div key={session.id} className="flex items-start gap-4 p-4 border border-gray-200 rounded-xl hover:border-gray-300 transition-colors">
                            <div className={`w-10 h-10 rounded-xl ${typeConf.bg} flex items-center justify-center shrink-0`}>
                              <TypeIcon className={`w-5 h-5 ${typeConf.color}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-gray-900 text-sm">{session.title}</p>
                                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                                    <span className="flex items-center gap-1 text-xs text-gray-500">
                                      <Clock className="w-3 h-3" />
                                      {formatDate(session.sessionDate)}
                                      {session.sessionTime && ` · ${session.sessionTime}`}
                                    </span>
                                    {session.location && (
                                      <span className="flex items-center gap-1 text-xs text-gray-500">
                                        <MapPin className="w-3 h-3" />
                                        {session.location}
                                      </span>
                                    )}
                                  </div>
                                  {session.notes && (
                                    <p className="text-xs text-gray-400 mt-1 line-clamp-1">{session.notes}</p>
                                  )}
                                </div>
                                <div className="flex flex-col items-end gap-1 shrink-0">
                                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${typeConf.bg} ${typeConf.color}`}>
                                    {typeConf.label}
                                  </span>
                                  {session.discipline && (
                                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium capitalize">
                                      {session.discipline}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* ── Registrations Tab ── */}
                {activeTab === 'registrations' && (
                  <div className="overflow-x-auto">
                    {filteredRegistrations.length === 0 ? (
                      <div className="text-center py-12">
                        <Trophy className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                        <p className="text-gray-500 text-sm">Aucune inscription trouvée</p>
                      </div>
                    ) : (
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-200">
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Compétition</th>
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Date</th>
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Catégorie</th>
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut</th>
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Paiement</th>
                            <th className="text-left py-2 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden lg:table-cell">Résultat</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredRegistrations.map((reg) => {
                            const statusConf = regStatusConfig[reg.status] ?? regStatusConfig['pending'];
                            const payConf = reg.paymentStatus ? (payStatusConfig[reg.paymentStatus] ?? payStatusConfig['pending']) : null;
                            return (
                              <tr key={reg.id} className="hover:bg-gray-50 transition-colors">
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-2">
                                    <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                                      <span className="text-xs font-bold text-primary-700">
                                        {reg.athleteName.charAt(0).toUpperCase()}
                                      </span>
                                    </div>
                                    <span className="font-medium text-gray-900 whitespace-nowrap">{reg.athleteName}</span>
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div>
                                    <p className="font-medium text-gray-800 line-clamp-1">{reg.competitionTitle}</p>
                                    {reg.location && (
                                      <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                                        <MapPin className="w-3 h-3" />{reg.location}
                                      </p>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 hidden sm:table-cell text-gray-600 whitespace-nowrap">
                                  {formatDate(reg.competitionDate)}
                                </td>
                                <td className="py-3 px-3 hidden md:table-cell text-gray-600">
                                  {reg.category ?? '—'}
                                </td>
                                <td className="py-3 px-3">
                                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusConf.bg} ${statusConf.color}`}>
                                    {statusConf.label}
                                  </span>
                                </td>
                                <td className="py-3 px-3 hidden sm:table-cell">
                                  {payConf ? (
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${payConf.bg} ${payConf.color}`}>
                                      {payConf.label}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-gray-400">—</span>
                                  )}
                                </td>
                                <td className="py-3 px-3 hidden lg:table-cell">
                                  {reg.rankPosition !== null ? (
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                      reg.rankPosition === 1 ? 'bg-amber-100 text-amber-700' :
                                      reg.rankPosition === 2 ? 'bg-gray-200 text-gray-700' :
                                      reg.rankPosition === 3 ? 'bg-orange-100 text-orange-700': 'bg-gray-100 text-gray-600'
                                    }`}>
                                      {reg.rankPosition === 1 ? '🥇' : reg.rankPosition === 2 ? '🥈' : reg.rankPosition === 3 ? '🥉' : `#${reg.rankPosition}`}
                                    </span>
                                  ) : reg.result ? (
                                    <span className="text-xs text-gray-600 capitalize">{reg.result}</span>
                                  ) : (
                                    <span className="text-xs text-gray-400">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {/* ── Progress Tab ── */}
                {activeTab === 'progress' && (
                  <div className="space-y-3">
                    {filteredProgress.length === 0 ? (
                      <div className="text-center py-12">
                        <TrendingUp className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                        <p className="text-gray-500 text-sm">Aucune donnée de progression disponible</p>
                      </div>
                    ) : (
                      filteredProgress.map((p) => {
                        const TrendIcon = p.trend === 'up' ? ArrowUp : p.trend === 'down' ? ArrowDown : Minus;
                        const trendColor = p.trend === 'up' ? 'text-green-600' : p.trend === 'down' ? 'text-red-600' : 'text-amber-600';
                        const trendBg = p.trend === 'up' ? 'bg-green-50' : p.trend === 'down' ? 'bg-red-50' : 'bg-amber-50';
                        const winRateWidth = Math.min(p.winRate, 100);
                        return (
                          <div key={p.id} className="border border-gray-200 rounded-xl p-4 hover:border-gray-300 transition-colors">
                            <div className="flex items-start justify-between gap-3 mb-3">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                                  <span className="text-sm font-bold text-primary-700">
                                    {p.athleteName.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <div>
                                  <p className="font-semibold text-gray-900 text-sm">{p.athleteName}</p>
                                  <p className="text-xs text-gray-400">{p.periodLabel}</p>
                                </div>
                              </div>
                              <div className={`flex items-center gap-1 px-2 py-1 rounded-lg ${trendBg}`}>
                                <TrendIcon className={`w-3.5 h-3.5 ${trendColor}`} />
                                <span className={`text-xs font-semibold ${trendColor}`}>{Math.round(p.winRate)}%</span>
                              </div>
                            </div>

                            {/* Win Rate Bar */}
                            <div className="mb-3">
                              <div className="flex justify-between text-xs text-gray-500 mb-1">
                                <span>Taux de victoire</span>
                                <span>{Math.round(p.winRate)}%</span>
                              </div>
                              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    p.winRate >= 60 ? 'bg-green-500' : p.winRate >= 40 ? 'bg-amber-500' : 'bg-red-400'
                                  }`}
                                  style={{ width: `${winRateWidth}%` }}
                                />
                              </div>
                            </div>

                            {/* Stats Grid */}
                            <div className="grid grid-cols-4 gap-2 text-center">
                              <div className="bg-green-50 rounded-lg p-2">
                                <p className="text-lg font-bold text-green-700">{p.wins}</p>
                                <p className="text-xs text-green-600">V</p>
                              </div>
                              <div className="bg-red-50 rounded-lg p-2">
                                <p className="text-lg font-bold text-red-700">{p.losses}</p>
                                <p className="text-xs text-red-600">D</p>
                              </div>
                              <div className="bg-gray-50 rounded-lg p-2">
                                <p className="text-lg font-bold text-gray-700">{p.draws}</p>
                                <p className="text-xs text-gray-500">N</p>
                              </div>
                              <div className="bg-blue-50 rounded-lg p-2">
                                <p className="text-lg font-bold text-blue-700">{p.totalMatches}</p>
                                <p className="text-xs text-blue-600">Total</p>
                              </div>
                            </div>

                            {/* Score Averages */}
                            {(p.avgScore > 0 || p.poomsaeAvg > 0) && (
                              <div className="flex gap-4 mt-3 pt-3 border-t border-gray-100">
                                {p.avgScore > 0 && (
                                  <div className="flex items-center gap-1.5">
                                    <Swords className="w-3.5 h-3.5 text-red-500" />
                                    <span className="text-xs text-gray-500">Kyorugi moy.</span>
                                    <span className="text-xs font-semibold text-gray-800">{p.avgScore.toFixed(1)}</span>
                                  </div>
                                )}
                                {p.poomsaeAvg > 0 && (
                                  <div className="flex items-center gap-1.5">
                                    <Star className="w-3.5 h-3.5 text-purple-500" />
                                    <span className="text-xs text-gray-500">Poomsae moy.</span>
                                    <span className="text-xs font-semibold text-gray-800">{p.poomsaeAvg.toFixed(1)}</span>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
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
