'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getStandardFooterText } from '@/lib/footerBranding';
import { Trophy, Zap, Medal, TrendingUp, Minus, RefreshCw, Radio, Users, ChevronUp, ChevronDown } from 'lucide-react';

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

interface MatchResult {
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
  match_status: string;
  tatami: number;
  created_at: string;
}

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string;
  final_rank: number;
  medal: string | null;
  total_score: number | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  created_at: string;
}

interface RankingEntry {
  id: string;
  athlete_name: string;
  club_name: string;
  category_name: string;
  competition_type: string;
  total_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  wins: number;
  losses: number;
  win_rate: number;
  rank_position: number;
  rank_delta: number;
  season: string;
  age_group: string;
  gender: string;
}

interface MedalTally {
  club: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getMedalColor(medal: string | null) {
  if (medal === 'gold') return 'text-yellow-400 bg-yellow-400/10 border-yellow-400/30';
  if (medal === 'silver') return 'text-slate-300 bg-slate-300/10 border-slate-300/30';
  if (medal === 'bronze') return 'text-amber-600 bg-amber-600/10 border-amber-600/30';
  return 'text-white/40 bg-white/5 border-white/10';
}

function getMedalEmoji(medal: string | null) {
  if (medal === 'gold') return '🥇';
  if (medal === 'silver') return '🥈';
  if (medal === 'bronze') return '🥉';
  return '';
}

function getRankDeltaIcon(delta: number) {
  if (delta > 0) return <ChevronUp size={12} className="text-green-400" />;
  if (delta < 0) return <ChevronDown size={12} className="text-red-400" />;
  return <Minus size={12} className="text-white/30" />;
}

// ─── Tab type ─────────────────────────────────────────────────────────────────

type Tab = 'bouts' | 'results' | 'rankings' | 'medals';

// ─── Main Component ───────────────────────────────────────────────────────────

export default function LiveResultsPage() {
  const supabase = createClient();
  const [activeTab, setActiveTab] = useState<Tab>('bouts');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchResult[]>([]);
  const [finalResults, setFinalResults] = useState<FinalResult[]>([]);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);
  const [medalTally, setMedalTally] = useState<MedalTally[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [newMedalAlert, setNewMedalAlert] = useState<FinalResult | null>(null);
  const alertTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  // ── Local countdown timers ──────────────────────────────────────────────────
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setLocalTimers(prev => {
        const next = { ...prev };
        Object.keys(next).forEach(id => {
          if (next[id] > 0) next[id] -= 1;
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  // ── Compute medal tally from final results ──────────────────────────────────
  const computeMedalTally = useCallback((results: FinalResult[]) => {
    const map: Record<string, MedalTally> = {};
    results.forEach(r => {
      if (!r.medal) return;
      const club = r.athlete_club || 'Indépendant';
      if (!map[club]) map[club] = { club, gold: 0, silver: 0, bronze: 0, total: 0 };
      if (r.medal === 'gold') map[club].gold++;
      else if (r.medal === 'silver') map[club].silver++;
      else if (r.medal === 'bronze') map[club].bronze++;
      map[club].total++;
    });
    return Object.values(map).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);
  }, []);

  // ── Fetch all data ──────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setLoading(true);
    const [sessRes, matchRes, finalRes, rankRes] = await Promise.all([
      supabase.from('tatami_sessions').select('*').order('tatami_number'),
      supabase.from('kyorugi_matches').select('*').eq('match_status', 'completed').order('created_at', { ascending: false }).limit(30),
      supabase.from('competition_final_results').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('historical_leaderboard').select('*').order('rank_position').limit(50),
    ]);

    if (sessRes.data) {
      const s = sessRes.data as TatamiSession[];
      setSessions(s);
      const timers: Record<string, number> = {};
      s.forEach(sess => { timers[sess.id] = sess.time_remaining_secs; });
      setLocalTimers(timers);
    }
    if (matchRes.data) setRecentMatches(matchRes.data as MatchResult[]);
    if (finalRes.data) {
      const fr = finalRes.data as FinalResult[];
      setFinalResults(fr);
      setMedalTally(computeMedalTally(fr));
    }
    if (rankRes.data) setRankings(rankRes.data as RankingEntry[]);
    setLastUpdate(new Date());
    setLoading(false);
  }, [computeMedalTally]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Realtime subscriptions ──────────────────────────────────────────────────
  useEffect(() => {
    const ch = supabase.channel('live-results-broadcast')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, fetchData)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'competition_final_results' }, (payload) => {
        const newResult = payload.new as FinalResult;
        if (newResult.medal) {
          setNewMedalAlert(newResult);
          if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
          alertTimerRef.current = setTimeout(() => setNewMedalAlert(null), 6000);
        }
        fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'historical_leaderboard' }, fetchData)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    };
  }, [fetchData]);

  const activeSessions = sessions.filter(s => s.tatami_status === 'active' || s.is_running);
  const idleSessions = sessions.filter(s => s.tatami_status !== 'active' && !s.is_running);
  const medalResults = finalResults.filter(r => r.medal);

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'bouts', label: 'Combats Live', icon: <Zap size={14} />, count: activeSessions.length },
    { key: 'results', label: 'Résultats', icon: <Trophy size={14} />, count: recentMatches.length },
    { key: 'rankings', label: 'Classement', icon: <TrendingUp size={14} />, count: rankings.length },
    { key: 'medals', label: 'Médailles', icon: <Medal size={14} />, count: medalResults.length },
  ];

  return (
    <div className="live-broadcast-root min-h-screen bg-[#080c14] text-white font-sans">

      {/* ── Medal Alert Overlay ─────────────────────────────────────────────── */}
      {newMedalAlert && (
        <div className="fixed top-4 right-4 z-50 animate-bounce">
          <div className={`rounded-2xl border px-5 py-4 shadow-2xl backdrop-blur-xl max-w-xs ${getMedalColor(newMedalAlert.medal)}`}>
            <div className="flex items-center gap-3">
              <span className="text-3xl">{getMedalEmoji(newMedalAlert.medal)}</span>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest opacity-70 mb-0.5">Nouvelle Médaille !</p>
                <p className="font-bold text-sm leading-tight">{newMedalAlert.athlete_name}</p>
                <p className="text-xs opacity-60">{newMedalAlert.category_name}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-[#080c14]/95 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14">
            {/* Brand + Live indicator */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 rounded-full px-3 py-1">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                <span className="text-red-400 text-xs font-700 uppercase tracking-wide">En Direct</span>
              </div>
              <span className="hidden sm:block text-white/30 text-sm">TKD365 pro — Résultats Publics</span>
            </div>

            {/* Stats row */}
            <div className="hidden md:flex items-center gap-6">
              <div className="flex items-center gap-1.5 text-white/50 text-xs">
                <Radio size={12} className="text-green-400" />
                <span>{activeSessions.length} tatami{activeSessions.length !== 1 ? 's' : ''} actif{activeSessions.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="flex items-center gap-1.5 text-white/50 text-xs">
                <Users size={12} />
                <span>{rankings.length} athlètes classés</span>
              </div>
              <div className="flex items-center gap-1.5 text-white/50 text-xs">
                <Medal size={12} className="text-yellow-400" />
                <span>{medalResults.length} médailles attribuées</span>
              </div>
            </div>

            {/* Refresh + time */}
            <div className="flex items-center gap-3">
              {mounted && lastUpdate && (
                <span className="hidden sm:block text-white/30 text-xs">
                  {lastUpdate.toLocaleTimeString('fr-FR')}
                </span>
              )}
              <button
                onClick={fetchData}
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors border border-white/[0.06]"
                aria-label="Actualiser"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin text-white/60' : 'text-white/40'} />
              </button>
            </div>
          </div>

          {/* ── Tab Bar ──────────────────────────────────────────────────────── */}
          <div className="flex gap-1 pb-0 overflow-x-auto scrollbar-hide">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-all ${
                  activeTab === tab.key
                    ? 'border-red-500 text-white' :'border-transparent text-white/40 hover:text-white/70'
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${
                    activeTab === tab.key ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-white/40'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ── Content ────────────────────────────────────────────────────────── */}
      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* ══ TAB: BOUTS ══════════════════════════════════════════════════════ */}
        {activeTab === 'bouts' && (
          <div className="space-y-8">
            {/* Active bouts */}
            {activeSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 gap-4">
                <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
                  <Zap size={28} className="text-white/20" />
                </div>
                <p className="text-white/40 text-sm">Aucun combat en cours</p>
                <p className="text-white/20 text-xs">Les combats actifs apparaîtront ici en temps réel</p>
              </div>
            ) : (
              <section>
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-1.5 h-5 rounded-full bg-red-500" />
                  <h2 className="text-base font-bold text-white">Combats en Cours</h2>
                  <span className="ml-1 px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 text-xs font-bold border border-red-500/20">
                    {activeSessions.length} LIVE
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {activeSessions.map(session => {
                    const timeLeft = localTimers[session.id] ?? session.time_remaining_secs;
                    const isUrgent = timeLeft <= 30;
                    return (
                      <div key={session.id} className="rounded-2xl border border-white/[0.08] bg-[#0d1420] overflow-hidden">
                        {/* Card header */}
                        <div className="flex items-center justify-between px-4 py-3 bg-white/[0.03] border-b border-white/[0.06]">
                          <div>
                            <p className="text-white font-bold text-sm">{session.tatami_name || `Tatami ${session.tatami_number}`}</p>
                            {session.category_name && (
                              <p className="text-white/40 text-xs mt-0.5">{session.category_name}{session.round_name ? ` · ${session.round_name}` : ''}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 rounded-full px-2.5 py-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                            <span className="text-red-400 text-[10px] font-bold uppercase tracking-wider">Live</span>
                          </div>
                        </div>

                        {/* Athletes + scores */}
                        <div className="p-4">
                          {/* Timer */}
                          <div className="text-center mb-4">
                            <span className={`text-4xl font-black font-mono tabular-nums ${isUrgent ? 'text-red-400' : 'text-white/80'}`}>
                              {formatTime(timeLeft)}
                            </span>
                            {isUrgent && <p className="text-red-400 text-[10px] font-bold uppercase tracking-widest mt-0.5 animate-pulse">Temps critique</p>}
                          </div>

                          {/* Score row */}
                          <div className="grid grid-cols-3 gap-2 items-center">
                            {/* Red */}
                            <div className="text-center">
                              <div className="inline-flex items-center gap-1 bg-red-500/10 border border-red-500/20 rounded-full px-2 py-0.5 mb-2">
                                <span className="w-2 h-2 rounded-full bg-red-500" />
                                <span className="text-red-400 text-[10px] font-bold">ROUGE</span>
                              </div>
                              <p className="text-white font-semibold text-sm leading-tight truncate">{session.red_athlete || '—'}</p>
                              <p className="text-white/30 text-xs truncate">{session.red_club}</p>
                            </div>

                            {/* Scores */}
                            <div className="flex items-center justify-center gap-2">
                              <div className="text-center">
                                <div className="text-5xl font-black text-red-400 tabular-nums leading-none">{session.red_score}</div>
                                {session.red_gam_jeom > 0 && (
                                  <div className="text-[10px] text-red-300/60 mt-1">GJ: {session.red_gam_jeom}</div>
                                )}
                              </div>
                              <div className="text-white/20 text-2xl font-thin">—</div>
                              <div className="text-center">
                                <div className="text-5xl font-black text-blue-400 tabular-nums leading-none">{session.blue_score}</div>
                                {session.blue_gam_jeom > 0 && (
                                  <div className="text-[10px] text-blue-300/60 mt-1">GJ: {session.blue_gam_jeom}</div>
                                )}
                              </div>
                            </div>

                            {/* Blue */}
                            <div className="text-center">
                              <div className="inline-flex items-center gap-1 bg-blue-500/10 border border-blue-500/20 rounded-full px-2 py-0.5 mb-2">
                                <span className="w-2 h-2 rounded-full bg-blue-500" />
                                <span className="text-blue-400 text-[10px] font-bold">BLEU</span>
                              </div>
                              <p className="text-white font-semibold text-sm leading-tight truncate">{session.blue_athlete || '—'}</p>
                              <p className="text-white/30 text-xs truncate">{session.blue_club}</p>
                            </div>
                          </div>

                          {session.referee_name && (
                            <p className="text-center text-white/20 text-[10px] mt-2">Arbitre: {session.referee_name}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Idle tatamis */}
            {idleSessions.length > 0 && (
              <section>
                <h3 className="text-xs font-bold text-white/30 uppercase tracking-widest mb-3">Tatamis en attente</h3>
                <div className="flex flex-wrap gap-2">
                  {idleSessions.map(s => (
                    <div key={s.id} className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-center">
                      <p className="text-white/60 text-sm font-600">{s.tatami_name || `T${s.tatami_number}`}</p>
                      <p className="text-white/30 text-xs mt-0.5">{s.tatami_status === 'closed' ? 'Fermé' : 'En attente'}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ══ TAB: RESULTS ════════════════════════════════════════════════════ */}
        {activeTab === 'results' && (
          <div className="space-y-6">
            {/* Recent match results */}
            <section>
              <div className="flex items-center gap-2 mb-5">
                <div className="w-1.5 h-5 rounded-full bg-yellow-500" />
                <h2 className="text-base font-bold text-white">Résultats des Combats</h2>
              </div>
              {recentMatches.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3">
                  <Trophy size={32} className="text-white/10" />
                  <p className="text-white/30 text-sm">Aucun résultat disponible</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {recentMatches.map(match => (
                    <div key={match.id} className="rounded-xl border border-white/[0.06] bg-[#0d1420] px-4 py-3">
                      <div className="flex items-center gap-3">
                        {/* Tatami + round */}
                        <div className="hidden sm:block text-white/30 text-xs w-20 shrink-0">
                          <p>T{match.tatami}</p>
                          <p className="truncate">{match.round_name}</p>
                        </div>

                        {/* Red athlete */}
                        <div className={`flex-1 text-right text-sm font-600 ${match.winner_side === 'red' ? 'text-white' : 'text-white/40'}`}>
                          {match.winner_side === 'red' && <span className="text-yellow-400 mr-1">🏆</span>}
                          {match.red_name}
                          <span className="hidden sm:inline text-white/20 text-xs font-normal ml-1">({match.red_club})</span>
                        </div>

                        {/* Score */}
                        <div className="bg-navy-900 rounded-lg px-3 py-1 text-center shrink-0">
                          <span className="text-red-400 font-900">{match.red_score}</span>
                          <span className="text-white/30 mx-1">—</span>
                          <span className="text-blue-400 font-900">{match.blue_score}</span>
                        </div>

                        {/* Blue athlete */}
                        <div className={`flex-1 text-sm font-600 ${match.winner_side === 'blue' ? 'text-white' : 'text-white/40'}`}>
                          {match.winner_side === 'blue' && <span className="text-yellow-400 mr-1">🏆</span>}
                          {match.blue_name}
                          <span className="hidden sm:inline text-white/20 text-xs font-normal ml-1">({match.blue_club})</span>
                        </div>

                        {/* Method */}
                        <div className="hidden md:block text-white/20 text-xs w-16 shrink-0 text-right">{match.win_method || '—'}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Final results with medals */}
            {finalResults.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-1.5 h-5 rounded-full bg-amber-500" />
                  <h2 className="text-base font-bold text-white">Résultats Officiels</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {finalResults.map(result => (
                    <div key={result.id} className={`rounded-xl border p-4 flex items-center gap-3 ${getMedalColor(result.medal)}`}>
                      <span className="text-3xl shrink-0">{getMedalEmoji(result.medal)}</span>
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">{result.athlete_name}</p>
                        <p className="text-xs opacity-60 truncate">{result.athlete_club || 'Indépendant'}</p>
                        <p className="text-xs opacity-40 mt-0.5 truncate">{result.category_name}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ══ TAB: RANKINGS ═══════════════════════════════════════════════════ */}
        {activeTab === 'rankings' && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 mb-5">
              <div className="w-1.5 h-5 rounded-full bg-blue-500" />
              <h2 className="text-base font-bold text-white">Classement des Athlètes</h2>
            </div>

            {rankings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3">
                <TrendingUp size={32} className="text-white/10" />
                <p className="text-white/30 text-sm">Aucun classement disponible</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.06] bg-[#0d1420] overflow-hidden">
                {/* Table header */}
                <div className="grid grid-cols-12 gap-2 px-4 py-3 bg-white/[0.03] border-b border-white/[0.06] text-white/30 text-xs font-bold uppercase tracking-wider">
                  <div className="col-span-1 text-center">#</div>
                  <div className="col-span-4">Athlète</div>
                  <div className="col-span-2 hidden sm:block">Catégorie</div>
                  <div className="col-span-1 text-center">🥇</div>
                  <div className="col-span-1 text-center">🥈</div>
                  <div className="col-span-1 text-center">🥉</div>
                  <div className="col-span-2 text-right">Points</div>
                </div>

                {/* Rows */}
                {rankings.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className={`grid grid-cols-12 gap-2 px-4 py-3.5 items-center border-b border-white/[0.04] last:border-0 transition-colors hover:bg-white/[0.02] ${
                      idx === 0 ? 'bg-yellow-500/5' : idx === 1 ? 'bg-slate-400/5' : idx === 2 ? 'bg-amber-700/5' : ''
                    }`}
                  >
                    {/* Rank */}
                    <div className="col-span-1 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <span className={`text-sm font-black ${idx === 0 ? 'text-yellow-400' : idx === 1 ? 'text-slate-300' : idx === 2 ? 'text-amber-600' : 'text-white/30'}`}>
                          {idx + 1}
                        </span>
                        {getRankDeltaIcon(entry.rank_delta)}
                      </div>
                    </div>

                    {/* Athlete */}
                    <div className="col-span-4">
                      <p className="text-white font-semibold text-sm truncate">{entry.athlete_name}</p>
                      <p className="text-white/30 text-xs truncate">{entry.club_name}</p>
                    </div>

                    {/* Category */}
                    <div className="col-span-2 hidden sm:block">
                      <p className="text-white/40 text-xs truncate">{entry.category_name}</p>
                      <p className="text-white/20 text-[10px]">{entry.age_group}</p>
                    </div>

                    {/* Medals */}
                    <div className="col-span-1 text-center">
                      <span className={`text-lg font-black ${entry.gold_medals > 0 ? 'text-yellow-400' : 'text-white/15'}`}>{entry.gold_medals}</span>
                    </div>
                    <div className="col-span-1 text-center">
                      <span className={`text-lg font-black ${entry.silver_medals > 0 ? 'text-slate-300' : 'text-white/15'}`}>{entry.silver_medals}</span>
                    </div>
                    <div className="col-span-1 text-center">
                      <span className={`text-lg font-black ${entry.bronze_medals > 0 ? 'text-amber-600' : 'text-white/15'}`}>{entry.bronze_medals}</span>
                    </div>

                    {/* Points */}
                    <div className="col-span-2 text-right">
                      <span className="text-white font-bold text-sm">{entry.total_points}</span>
                      <p className="text-white/20 text-[10px]">{entry.wins}V / {entry.losses}D</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══ TAB: MEDALS ═════════════════════════════════════════════════════ */}
        {activeTab === 'medals' && (
          <div className="space-y-8">
            {/* Medal tally by club */}
            <section>
              <div className="flex items-center gap-2 mb-5">
                <div className="w-1.5 h-5 rounded-full bg-yellow-500" />
                <h2 className="text-base font-bold text-white">Tableau des Médailles par Club</h2>
              </div>

              {medalTally.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3">
                  <Medal size={32} className="text-white/10" />
                  <p className="text-white/30 text-sm">Aucune médaille attribuée</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.06] bg-[#0d1420] overflow-hidden">
                  <div className="grid grid-cols-6 gap-2 px-4 py-3 bg-white/[0.03] border-b border-white/[0.06] text-white/30 text-xs font-bold uppercase tracking-wider">
                    <div className="col-span-1 text-center">#</div>
                    <div className="col-span-2">Club</div>
                    <div className="col-span-1 text-center">🥇</div>
                    <div className="col-span-1 text-center">🥈</div>
                    <div className="col-span-1 text-center">🥉</div>
                  </div>
                  {medalTally.map((row, idx) => (
                    <div
                      key={row.club}
                      className={`grid grid-cols-6 gap-2 px-4 py-3.5 items-center border-b border-white/[0.04] last:border-0 ${
                        idx === 0 ? 'bg-yellow-500/5' : ''
                      }`}
                    >
                      <div className="col-span-1 text-center">
                        <span className={`text-sm font-black ${idx === 0 ? 'text-yellow-400' : idx === 1 ? 'text-slate-300' : idx === 2 ? 'text-amber-600' : 'text-white/30'}`}>
                          {idx + 1}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <p className="text-white font-semibold text-sm truncate">{row.club}</p>
                        <p className="text-white/30 text-xs">{row.total} médaille{row.total !== 1 ? 's' : ''}</p>
                      </div>
                      <div className="col-span-1 text-center">
                        <span className={`text-lg font-black ${row.gold > 0 ? 'text-yellow-400' : 'text-white/15'}`}>{row.gold}</span>
                      </div>
                      <div className="col-span-1 text-center">
                        <span className={`text-lg font-black ${row.silver > 0 ? 'text-slate-300' : 'text-white/15'}`}>{row.silver}</span>
                      </div>
                      <div className="col-span-1 text-center">
                        <span className={`text-lg font-black ${row.bronze > 0 ? 'text-amber-600' : 'text-white/15'}`}>{row.bronze}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Individual medal winners */}
            {medalResults.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-1.5 h-5 rounded-full bg-amber-500" />
                  <h2 className="text-base font-bold text-white">Palmarès Individuel</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {medalResults.map(result => (
                    <div key={result.id} className={`rounded-xl border p-4 flex items-center gap-3 ${getMedalColor(result.medal)}`}>
                      <span className="text-3xl shrink-0">{getMedalEmoji(result.medal)}</span>
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">{result.athlete_name}</p>
                        <p className="text-xs opacity-60 truncate">{result.athlete_club || 'Indépendant'}</p>
                        <p className="text-xs opacity-40 mt-0.5 truncate">{result.category_name}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* ── Footer ─────────────────────────────────────────────────────────── */}
      <footer className="border-t border-white/[0.06] mt-12 py-6 text-center">
        <p className="text-white/20 text-xs">Résultats en temps réel · Diffusion publique · {getStandardFooterText()}</p>
      </footer>
    </div>
  );
}
