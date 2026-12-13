'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Monitor, RefreshCw, Trophy, GitBranch, ChevronUp, ChevronDown, Minus, Activity, WifiOff, Wifi, Filter, Maximize2, Minimize2 } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status?: string;
}

interface TatamiSession {
  id: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
  red_athlete: string;
  red_club: string;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete: string;
  blue_club: string;
  blue_score: number;
  blue_gam_jeom: number;
  round_number: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string;
  round_name: string;
  referee_name: string;
  updated_at?: string;
}

interface RankingEntry {
  id: string;
  competition_id: string;
  discipline: string;
  category: string;
  athlete_name: string;
  athlete_club: string;
  final_rank: number;
  medal: string | null;
  total_score: number | null;
  ranking_points: number;
  ranking_delta: number;
}

interface BracketEntry {
  id: string;
  competition_id: string;
  event_type: string;
  category: string;
  stage: 'poules' | 'quarts' | 'demis' | 'finale' | 'petite_finale';
  position: number;
  athlete_name: string | null;
  athlete_club: string | null;
  is_winner: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const stageLabels: Record<string, string> = {
  poules: 'Poules',
  quarts: 'Quarts de finale',
  demis: 'Demi-finales',
  petite_finale: 'Petite finale',
  finale: 'Finale',
};

const stageOrder: Record<string, number> = {
  poules: 1, quarts: 2, demis: 3, petite_finale: 4, finale: 5,
};

const medalConfig: Record<string, { bg: string; text: string; label: string }> = {
  gold:   { bg: 'bg-yellow-500/20', text: 'text-yellow-400', label: '🥇' },
  silver: { bg: 'bg-slate-400/20',  text: 'text-slate-300',  label: '🥈' },
  bronze: { bg: 'bg-orange-600/20', text: 'text-orange-400', label: '🥉' },
};

const statusConfig = {
  idle:   { dot: 'bg-slate-500',  label: 'Inactif',  badge: 'bg-slate-800 text-slate-400 border-slate-700' },
  active: { dot: 'bg-green-400',  label: 'En cours', badge: 'bg-green-900/50 text-green-300 border-green-700' },
  break:  { dot: 'bg-amber-400',  label: 'Pause',    badge: 'bg-amber-900/50 text-amber-300 border-amber-700' },
  closed: { dot: 'bg-red-500',    label: 'Fermé',    badge: 'bg-red-900/50 text-red-300 border-red-700' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function MatchCard({ session, timeLeft }: { session: TatamiSession; timeLeft: number }) {
  const isLowTime = timeLeft <= 30;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;
  const sc = statusConfig[session.tatami_status] ?? statusConfig.idle;

  return (
    <div className={`bg-[#0d1117] rounded-xl border overflow-hidden transition-all ${
      session.tatami_status === 'active' ? 'border-green-500/40 shadow-lg shadow-green-900/20' : 'border-white/10'
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-white/5 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="text-white font-bold text-sm">
            {session.tatami_name || `Tatami ${session.tatami_number}`}
          </span>
          {session.category_name && (
            <span className="text-white/40 text-xs">{session.category_name}</span>
          )}
          {session.round_name && (
            <span className="text-white/30 text-xs">· {session.round_name}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {session.tatami_status === 'active' && (
            <span className="flex items-center gap-1 text-green-400 text-xs font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
              LIVE
            </span>
          )}
          <span className={`text-xs px-2 py-0.5 rounded-full border ${sc.badge}`}>
            {sc.label}
          </span>
        </div>
      </div>

      {/* Score area */}
      <div className="grid grid-cols-[1fr_auto_1fr]">
        {/* Red */}
        <div className={`p-4 ${redLeads ? 'bg-red-950/40' : 'bg-transparent'} transition-colors`}>
          <div className="text-center">
            <div className="text-red-400 text-xs font-bold uppercase tracking-widest mb-1">🔴 Rouge</div>
            <div className="text-white font-semibold text-sm truncate mb-0.5">
              {session.red_athlete || '—'}
            </div>
            <div className="text-white/40 text-xs mb-3 truncate">{session.red_club}</div>
            <div className={`text-6xl font-black font-mono leading-none ${redLeads ? 'text-red-300' : 'text-white/80'}`}>
              {session.red_score}
            </div>
            {session.red_gam_jeom > 0 && (
              <div className="mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-900/40 border border-red-700/40">
                <span className="text-red-300 text-xs font-bold">GAM</span>
                <span className="text-red-200 text-base font-black">{session.red_gam_jeom}</span>
              </div>
            )}
          </div>
        </div>

        {/* Center */}
        <div className="flex flex-col items-center justify-center px-4 bg-black/20 min-w-[100px]">
          <div className={`text-4xl font-black font-mono mb-1 ${isLowTime && session.is_running ? 'text-red-400 animate-pulse' : 'text-white'}`}>
            {formatTime(timeLeft)}
          </div>
          <div className="text-white/30 text-xs uppercase tracking-wide">
            {session.is_running ? 'En cours' : 'Arrêté'}
          </div>
          {session.referee_name && (
            <div className="mt-3 text-center">
              <div className="text-white/20 text-xs">Arbitre</div>
              <div className="text-white/40 text-xs font-medium">{session.referee_name}</div>
            </div>
          )}
        </div>

        {/* Blue */}
        <div className={`p-4 ${blueLeads ? 'bg-blue-950/40' : 'bg-transparent'} transition-colors`}>
          <div className="text-center">
            <div className="text-blue-400 text-xs font-bold uppercase tracking-widest mb-1">🔵 Bleu</div>
            <div className="text-white font-semibold text-sm truncate mb-0.5">
              {session.blue_athlete || '—'}
            </div>
            <div className="text-white/40 text-xs mb-3 truncate">{session.blue_club}</div>
            <div className={`text-6xl font-black font-mono leading-none ${blueLeads ? 'text-blue-300' : 'text-white/80'}`}>
              {session.blue_score}
            </div>
            {session.blue_gam_jeom > 0 && (
              <div className="mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-900/40 border border-blue-700/40">
                <span className="text-blue-300 text-xs font-bold">GAM</span>
                <span className="text-blue-200 text-base font-black">{session.blue_gam_jeom}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffScoreboardPage() {
  const supabase = createClient();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<'matches' | 'rankings' | 'brackets'>('matches');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);
  const [brackets, setBrackets] = useState<BracketEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [fullscreen, setFullscreen] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const autoRefreshRef = useRef<NodeJS.Timeout | null>(null);

  // Online/offline detection
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    setIsOnline(navigator.onLine);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Fetch competitions
  useEffect(() => {
    if (!isAuthorized) return;
    supabase.from('competitions').select('id, name, date_start, status').order('date_start', { ascending: false }).limit(20)
      .then(({ data }) => {
        if (data) {
          setCompetitions(data as Competition[]);
          if (data.length > 0) setSelectedComp(data[0].id);
        }
      });
  }, [isAuthorized]);

  // Fetch all data for selected competition
  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const [sessRes, rankRes, bracketRes] = await Promise.all([
      supabase.from('tatami_sessions').select('*').eq('competition_id', selectedComp).order('tatami_number'),
      supabase.from('post_competition_rankings').select('*').eq('competition_id', selectedComp).order('final_rank'),
      supabase.from('match_brackets').select('*').eq('competition_id', selectedComp).order('stage').order('position'),
    ]);

    if (sessRes.data) {
      const s = sessRes.data as TatamiSession[];
      setSessions(s);
      const timers: Record<string, number> = {};
      s.forEach(x => { timers[x.id] = x.time_remaining_secs; });
      setLocalTimers(timers);
    }
    if (rankRes.data) setRankings(rankRes.data as RankingEntry[]);
    if (bracketRes.data) setBrackets(bracketRes.data as BracketEntry[]);
    if (sessRes.error) addToast({ type: 'error', message: sessRes.error.message });
    setLastUpdate(new Date());
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Auto-refresh every 30s
  useEffect(() => {
    autoRefreshRef.current = setInterval(fetchData, 30000);
    return () => { if (autoRefreshRef.current) clearInterval(autoRefreshRef.current); };
  }, [fetchData]);

  // Realtime: tatami_sessions
  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase.channel('staff-scoreboard-sessions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions', filter: `competition_id=eq.${selectedComp}` }, (payload) => {
        const updated = payload.new as TatamiSession;
        setSessions(prev => {
          const idx = prev.findIndex(s => s.id === updated.id);
          if (idx === -1) return [...prev, updated];
          const next = [...prev]; next[idx] = updated; return next;
        });
        setLocalTimers(prev => ({ ...prev, [updated.id]: updated.time_remaining_secs }));
        setLastUpdate(new Date());
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp]);

  // Realtime: post_competition_rankings
  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase.channel('staff-scoreboard-rankings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'post_competition_rankings', filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchData();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, fetchData]);

  // Realtime: match_brackets
  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase.channel('staff-scoreboard-brackets')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_brackets', filter: `competition_id=eq.${selectedComp}` }, () => {
        fetchData();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, fetchData]);

  // Local countdown
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setLocalTimers(prev => {
        const next = { ...prev };
        sessions.forEach(s => {
          if (s.is_running && (next[s.id] ?? 0) > 0) {
            next[s.id] = (next[s.id] ?? 0) - 1;
          }
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sessions]);

  // Derived data
  const categories = Array.from(new Set(sessions.map(s => s.category_name).filter(Boolean)));
  const filteredSessions = sessions.filter(s => {
    if (filterStatus !== 'all' && s.tatami_status !== filterStatus) return false;
    if (filterCategory !== 'all' && s.category_name !== filterCategory) return false;
    return true;
  });
  const activeSessions = sessions.filter(s => s.tatami_status === 'active');
  const rankingCategories = Array.from(new Set(rankings.map(r => r.category)));
  const bracketCategories = Array.from(new Set(brackets.map(b => b.category)));

  // Group brackets by category → stage → entries
  const bracketsByCategory: Record<string, Record<string, BracketEntry[]>> = {};
  brackets.forEach(b => {
    if (!bracketsByCategory[b.category]) bracketsByCategory[b.category] = {};
    if (!bracketsByCategory[b.category][b.stage]) bracketsByCategory[b.category][b.stage] = [];
    bracketsByCategory[b.category][b.stage].push(b);
  });

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-[#080c12] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-white/50 text-sm">Chargement…</span>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className={`min-h-screen bg-[#080c12] text-white ${fullscreen ? 'fixed inset-0 z-50 overflow-auto' : ''}`}>
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Page header */}
      <div className="border-b border-white/10 bg-[#0d1117]">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center">
                <Monitor size={18} className="text-cyan-400" />
              </div>
              <div>
                <h1 className="text-white font-bold text-lg leading-tight">Tableau de Bord Staff — Temps Réel</h1>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className={`flex items-center gap-1 text-xs ${isOnline ? 'text-green-400' : 'text-red-400'}`}>
                    {isOnline ? <Wifi size={10} /> : <WifiOff size={10} />}
                    {isOnline ? 'Connecté' : 'Hors ligne'}
                  </span>
                  {lastUpdate && (
                    <span className="text-white/30 text-xs">
                      · Mis à jour à {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Competition selector */}
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-sm focus:outline-none focus:border-cyan-500/50 min-w-[180px]"
              >
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              <button
                onClick={fetchData}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-sm transition-colors"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                Actualiser
              </button>

              <button
                onClick={() => setFullscreen(f => !f)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white transition-colors"
                title="Plein écran"
              >
                {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            {[
              { icon: Activity, label: 'Matchs en cours', value: activeSessions.length, color: 'text-green-400', bg: 'bg-green-500/10 border-green-500/20' },
              { icon: Monitor, label: 'Tatamis actifs', value: sessions.filter(s => s.tatami_status !== 'idle').length, color: 'text-cyan-400', bg: 'bg-cyan-500/10 border-cyan-500/20' },
              { icon: Trophy, label: 'Classements', value: rankings.length, color: 'text-yellow-400', bg: 'bg-yellow-500/10 border-yellow-500/20' },
              { icon: GitBranch, label: 'Entrées tableau', value: brackets.length, color: 'text-violet-400', bg: 'bg-violet-500/10 border-violet-500/20' },
            ].map(({ icon: Icon, label, value, color, bg }) => (
              <div key={label} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${bg}`}>
                <Icon size={16} className={color} />
                <div>
                  <div className={`text-xl font-black leading-none ${color}`}>{value}</div>
                  <div className="text-white/40 text-xs mt-0.5">{label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6">
          <div className="flex gap-1 border-b border-transparent -mb-px">
            {([
              { key: 'matches', label: 'Matchs Actifs', icon: Activity, count: activeSessions.length },
              { key: 'rankings', label: 'Classements', icon: Trophy, count: rankings.length },
              { key: 'brackets', label: 'Tableaux', icon: GitBranch, count: brackets.length },
            ] as const).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? 'border-cyan-400 text-cyan-400' :'border-transparent text-white/50 hover:text-white/80'
                }`}
              >
                <tab.icon size={14} />
                {tab.label}
                {tab.count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                    activeTab === tab.key ? 'bg-cyan-500/20 text-cyan-300' : 'bg-white/10 text-white/40'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6">

        {/* ── MATCHES TAB ── */}
        {activeTab === 'matches' && (
          <div>
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 mb-5">
              <Filter size={13} className="text-white/40" />
              <div className="flex gap-1">
                {(['all', 'active', 'break', 'idle', 'closed'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setFilterStatus(s)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      filterStatus === s
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' :'bg-white/5 text-white/50 border border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {s === 'all' ? 'Tous' : statusConfig[s]?.label ?? s}
                  </button>
                ))}
              </div>
              {categories.length > 0 && (
                <select
                  value={filterCategory}
                  onChange={e => setFilterCategory(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-white/60 text-xs focus:outline-none"
                >
                  <option value="all">Toutes catégories</option>
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </div>

            {filteredSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <Monitor size={40} className="text-white/15 mb-4" />
                <p className="text-white/30 text-base font-medium">Aucun tatami actif</p>
                <p className="text-white/20 text-sm mt-1">Les matchs apparaîtront ici en temps réel</p>
              </div>
            ) : (
              <div className={`grid gap-4 ${
                filteredSessions.length === 1 ? 'grid-cols-1 max-w-2xl mx-auto' :
                filteredSessions.length === 2 ? 'grid-cols-1 lg:grid-cols-2': 'grid-cols-1 lg:grid-cols-2 xl:grid-cols-3'
              }`}>
                {filteredSessions.map(session => (
                  <MatchCard
                    key={session.id}
                    session={session}
                    timeLeft={localTimers[session.id] ?? session.time_remaining_secs}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── RANKINGS TAB ── */}
        {activeTab === 'rankings' && (
          <div>
            {rankings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <Trophy size={40} className="text-white/15 mb-4" />
                <p className="text-white/30 text-base font-medium">Aucun classement disponible</p>
                <p className="text-white/20 text-sm mt-1">Les classements seront affichés après les matchs</p>
              </div>
            ) : (
              <div className="space-y-6">
                {rankingCategories.map(cat => {
                  const catRankings = rankings.filter(r => r.category === cat).sort((a, b) => a.final_rank - b.final_rank);
                  return (
                    <div key={cat} className="bg-[#0d1117] rounded-xl border border-white/10 overflow-hidden">
                      <div className="flex items-center gap-2 px-5 py-3 bg-white/5 border-b border-white/10">
                        <Trophy size={14} className="text-yellow-400" />
                        <span className="text-white font-semibold text-sm">{cat}</span>
                        <span className="text-white/30 text-xs ml-1">
                          {catRankings[0]?.discipline && `· ${catRankings[0].discipline}`}
                        </span>
                        <span className="ml-auto text-white/30 text-xs">{catRankings.length} athlètes</span>
                      </div>
                      <div className="divide-y divide-white/5">
                        {catRankings.map(r => {
                          const mc = r.medal ? medalConfig[r.medal] : null;
                          const delta = r.ranking_delta ?? 0;
                          return (
                            <div key={r.id} className={`flex items-center gap-4 px-5 py-3 hover:bg-white/5 transition-colors ${mc ? mc.bg : ''}`}>
                              {/* Rank */}
                              <div className="w-8 text-center">
                                {mc ? (
                                  <span className="text-xl">{mc.label}</span>
                                ) : (
                                  <span className="text-white/50 font-bold text-sm">#{r.final_rank}</span>
                                )}
                              </div>
                              {/* Athlete */}
                              <div className="flex-1 min-w-0">
                                <div className="text-white font-semibold text-sm truncate">{r.athlete_name}</div>
                                <div className="text-white/40 text-xs truncate">{r.athlete_club}</div>
                              </div>
                              {/* Score */}
                              {r.total_score != null && (
                                <div className="text-right">
                                  <div className="text-white font-bold text-sm">{Number(r.total_score).toFixed(1)}</div>
                                  <div className="text-white/30 text-xs">pts</div>
                                </div>
                              )}
                              {/* Ranking points */}
                              <div className="text-right w-16">
                                <div className="text-cyan-400 font-bold text-sm">{r.ranking_points}</div>
                                <div className="text-white/30 text-xs">rang pts</div>
                              </div>
                              {/* Delta */}
                              <div className="w-12 flex items-center justify-end gap-1">
                                {delta > 0 ? (
                                  <span className="flex items-center gap-0.5 text-green-400 text-xs font-bold">
                                    <ChevronUp size={12} />+{delta}
                                  </span>
                                ) : delta < 0 ? (
                                  <span className="flex items-center gap-0.5 text-red-400 text-xs font-bold">
                                    <ChevronDown size={12} />{delta}
                                  </span>
                                ) : (
                                  <span className="text-white/20 text-xs"><Minus size={10} /></span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── BRACKETS TAB ── */}
        {activeTab === 'brackets' && (
          <div>
            {brackets.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <GitBranch size={40} className="text-white/15 mb-4" />
                <p className="text-white/30 text-base font-medium">Aucun tableau disponible</p>
                <p className="text-white/20 text-sm mt-1">Les tableaux apparaîtront ici une fois générés</p>
              </div>
            ) : (
              <div className="space-y-8">
                {bracketCategories.map(cat => {
                  const catStages = bracketsByCategory[cat] ?? {};
                  const sortedStages = Object.keys(catStages).sort((a, b) => (stageOrder[a] ?? 0) - (stageOrder[b] ?? 0));
                  return (
                    <div key={cat} className="bg-[#0d1117] rounded-xl border border-white/10 overflow-hidden">
                      <div className="flex items-center gap-2 px-5 py-3 bg-white/5 border-b border-white/10">
                        <GitBranch size={14} className="text-violet-400" />
                        <span className="text-white font-semibold text-sm">{cat}</span>
                        <span className="text-white/30 text-xs ml-1">
                          {brackets.find(b => b.category === cat)?.event_type && `· ${brackets.find(b => b.category === cat)?.event_type}`}
                        </span>
                      </div>
                      <div className="p-5">
                        <div className="flex gap-4 overflow-x-auto pb-2">
                          {sortedStages.map(stage => {
                            const entries = catStages[stage] ?? [];
                            const isFinale = stage === 'finale';
                            return (
                              <div key={stage} className="flex-shrink-0 min-w-[160px]">
                                <div className={`text-xs font-bold uppercase tracking-wider mb-3 ${isFinale ? 'text-yellow-400' : 'text-white/40'}`}>
                                  {stageLabels[stage] ?? stage}
                                </div>
                                <div className="space-y-2">
                                  {entries.map(entry => (
                                    <div
                                      key={entry.id}
                                      className={`px-3 py-2 rounded-lg border text-xs transition-colors ${
                                        entry.is_winner
                                          ? 'bg-yellow-500/15 border-yellow-500/40 text-yellow-300'
                                          : entry.athlete_name
                                          ? 'bg-white/5 border-white/15 text-white/80' :'bg-white/3 border-white/8 text-white/25'
                                      }`}
                                    >
                                      <div className="font-semibold truncate">
                                        {entry.athlete_name || 'À déterminer'}
                                        {entry.is_winner && ' 🏆'}
                                      </div>
                                      {entry.athlete_club && (
                                        <div className="text-white/40 truncate mt-0.5">{entry.athlete_club}</div>
                                      )}
                                      <div className="text-white/20 mt-0.5">Pos. {entry.position}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
