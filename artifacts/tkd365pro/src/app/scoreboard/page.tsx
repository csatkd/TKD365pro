'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Monitor, RefreshCw, Zap, Maximize2, Minimize2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useDebouncedRealtimeSync, getCachedTable, setCachedTable } from '@/hooks/useRealtimeSync';
import ClubLogo from '@/components/ClubLogo';
import { findClubLogoByName, useClubLogoDirectory, useClubLogoDisplay } from '@/hooks/useClubLogoDisplay';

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

function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const CACHE_KEY = 'tatami_sessions';

export default function ScoreboardPage() {
  const supabase = createClient();
  const showClubLogos = useClubLogoDisplay('scoreboard');
  const clubLogos = useClubLogoDirectory();
  const [sessions, setSessions] = useState<TatamiSession[]>(() => getCachedTable<TatamiSession>(CACHE_KEY) ?? []);
  const [selectedTatami, setSelectedTatami] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const [pssConnected, setPssConnected] = useState(false);
  const [lastPssUpdate, setLastPssUpdate] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('tatami_sessions').select('*').order('tatami_number');
    if (data) {
      const typed = data as TatamiSession[];
      setSessions(typed);
      setCachedTable<TatamiSession>(CACHE_KEY, typed);
      const timers: Record<string, number> = {};
      typed.forEach(s => { timers[s.id] = s.time_remaining_secs; });
      setLocalTimers(timers);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Debounced realtime for tatami_sessions — batches rapid score updates (e.g. PSS Daedo)
  // and applies them in a single React state update to avoid layout thrashing.
  useDebouncedRealtimeSync('tatami_sessions', (payloads) => {
    setSessions(prev => {
      let next = [...prev];
      const timersUpdate: Record<string, number> = {};
      payloads.forEach((p: unknown) => {
        const payload = p as { eventType: string; new: TatamiSession; old: { id: string } };
        if (payload.eventType === 'DELETE') {
          next = next.filter(s => s.id !== payload.old?.id);
        } else {
          const updated = payload.new as TatamiSession;
          const idx = next.findIndex(s => s.id === updated.id);
          if (idx === -1) next = [...next, updated];
          else { next = [...next]; next[idx] = updated; }
          timersUpdate[updated.id] = updated.time_remaining_secs;
        }
      });
      // Refresh cache with latest state
      setCachedTable<TatamiSession>(CACHE_KEY, next);
      if (Object.keys(timersUpdate).length > 0) {
        setLocalTimers(prev => ({ ...prev, ...timersUpdate }));
      }
      return next;
    });
  }, 150); // 150 ms debounce — tight enough for live scoring feel

  // Debounced PSS feed subscription — only update indicator, not full refetch
  useDebouncedRealtimeSync('pss_data_feeds', (payloads) => {
    const lastActive = (payloads as Array<{ new: { is_active: boolean; received_at: string } }>)
      .map(p => p.new)
      .filter(f => f?.is_active)
      .pop();
    if (lastActive) {
      setPssConnected(true);
      setLastPssUpdate(new Date(lastActive.received_at).toLocaleTimeString('fr-FR'));
    }
  }, 500);

  // Local countdown timer
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setLocalTimers(prev => {
        let next = { ...prev };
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

  const displayed = selectedTatami === 'all' ? sessions : sessions.filter(s => String(s.tatami_number) === selectedTatami);

  return (
    <div className={`min-h-screen bg-black text-white overflow-hidden ${fullscreen ? 'fixed inset-0 z-50' : ''}`}>
      {/* Top bar */}
      <div className="bg-navy-950 border-b border-white/10 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Monitor size={18} className="text-primary-400" />
          <span className="text-white font-700 text-lg">TKD365 — Tableau d'Affichage</span>
          {pssConnected && (
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 text-xs font-600 border border-cyan-500/30">
              <Zap size={10} />PSS Daedo {lastPssUpdate && <span className="opacity-70">· {lastPssUpdate}</span>}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <select value={selectedTatami} onChange={e => setSelectedTatami(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-sm focus:outline-none">
            <option value="all">Tous les tatamis</option>
            {sessions.map(s => <option key={s.id} value={String(s.tatami_number)}>Tatami {s.tatami_number}</option>)}
          </select>
          <button onClick={fetchData} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={() => setFullscreen(f => !f)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20" title="Plein écran">
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Scoreboards */}
      <div className={`p-4 ${displayed.length === 1 ? 'flex items-center justify-center min-h-[calc(100vh-60px)]' : 'grid grid-cols-1 lg:grid-cols-2 gap-4'}`}>
        {displayed.length === 0 ? (
          <div className="text-center py-20">
            <Monitor size={48} className="text-white/20 mx-auto mb-4" />
            <p className="text-white/40 text-lg">Aucun tatami actif</p>
          </div>
        ) : displayed.map(session => {
          const timeLeft = localTimers[session.id] ?? session.time_remaining_secs;
          const isLowTime = timeLeft <= 30;
          const redLeads = session.red_score > session.blue_score;
          const blueLeads = session.blue_score > session.red_score;

          return (
            <div key={session.id} className={`bg-navy-950 rounded-2xl border overflow-hidden ${session.is_running ? 'border-green-500/50' : 'border-white/10'} ${displayed.length === 1 ? 'w-full max-w-5xl' : ''}`}>
              {/* Tatami header */}
              <div className="bg-navy-900 px-6 py-4 flex items-center justify-between">
                <div>
                  <span className="text-white font-800 text-2xl">{session.tatami_name || `Tatami ${session.tatami_number}`}</span>
                  {session.category_name && <span className="text-white/50 text-sm ml-3">{session.category_name}</span>}
                  {session.round_name && <span className="text-white/30 text-sm ml-2">· {session.round_name}</span>}
                </div>
                <div className="flex items-center gap-2">
                  {session.is_running && (
                    <div className="flex items-center gap-1.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-green-400 animate-pulse" />
                      <span className="text-green-400 text-sm font-700">EN COURS</span>
                    </div>
                  )}
                  {!session.is_running && session.tatami_status !== 'idle' && (
                    <span className="text-white/30 text-sm">EN PAUSE</span>
                  )}
                </div>
              </div>

              {/* Main scoreboard */}
              <div className="grid grid-cols-[1fr_auto_1fr]">
                {/* Red side */}
                <div className={`p-6 ${redLeads ? 'bg-red-950/60' : 'bg-red-950/20'} border-r border-white/10`}>
                  <div className="text-center">
                    <div className="text-red-400 text-sm font-800 uppercase tracking-widest mb-3">🔴 ROUGE</div>
                    <div className="text-white font-700 text-2xl mb-1 truncate">{session.red_athlete || 'Athlète Rouge'}</div>
                    <div className="mb-6 flex flex-col items-center gap-2 text-white/40">
                      {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(clubLogos, session.red_club)} clubName={session.red_club || 'Club Rouge'} className="h-10 w-10 text-white/60" />}
                      <span className="text-base">{session.red_club}</span>
                    </div>
                    <div className={`text-9xl font-900 font-mono leading-none ${redLeads ? 'text-red-300' : 'text-white'}`}>{session.red_score}</div>
                    {session.red_gam_jeom > 0 && (
                      <div className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-900/50 border border-red-500/30">
                        <span className="text-red-300 text-base font-700">GAM-JEOM</span>
                        <span className="text-red-200 text-3xl font-900">{session.red_gam_jeom}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Center timer */}
                <div className="flex flex-col items-center justify-center px-8 bg-black/30 min-w-[160px]">
                  <div className={`text-6xl font-900 font-mono mb-2 ${isLowTime ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                    {formatTime(timeLeft)}
                  </div>
                  <div className="text-white/30 text-sm uppercase tracking-wide">
                    {session.is_running ? 'En cours' : 'Arrêté'}
                  </div>
                  {session.referee_name && (
                    <div className="mt-5 text-center">
                      <div className="text-white/20 text-xs">Arbitre</div>
                      <div className="text-white/50 text-sm font-600">{session.referee_name}</div>
                    </div>
                  )}
                </div>

                {/* Blue side */}
                <div className={`p-6 ${blueLeads ? 'bg-blue-950/60' : 'bg-blue-950/20'} border-l border-white/10`}>
                  <div className="text-center">
                    <div className="text-blue-400 text-sm font-800 uppercase tracking-widest mb-3">🔵 BLEU</div>
                    <div className="text-white font-700 text-2xl mb-1 truncate">{session.blue_athlete || 'Athlète Bleu'}</div>
                    <div className="mb-6 flex flex-col items-center gap-2 text-white/40">
                      {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(clubLogos, session.blue_club)} clubName={session.blue_club || 'Club Bleu'} className="h-10 w-10 text-white/60" />}
                      <span className="text-base">{session.blue_club}</span>
                    </div>
                    <div className={`text-9xl font-900 font-mono leading-none ${blueLeads ? 'text-blue-300' : 'text-white'}`}>{session.blue_score}</div>
                    {session.blue_gam_jeom > 0 && (
                      <div className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900/50 border border-blue-500/30">
                        <span className="text-blue-300 text-base font-700">GAM-JEOM</span>
                        <span className="text-blue-200 text-3xl font-900">{session.blue_gam_jeom}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
