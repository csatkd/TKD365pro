'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import {
  Trophy, Zap, Users, Monitor, RefreshCw, ChevronRight,
  Award, TrendingUp, Activity, LayoutGrid, Maximize2, Minimize2,
  Clock, Shield, Star, Filter, WifiOff, Wifi, AlertTriangle, RotateCcw
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TatamiSession {
  id: string;
  tatami_number: number;
  tatami_name: string;
  tatami_status: string;
  red_athlete: string;
  red_club: string;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete: string;
  blue_club: string;
  blue_score: number;
  blue_gam_jeom: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string;
  round_name: string;
  referee_name: string;
}

interface KyorugiMatch {
  id: string;
  red_name: string;
  red_club: string;
  blue_name: string;
  blue_club: string;
  red_score: number;
  blue_score: number;
  winner_side: string;
  win_method: string;
  round_name: string;
  tatami: number;
  match_status: string;
  category_name?: string;
  created_at: string;
}

interface BracketProgression {
  id: string;
  competition_id: string;
  category_name: string;
  round_name: string;
  athlete_red: string;
  athlete_blue: string;
  winner: string;
  status: string;
  tatami_number: number;
  scheduled_at: string;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  status: string;
}

interface LeaderboardEntry {
  id: string;
  competition_id: string;
  entity_type: string;
  entity_name: string;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_points: number;
  rank_position: number;
  category_name: string;
  is_published: boolean;
}

type RealtimeStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function LivePulse({ active, label }: { active: boolean; label?: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`w-2 h-2 rounded-full ${active ? 'bg-green-400 animate-pulse' : 'bg-slate-500'}`} />
      <span className={`text-xs font-700 tracking-wide ${active ? 'text-green-400' : 'text-slate-500'}`}>
        {label ?? (active ? 'EN DIRECT' : 'HORS LIGNE')}
      </span>
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  const medals: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };
  if (medals[rank]) {
    return (
      <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-navy-800/60 border border-white/10">
        {medals[rank]}
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-800 bg-white/5 text-white/50 border border-white/10">
      {rank}
    </div>
  );
}

// ─── Connection Status Banner ─────────────────────────────────────────────────

function ConnectionBanner({
  status,
  retryCount,
  nextRetryIn,
  onRetry,
}: {
  status: RealtimeStatus;
  retryCount: number;
  nextRetryIn: number;
  onRetry: () => void;
}) {
  if (status === 'connected') return null;

  const configs = {
    connecting: {
      bg: 'bg-yellow-900/40 border-yellow-500/30',
      icon: <RefreshCw size={14} className="text-yellow-400 animate-spin" />,
      text: 'text-yellow-300',
      message: 'Connexion au flux en direct…',
      sub: 'Établissement de la connexion temps réel',
      showRetry: false,
    },
    disconnected: {
      bg: 'bg-orange-900/40 border-orange-500/30',
      icon: <WifiOff size={14} className="text-orange-400" />,
      text: 'text-orange-300',
      message: 'Connexion interrompue',
      sub: nextRetryIn > 0
        ? `Reconnexion automatique dans ${nextRetryIn}s (tentative ${retryCount})`
        : `Reconnexion en cours… (tentative ${retryCount})`,
      showRetry: true,
    },
    error: {
      bg: 'bg-red-900/40 border-red-500/30',
      icon: <AlertTriangle size={14} className="text-red-400" />,
      text: 'text-red-300',
      message: 'Erreur de connexion temps réel',
      sub: 'Les données sont affichées en mode statique. Cliquez pour réessayer.',
      showRetry: true,
    },
  };

  const cfg = configs[status];

  return (
    <div className={`rounded-xl border px-4 py-3 flex items-center gap-3 ${cfg.bg}`}>
      {cfg.icon}
      <div className="flex-1 min-w-0">
        <span className={`text-sm font-700 ${cfg.text}`}>{cfg.message}</span>
        <span className="text-white/40 text-xs ml-2">{cfg.sub}</span>
      </div>
      {cfg.showRetry && (
        <button
          onClick={onRetry}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 hover:text-white text-xs font-600 transition-colors shrink-0"
        >
          <RotateCcw size={12} />
          Réessayer
        </button>
      )}
    </div>
  );
}

// ─── Fallback Data Notice ─────────────────────────────────────────────────────

function FallbackNotice({ lastUpdate, onRefresh, loading }: { lastUpdate: Date | null; onRefresh: () => void; loading: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs text-white/40">
      <Wifi size={12} className="text-white/30" />
      <span>Mode statique</span>
      {lastUpdate && (
        <span>· Dernière mise à jour: {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
      )}
      <button
        onClick={onRefresh}
        disabled={loading}
        className="ml-1 flex items-center gap-1 text-primary-400 hover:text-primary-300 transition-colors disabled:opacity-50"
      >
        <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
        Actualiser
      </button>
    </div>
  );
}

// ─── Tatami Score Card ────────────────────────────────────────────────────────

function TatamiCard({ session, localTime }: { session: TatamiSession; localTime: number }) {
  const isLow = localTime <= 30;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;

  return (
    <div className={`bg-navy-900 rounded-2xl border overflow-hidden transition-all ${session.is_running ? 'border-green-500/40 shadow-lg shadow-green-900/20' : 'border-white/10'}`}>
      {/* Card header */}
      <div className="bg-navy-800 px-4 py-2.5 flex items-center justify-between">
        <div>
          <span className="text-white font-700 text-sm">{session.tatami_name || `Tatami ${session.tatami_number}`}</span>
          {session.category_name && (
            <span className="text-white/40 text-xs ml-2">{session.category_name}</span>
          )}
          {session.round_name && (
            <span className="text-white/30 text-xs ml-1">· {session.round_name}</span>
          )}
        </div>
        {session.is_running ? (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/20 border border-green-500/30 text-green-400 text-xs font-700">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />LIVE
          </span>
        ) : (
          <span className="text-white/30 text-xs">{session.tatami_status === 'closed' ? 'Fermé' : 'En attente'}</span>
        )}
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-[1fr_auto_1fr] gap-0">
        {/* Red */}
        <div className={`p-4 text-center ${redLeads ? 'bg-red-950/50' : 'bg-red-950/20'}`}>
          <div className="text-red-400 text-xs font-800 uppercase tracking-widest mb-2">🔴 ROUGE</div>
          <div className="text-white font-700 text-sm truncate mb-0.5">{session.red_athlete || '—'}</div>
          <div className="text-white/30 text-xs mb-3 truncate">{session.red_club}</div>
          <div className={`text-6xl font-900 font-mono leading-none ${redLeads ? 'text-red-300' : 'text-white/80'}`}>
            {session.red_score}
          </div>
          {session.red_gam_jeom > 0 && (
            <div className="mt-2 text-xs text-red-400 font-700">GJ: {session.red_gam_jeom}</div>
          )}
        </div>

        {/* Center timer */}
        <div className="flex flex-col items-center justify-center px-4 bg-black/30 min-w-[80px]">
          <div className={`text-2xl font-900 font-mono ${isLow && session.is_running ? 'text-red-400 animate-pulse' : 'text-white/70'}`}>
            {formatTime(localTime)}
          </div>
          {session.referee_name && (
            <div className="mt-2 text-center">
              <div className="text-white/20 text-xs">Arbitre</div>
              <div className="text-white/40 text-xs font-600 truncate max-w-[70px]">{session.referee_name}</div>
            </div>
          )}
        </div>

        {/* Blue */}
        <div className={`p-4 text-center ${blueLeads ? 'bg-blue-950/50' : 'bg-blue-950/20'}`}>
          <div className="text-blue-400 text-xs font-800 uppercase tracking-widest mb-2">🔵 BLEU</div>
          <div className="text-white font-700 text-sm truncate mb-0.5">{session.blue_athlete || '—'}</div>
          <div className="text-white/30 text-xs mb-3 truncate">{session.blue_club}</div>
          <div className={`text-6xl font-900 font-mono leading-none ${blueLeads ? 'text-blue-300' : 'text-white/80'}`}>
            {session.blue_score}
          </div>
          {session.blue_gam_jeom > 0 && (
            <div className="mt-2 text-xs text-blue-400 font-700">GJ: {session.blue_gam_jeom}</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type TabKey = 'tatami' | 'brackets' | 'rankings' | 'scoreboard';

const MAX_RETRY_ATTEMPTS = 6;
const BASE_RETRY_DELAY_MS = 2000; // 2s, doubles each attempt up to ~64s

export default function LiveStreamingPage() {
  const supabase = createClient();
  const mountedRef = useRef(true);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const retryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const retryCountRef = useRef(0);
  const realtimeStatusRef = useRef<RealtimeStatus>('connecting');

  const [activeTab, setActiveTab] = useState<TabKey>('tatami');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const [matches, setMatches] = useState<KyorugiMatch[]>([]);
  const [brackets, setBrackets] = useState<BracketProgression[]>([]);
  const [leaderboards, setLeaderboards] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');
  const [retryCount, setRetryCount] = useState(0);
  const [nextRetryIn, setNextRetryIn] = useState(0);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [fullscreenTatami, setFullscreenTatami] = useState<string | null>(null);

  // Keep ref in sync with state
  useEffect(() => {
    realtimeStatusRef.current = realtimeStatus;
  }, [realtimeStatus]);

  // Fetch all data
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setFetchError(null);

      // Fetch competitions
      const { data: comps, error: compsError } = await supabase
        .from('competitions')
        .select('*')
        .order('date_start', { ascending: false });

      if (compsError) throw compsError;
      setCompetitions(comps || []);

      // Fetch sessions
      const { data: sess, error: sessError } = await supabase
        .from('tatami_sessions')
        .select('*')
        .order('tatami_number', { ascending: true });

      if (sessError) throw sessError;
      setSessions(sess || []);

      // Fetch matches
      const { data: kyo, error: kyoError } = await supabase
        .from('kyorugi_matches')
        .select('*')
        .order('scheduled_time', { ascending: true });

      if (kyoError) throw kyoError;
      setMatches(kyo || []);

      // Fetch brackets
      const { data: br, error: brError } = await supabase
        .from('bracket_progressions')
        .select('*')
        .order('advanced_at', { ascending: true });

      if (brError) throw brError;
      setBrackets(br || []);

      // Fetch leaderboard
      const { data: lb, error: lbError } = await supabase
        .from('event_leaderboards')
        .select('*')
        .order('rank_position', { ascending: true });

      if (lbError) throw lbError;
      setLeaderboards(lb || []);

      setLastUpdate(new Date());
    } catch (err) {
      console.error(err);
      setFetchError('Erreur lors du chargement des données');
      setRealtimeStatus('error');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Local countdown
  useEffect(() => {
    if (!mountedRef.current) return;
    const localTimers = sessions.reduce((acc, s) => {
      acc[s.id] = s.time_remaining_secs;
      return acc;
    }, {} as Record<string, number>);
    setLocalTimers(localTimers);
  }, [sessions]);

  // ─── Reconnection logic ───────────────────────────────────────────────────

  const scheduleRetry = useCallback((attempt: number, connectFn: (a: number) => void) => {
    if (!mountedRef.current) return;
    if (attempt >= MAX_RETRY_ATTEMPTS) {
      setRealtimeStatus('error');
      realtimeStatusRef.current = 'error';
      setNextRetryIn(0);
      return;
    }

    const delayMs = Math.min(BASE_RETRY_DELAY_MS * Math.pow(2, attempt), 64000);
    const delaySecs = Math.ceil(delayMs / 1000);
    setNextRetryIn(delaySecs);

    let remaining = delaySecs;
    const countdownInterval = setInterval(() => {
      remaining -= 1;
      if (mountedRef.current) setNextRetryIn(Math.max(0, remaining));
      if (remaining <= 0) clearInterval(countdownInterval);
    }, 1000);

    retryTimerRef.current = setTimeout(() => {
      clearInterval(countdownInterval);
      if (mountedRef.current) {
        retryCountRef.current = attempt + 1;
        setRetryCount(attempt + 1);
        connectFn(attempt + 1);
      }
    }, delayMs);
  }, []);

  const connectRealtime = useCallback((attempt = 0) => {
    if (!mountedRef.current) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    setRealtimeStatus('connecting');
    realtimeStatusRef.current = 'connecting';

    const ch = supabase.channel(`live-streaming-${selectedComp || 'all'}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions' }, (payload) => {
        if (!mountedRef.current) return;
        const updated = payload.new as TatamiSession;
        setSessions(prev => {
          const idx = prev.findIndex(s => s.id === updated.id);
          if (idx === -1) return [...prev, updated];
          const next = [...prev]; next[idx] = updated; return next;
        });
        setLocalTimers(prev => ({ ...prev, [updated.id]: updated.time_remaining_secs }));
        setLastUpdate(new Date());
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, (payload) => {
        if (!mountedRef.current) return;
        const updated = payload.new as KyorugiMatch;
        setMatches(prev => {
          const idx = prev.findIndex(m => m.id === updated.id);
          if (idx === -1) return [updated, ...prev].slice(0, 40);
          const next = [...prev]; next[idx] = updated; return next;
        });
        setLastUpdate(new Date());
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_progressions' }, () => {
        if (mountedRef.current) fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_leaderboards' }, () => {
        if (mountedRef.current) fetchData();
      })
      .subscribe((status) => {
        if (!mountedRef.current) return;

        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
          realtimeStatusRef.current = 'connected';
          retryCountRef.current = 0;
          setRetryCount(0);
          setNextRetryIn(0);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('disconnected');
          realtimeStatusRef.current = 'disconnected';
          scheduleRetry(attempt, connectRealtime);
        } else if (status === 'CLOSED') {
          if (mountedRef.current && realtimeStatusRef.current !== 'connecting') {
            setRealtimeStatus('disconnected');
            realtimeStatusRef.current = 'disconnected';
            scheduleRetry(attempt, connectRealtime);
          }
        }
      });

    channelRef.current = ch;
  }, [selectedComp, fetchData, scheduleRetry]);

  // Manual retry handler
  const handleManualRetry = useCallback(() => {
    retryCountRef.current = 0;
    setRetryCount(0);
    setNextRetryIn(0);
    if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    connectRealtime(0);
    fetchData();
  }, [connectRealtime, fetchData]);

  // Initial connection + reconnect on selectedComp change
  useEffect(() => {
    retryCountRef.current = 0;
    setRetryCount(0);
    connectRealtime(0);
    return () => {
      if (channelRef.current) { supabase.removeChannel(channelRef.current); channelRef.current = null; }
      if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    };
  }, [selectedComp]);

  // ─── Derived data ──────────────────────────────────────────────────────────

  const activeSessions = sessions.filter(s => s.is_running || s.tatami_status === 'active');
  const idleSessions = sessions.filter(s => !s.is_running && s.tatami_status !== 'active');
  const liveMatches = matches.filter(m => m.match_status === 'in_progress');
  const completedMatches = matches.filter(m => m.match_status === 'completed');

  const categories = ['all', ...Array.from(new Set([
    ...leaderboards.map(l => l.category_name),
    ...matches.map(m => m.category_name ?? ''),
  ].filter(Boolean)))];

  // Athlete rankings per category from match results
  const athleteRankings = Object.values(
    matches.reduce((acc, m) => {
      const process = (name: string, club: string, won: boolean) => {
        if (!name) return;
        if (!acc[name]) acc[name] = { name, club, wins: 0, losses: 0, category: m.category_name ?? '' };
        if (won) acc[name].wins++; else acc[name].losses++;
      };
      process(m.red_name, m.red_club, m.winner_side === 'red');
      process(m.blue_name, m.blue_club, m.winner_side === 'blue');
      return acc;
    }, {} as Record<string, { name: string; club: string; wins: number; losses: number; category: string }>)
  )
    .filter(a => categoryFilter === 'all' || a.category === categoryFilter)
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses);

  // Bracket rounds grouped by category
  const bracketByCategory = brackets.reduce((acc, b) => {
    const key = b.category_name || 'Général';
    if (!acc[key]) acc[key] = [];
    acc[key].push(b);
    return acc;
  }, {} as Record<string, BracketProgression[]>);

  const selectedCompName = competitions.find(c => c.id === selectedComp)?.name ?? 'Toutes les compétitions';

  const tabs: { key: TabKey; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: 'tatami', label: 'Tatamis Actifs', icon: Monitor, badge: activeSessions.length },
    { key: 'brackets', label: 'Progression Tableaux', icon: LayoutGrid },
    { key: 'rankings', label: 'Classements par Catégorie', icon: Star },
    { key: 'scoreboard', label: 'Tableau de Bord Live', icon: Activity, badge: liveMatches.length },
  ];

  const isRealtimeConnected = realtimeStatus === 'connected';

  // Fullscreen tatami
  const fullscreenSession = sessions.find(s => s.id === fullscreenTatami);

  if (fullscreenSession) {
    const lt = localTimers[fullscreenSession.id] ?? fullscreenSession.time_remaining_secs;
    const isLow = lt <= 30;
    const redLeads = fullscreenSession.red_score > fullscreenSession.blue_score;
    const blueLeads = fullscreenSession.blue_score > fullscreenSession.red_score;
    return (
      <div className="fixed inset-0 z-50 bg-black text-white flex flex-col">
        <div className="bg-navy-950 border-b border-white/10 px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Monitor size={18} className="text-primary-400" />
            <span className="text-white font-700">{fullscreenSession.tatami_name || `Tatami ${fullscreenSession.tatami_number}`}</span>
            {fullscreenSession.category_name && <span className="text-white/40 text-sm">{fullscreenSession.category_name}</span>}
            {fullscreenSession.round_name && <span className="text-white/30 text-sm">· {fullscreenSession.round_name}</span>}
          </div>
          <div className="flex items-center gap-3">
            {/* Realtime status in fullscreen */}
            {realtimeStatus !== 'connected' && (
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-900/50 border border-orange-500/30 text-orange-300 text-xs font-600">
                <WifiOff size={11} />
                {realtimeStatus === 'connecting' ? 'Connexion…' : 'Mode statique'}
              </span>
            )}
            <button onClick={() => setFullscreenTatami(null)} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors">
              <Minimize2 size={16} />
            </button>
          </div>
        </div>
        <div className="flex-1 grid grid-cols-[1fr_auto_1fr]">
          <div className={`flex flex-col items-center justify-center p-12 ${redLeads ? 'bg-red-950/60' : 'bg-red-950/20'}`}>
            <div className="text-red-400 text-lg font-800 uppercase tracking-widest mb-6">🔴 ROUGE</div>
            <div className="text-white font-700 text-4xl mb-2 text-center">{fullscreenSession.red_athlete || '—'}</div>
            <div className="text-white/40 text-xl mb-10 text-center">{fullscreenSession.red_club}</div>
            <div className={`text-[12rem] font-900 font-mono leading-none ${redLeads ? 'text-red-300' : 'text-white'}`}>{fullscreenSession.red_score}</div>
            {fullscreenSession.red_gam_jeom > 0 && (
              <div className="mt-8 px-8 py-4 rounded-2xl bg-red-900/50 border border-red-500/30">
                <span className="text-red-300 text-xl font-700">GAM-JEOM: </span>
                <span className="text-red-200 text-4xl font-900">{fullscreenSession.red_gam_jeom}</span>
              </div>
            )}
          </div>
          <div className="flex flex-col items-center justify-center px-12 bg-black/40 min-w-[200px]">
            <div className={`text-8xl font-900 font-mono mb-4 ${isLow && fullscreenSession.is_running ? 'text-red-400 animate-pulse' : 'text-white'}`}>
              {formatTime(lt)}
            </div>
            <div className="text-white/30 text-lg uppercase tracking-wide">
              {fullscreenSession.is_running ? 'En cours' : 'Arrêté'}
            </div>
            {fullscreenSession.referee_name && (
              <div className="mt-8 text-center">
                <div className="text-white/20 text-sm">Arbitre</div>
                <div className="text-white/50 text-lg font-600">{fullscreenSession.referee_name}</div>
              </div>
            )}
          </div>
          <div className={`flex flex-col items-center justify-center p-12 ${blueLeads ? 'bg-blue-950/60' : 'bg-blue-950/20'}`}>
            <div className="text-blue-400 text-lg font-800 uppercase tracking-widest mb-6">🔵 BLEU</div>
            <div className="text-white font-700 text-4xl mb-2 text-center">{fullscreenSession.blue_athlete || '—'}</div>
            <div className="text-white/40 text-xl mb-10 text-center">{fullscreenSession.blue_club}</div>
            <div className={`text-[12rem] font-900 font-mono leading-none ${blueLeads ? 'text-blue-300' : 'text-white'}`}>{fullscreenSession.blue_score}</div>
            {fullscreenSession.blue_gam_jeom > 0 && (
              <div className="mt-8 px-8 py-4 rounded-2xl bg-blue-900/50 border border-blue-500/30">
                <span className="text-blue-300 text-xl font-700">GAM-JEOM: </span>
                <span className="text-blue-200 text-4xl font-900">{fullscreenSession.blue_gam_jeom}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="live-broadcast-root min-h-screen bg-navy-950 text-white">
      <TopBar />

      {/* Hero header */}
      <div className="bg-navy-900 border-b border-white/10">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2.5 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Activity size={20} className="text-primary-400" />
                </div>
                <div>
                  <h1 className="text-2xl lg:text-3xl font-800 text-white">Diffusion en Direct</h1>
                  <p className="text-white/40 text-sm mt-0.5">Scores tatamis, progression tableaux, classements et résultats en temps réel</p>
                </div>
              </div>
              <div className="flex items-center gap-4 mt-3 flex-wrap">
                <LivePulse active={isRealtimeConnected} label={
                  realtimeStatus === 'connecting' ? 'CONNEXION…' :
                  realtimeStatus === 'disconnected' ? 'RECONNEXION…' :
                  realtimeStatus === 'error'? 'HORS LIGNE' : 'EN DIRECT'
                } />
                {lastUpdate && (
                  <span className="text-xs text-white/30 flex items-center gap-1">
                    <Clock size={11} />
                    {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                )}
                {activeSessions.length > 0 && (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-500/20 border border-green-500/30 text-green-400 text-xs font-700">
                    <Monitor size={11} />
                    {activeSessions.length} tatami{activeSessions.length > 1 ? 's' : ''} actif{activeSessions.length > 1 ? 's' : ''}
                  </span>
                )}
                {liveMatches.length > 0 && (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-400/30 text-red-400 text-xs font-700">
                    <Zap size={11} className="fill-current" />
                    {liveMatches.length} combat{liveMatches.length > 1 ? 's' : ''} en cours
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[200px]"
              >
                <option value="" className="text-navy-800 bg-white">Toutes les compétitions</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={fetchData}
                disabled={loading}
                className="p-2 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors disabled:opacity-50"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* KPI strip */}
      <div className="border-b border-white/10 bg-navy-900/50">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-white/10">
            {[
              { label: 'Tatamis actifs', value: activeSessions.length, icon: Monitor, color: 'text-green-400' },
              { label: 'Combats en cours', value: liveMatches.length, icon: Zap, color: 'text-red-400' },
              { label: 'Résultats aujourd\'hui', value: completedMatches.length, icon: Trophy, color: 'text-yellow-400' },
              { label: 'Athlètes classés', value: athleteRankings.length, icon: Users, color: 'text-primary-400' },
            ].map(stat => {
              const StatIcon = stat.icon;
              return (
                <div key={stat.label} className="px-6 py-4 flex items-center gap-3">
                  <StatIcon size={18} className={stat.color} />
                  <div>
                    <div className="text-xl font-800 text-white">{stat.value}</div>
                    <div className="text-xs text-white/40">{stat.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">

        {/* Connection status banner */}
        <ConnectionBanner
          status={realtimeStatus}
          retryCount={retryCount}
          nextRetryIn={nextRetryIn}
          onRetry={handleManualRetry}
        />

        {/* Fetch error banner */}
        {fetchError && (
          <div className="rounded-xl border border-red-500/30 bg-red-900/30 px-4 py-3 flex items-center gap-3">
            <AlertTriangle size={14} className="text-red-400/50 shrink-0" />
            <div className="flex-1 min-w-0">
              <span className="text-red-300 text-sm font-700">Erreur de chargement: </span>
              <span className="text-white/50 text-xs">{fetchError}</span>
            </div>
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 hover:text-white text-xs font-600 transition-colors shrink-0 disabled:opacity-50"
            >
              <RotateCcw size={12} className={loading ? 'animate-spin' : ''} />
              Réessayer
            </button>
          </div>
        )}

        {/* Fallback notice when not connected */}
        {!isRealtimeConnected && !fetchError && lastUpdate && (
          <FallbackNotice lastUpdate={lastUpdate} onRefresh={fetchData} loading={loading} />
        )}

        {/* Tabs */}
        <div className="flex gap-1.5 bg-navy-900 rounded-2xl border border-white/10 p-1.5 w-fit overflow-x-auto">
          {tabs.map(tab => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'text-white/50 hover:text-white hover:bg-white/10'
                }`}
              >
                <TabIcon size={14} />
                {tab.label}
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-800 ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-red-500/80 text-white'}`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── Tab: Tatamis Actifs ── */}
        {activeTab === 'tatami' && (
          <div className="space-y-6">
            {loading && sessions.length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-white/10 p-12 text-center">
                <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-white/40 text-sm">Connexion aux tatamis…</p>
              </div>
            ) : fetchError && sessions.length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-red-500/20 p-12 text-center">
                <AlertTriangle size={40} className="text-red-400/50 mx-auto mb-3" />
                <p className="text-white/50 font-600">Impossible de charger les tatamis</p>
                <p className="text-white/30 text-sm mt-1 mb-4">{fetchError}</p>
                <button
                  onClick={fetchData}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500/20 border border-primary-500/30 text-primary-300 text-sm font-600 hover:bg-primary-500/30 transition-colors"
                >
                  <RotateCcw size={14} />
                  Réessayer
                </button>
              </div>
            ) : sessions.length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-white/10 p-12 text-center">
                <Monitor size={40} className="text-white/20 mx-auto mb-3" />
                <p className="text-white/50 font-600">Aucun tatami configuré</p>
                <p className="text-white/30 text-sm mt-1">Les tatamis apparaîtront ici une fois activés</p>
              </div>
            ) : (
              <>
                {activeSessions.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-4">
                      <Zap size={15} className="text-green-400" />
                      <h2 className="text-sm font-700 text-white uppercase tracking-wide">Combats en cours</h2>
                      <span className="px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 text-xs font-700">{activeSessions.length}</span>
                      {!isRealtimeConnected && (
                        <span className="ml-auto flex items-center gap-1 text-xs text-orange-400/70">
                          <WifiOff size={11} />
                          Données statiques
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                      {activeSessions.map(session => (
                        <div key={session.id} className="relative group">
                          <TatamiCard session={session} localTime={localTimers[session.id] ?? session.time_remaining_secs} />
                          <button
                            onClick={() => setFullscreenTatami(session.id)}
                            className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/40 text-white/50 hover:text-white hover:bg-black/60 opacity-0 group-hover:opacity-100 transition-all"
                            title="Plein écran"
                          >
                            <Maximize2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {idleSessions.length > 0 && (
                  <div>
                    <h2 className="text-xs font-700 text-white/30 uppercase tracking-wide mb-3">Tatamis en attente</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                      {idleSessions.map(s => (
                        <div key={s.id} className="bg-navy-900/50 rounded-xl border border-white/10 p-3 text-center">
                          <div className="text-white/50 text-sm font-600">{s.tatami_name || `T${s.tatami_number}`}</div>
                          <div className="text-white/20 text-xs mt-0.5">{s.tatami_status === 'closed' ? 'Fermé' : 'En attente'}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ── Tab: Bracket Progression ── */}
        {activeTab === 'brackets' && (
          <div className="space-y-4">
            {loading && brackets.length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-white/10 p-12 text-center">
                <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-white/40 text-sm">Chargement des tableaux…</p>
              </div>
            ) : fetchError && brackets.length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-red-500/20 p-12 text-center">
                <AlertTriangle size={40} className="text-red-400/50 mx-auto mb-3" />
                <p className="text-white/50 font-600">Impossible de charger les tableaux</p>
                <button onClick={fetchData} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500/20 border border-primary-500/30 text-primary-300 text-sm font-600 hover:bg-primary-500/30 transition-colors">
                  <RotateCcw size={14} />Réessayer
                </button>
              </div>
            ) : Object.keys(bracketByCategory).length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-white/10 p-12 text-center">
                <LayoutGrid size={40} className="text-white/20 mx-auto mb-3" />
                <p className="text-white/50 font-600">Aucune progression de tableau disponible</p>
                <p className="text-white/30 text-sm mt-1">Les tableaux apparaîtront ici une fois les combats commencés</p>
              </div>
            ) : (
              Object.entries(bracketByCategory).map(([category, bouts]) => {
                const rounds = [...new Set(bouts.map(b => b.round_name))];
                return (
                  <div key={category} className="bg-navy-900 rounded-2xl border border-white/10 overflow-hidden">
                    <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2">
                      <LayoutGrid size={15} className="text-primary-400" />
                      <h3 className="font-700 text-white">{category}</h3>
                      <span className="ml-auto text-xs text-white/30">{bouts.length} combats</span>
                    </div>
                    <div className="overflow-x-auto">
                      <div className="flex gap-0 min-w-max">
                        {rounds.map((round, ri) => {
                          const roundBouts = bouts.filter(b => b.round_name === round);
                          return (
                            <div key={round} className={`min-w-[220px] ${ri < rounds.length - 1 ? 'border-r border-white/10' : ''}`}>
                              <div className="px-4 py-2.5 bg-navy-800/60 border-b border-white/10">
                                <span className="text-xs font-700 text-white/60 uppercase tracking-wide">{round}</span>
                              </div>
                              <div className="p-3 space-y-2">
                                {roundBouts.map(bout => {
                                  const statusColor = bout.status === 'completed' ? 'border-green-500/30 bg-green-900/10'
                                    : bout.status === 'in_progress'? 'border-yellow-500/30 bg-yellow-900/10 animate-pulse' :'border-white/10 bg-white/5';
                                  return (
                                    <div key={bout.id} className={`rounded-xl border p-3 ${statusColor}`}>
                                      <div className={`text-xs font-700 mb-2 flex items-center gap-1.5 ${
                                        bout.status === 'in_progress' ? 'text-yellow-400' : bout.status === 'completed' ? 'text-green-400' : 'text-white/40'
                                      }`}>
                                        {bout.status === 'in_progress' && <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />}
                                        {bout.status === 'completed' ? '✓ Terminé' : bout.status === 'in_progress' ? 'En cours' : 'À venir'}
                                        {bout.tatami_number > 0 && <span className="ml-auto text-white/30">T{bout.tatami_number}</span>}
                                      </div>
                                      <div className={`text-sm font-600 truncate ${bout.winner === bout.athlete_red ? 'text-yellow-300' : 'text-white/70'}`}>
                                        {bout.winner === bout.athlete_red && '🏆 '}{bout.athlete_red || '—'}
                                      </div>
                                      <div className="flex items-center gap-1 my-1">
                                        <div className="flex-1 h-px bg-white/10" />
                                        <span className="text-white/20 text-xs">vs</span>
                                        <div className="flex-1 h-px bg-white/10" />
                                      </div>
                                      <div className={`text-sm font-600 truncate ${bout.winner === bout.athlete_blue ? 'text-yellow-300' : 'text-white/70'}`}>
                                        {bout.winner === bout.athlete_blue && '🏆 '}{bout.athlete_blue || '—'}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── Tab: Rankings per Category ── */}
        {activeTab === 'rankings' && (
          <div className="space-y-4">
            {/* Category filter */}
            <div className="flex flex-wrap gap-2 items-center">
              <div className="flex items-center gap-1.5 text-xs text-white/40 font-600">
                <Filter size={12} />Catégorie:
              </div>
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-600 transition-all ${
                    categoryFilter === cat
                      ? 'bg-primary-500 text-white' :'bg-white/10 border border-white/10 text-white/50 hover:text-white hover:bg-white/20'
                  }`}
                >
                  {cat === 'all' ? 'Toutes' : cat}
                </button>
              ))}
            </div>

            {fetchError && matches.length === 0 && leaderboards.length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-red-500/20 p-12 text-center">
                <AlertTriangle size={40} className="text-red-400/50 mx-auto mb-3" />
                <p className="text-white/50 font-600">Impossible de charger les classements</p>
                <button onClick={fetchData} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500/20 border border-primary-500/30 text-primary-300 text-sm font-600 hover:bg-primary-500/30 transition-colors">
                  <RotateCcw size={14} />Réessayer
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Athlete rankings */}
                <div className="bg-navy-900 rounded-2xl border border-white/10 overflow-hidden">
                  <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2">
                    <Star size={15} className="text-yellow-400" />
                    <h3 className="font-700 text-white">Classement Athlètes</h3>
                    <span className="ml-auto text-xs text-white/30">{athleteRankings.length} athlètes</span>
                  </div>
                  {athleteRankings.length === 0 ? (
                    <div className="p-10 text-center">
                      <Users size={32} className="text-white/20 mx-auto mb-2" />
                      <p className="text-white/40 text-sm">Aucun résultat disponible</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/5 max-h-[480px] overflow-y-auto">
                      {athleteRankings.map((a, idx) => {
                        const winRate = a.wins + a.losses > 0 ? Math.round((a.wins / (a.wins + a.losses)) * 100) : 0;
                        return (
                          <div key={a.name} className="px-5 py-3 flex items-center gap-3">
                            <RankBadge rank={idx + 1} />
                            <div className="flex-1 min-w-0">
                              <div className="font-700 text-white text-sm truncate">{a.name}</div>
                              <div className="text-xs text-white/30 truncate">{a.club || 'Club inconnu'}{a.category ? ` · ${a.category}` : ''}</div>
                            </div>
                            <div className="flex items-center gap-2 text-sm shrink-0">
                              <div className="text-center">
                                <div className="font-800 text-green-400">{a.wins}</div>
                                <div className="text-xs text-white/30">V</div>
                              </div>
                              <div className="text-center">
                                <div className="font-700 text-red-400">{a.losses}</div>
                                <div className="text-xs text-white/30">D</div>
                              </div>
                              <div className="text-center min-w-[44px]">
                                <div className="font-700 text-primary-400">{winRate}%</div>
                                <div className="text-xs text-white/30">Taux</div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Medal leaderboard */}
                <div className="bg-navy-900 rounded-2xl border border-white/10 overflow-hidden">
                  <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2">
                    <Trophy size={15} className="text-yellow-400" />
                    <h3 className="font-700 text-white">Tableau des Médailles — {selectedCompName}</h3>
                  </div>
                  {leaderboards.length === 0 ? (
                    <div className="p-10 text-center">
                      <Trophy size={32} className="text-white/20 mx-auto mb-2" />
                      <p className="text-white/40 text-sm">Aucun classement publié</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/5 max-h-[480px] overflow-y-auto">
                      {leaderboards
                        .filter(l => categoryFilter === 'all' || l.category_name === categoryFilter)
                        .map(entry => (
                          <div key={entry.id} className="px-5 py-3 flex items-center gap-3">
                            <RankBadge rank={entry.rank_position} />
                            <div className="flex-1 min-w-0">
                              <div className="font-700 text-white text-sm truncate">{entry.entity_name}</div>
                              <div className="text-xs text-white/30">{entry.category_name || entry.entity_type}</div>
                            </div>
                            <div className="flex items-center gap-2 text-sm shrink-0">
                              <span className="text-yellow-400 font-800">🥇{entry.gold_medals}</span>
                              <span className="text-slate-400 font-700">🥈{entry.silver_medals}</span>
                              <span className="text-orange-400 font-700">🥉{entry.bronze_medals}</span>
                              <span className="text-primary-400 font-800 ml-1">{entry.total_points}pts</span>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Live Scoreboard ── */}
        {activeTab === 'scoreboard' && (
          <div className="space-y-6">
            {fetchError && matches.length === 0 ? (
              <div className="bg-navy-900 rounded-2xl border border-red-500/20 p-12 text-center">
                <AlertTriangle size={40} className="text-red-400/50 mx-auto mb-3" />
                <p className="text-white/50 font-600">Impossible de charger le tableau de bord</p>
                <button onClick={fetchData} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500/20 border border-primary-500/30 text-primary-300 text-sm font-600 hover:bg-primary-500/30 transition-colors">
                  <RotateCcw size={14} />Réessayer
                </button>
              </div>
            ) : (
              <>
                {/* Live matches */}
                {liveMatches.length > 0 && (
                  <div className="bg-navy-900 rounded-2xl border border-red-500/30 overflow-hidden">
                    <div className="px-5 py-4 border-b border-red-500/20 bg-red-950/30 flex items-center gap-2">
                      <Zap size={15} className="text-red-400 fill-current" />
                      <h3 className="font-700 text-red-300">Combats en cours</h3>
                      <span className="ml-auto flex items-center gap-1.5">
                        {isRealtimeConnected ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                            <span className="text-xs font-700 text-red-400">LIVE</span>
                          </>
                        ) : (
                          <>
                            <WifiOff size={11} className="text-orange-400" />
                            <span className="text-xs font-600 text-orange-400">STATIQUE</span>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="divide-y divide-white/5">
                      {liveMatches.map(m => (
                        <div key={m.id} className="px-5 py-4">
                          <div className="flex items-center justify-between text-xs text-white/30 mb-2">
                            <span className="font-600">Tatami {m.tatami} · {m.round_name}</span>
                            {m.category_name && <span className="text-white/20">{m.category_name}</span>}
                            <span className="text-white/20">{m.win_method || '—'}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1 text-right">
                              <div className="font-700 text-white text-sm">{m.red_name}</div>
                              <div className="text-xs text-white/30">{m.red_club}</div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`w-8 h-8 rounded-lg flex items-center justify-center font-900 text-sm ${m.winner_side === 'red' ? 'bg-green-900/50 text-green-300 border border-green-500/30' : 'bg-white/5 text-white/50'}`}>{m.red_score}</span>
                              <span className="text-white/20 text-xs font-600">—</span>
                              <span className={`w-8 h-8 rounded-lg flex items-center justify-center font-900 text-sm ${m.winner_side === 'blue' ? 'bg-green-900/50 text-green-300 border border-green-500/30' : 'bg-white/5 text-white/50'}`}>{m.blue_score}</span>
                            </div>
                            <div className="flex-1">
                              <div className="font-700 text-white text-sm">{m.blue_name}</div>
                              <div className="text-xs text-white/30">{m.blue_club}</div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Completed results stream */}
                <div className="bg-navy-900 rounded-2xl border border-white/10 overflow-hidden">
                  <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2">
                    <TrendingUp size={15} className="text-green-400" />
                    <h3 className="font-700 text-white">Flux de Résultats</h3>
                    <span className="ml-auto text-xs text-white/30">{completedMatches.length} résultats</span>
                  </div>
                  {completedMatches.length === 0 ? (
                    <div className="p-10 text-center">
                      <TrendingUp size={32} className="text-white/20 mx-auto mb-2" />
                      <p className="text-white/40 text-sm">Aucun résultat disponible</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/5 max-h-[600px] overflow-y-auto">
                      {completedMatches.map(m => {
                        const redWon = m.winner_side === 'red';
                        const blueWon = m.winner_side === 'blue';
                        return (
                          <div key={m.id} className="px-5 py-3.5 hover:bg-white/5 transition-colors">
                            <div className="flex items-center justify-between text-xs text-white/30 mb-1.5">
                              <span>Tatami {m.tatami} · {m.round_name}</span>
                              {m.category_name && <span>{m.category_name}</span>}
                              <span className="text-white/20">{m.win_method || '—'}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className={`flex-1 text-right ${redWon ? 'opacity-100' : 'opacity-50'}`}>
                                <div className={`font-700 text-sm ${redWon ? 'text-yellow-300' : 'text-white/60'}`}>
                                  {redWon && '🏆 '}{m.red_name}
                                </div>
                                <div className="text-xs text-white/30">{m.red_club}</div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className={`w-8 h-8 rounded-lg flex items-center justify-center font-900 text-sm ${redWon ? 'bg-green-900/50 text-green-300 border border-green-500/30' : 'bg-white/5 text-white/50'}`}>{m.red_score}</span>
                                <span className="text-white/20 text-xs font-600">—</span>
                                <span className={`w-8 h-8 rounded-lg flex items-center justify-center font-900 text-sm ${blueWon ? 'bg-green-900/50 text-green-300 border border-green-500/30' : 'bg-white/5 text-white/50'}`}>{m.blue_score}</span>
                              </div>
                              <div className={`flex-1 ${blueWon ? 'opacity-100' : 'opacity-50'}`}>
                                <div className={`font-700 text-sm ${blueWon ? 'text-yellow-300' : 'text-white/60'}`}>
                                  {blueWon && '🏆 '}{m.blue_name}
                                </div>
                                <div className="text-xs text-white/30">{m.blue_club}</div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Spectator/Coach info banner */}
            <div className="bg-navy-900/60 rounded-2xl border border-white/10 px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Shield size={18} className="text-primary-400" />
                </div>
                <div>
                  <div className="text-white font-700 text-sm">Vue Spectateurs & Coaches</div>
                  <div className="text-white/40 text-xs mt-0.5">Cette page est accessible en lecture seule — partagez le lien pour un suivi en temps réel</div>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:ml-auto flex-wrap">
                <a href="/scoreboard" target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 border border-white/10 text-white/70 hover:text-white hover:bg-white/20 transition-colors text-xs font-600">
                  <Monitor size={13} />Tableau d'affichage
                  <ChevronRight size={12} />
                </a>
                <a href="/live-leaderboard" target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 border border-white/10 text-white/70 hover:text-white hover:bg-white/20 transition-colors text-xs font-600">
                  <Award size={13} />Classement complet
                  <ChevronRight size={12} />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
