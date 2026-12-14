'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { Swords, Star, Flame, Play, Pause, RotateCcw, ChevronRight, Trophy, Clock, Wifi, WifiOff, RefreshCw, CheckCircle2, AlertCircle, Timer, Zap, Target, GitBranch, Activity,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';

interface Competition { id: string; name: string; }

interface MatchPairing {
  id: string;
  competition_id: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  score_athlete1: string;
  score_athlete2: string;
  winner_name: string;
  status: MatchStatus;
  tatami: string;
  is_bye: boolean;
  // Kyorugi specific
  weight_category?: string;
  age_category?: string;
  gender?: string;
  // Poomsae specific
  belt_grade?: string;
  performance_type?: string;
  // Cassé specific
  board_difficulty?: string;
}

interface TimerState {
  matchId: string;
  discipline: Discipline;
  round: number;
  totalRounds: number;
  secondsLeft: number;
  isRunning: boolean;
  isPaused: boolean;
  isComplete: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const DISCIPLINE_CONFIG: Record<Discipline, {
  label: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
  border: string;
  gradient: string;
  table: string;
  roundDurationSecs: number;
  totalRounds: number;
  breakDurationSecs: number;
}> = {
  kyorugi: {
    label: 'Kyorugi',
    icon: <Swords size={18} />,
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    gradient: 'from-red-600 to-red-800',
    table: 'kyorugi_match_pairings',
    roundDurationSecs: 120, // 2 min rounds
    totalRounds: 3,
    breakDurationSecs: 60,
  },
  poomsae: {
    label: 'Poomsae',
    icon: <Star size={18} />,
    color: 'text-purple-700',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    gradient: 'from-purple-600 to-purple-800',
    table: 'poomsae_match_pairings',
    roundDurationSecs: 90, // 1.5 min performance
    totalRounds: 2,
    breakDurationSecs: 30,
  },
  casse: {
    label: 'Cassé',
    icon: <Flame size={18} />,
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    gradient: 'from-orange-600 to-orange-800',
    table: 'casse_match_pairings',
    roundDurationSecs: 60, // 1 min attempt
    totalRounds: 2,
    breakDurationSecs: 30,
  },
};

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string }> = {
  pending: { label: 'En attente', color: 'bg-slate-100 text-slate-600' },
  in_progress: { label: 'En cours', color: 'bg-green-100 text-green-700' },
  paused: { label: 'Pause', color: 'bg-amber-100 text-amber-700' },
  completed: { label: 'Terminé', color: 'bg-blue-100 text-blue-700' },
  cancelled: { label: 'Annulé', color: 'bg-red-100 text-red-600' },
};

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function LiveMatchCountdownPage() {
  const { addToast, toasts, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [activeDiscipline, setActiveDiscipline] = useState<Discipline>('kyorugi');
  const [matches, setMatches] = useState<MatchPairing[]>([]);
  const [loading, setLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  // Active timer state
  const [activeTimer, setActiveTimer] = useState<TimerState | null>(null);
  const [isBreak, setIsBreak] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Bracket update tracking
  const [recentlyCompleted, setRecentlyCompleted] = useState<string[]>([]);

  // ─── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name')
        .order('created_at', { ascending: false })
        .limit(20);
      if (data) setCompetitions(data);
    })();
  }, []);

  // Auto-select active competition
  useEffect(() => {
    if (activeCompetition?.id && !selectedCompId) {
      setSelectedCompId(activeCompetition.id);
    }
  }, [activeCompetition]);

  // ─── Load matches ───────────────────────────────────────────────────────────
  const loadMatches = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    const table = DISCIPLINE_CONFIG[activeDiscipline].table;
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('competition_id', selectedCompId)
      .neq('is_bye', true)
      .order('round_number', { ascending: true })
      .order('match_number', { ascending: true });
    if (error) {
      addToast('Erreur chargement matchs', 'error');
    } else {
      setMatches((data as MatchPairing[]) || []);
    }
    setLoading(false);
  }, [selectedCompId, activeDiscipline]);

  useEffect(() => { loadMatches(); }, [loadMatches]);

  // ─── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    const table = DISCIPLINE_CONFIG[activeDiscipline].table;
    const channel = supabase
      .channel(`countdown-${activeDiscipline}-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table,
        filter: `competition_id=eq.${selectedCompId}`,
      }, (payload) => {
        setMatches(prev => {
          const updated = payload.new as MatchPairing;
          if (!updated?.id) return prev;
          const exists = prev.find(m => m.id === updated.id);
          if (exists) {
            // Track newly completed matches for bracket update animation
            if (updated.status === 'completed' && exists.status !== 'completed') {
              setRecentlyCompleted(rc => [...rc, updated.id]);
              setTimeout(() => setRecentlyCompleted(rc => rc.filter(id => id !== updated.id)), 4000);
            }
            return prev.map(m => m.id === updated.id ? updated : m);
          }
          return [...prev, updated].sort((a, b) =>
            a.round_number !== b.round_number
              ? a.round_number - b.round_number
              : a.match_number - b.match_number
          );
        });
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, activeDiscipline]);

  // ─── Timer logic ────────────────────────────────────────────────────────────
  const clearTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const startTimer = useCallback((timer: TimerState) => {
    clearTimer();
    setActiveTimer({ ...timer, isRunning: true, isPaused: false });
    intervalRef.current = setInterval(() => {
      setActiveTimer(prev => {
        if (!prev || !prev.isRunning) return prev;
        if (prev.secondsLeft <= 0) {
          clearInterval(intervalRef.current!);
          intervalRef.current = null;
          // Auto-advance round or complete
          if (!isBreak && prev.round < prev.totalRounds) {
            // Start break
            setIsBreak(true);
            const cfg = DISCIPLINE_CONFIG[prev.discipline];
            const breakTimer: TimerState = {
              ...prev,
              secondsLeft: cfg.breakDurationSecs,
              isRunning: false,
              isPaused: false,
              isComplete: false,
            };
            setTimeout(() => startTimer(breakTimer), 100);
            return { ...prev, secondsLeft: 0, isRunning: false };
          } else if (isBreak) {
            // Break ended, start next round
            setIsBreak(false);
            const cfg = DISCIPLINE_CONFIG[prev.discipline];
            const nextRound = prev.round + 1;
            if (nextRound <= prev.totalRounds) {
              const nextTimer: TimerState = {
                ...prev,
                round: nextRound,
                secondsLeft: cfg.roundDurationSecs,
                isRunning: false,
                isPaused: false,
                isComplete: false,
              };
              setTimeout(() => startTimer(nextTimer), 100);
            }
            return { ...prev, secondsLeft: 0, isRunning: false };
          } else {
            // Match complete
            return { ...prev, secondsLeft: 0, isRunning: false, isComplete: true };
          }
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
  }, [clearTimer, isBreak]);

  const handleStartMatch = useCallback((match: MatchPairing) => {
    const cfg = DISCIPLINE_CONFIG[activeDiscipline];
    clearTimer();
    setIsBreak(false);
    const timer: TimerState = {
      matchId: match.id,
      discipline: activeDiscipline,
      round: 1,
      totalRounds: cfg.totalRounds,
      secondsLeft: cfg.roundDurationSecs,
      isRunning: false,
      isPaused: false,
      isComplete: false,
    };
    setActiveTimer(timer);
    startTimer(timer);
    // Update match status in DB
    supabase
      .from(cfg.table)
      .update({ status: 'in_progress' })
      .eq('id', match.id)
      .then(({ error }) => {
        if (error) addToast('Erreur mise à jour statut', 'error');
      });
  }, [activeDiscipline, clearTimer, startTimer]);

  const handlePause = useCallback(() => {
    clearTimer();
    setActiveTimer(prev => prev ? { ...prev, isRunning: false, isPaused: true } : prev);
    if (activeTimer) {
      const cfg = DISCIPLINE_CONFIG[activeTimer.discipline];
      supabase.from(cfg.table).update({ status: 'paused' }).eq('id', activeTimer.matchId);
    }
  }, [clearTimer, activeTimer]);

  const handleResume = useCallback(() => {
    if (!activeTimer) return;
    startTimer(activeTimer);
    const cfg = DISCIPLINE_CONFIG[activeTimer.discipline];
    supabase.from(cfg.table).update({ status: 'in_progress' }).eq('id', activeTimer.matchId);
  }, [activeTimer, startTimer]);

  const handleReset = useCallback(() => {
    clearTimer();
    if (activeTimer) {
      const cfg = DISCIPLINE_CONFIG[activeTimer.discipline];
      const reset: TimerState = {
        ...activeTimer,
        round: 1,
        secondsLeft: cfg.roundDurationSecs,
        isRunning: false,
        isPaused: false,
        isComplete: false,
      };
      setActiveTimer(reset);
      setIsBreak(false);
      supabase.from(cfg.table).update({ status: 'pending' }).eq('id', activeTimer.matchId);
    }
  }, [clearTimer, activeTimer]);

  const handleCompleteMatch = useCallback(async () => {
    if (!activeTimer) return;
    clearTimer();
    setActiveTimer(prev => prev ? { ...prev, isRunning: false, isComplete: true } : prev);
    const cfg = DISCIPLINE_CONFIG[activeTimer.discipline];
    const { error } = await supabase
      .from(cfg.table)
      .update({ status: 'completed' })
      .eq('id', activeTimer.matchId);
    if (!error) {
      addToast('Match terminé — Bracket mis à jour', 'success');
      setRecentlyCompleted(rc => [...rc, activeTimer.matchId]);
      setTimeout(() => setRecentlyCompleted(rc => rc.filter(id => id !== activeTimer.matchId)), 4000);
      // Trigger bracket auto-advance
      fetch('/api/competition/auto-advance-bracket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competition_id: selectedCompId, discipline: activeTimer.discipline }),
      }).catch(() => {});
    } else {
      addToast('Erreur finalisation match', 'error');
    }
  }, [activeTimer, clearTimer, selectedCompId]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  // ─── Derived data ───────────────────────────────────────────────────────────
  const rounds = [...new Set(matches.map(m => m.round_number))].sort((a, b) => a - b);
  const matchesByRound = rounds.reduce<Record<number, MatchPairing[]>>((acc, r) => {
    acc[r] = matches.filter(m => m.round_number === r);
    return acc;
  }, {});

  const completedCount = matches.filter(m => m.status === 'completed').length;
  const inProgressCount = matches.filter(m => m.status === 'in_progress' || m.status === 'paused').length;
  const pendingCount = matches.filter(m => m.status === 'pending').length;
  const progressPct = matches.length > 0 ? Math.round((completedCount / matches.length) * 100) : 0;

  const activeMatch = activeTimer ? matches.find(m => m.id === activeTimer.matchId) : null;
  const cfg = DISCIPLINE_CONFIG[activeDiscipline];

  // Timer color based on time left
  const timerColor = activeTimer
    ? activeTimer.secondsLeft <= 10
      ? 'text-red-500'
      : activeTimer.secondsLeft <= 30
        ? 'text-amber-500' :'text-emerald-400' :'text-slate-400';

  return (
    <div className="min-h-screen bg-slate-950 font-[DM_Sans,sans-serif]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border-b border-slate-700/60 px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg">
              <Timer size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">Compte à Rebours Live</h1>
              <p className="text-xs text-slate-400">Kyorugi · Poomsae · Cassé — Progression Rounds & Brackets</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ActiveCompetitionBadge />
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${realtimeConnected ? 'bg-emerald-900/50 text-emerald-400 border border-emerald-700/50' : 'bg-slate-800 text-slate-400 border border-slate-700'}`}>
              {realtimeConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {realtimeConnected ? 'Temps réel' : 'Hors ligne'}
            </div>
            <button onClick={loadMatches} className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors border border-slate-700">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* Competition selector + Discipline tabs */}
        <div className="flex flex-col sm:flex-row gap-4">
          <select
            value={selectedCompId}
            onChange={e => setSelectedCompId(e.target.value)}
            className="flex-1 bg-slate-800 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
          >
            <option value="">— Sélectionner une compétition —</option>
            {competitions.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <div className="flex gap-2">
            {(['kyorugi', 'poomsae', 'casse'] as Discipline[]).map(d => {
              const dc = DISCIPLINE_CONFIG[d];
              const isActive = activeDiscipline === d;
              return (
                <button
                  key={d}
                  onClick={() => { setActiveDiscipline(d); setActiveTimer(null); clearTimer(); }}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all border ${
                    isActive
                      ? `bg-gradient-to-r ${dc.gradient} text-white border-transparent shadow-lg`
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {dc.icon}
                  <span className="hidden sm:inline">{dc.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Matchs', value: matches.length, icon: <GitBranch size={16} />, color: 'text-slate-300', bg: 'bg-slate-800' },
            { label: 'En cours', value: inProgressCount, icon: <Activity size={16} />, color: 'text-green-400', bg: 'bg-green-900/30' },
            { label: 'En attente', value: pendingCount, icon: <Clock size={16} />, color: 'text-amber-400', bg: 'bg-amber-900/30' },
            { label: 'Terminés', value: completedCount, icon: <CheckCircle2 size={16} />, color: 'text-blue-400', bg: 'bg-blue-900/30' },
          ].map(kpi => (
            <div key={kpi.label} className={`${kpi.bg} border border-slate-700/50 rounded-xl p-4`}>
              <div className={`flex items-center gap-2 ${kpi.color} mb-1`}>
                {kpi.icon}
                <span className="text-xs font-medium">{kpi.label}</span>
              </div>
              <div className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</div>
            </div>
          ))}
        </div>

        {/* Progress bar */}
        {matches.length > 0 && (
          <div className="bg-slate-800/60 border border-slate-700/50 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-slate-400 font-medium">Progression {cfg.label}</span>
              <span className="text-xs font-bold text-white">{completedCount}/{matches.length} matchs — {progressPct}%</span>
            </div>
            <div className="h-2.5 bg-slate-700 rounded-full overflow-hidden">
              <div
                className={`h-full bg-gradient-to-r ${cfg.gradient} rounded-full transition-all duration-700`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Main layout: Timer + Match list */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">

          {/* ── Active Timer Panel ── */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-slate-900 border border-slate-700/60 rounded-2xl overflow-hidden">
              {/* Timer header */}
              <div className={`bg-gradient-to-r ${cfg.gradient} px-5 py-4`}>
                <div className="flex items-center gap-2 text-white/90 text-sm font-semibold mb-1">
                  {cfg.icon}
                  <span>{cfg.label} — Chronomètre</span>
                </div>
                {activeTimer && (
                  <div className="text-white/70 text-xs">
                    {isBreak ? '⏸ Pause inter-round' : `Round ${activeTimer.round} / ${activeTimer.totalRounds}`}
                  </div>
                )}
              </div>

              {/* Timer display */}
              <div className="p-6 text-center">
                {activeTimer ? (
                  <>
                    {/* Round indicators */}
                    <div className="flex justify-center gap-2 mb-5">
                      {Array.from({ length: activeTimer.totalRounds }, (_, i) => i + 1).map(r => (
                        <div
                          key={r}
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                            r < activeTimer.round
                              ? 'bg-emerald-500 text-white'
                              : r === activeTimer.round && !isBreak
                                ? `bg-gradient-to-br ${cfg.gradient} text-white ring-2 ring-white/30`
                                : 'bg-slate-700 text-slate-400'
                          }`}
                        >
                          {r < activeTimer.round ? '✓' : r}
                        </div>
                      ))}
                    </div>

                    {/* Big clock */}
                    <div className={`text-7xl font-bold tabular-nums tracking-tight mb-2 transition-colors ${timerColor}`}>
                      {formatTime(activeTimer.secondsLeft)}
                    </div>

                    {isBreak && (
                      <div className="text-amber-400 text-sm font-semibold mb-2 animate-pulse">
                        ⏸ Pause — Prochain round dans {formatTime(activeTimer.secondsLeft)}
                      </div>
                    )}

                    {activeTimer.isComplete && (
                      <div className="flex items-center justify-center gap-2 text-emerald-400 text-sm font-semibold mb-2">
                        <CheckCircle2 size={16} />
                        Temps écoulé — Match terminé
                      </div>
                    )}

                    {/* Active match info */}
                    {activeMatch && (
                      <div className="mt-4 bg-slate-800/60 rounded-xl p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-center flex-1">
                            <div className="font-semibold text-white text-xs truncate">{activeMatch.athlete1_name}</div>
                            <div className="text-slate-400 text-xs truncate">{activeMatch.athlete1_club}</div>
                            <div className="text-2xl font-bold text-red-400 mt-1">{activeMatch.score_athlete1 || '0'}</div>
                          </div>
                          <div className="text-slate-500 font-bold text-lg">VS</div>
                          <div className="text-center flex-1">
                            <div className="font-semibold text-white text-xs truncate">{activeMatch.athlete2_name}</div>
                            <div className="text-slate-400 text-xs truncate">{activeMatch.athlete2_club}</div>
                            <div className="text-2xl font-bold text-blue-400 mt-1">{activeMatch.score_athlete2 || '0'}</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Controls */}
                    <div className="flex items-center justify-center gap-3 mt-5">
                      {activeTimer.isRunning ? (
                        <button
                          onClick={handlePause}
                          className="flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-white rounded-xl font-semibold text-sm transition-all shadow-lg"
                        >
                          <Pause size={16} />
                          Pause
                        </button>
                      ) : activeTimer.isPaused ? (
                        <button
                          onClick={handleResume}
                          className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl font-semibold text-sm transition-all shadow-lg"
                        >
                          <Play size={16} />
                          Reprendre
                        </button>
                      ) : !activeTimer.isComplete ? (
                        <button
                          onClick={handleResume}
                          className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white rounded-xl font-semibold text-sm transition-all shadow-lg"
                        >
                          <Play size={16} />
                          Démarrer
                        </button>
                      ) : null}

                      <button
                        onClick={handleReset}
                        className="flex items-center gap-2 px-4 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl font-semibold text-sm transition-all"
                      >
                        <RotateCcw size={15} />
                        Reset
                      </button>

                      {(activeTimer.isComplete || activeTimer.isPaused || !activeTimer.isRunning) && (
                        <button
                          onClick={handleCompleteMatch}
                          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm transition-all"
                        >
                          <Trophy size={15} />
                          Terminer
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-center">
                    <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center mx-auto mb-4">
                      <Timer size={28} className="text-slate-500" />
                    </div>
                    <p className="text-slate-400 text-sm">Sélectionnez un match<br />pour démarrer le chronomètre</p>
                  </div>
                )}
              </div>
            </div>

            {/* Bracket update feed */}
            <div className="bg-slate-900 border border-slate-700/60 rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Zap size={14} className="text-cyan-400" />
                <span className="text-xs font-semibold text-slate-300">Mises à jour Bracket</span>
              </div>
              {recentlyCompleted.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-3">Aucune mise à jour récente</p>
              ) : (
                <div className="space-y-2">
                  {recentlyCompleted.map(id => {
                    const m = matches.find(x => x.id === id);
                    if (!m) return null;
                    return (
                      <div key={id} className="flex items-center gap-2 bg-emerald-900/30 border border-emerald-700/40 rounded-lg px-3 py-2 animate-pulse">
                        <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                        <span className="text-xs text-emerald-300 font-medium">
                          R{m.round_number}·M{m.match_number} — {m.winner_name || 'Vainqueur'} avance
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ── Match list by round ── */}
          <div className="lg:col-span-3 space-y-4">
            {!selectedCompId ? (
              <div className="bg-slate-900 border border-slate-700/60 rounded-2xl p-10 text-center">
                <AlertCircle size={32} className="text-slate-600 mx-auto mb-3" />
                <p className="text-slate-400 text-sm">Sélectionnez une compétition pour afficher les matchs</p>
              </div>
            ) : loading ? (
              <div className="bg-slate-900 border border-slate-700/60 rounded-2xl p-10 text-center">
                <RefreshCw size={24} className="text-slate-500 mx-auto mb-3 animate-spin" />
                <p className="text-slate-400 text-sm">Chargement des matchs…</p>
              </div>
            ) : matches.length === 0 ? (
              <div className="bg-slate-900 border border-slate-700/60 rounded-2xl p-10 text-center">
                <Target size={32} className="text-slate-600 mx-auto mb-3" />
                <p className="text-slate-400 text-sm">Aucun match trouvé pour cette discipline</p>
              </div>
            ) : (
              rounds.map(round => (
                <div key={round} className="bg-slate-900 border border-slate-700/60 rounded-2xl overflow-hidden">
                  {/* Round header */}
                  <div className={`flex items-center justify-between px-5 py-3 bg-gradient-to-r ${cfg.gradient}/20 border-b border-slate-700/50`}>
                    <div className="flex items-center gap-2">
                      <div className={`w-6 h-6 rounded-full bg-gradient-to-br ${cfg.gradient} flex items-center justify-center text-white text-xs font-bold`}>
                        {round}
                      </div>
                      <span className="text-sm font-semibold text-white">Round {round}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span>{matchesByRound[round].filter(m => m.status === 'completed').length}/{matchesByRound[round].length} terminés</span>
                      {matchesByRound[round].every(m => m.status === 'completed') && (
                        <span className="bg-emerald-900/50 text-emerald-400 border border-emerald-700/50 px-2 py-0.5 rounded-full text-xs">✓ Complet</span>
                      )}
                    </div>
                  </div>

                  {/* Matches */}
                  <div className="divide-y divide-slate-800/60">
                    {matchesByRound[round].map(match => {
                      const isActive = activeTimer?.matchId === match.id;
                      const isCompleted = recentlyCompleted.includes(match.id);
                      const statusCfg = STATUS_CONFIG[match.status];
                      return (
                        <div
                          key={match.id}
                          className={`px-5 py-3.5 transition-all ${
                            isActive
                              ? 'bg-cyan-900/20 border-l-2 border-cyan-500'
                              : isCompleted
                                ? 'bg-emerald-900/10 border-l-2 border-emerald-500' :'hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            {/* Match number */}
                            <div className="text-xs text-slate-500 font-mono w-8 shrink-0">
                              #{match.match_number}
                            </div>

                            {/* Athletes */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                                    <span className="text-sm font-medium text-white truncate">{match.athlete1_name}</span>
                                    {match.score_athlete1 && (
                                      <span className="text-red-400 font-bold text-sm ml-1">{match.score_athlete1}</span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500 truncate ml-3.5">{match.athlete1_club}</div>
                                </div>
                                <div className="text-slate-600 text-xs font-bold px-1">VS</div>
                                <div className="flex-1 min-w-0 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {match.score_athlete2 && (
                                      <span className="text-blue-400 font-bold text-sm mr-1">{match.score_athlete2}</span>
                                    )}
                                    <span className="text-sm font-medium text-white truncate">{match.athlete2_name}</span>
                                    <div className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                                  </div>
                                  <div className="text-xs text-slate-500 truncate mr-3.5">{match.athlete2_club}</div>
                                </div>
                              </div>

                              {/* Winner */}
                              {match.winner_name && (
                                <div className="flex items-center gap-1 mt-1 ml-3.5">
                                  <Trophy size={11} className="text-amber-400" />
                                  <span className="text-xs text-amber-400 font-medium">{match.winner_name}</span>
                                  <ChevronRight size={11} className="text-slate-500" />
                                  <span className="text-xs text-slate-500">Round suivant</span>
                                </div>
                              )}
                            </div>

                            {/* Status + action */}
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.color}`}>
                                {statusCfg.label}
                              </span>
                              {match.tatami && (
                                <span className="text-xs text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded">
                                  T{match.tatami}
                                </span>
                              )}
                              {match.status !== 'completed' && match.status !== 'cancelled' && (
                                <button
                                  onClick={() => handleStartMatch(match)}
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                                    isActive
                                      ? 'bg-cyan-600 text-white' :'bg-slate-700 hover:bg-emerald-600 text-slate-300 hover:text-white'
                                  }`}
                                  title="Démarrer chronomètre"
                                >
                                  {isActive ? <Timer size={14} /> : <Play size={14} />}
                                </button>
                              )}
                              {match.status === 'completed' && (
                                <div className="w-8 h-8 rounded-lg bg-emerald-900/40 flex items-center justify-center">
                                  <CheckCircle2 size={14} className="text-emerald-400" />
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
