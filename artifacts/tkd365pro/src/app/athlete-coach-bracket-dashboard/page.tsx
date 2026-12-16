'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Swords, Star, Zap, Activity, Clock, MapPin, Users, ChevronDown, ChevronUp, RefreshCw, Wifi, WifiOff, Medal, Target, Shield, Calendar, CheckCircle2, Play, Eye, ArrowRight, User, Loader2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'postponed' | 'cancelled';
type BracketStatus = 'draft' | 'seeding' | 'active' | 'completed' | 'archived';
type DashTab = 'mine' | 'overview' | 'bracket' | 'upcoming' | 'results';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  status: string;
  comp_type: string | null;
}

interface BracketSession {
  id: string;
  competition_id: string;
  pool_label: string;
  discipline: Discipline;
  age_category: string;
  gender: string;
  weight_min: number | null;
  weight_max: number | null;
  bracket_status: BracketStatus;
  athlete_count: number;
  seeding_method: string;
  created_at: string;
}

interface AthleteSeeding {
  id: string;
  session_id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  belt_rank: string;
  weight_kg: number | null;
  ranking_points: number;
  seed_number: number;
  is_bye: boolean;
  is_withdrawn: boolean;
}

interface ScheduledMatch {
  id: string;
  competition_id: string;
  bracket_session_id: string | null;
  pool_label: string;
  discipline: Discipline;
  ring_number: string;
  match_date: string;
  match_time: string;
  round_label: string;
  match_number: number;
  athlete_a_name: string;
  athlete_a_club: string;
  athlete_b_name: string;
  athlete_b_club: string;
  status: MatchStatus;
  notes: string;
}

interface DashboardStats {
  totalCompetitions: number;
  activeBrackets: number;
  upcomingMatches: number;
  completedMatches: number;
  mySeedings: number;
  myPools: number;
}

interface LiveBout {
  id: string;
  red_athlete_name: string;
  blue_athlete_name: string;
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  bout_status: string;
  winner: string | null;
  updated_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISC_CONFIG: Record<Discipline, { label: string; color: string; bg: string; border: string; icon: React.ReactNode; dot: string }> = {
  kyorugi: { label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} />,  dot: 'bg-red-500' },
  poomsae: { label: 'Poomsae',  color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={13} />,    dot: 'bg-violet-500' },
  casse:   { label: 'Casse',    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: <Zap size={13} />,     dot: 'bg-orange-500' },
};

const MATCH_STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
  scheduled:   { label: 'Planifié',    color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200',   dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',    color: 'text-emerald-700',bg: 'bg-emerald-50',border: 'border-emerald-200',dot: 'bg-emerald-500' },
  completed:   { label: 'Terminé',     color: 'text-slate-600',  bg: 'bg-slate-50',  border: 'border-slate-200',  dot: 'bg-slate-400' },
  postponed:   { label: 'Reporté',     color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  dot: 'bg-amber-500' },
  cancelled:   { label: 'Annulé',      color: 'text-rose-700',   bg: 'bg-rose-50',   border: 'border-rose-200',   dot: 'bg-rose-500' },
};

const BRACKET_STATUS_CONFIG: Record<BracketStatus, { label: string; color: string; bg: string }> = {
  draft:     { label: 'Brouillon',  color: 'text-slate-600',  bg: 'bg-slate-100' },
  seeding:   { label: 'Seeding',    color: 'text-blue-700',   bg: 'bg-blue-100' },
  active:    { label: 'Actif',      color: 'text-emerald-700',bg: 'bg-emerald-100' },
  completed: { label: 'Terminé',    color: 'text-violet-700', bg: 'bg-violet-100' },
  archived:  { label: 'Archivé',    color: 'text-slate-500',  bg: 'bg-slate-50' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtTime(t: string) {
  if (!t) return '—';
  return t.slice(0, 5);
}

function getSeedBadge(seed: number) {
  if (seed === 1) return { label: '#1', cls: 'bg-amber-100 text-amber-800 border border-amber-300' };
  if (seed === 2) return { label: '#2', cls: 'bg-slate-100 text-slate-700 border border-slate-300' };
  if (seed <= 4) return { label: `#${seed}`, cls: 'bg-orange-50 text-orange-700 border border-orange-200' };
  return { label: `#${seed}`, cls: 'bg-slate-50 text-slate-600 border border-slate-200' };
}

function normName(s: string | null | undefined) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

function sameAthlete(a: string | null | undefined, b: string | null | undefined) {
  const x = normName(a);
  const y = normName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const xs = x.split(' ').sort().join(' ');
  const ys = y.split(' ').sort().join(' ');
  return xs === ys;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ icon, label, value, sub, accent }: { icon: React.ReactNode; label: string; value: number | string; sub?: string; accent: string }) {
  return (
    <div className={`rounded-xl border bg-white p-4 flex items-start gap-3 shadow-sm`}>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${accent}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500 font-medium truncate">{label}</p>
        <p className="text-xl font-bold text-slate-800 leading-tight">{value}</p>
        {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function LivePulse() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
      </span>
      <span className="text-xs font-semibold text-emerald-700">Live</span>
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteCoachBracketDashboard() {
  const { user, profile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [tab, setTab] = useState<DashTab>('mine');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [bracketSessions, setBracketSessions] = useState<BracketSession[]>([]);
  const [athleteSeedings, setAthleteSeedings] = useState<AthleteSeeding[]>([]);
  const [scheduledMatches, setScheduledMatches] = useState<ScheduledMatch[]>([]);
  const [liveBouts, setLiveBouts] = useState<LiveBout[]>([]);
  const [stats, setStats] = useState<DashboardStats>({ totalCompetitions: 0, activeBrackets: 0, upcomingMatches: 0, completedMatches: 0, mySeedings: 0, myPools: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [expandedPool, setExpandedPool] = useState<string | null>(null);
  const [discFilter, setDiscFilter] = useState<Discipline | 'all'>('all');
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Data Fetching ────────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status, comp_type')
      .in('status', ['en cours', 'à venir', 'terminée'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (!error && data) {
      setCompetitions(data);
      if (data.length > 0 && !selectedComp) setSelectedComp(data[0].id);
    }
  }, [supabase, selectedComp]);

  const fetchBracketData = useCallback(async (compId: string) => {
    if (!compId) return;
    const [sessRes, seedRes, matchRes, boutRes] = await Promise.all([
      supabase.from('bracket_generation_sessions').select('*').eq('competition_id', compId).order('created_at', { ascending: false }),
      supabase.from('bracket_athlete_seeds').select('*').eq('competition_id', compId).order('seed_number', { ascending: true }),
      supabase.from('tournament_match_calendar').select('*').eq('competition_id', compId).order('match_date', { ascending: true }).order('match_time', { ascending: true }),
      supabase.from('referee_bouts').select('id, red_athlete_name, blue_athlete_name, red_score, blue_score, red_gam_jeom, blue_gam_jeom, bout_status, winner, updated_at').eq('competition_id', compId),
    ]);

    const sessions: BracketSession[] = sessRes.data || [];
    const seeds: AthleteSeeding[] = seedRes.data || [];
    const matches: ScheduledMatch[] = matchRes.data || [];

    setBracketSessions(sessions);
    setAthleteSeedings(seeds);
    setScheduledMatches(matches);
    setLiveBouts((boutRes.data as LiveBout[]) || []);

    const activeBrackets = sessions.filter(s => s.bracket_status === 'active').length;
    const upcomingMatches = matches.filter(m => m.status === 'scheduled' || m.status === 'in_progress').length;
    const completedMatches = matches.filter(m => m.status === 'completed').length;

    setStats(prev => ({
      ...prev,
      activeBrackets,
      upcomingMatches,
      completedMatches,
      mySeedings: seeds.length,
      myPools: sessions.length,
    }));
  }, [supabase]);

  const fetchAll = useCallback(async (showLoader = false) => {
    if (showLoader) setLoading(true);
    else setRefreshing(true);
    try {
      await fetchCompetitions();
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLastRefresh(new Date());
    }
  }, [fetchCompetitions]);

  useEffect(() => { fetchAll(true); }, []);

  useEffect(() => {
    if (selectedComp) fetchBracketData(selectedComp);
  }, [selectedComp, fetchBracketData]);

  // ── Realtime ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!selectedComp) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const channel = supabase
      .channel(`bracket-dashboard-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_match_calendar', filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchBracketData(selectedComp);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_generation_sessions', filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchBracketData(selectedComp);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_athlete_seeds', filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchBracketData(selectedComp);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts', filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchBracketData(selectedComp);
      })
      .subscribe((status) => {
        setIsOnline(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedComp, supabase, fetchBracketData]);

  // ── Derived Data ─────────────────────────────────────────────────────────────

  const filteredSessions = discFilter === 'all' ? bracketSessions : bracketSessions.filter(s => s.discipline === discFilter);
  const filteredMatches = discFilter === 'all' ? scheduledMatches : scheduledMatches.filter(m => m.discipline === discFilter);
  const liveMatches = filteredMatches.filter(m => m.status === 'in_progress');
  const upcomingMatchesList = filteredMatches.filter(m => m.status === 'scheduled');
  const completedMatchesList = filteredMatches.filter(m => m.status === 'completed');
  const selectedCompObj = competitions.find(c => c.id === selectedComp);

  const myName = profile?.fullName || '';
  const mySeeds = athleteSeedings.filter(s => sameAthlete(s.athlete_name, myName));
  const myMatches = scheduledMatches.filter(
    m => sameAthlete(m.athlete_a_name, myName) || sameAthlete(m.athlete_b_name, myName)
  );
  const findBout = (m: ScheduledMatch): LiveBout | undefined =>
    liveBouts.find(
      b =>
        (sameAthlete(b.red_athlete_name, m.athlete_a_name) && sameAthlete(b.blue_athlete_name, m.athlete_b_name)) ||
        (sameAthlete(b.red_athlete_name, m.athlete_b_name) && sameAthlete(b.blue_athlete_name, m.athlete_a_name))
    );

  // ── Render ────────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 text-slate-400 animate-spin" />
            <p className="text-sm text-slate-500">Chargement du tableau de bord…</p>
          </div>
        </div>
        <ToastContainer toasts={toasts} removeToast={removeToast} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Tableau de Bord Brackets</h1>
            <p className="text-sm text-slate-500 mt-0.5">Position bracket, matchs à venir, adversaires & résultats en temps réel</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              {isOnline ? <Wifi size={13} className="text-emerald-500" /> : <WifiOff size={13} className="text-rose-500" />}
              {isOnline ? <LivePulse /> : <span className="text-rose-600 font-medium">Hors ligne</span>}
            </span>
            <span className="text-xs text-slate-400">Mis à jour {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
            <button
              onClick={() => { fetchAll(false); if (selectedComp) fetchBracketData(selectedComp); }}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 flex-shrink-0">
              <Trophy size={16} className="text-amber-500" />
              <span className="text-sm font-semibold text-slate-700">Compétition</span>
            </div>
            <select
              value={selectedComp}
              onChange={e => setSelectedComp(e.target.value)}
              className="flex-1 text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-300"
            >
              {competitions.length === 0 && <option value="">Aucune compétition disponible</option>}
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}{c.date_start ? ` (${fmtDate(c.date_start)})` : ''}</option>
              ))}
            </select>
            {/* Discipline filter */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', 'kyorugi', 'poomsae', 'casse'] as const).map(d => (
                <button
                  key={d}
                  onClick={() => setDiscFilter(d)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                    discFilter === d
                      ? d === 'all' ? 'bg-slate-800 text-white border-slate-800' : `${DISC_CONFIG[d as Discipline].bg} ${DISC_CONFIG[d as Discipline].color} ${DISC_CONFIG[d as Discipline].border}`
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {d === 'all' ? 'Toutes' : DISC_CONFIG[d as Discipline].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Stats Row ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard icon={<Trophy size={16} className="text-amber-600" />} label="Compétitions" value={competitions.length} accent="bg-amber-50" />
          <StatCard icon={<Activity size={16} className="text-emerald-600" />} label="Brackets actifs" value={stats.activeBrackets} accent="bg-emerald-50" />
          <StatCard icon={<Clock size={16} className="text-blue-600" />} label="Matchs à venir" value={stats.upcomingMatches} accent="bg-blue-50" />
          <StatCard icon={<CheckCircle2 size={16} className="text-slate-500" />} label="Matchs terminés" value={stats.completedMatches} accent="bg-slate-100" />
          <StatCard icon={<Users size={16} className="text-violet-600" />} label="Athlètes seedés" value={stats.mySeedings} accent="bg-violet-50" />
          <StatCard icon={<Target size={16} className="text-orange-600" />} label="Pools" value={stats.myPools} accent="bg-orange-50" />
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white rounded-xl border border-slate-200 p-1 shadow-sm w-fit">
          {([
            { key: 'mine',     label: 'Mes matchs',      icon: <User size={13} /> },
            { key: 'overview', label: 'Vue d\'ensemble', icon: <Eye size={13} /> },
            { key: 'bracket',  label: 'Brackets',        icon: <Target size={13} /> },
            { key: 'upcoming', label: 'Matchs à venir',  icon: <Clock size={13} /> },
            { key: 'results',  label: 'Résultats',       icon: <Medal size={13} /> },
          ] as { key: DashTab; label: string; icon: React.ReactNode }[]).map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                tab === t.key ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.icon}{t.label}
            </button>
          ))}
        </div>

        {/* ── Tab Content ── */}

        {/* My Matches Tab */}
        {tab === 'mine' && (
          <div className="space-y-4">
            {/* Bracket position */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
                <Target size={14} className="text-violet-600" />
                <span className="text-sm font-semibold text-slate-800">Ma position dans le bracket</span>
              </div>
              {mySeeds.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <Shield size={28} className="text-slate-200 mx-auto mb-2" />
                  <p className="text-sm text-slate-400">Aucune position de bracket pour {myName || 'votre profil'}</p>
                  <p className="text-xs text-slate-400 mt-1">Votre position apparaîtra dès que le bracket sera généré</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {mySeeds.map(seed => {
                    const session = bracketSessions.find(s => s.id === seed.session_id);
                    const badge = getSeedBadge(seed.seed_number);
                    const disc = session ? DISC_CONFIG[session.discipline] : null;
                    return (
                      <div key={seed.id} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${badge.cls}`}>{badge.label}</span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-800 truncate">{session?.pool_label || 'Pool'}</p>
                            <p className="text-xs text-slate-400 truncate">
                              {session ? `${session.age_category} · ${session.gender === 'M' ? 'Hommes' : session.gender === 'F' ? 'Femmes' : 'Mixte'}` : ''}
                              {session?.weight_min && session?.weight_max ? ` · ${session.weight_min}–${session.weight_max} kg` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {disc && (
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${disc.bg} ${disc.color} border ${disc.border}`}>
                              {disc.icon}{disc.label}
                            </span>
                          )}
                          {seed.is_bye && <span className="text-xs text-slate-400 italic">BYE</span>}
                          {seed.is_withdrawn && <span className="text-xs text-rose-600 font-medium">Retiré</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* My matches */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Swords size={14} className="text-red-600" />
                  <span className="text-sm font-semibold text-slate-800">Mes matchs assignés</span>
                  {myMatches.some(m => m.status === 'in_progress') && <LivePulse />}
                </div>
                <span className="text-xs text-slate-400">{myMatches.length} match{myMatches.length !== 1 ? 's' : ''}</span>
              </div>
              {myMatches.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <Calendar size={32} className="text-slate-200 mx-auto mb-2" />
                  <p className="text-sm text-slate-400">Aucun match assigné pour le moment</p>
                  <p className="text-xs text-slate-400 mt-1">Vos matchs, adversaires et horaires apparaîtront ici</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {myMatches.map(m => {
                    const isA = sameAthlete(m.athlete_a_name, myName);
                    const opponent = isA ? m.athlete_b_name : m.athlete_a_name;
                    const opponentClub = isA ? m.athlete_b_club : m.athlete_a_club;
                    const bout = findBout(m);
                    const mStatus = MATCH_STATUS_CONFIG[m.status];
                    const disc = DISC_CONFIG[m.discipline];
                    const mySeed = mySeeds.find(s => s.session_id === m.bracket_session_id);
                    let myScore: number | null = null;
                    let oppScore: number | null = null;
                    let myGj = 0;
                    let oppGj = 0;
                    let iWon: boolean | null = null;
                    if (bout) {
                      const iAmRed = sameAthlete(bout.red_athlete_name, myName);
                      myScore = iAmRed ? bout.red_score : bout.blue_score;
                      oppScore = iAmRed ? bout.blue_score : bout.red_score;
                      myGj = iAmRed ? bout.red_gam_jeom : bout.blue_gam_jeom;
                      oppGj = iAmRed ? bout.blue_gam_jeom : bout.red_gam_jeom;
                      if (bout.bout_status === 'completed' && bout.winner) {
                        iWon = sameAthlete(bout.winner, myName) || (bout.winner === 'red' && iAmRed) || (bout.winner === 'blue' && !iAmRed);
                      }
                    }
                    const showScore = bout && (bout.bout_status === 'in_progress' || bout.bout_status === 'completed');
                    return (
                      <div key={m.id} className={`px-4 py-4 ${m.status === 'in_progress' ? 'bg-emerald-50/50' : ''}`}>
                        <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${disc.bg} ${disc.color} border ${disc.border}`}>
                            {disc.icon}{disc.label}
                          </span>
                          <span className="text-xs text-slate-500 font-medium">{m.pool_label}</span>
                          <span className="text-xs text-slate-400">{m.round_label} · Match #{m.match_number}</span>
                          {mySeed && (
                            <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${getSeedBadge(mySeed.seed_number).cls}`}>
                              {getSeedBadge(mySeed.seed_number).label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-slate-400">Adversaire</p>
                            <p className="text-base font-bold text-slate-900 truncate">{opponent || 'À déterminer'}</p>
                            <p className="text-xs text-slate-500 truncate">{opponentClub}</p>
                          </div>
                          {showScore && myScore !== null && oppScore !== null && (
                            <div className="flex-shrink-0 text-center px-3">
                              <div className="flex items-center gap-2 text-2xl font-extrabold tabular-nums">
                                <span className={iWon === true ? 'text-emerald-600' : 'text-slate-900'}>{myScore}</span>
                                <span className="text-slate-300">-</span>
                                <span className={iWon === false ? 'text-rose-600' : 'text-slate-900'}>{oppScore}</span>
                              </div>
                              <p className="text-[10px] text-slate-400">Gam-Jeom {myGj} / {oppGj}</p>
                              {iWon === true && <p className="text-xs font-semibold text-emerald-600">Victoire</p>}
                              {iWon === false && <p className="text-xs font-semibold text-rose-600">Défaite</p>}
                            </div>
                          )}
                          <div className="flex-shrink-0 text-right space-y-1">
                            <div className="flex items-center gap-1 justify-end">
                              <span className={`w-1.5 h-1.5 rounded-full ${mStatus.dot}`} />
                              <span className={`text-xs font-semibold ${mStatus.color}`}>{mStatus.label}</span>
                            </div>
                            <p className="text-sm font-semibold text-slate-700">{fmtTime(m.match_time)}</p>
                            <p className="text-xs text-slate-400">{fmtDate(m.match_date)}</p>
                            <div className="flex items-center gap-1 text-xs text-slate-400 justify-end">
                              <MapPin size={10} />
                              <span>Ring {m.ring_number}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Overview Tab */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Live Matches */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Play size={14} className="text-emerald-600" />
                  <span className="text-sm font-semibold text-slate-800">Matchs en direct</span>
                  {liveMatches.length > 0 && <LivePulse />}
                </div>
                <span className="text-xs text-slate-400">{liveMatches.length} match{liveMatches.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="divide-y divide-slate-50">
                {liveMatches.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Activity size={28} className="text-slate-200 mx-auto mb-2" />
                    <p className="text-sm text-slate-400">Aucun match en cours</p>
                  </div>
                ) : liveMatches.slice(0, 5).map(m => {
                  const disc = DISC_CONFIG[m.discipline];
                  return (
                    <div key={m.id} className="px-4 py-3 hover:bg-slate-50 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${disc.bg} ${disc.color} border ${disc.border}`}>
                              {disc.icon}{disc.label}
                            </span>
                            <span className="text-xs text-slate-400">{m.round_label}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">{m.athlete_a_name}</p>
                              <p className="text-xs text-slate-400 truncate">{m.athlete_a_club}</p>
                            </div>
                            <span className="text-xs font-bold text-slate-400 flex-shrink-0">VS</span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">{m.athlete_b_name}</p>
                              <p className="text-xs text-slate-400 truncate">{m.athlete_b_club}</p>
                            </div>
                          </div>
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <div className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin size={10} />
                            <span>Ring {m.ring_number}</span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">{fmtTime(m.match_time)}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Next Upcoming Matches */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock size={14} className="text-blue-600" />
                  <span className="text-sm font-semibold text-slate-800">Prochains matchs</span>
                </div>
                <span className="text-xs text-slate-400">{upcomingMatchesList.length} planifié{upcomingMatchesList.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="divide-y divide-slate-50">
                {upcomingMatchesList.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Calendar size={28} className="text-slate-200 mx-auto mb-2" />
                    <p className="text-sm text-slate-400">Aucun match planifié</p>
                  </div>
                ) : upcomingMatchesList.slice(0, 5).map(m => {
                  const disc = DISC_CONFIG[m.discipline];
                  return (
                    <div key={m.id} className="px-4 py-3 hover:bg-slate-50 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${disc.bg} ${disc.color} border ${disc.border}`}>
                              {disc.icon}{disc.label}
                            </span>
                            <span className="text-xs text-slate-400">{m.pool_label}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-slate-700 truncate">{m.athlete_a_name}</p>
                            <ArrowRight size={12} className="text-slate-300 flex-shrink-0" />
                            <p className="text-sm font-medium text-slate-700 truncate">{m.athlete_b_name}</p>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">{m.round_label} · Match #{m.match_number}</p>
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <p className="text-xs font-semibold text-blue-700">{fmtTime(m.match_time)}</p>
                          <div className="flex items-center gap-1 text-xs text-slate-400 mt-0.5 justify-end">
                            <MapPin size={10} />
                            <span>Ring {m.ring_number}</span>
                          </div>
                          <p className="text-xs text-slate-400">{fmtDate(m.match_date)}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Brackets Summary */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden lg:col-span-2">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target size={14} className="text-violet-600" />
                  <span className="text-sm font-semibold text-slate-800">Pools & Brackets actifs</span>
                </div>
                <span className="text-xs text-slate-400">{filteredSessions.filter(s => s.bracket_status === 'active').length} actif{filteredSessions.filter(s => s.bracket_status === 'active').length !== 1 ? 's' : ''}</span>
              </div>
              <div className="divide-y divide-slate-50">
                {filteredSessions.filter(s => s.bracket_status === 'active').length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Shield size={28} className="text-slate-200 mx-auto mb-2" />
                    <p className="text-sm text-slate-400">Aucun bracket actif pour cette sélection</p>
                  </div>
                ) : filteredSessions.filter(s => s.bracket_status === 'active').slice(0, 6).map(s => {
                  const disc = DISC_CONFIG[s.discipline];
                  const poolSeeds = athleteSeedings.filter(a => a.session_id === s.id);
                  return (
                    <div key={s.id} className="px-4 py-3 hover:bg-slate-50 transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${disc.bg} ${disc.color} border ${disc.border} flex-shrink-0`}>
                            {disc.icon}{disc.label}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-800 truncate">{s.pool_label}</p>
                            <p className="text-xs text-slate-400">{s.age_category} · {s.gender === 'M' ? 'Hommes' : s.gender === 'F' ? 'Femmes' : 'Mixte'}{s.weight_min && s.weight_max ? ` · ${s.weight_min}–${s.weight_max} kg` : ''}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <div className="text-right">
                            <p className="text-xs text-slate-500">{poolSeeds.length} athlète{poolSeeds.length !== 1 ? 's' : ''}</p>
                            <p className="text-xs text-slate-400">{s.athlete_count} inscrits</p>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${BRACKET_STATUS_CONFIG[s.bracket_status].bg} ${BRACKET_STATUS_CONFIG[s.bracket_status].color}`}>
                            {BRACKET_STATUS_CONFIG[s.bracket_status].label}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Bracket Tab */}
        {tab === 'bracket' && (
          <div className="space-y-4">
            {filteredSessions.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-6 py-12 text-center">
                <Target size={36} className="text-slate-200 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun bracket disponible</p>
                <p className="text-sm text-slate-400 mt-1">Sélectionnez une compétition avec des brackets générés</p>
              </div>
            ) : filteredSessions.map(session => {
              const disc = DISC_CONFIG[session.discipline];
              const poolSeeds = athleteSeedings.filter(a => a.session_id === session.id);
              const isExpanded = expandedPool === session.id;
              const poolMatches = scheduledMatches.filter(m => m.bracket_session_id === session.id);
              const statusCfg = BRACKET_STATUS_CONFIG[session.bracket_status];

              return (
                <div key={session.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  {/* Pool Header */}
                  <button
                    onClick={() => setExpandedPool(isExpanded ? null : session.id)}
                    className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${disc.bg} ${disc.color} border ${disc.border} flex-shrink-0`}>
                        {disc.icon}{disc.label}
                      </span>
                      <div className="min-w-0 text-left">
                        <p className="text-sm font-bold text-slate-800">{session.pool_label}</p>
                        <p className="text-xs text-slate-400">
                          {session.age_category} · {session.gender === 'M' ? 'Hommes' : session.gender === 'F' ? 'Femmes' : 'Mixte'}
                          {session.weight_min && session.weight_max ? ` · ${session.weight_min}–${session.weight_max} kg` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusCfg.bg} ${statusCfg.color}`}>
                        {statusCfg.label}
                      </span>
                      <span className="text-xs text-slate-400">{poolSeeds.length} athlètes</span>
                      {isExpanded ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                    </div>
                  </button>

                  {/* Expanded Content */}
                  {isExpanded && (
                    <div className="border-t border-slate-100">
                      {/* Seeding Table */}
                      <div className="px-4 py-3">
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Position Bracket — Seeding</p>
                        {poolSeeds.length === 0 ? (
                          <p className="text-sm text-slate-400 py-2">Aucun athlète seedé pour ce pool</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-xs text-slate-400 border-b border-slate-100">
                                  <th className="text-left py-2 pr-3 font-medium">Seed</th>
                                  <th className="text-left py-2 pr-3 font-medium">Athlète</th>
                                  <th className="text-left py-2 pr-3 font-medium">Club</th>
                                  <th className="text-left py-2 pr-3 font-medium">Ceinture</th>
                                  <th className="text-right py-2 font-medium">Points</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-50">
                                {poolSeeds.map(seed => {
                                  const badge = getSeedBadge(seed.seed_number);
                                  return (
                                    <tr key={seed.id} className={`hover:bg-slate-50 transition-colors ${seed.is_withdrawn ? 'opacity-40 line-through' : ''}`}>
                                      <td className="py-2 pr-3">
                                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-bold ${badge.cls}`}>{badge.label}</span>
                                        {seed.is_bye && <span className="ml-1 text-xs text-slate-400 italic">BYE</span>}
                                      </td>
                                      <td className="py-2 pr-3">
                                        <div className="flex items-center gap-1.5">
                                          <User size={12} className="text-slate-300 flex-shrink-0" />
                                          <span className="font-medium text-slate-800">{seed.athlete_name}</span>
                                        </div>
                                      </td>
                                      <td className="py-2 pr-3 text-slate-500 text-xs">{seed.club_name}</td>
                                      <td className="py-2 pr-3">
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-medium">{seed.belt_rank}</span>
                                      </td>
                                      <td className="py-2 text-right">
                                        <span className="text-xs font-semibold text-slate-700">{seed.ranking_points.toLocaleString('fr-FR')}</span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {/* Pool Matches */}
                      {poolMatches.length > 0 && (
                        <div className="px-4 py-3 border-t border-slate-100">
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Matchs du Pool</p>
                          <div className="space-y-2">
                            {poolMatches.map(m => {
                              const mStatus = MATCH_STATUS_CONFIG[m.status];
                              return (
                                <div key={m.id} className={`rounded-lg border p-3 ${mStatus.bg} ${mStatus.border}`}>
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${mStatus.dot}`} />
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-xs font-medium text-slate-600">{m.round_label}</span>
                                          <span className="text-xs text-slate-400">Match #{m.match_number}</span>
                                        </div>
                                        <div className="flex items-center gap-2 mt-0.5">
                                          <span className="text-sm font-semibold text-slate-800 truncate">{m.athlete_a_name}</span>
                                          <span className="text-xs text-slate-400 flex-shrink-0">vs</span>
                                          <span className="text-sm font-semibold text-slate-800 truncate">{m.athlete_b_name}</span>
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex-shrink-0 text-right">
                                      <span className={`text-xs font-semibold ${mStatus.color}`}>{mStatus.label}</span>
                                      <div className="flex items-center gap-1 text-xs text-slate-400 mt-0.5 justify-end">
                                        <MapPin size={10} />
                                        <span>Ring {m.ring_number}</span>
                                      </div>
                                      <p className="text-xs text-slate-400">{fmtTime(m.match_time)}</p>
                                    </div>
                                  </div>
                                </div>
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

        {/* Upcoming Matches Tab */}
        {tab === 'upcoming' && (
          <div className="space-y-3">
            {/* Live Matches First */}
            {liveMatches.length > 0 && (
              <div className="bg-white rounded-xl border border-emerald-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-emerald-100 bg-emerald-50 flex items-center gap-2">
                  <Play size={14} className="text-emerald-600" />
                  <span className="text-sm font-bold text-emerald-800">Matchs en cours</span>
                  <LivePulse />
                </div>
                <div className="divide-y divide-slate-50">
                  {liveMatches.map(m => <MatchRow key={m.id} match={m} />)}
                </div>
              </div>
            )}

            {/* Upcoming */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock size={14} className="text-blue-600" />
                  <span className="text-sm font-semibold text-slate-800">Matchs planifiés</span>
                </div>
                <span className="text-xs text-slate-400">{upcomingMatchesList.length} match{upcomingMatchesList.length !== 1 ? 's' : ''}</span>
              </div>
              {upcomingMatchesList.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <Calendar size={32} className="text-slate-200 mx-auto mb-2" />
                  <p className="text-sm text-slate-400">Aucun match planifié</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {upcomingMatchesList.map(m => <MatchRow key={m.id} match={m} />)}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Results Tab */}
        {tab === 'results' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Medal size={14} className="text-amber-600" />
                <span className="text-sm font-semibold text-slate-800">Résultats des matchs</span>
              </div>
              <span className="text-xs text-slate-400">{completedMatchesList.length} terminé{completedMatchesList.length !== 1 ? 's' : ''}</span>
            </div>
            {completedMatchesList.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Trophy size={32} className="text-slate-200 mx-auto mb-2" />
                <p className="text-sm text-slate-400">Aucun résultat disponible</p>
                <p className="text-xs text-slate-400 mt-1">Les résultats apparaîtront ici après la fin des matchs</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {completedMatchesList.map(m => <MatchRow key={m.id} match={m} showResult />)}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}

// ─── MatchRow Component ───────────────────────────────────────────────────────

function MatchRow({ match: m, showResult = false }: { match: ScheduledMatch; showResult?: boolean }) {
  const disc = DISC_CONFIG[m.discipline];
  const mStatus = MATCH_STATUS_CONFIG[m.status];
  return (
    <div className="px-4 py-3 hover:bg-slate-50 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${disc.bg} ${disc.color} border ${disc.border}`}>
              {disc.icon}{disc.label}
            </span>
            <span className="text-xs text-slate-500 font-medium">{m.pool_label}</span>
            <span className="text-xs text-slate-400">{m.round_label}</span>
            <span className="text-xs text-slate-400">Match #{m.match_number}</span>
          </div>
          {/* Athletes */}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-800 truncate">{m.athlete_a_name}</p>
              <p className="text-xs text-slate-400 truncate">{m.athlete_a_club}</p>
            </div>
            <div className="flex-shrink-0 flex flex-col items-center">
              <span className="text-xs font-bold text-slate-400">VS</span>
            </div>
            <div className="min-w-0 flex-1 text-right">
              <p className="text-sm font-semibold text-slate-800 truncate">{m.athlete_b_name}</p>
              <p className="text-xs text-slate-400 truncate">{m.athlete_b_club}</p>
            </div>
          </div>
          {m.notes && <p className="text-xs text-slate-400 mt-1 italic">{m.notes}</p>}
        </div>
        <div className="flex-shrink-0 text-right space-y-1">
          <div className="flex items-center gap-1 justify-end">
            <span className={`w-1.5 h-1.5 rounded-full ${mStatus.dot}`} />
            <span className={`text-xs font-semibold ${mStatus.color}`}>{mStatus.label}</span>
          </div>
          <div className="flex items-center gap-1 text-xs text-slate-400 justify-end">
            <MapPin size={10} />
            <span>Ring {m.ring_number}</span>
          </div>
          <p className="text-xs font-semibold text-slate-600">{fmtTime(m.match_time)}</p>
          <p className="text-xs text-slate-400">{m.match_date ? new Date(m.match_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</p>
        </div>
      </div>
    </div>
  );
}
