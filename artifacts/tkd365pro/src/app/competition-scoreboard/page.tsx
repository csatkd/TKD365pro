'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import { Trophy, Zap, RefreshCw, Activity, Users, ChevronRight, Medal, Target, Filter, LayoutGrid, List, Radio } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import ClubLogo from '@/components/ClubLogo';
import {
  findClubLogoByName,
  useClubLogoDirectory,
  useClubLogoDisplay,
  type ClubLogoDirectory,
} from '@/hooks/useClubLogoDisplay';

// ─── Types ────────────────────────────────────────────────────────────────────

interface LiveMatch {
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
  competition_id: string | null;
}

interface RecentResult {
  id: string;
  match_number: number;
  athlete_red_name: string;
  athlete_blue_name: string;
  athlete_red_club: string | null;
  athlete_blue_club: string | null;
  score_red: number;
  score_blue: number;
  penalties_red: number;
  penalties_blue: number;
  winner_side: string | null;
  category: string;
  stage: string;
  event_type: string;
  competition_name: string | null;
  created_at: string;
  updated_at: string;
}

interface CategorySummary {
  category: string;
  event_type: string;
  stage: string;
  status: string;
  competition_name: string | null;
  total_matches: number;
  completed_matches: number;
}

type ViewMode = 'grid' | 'list';
type FilterMode = 'all' | 'live' | 'completed';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function stageLabel(stage: string) {
  const map: Record<string, string> = {
    poules: 'Poules', quarts: 'Quarts de finale',
    demis: 'Demi-finales', finale: 'Finale', petite_finale: 'Petite Finale',
  };
  return map[stage] ?? stage;
}

function timeSince(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `il y a ${diff}s`;
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)}min`;
  return `il y a ${Math.floor(diff / 3600)}h`;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function LiveMatchCard({
  match,
  timerValue,
  showClubLogos,
  logoDirectory,
}: {
  match: LiveMatch;
  timerValue: number;
  showClubLogos: boolean;
  logoDirectory: ClubLogoDirectory;
}) {
  const redLeads = match.red_score > match.blue_score;
  const blueLeads = match.blue_score > match.red_score;
  const isLow = timerValue <= 30 && match.is_running;

  return (
    <div className={`rounded-2xl overflow-hidden border transition-all duration-300 ${
      match.is_running
        ? 'border-emerald-500/40 shadow-lg shadow-emerald-900/20'
        : 'border-white/10'
    } bg-gradient-to-b from-slate-900 to-slate-950`}>
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between bg-slate-800/60 border-b border-white/5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-white/50 text-xs font-600 shrink-0">
            {match.tatami_name || `Tatami ${match.tatami_number}`}
          </span>
          {match.category_name && (
            <>
              <span className="text-white/20 text-xs">·</span>
              <span className="text-white/70 text-xs font-500 truncate">{match.category_name}</span>
            </>
          )}
          {match.round_name && (
            <span className="text-white/30 text-xs truncate hidden sm:block">· {match.round_name}</span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {match.is_running ? (
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-xs font-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              EN COURS
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/30 text-xs">
              PAUSE
            </span>
          )}
        </div>
      </div>

      {/* Score area */}
      <div className="grid grid-cols-[1fr_auto_1fr] gap-0">
        {/* Red */}
        <div className={`p-4 text-center ${redLeads ? 'bg-red-950/40' : 'bg-transparent'}`}>
          <div className="text-red-400 text-xs font-800 uppercase tracking-widest mb-2">🔴 Rouge</div>
          <div className="text-white font-700 text-sm leading-tight mb-0.5 truncate px-1">
            {match.red_athlete || '—'}
          </div>
          <div className="mb-3 flex flex-col items-center gap-1 text-white/30">
            {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(logoDirectory, match.red_club)} clubName={match.red_club || 'Club Rouge'} className="h-8 w-8 text-white/50" />}
            <span className="text-xs truncate max-w-full">{match.red_club}</span>
          </div>
          <div className={`text-5xl font-900 font-mono leading-none ${redLeads ? 'text-red-300' : 'text-white/80'}`}>
            {match.red_score}
          </div>
          {match.red_gam_jeom > 0 && (
            <div className="mt-2 text-xs text-red-400 font-700">
              GAM {match.red_gam_jeom}
            </div>
          )}
        </div>

        {/* Timer */}
        <div className="flex flex-col items-center justify-center px-3 py-4 bg-black/20 min-w-[72px]">
          <div className={`text-2xl font-900 font-mono leading-none mb-1 ${isLow ? 'text-red-400 animate-pulse' : 'text-white/70'}`}>
            {formatTime(timerValue)}
          </div>
          <div className="text-white/20 text-[10px] uppercase tracking-wide">VS</div>
        </div>

        {/* Blue */}
        <div className={`p-4 text-center ${blueLeads ? 'bg-blue-950/40' : 'bg-transparent'}`}>
          <div className="text-blue-400 text-xs font-800 uppercase tracking-widest mb-2">🔵 Bleu</div>
          <div className="text-white font-700 text-sm leading-tight mb-0.5 truncate px-1">
            {match.blue_athlete || '—'}
          </div>
          <div className="mb-3 flex flex-col items-center gap-1 text-white/30">
            {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(logoDirectory, match.blue_club)} clubName={match.blue_club || 'Club Bleu'} className="h-8 w-8 text-white/50" />}
            <span className="text-xs truncate max-w-full">{match.blue_club}</span>
          </div>
          <div className={`text-5xl font-900 font-mono leading-none ${blueLeads ? 'text-blue-300' : 'text-white/80'}`}>
            {match.blue_score}
          </div>
          {match.blue_gam_jeom > 0 && (
            <div className="mt-2 text-xs text-blue-400 font-700">
              GAM {match.blue_gam_jeom}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      {match.referee_name && (
        <div className="px-4 py-2 border-t border-white/5 text-center text-white/25 text-xs">
          Arbitre: {match.referee_name}
        </div>
      )}
    </div>
  );
}

function ResultRow({
  result,
  showClubLogos,
  logoDirectory,
}: {
  result: RecentResult;
  showClubLogos: boolean;
  logoDirectory: ClubLogoDirectory;
}) {
  const redWon = result.winner_side === 'red';
  const blueWon = result.winner_side === 'blue';

  return (
    <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-900/60 border border-white/5 hover:border-white/10 transition-colors">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-white/30 text-xs">{stageLabel(result.stage)}</span>
          <span className="text-white/20 text-xs">·</span>
          <span className="text-white/50 text-xs font-500">{result.category}</span>
          {result.competition_name && (
            <>
              <span className="text-white/20 text-xs">·</span>
              <span className="text-white/30 text-xs truncate hidden sm:block">{result.competition_name}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(logoDirectory, result.athlete_red_club)} clubName={result.athlete_red_club || 'Club Rouge'} className="h-7 w-7 text-white/40" />}
          <span className={`text-sm font-600 truncate max-w-[120px] ${redWon ? 'text-white' : 'text-white/40'}`}>
            {redWon && <span className="text-yellow-400 mr-1">🏆</span>}{result.athlete_red_name}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className={`text-lg font-900 font-mono ${redWon ? 'text-red-300' : 'text-white/40'}`}>
              {result.score_red}
            </span>
            <span className="text-white/20 text-sm">—</span>
            <span className={`text-lg font-900 font-mono ${blueWon ? 'text-blue-300' : 'text-white/40'}`}>
              {result.score_blue}
            </span>
          </div>
          <span className={`text-sm font-600 truncate max-w-[120px] ${blueWon ? 'text-white' : 'text-white/40'}`}>
            {blueWon && <span className="text-yellow-400 mr-1">🏆</span>}{result.athlete_blue_name}
          </span>
          {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(logoDirectory, result.athlete_blue_club)} clubName={result.athlete_blue_club || 'Club Bleu'} className="h-7 w-7 text-white/40" />}
        </div>
      </div>
      <div className="text-white/25 text-xs shrink-0">{timeSince(result.updated_at)}</div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionScoreboardPage() {
  const supabase = createClient();
  const showClubLogos = useClubLogoDisplay('scoreboard');
  const logoDirectory = useClubLogoDirectory();

  const [liveMatches, setLiveMatches] = useState<LiveMatch[]>([]);
  const [recentResults, setRecentResults] = useState<RecentResult[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [activeCount, setActiveCount] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // ─── Data fetching ──────────────────────────────────────────────────────────

  const fetchLiveMatches = useCallback(async () => {
    const { data } = await supabase
      .from('tatami_sessions')
      .select('*')
      .order('tatami_number');
    if (data) {
      setLiveMatches(data as LiveMatch[]);
      const timers: Record<string, number> = {};
      (data as LiveMatch[]).forEach(m => { timers[m.id] = m.time_remaining_secs; });
      setLocalTimers(timers);
      setActiveCount((data as LiveMatch[]).filter(m => m.is_running).length);
    }
  }, [supabase]);

  const fetchRecentResults = useCallback(async () => {
    const { data } = await supabase
      .from('match_scores')
      .select(`
        id, match_number, athlete_red_name, athlete_blue_name,
        athlete_red_club, athlete_blue_club, score_red, score_blue,
        penalties_red, penalties_blue, winner_side, updated_at, created_at,
        match_rounds!inner(category, stage, event_type, competition_id,
          competitions(name))`)
      .not('winner_side', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(20);

    if (data) {
      const mapped = (data as any[]).map(r => ({
        id: r.id,
        match_number: r.match_number,
        athlete_red_name: r.athlete_red_name,
        athlete_blue_name: r.athlete_blue_name,
        athlete_red_club: r.athlete_red_club,
        athlete_blue_club: r.athlete_blue_club,
        score_red: r.score_red,
        score_blue: r.score_blue,
        penalties_red: r.penalties_red,
        penalties_blue: r.penalties_blue,
        winner_side: r.winner_side,
        category: r.match_rounds?.category ?? '—',
        stage: r.match_rounds?.stage ?? '—',
        event_type: r.match_rounds?.event_type ?? 'Kyorugi',
        competition_name: r.match_rounds?.competitions?.name ?? null,
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
      setRecentResults(mapped);
    }
  }, [supabase]);

  const fetchCategories = useCallback(async () => {
    const { data } = await supabase
      .from('match_rounds')
      .select(`
        category, event_type, stage, status,
        competitions(name),
        match_scores(id, winner_side)`)
      .in('status', ['pending', 'in_progress'])
      .order('created_at', { ascending: false })
      .limit(30);

    if (data) {
      const mapped = (data as any[]).map(r => ({
        category: r.category,
        event_type: r.event_type,
        stage: r.stage,
        status: r.status,
        competition_name: r.competitions?.name ?? null,
        total_matches: (r.match_scores ?? []).length,
        completed_matches: (r.match_scores ?? []).filter((m: any) => m.winner_side !== null).length,
      }));
      setCategories(mapped);
    }
  }, [supabase]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchLiveMatches(), fetchRecentResults(), fetchCategories()]);
    setLastUpdate(new Date());
    setLoading(false);
  }, [fetchLiveMatches, fetchRecentResults, fetchCategories]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ─── Realtime subscriptions ─────────────────────────────────────────────────

  useEffect(() => {
    const ch = supabase.channel('scoreboard-tatami')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_sessions' }, payload => {
        const updated = payload.new as LiveMatch;
        setLiveMatches(prev => {
          const idx = prev.findIndex(m => m.id === updated.id);
          if (idx === -1) return [...prev, updated];
          const next = [...prev]; next[idx] = updated; return next;
        });
        setLocalTimers(prev => ({ ...prev, [updated.id]: updated.time_remaining_secs }));
        setLastUpdate(new Date());
      })
      .subscribe();

    const ch2 = supabase.channel('scoreboard-results')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_scores' }, () => {
        fetchRecentResults();
        fetchCategories();
        setLastUpdate(new Date());
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
      supabase.removeChannel(ch2);
    };
  }, [supabase, fetchRecentResults, fetchCategories]);

  // ─── Local countdown ────────────────────────────────────────────────────────

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setLocalTimers(prev => {
        const next = { ...prev };
        liveMatches.forEach(m => {
          if (m.is_running && (next[m.id] ?? 0) > 0) {
            next[m.id] = (next[m.id] ?? 0) - 1;
          }
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [liveMatches]);

  // ─── Derived data ───────────────────────────────────────────────────────────

  const filteredMatches = liveMatches.filter(m => {
    if (filterMode === 'live') return m.is_running;
    if (filterMode === 'completed') return !m.is_running && m.tatami_status !== 'idle';
    return true;
  });

  const statsCards = [
    { label: 'Tatamis Actifs', value: activeCount, icon: Radio, color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
    { label: 'Tatamis Total', value: liveMatches.length, icon: LayoutGrid, color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/20' },
    { label: 'Résultats Récents', value: recentResults.length, icon: Trophy, color: 'text-yellow-400', bg: 'bg-yellow-500/10 border-yellow-500/20' },
    { label: 'Catégories en Cours', value: categories.filter(c => c.status === 'in_progress').length, icon: Target, color: 'text-purple-400', bg: 'bg-purple-500/10 border-purple-500/20' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* ── Top Header ── */}
      <div className="sticky top-0 z-30 bg-slate-950/95 backdrop-blur-sm border-b border-white/5">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-red-500 to-orange-500 flex items-center justify-center shrink-0">
              <Trophy size={16} className="text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-white font-800 text-base sm:text-lg leading-tight">
                Tableau de Bord Compétition
              </h1>
              <p className="text-white/30 text-xs hidden sm:block">Scores en direct · Résultats · Catégories</p>
            </div>
            {activeCount > 0 && (
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-xs font-700 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {activeCount} EN DIRECT
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-white/20 text-xs hidden md:block">
              Mis à jour {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
            <button
              onClick={fetchAll}
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
              title="Actualiser"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-white/50' : 'text-white/50'} />
            </button>
            <Link
              href="/scoreboard"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white/60 text-xs font-500 transition-colors"
            >
              <Activity size={12} />
              Vue Tatami
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── Stats Row ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {statsCards.map(card => (
            <div key={card.label} className={`rounded-xl border p-4 ${card.bg}`}>
              <div className="flex items-center justify-between mb-2">
                <card.icon size={16} className={card.color} />
              </div>
              <div className={`text-2xl font-900 font-mono ${card.color}`}>{card.value}</div>
              <div className="text-white/40 text-xs mt-0.5">{card.label}</div>
            </div>
          ))}
        </div>

        {/* ── Live Matches Section ── */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <h2 className="text-white font-700 text-base flex items-center gap-2">
                <Zap size={16} className="text-emerald-400" />
                Matchs en Direct
              </h2>
              <span className="text-white/30 text-sm">({filteredMatches.length})</span>
            </div>
            <div className="flex items-center gap-2">
              {/* Filter */}
              <div className="flex rounded-lg overflow-hidden border border-white/10 text-xs">
                {(['all', 'live', 'completed'] as FilterMode[]).map(f => (
                  <button
                    key={f}
                    onClick={() => setFilterMode(f)}
                    className={`px-3 py-1.5 font-500 transition-colors ${
                      filterMode === f
                        ? 'bg-white/15 text-white' :'bg-white/0 text-white/40 hover:bg-white/5'
                    }`}
                  >
                    {f === 'all' ? 'Tous' : f === 'live' ? 'En cours' : 'Pause'}
                  </button>
                ))}
              </div>
              {/* View toggle */}
              <div className="flex rounded-lg overflow-hidden border border-white/10">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 transition-colors ${viewMode === 'grid' ? 'bg-white/15 text-white' : 'bg-transparent text-white/30 hover:bg-white/5'}`}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 transition-colors ${viewMode === 'list' ? 'bg-white/15 text-white' : 'bg-transparent text-white/30 hover:bg-white/5'}`}
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          {loading && liveMatches.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="rounded-2xl bg-slate-900/60 border border-white/5 h-52 animate-pulse" />
              ))}
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="rounded-2xl border border-white/5 bg-slate-900/40 py-16 text-center">
              <Activity size={36} className="text-white/10 mx-auto mb-3" />
              <p className="text-white/30 font-500">Aucun match actif pour le moment</p>
              <p className="text-white/15 text-sm mt-1">Les scores apparaîtront ici en temps réel</p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredMatches.map(match => (
                <LiveMatchCard
                  key={match.id}
                  match={match}
                  timerValue={localTimers[match.id] ?? match.time_remaining_secs}
                  showClubLogos={showClubLogos}
                  logoDirectory={logoDirectory}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredMatches.map(match => {
                const timerValue = localTimers[match.id] ?? match.time_remaining_secs;
                const redLeads = match.red_score > match.blue_score;
                const blueLeads = match.blue_score > match.red_score;
                return (
                  <div key={match.id} className={`flex items-center gap-4 px-4 py-3 rounded-xl border transition-colors ${
                    match.is_running ? 'border-emerald-500/20 bg-emerald-950/10' : 'border-white/5 bg-slate-900/40'
                  }`}>
                    <div className="flex items-center gap-2 w-28 shrink-0">
                      {match.is_running && <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />}
                      <span className="text-white/50 text-sm font-600 truncate">
                        {match.tatami_name || `T${match.tatami_number}`}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-white/30 text-xs mb-1 truncate">
                        {match.category_name}{match.round_name ? ` · ${match.round_name}` : ''}
                      </div>
                      <div className="flex items-center gap-3">
                        {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(logoDirectory, match.red_club)} clubName={match.red_club || 'Club Rouge'} className="h-6 w-6 text-white/40" />}
                        <span className={`text-sm font-600 truncate max-w-[100px] ${redLeads ? 'text-white' : 'text-white/50'}`}>
                          {match.red_athlete || '—'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-xl font-900 font-mono w-8 text-center ${redLeads ? 'text-red-300' : 'text-white/40'}`}>
                            {match.red_score}
                          </span>
                          <span className="text-white/20 text-sm">:</span>
                          <span className={`text-xl font-900 font-mono w-8 text-center ${blueLeads ? 'text-blue-300' : 'text-white/40'}`}>
                            {match.blue_score}
                          </span>
                        </div>
                        <span className={`text-sm font-600 truncate max-w-[100px] ${blueLeads ? 'text-white' : 'text-white/50'}`}>
                          {match.blue_athlete || '—'}
                        </span>
                        {showClubLogos && <ClubLogo logoUrl={findClubLogoByName(logoDirectory, match.blue_club)} clubName={match.blue_club || 'Club Bleu'} className="h-6 w-6 text-white/40" />}
                      </div>
                    </div>
                    <div className={`text-sm font-900 font-mono shrink-0 ${timerValue <= 30 && match.is_running ? 'text-red-400 animate-pulse' : 'text-white/30'}`}>
                      {formatTime(timerValue)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ── Bottom 2-col layout ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* ── Active Categories ── */}
          <section>
            <h2 className="text-white font-700 text-base flex items-center gap-2 mb-4">
              <Target size={16} className="text-purple-400" />
              Catégories Actives
              <span className="text-white/30 text-sm font-400">({categories.length})</span>
            </h2>
            {categories.length === 0 ? (
              <div className="rounded-xl border border-white/5 bg-slate-900/40 py-10 text-center">
                <Users size={28} className="text-white/10 mx-auto mb-2" />
                <p className="text-white/25 text-sm">Aucune catégorie active</p>
              </div>
            ) : (
              <div className="space-y-2">
                {categories.map((cat, idx) => {
                  const pct = cat.total_matches > 0
                    ? Math.round((cat.completed_matches / cat.total_matches) * 100)
                    : 0;
                  return (
                    <div key={idx} className="px-4 py-3 rounded-xl bg-slate-900/60 border border-white/5 hover:border-white/10 transition-colors">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-white font-600 text-sm truncate">{cat.category}</span>
                            <span className={`px-1.5 py-0.5 rounded text-xs font-600 ${
                              cat.event_type === 'Kyorugi' ?'bg-red-500/15 text-red-400' :'bg-blue-500/15 text-blue-400'
                            }`}>
                              {cat.event_type}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-white/30 text-xs">{stageLabel(cat.stage)}</span>
                            {cat.competition_name && (
                              <span className="text-white/20 text-xs truncate hidden sm:block">· {cat.competition_name}</span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${
                            cat.status === 'in_progress' ?'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' :'bg-white/5 text-white/30 border border-white/10'
                          }`}>
                            {cat.status === 'in_progress' ? 'En cours' : 'En attente'}
                          </span>
                        </div>
                      </div>
                      {cat.total_matches > 0 && (
                        <div>
                          <div className="flex items-center justify-between text-xs text-white/30 mb-1">
                            <span>{cat.completed_matches}/{cat.total_matches} matchs</span>
                            <span>{pct}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-white/5 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-purple-500 to-blue-500 transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── Recent Results ── */}
          <section>
            <h2 className="text-white font-700 text-base flex items-center gap-2 mb-4">
              <Medal size={16} className="text-yellow-400" />
              Résultats Récents
              <span className="text-white/30 text-sm font-400">({recentResults.length})</span>
            </h2>
            {recentResults.length === 0 ? (
              <div className="rounded-xl border border-white/5 bg-slate-900/40 py-10 text-center">
                <Trophy size={28} className="text-white/10 mx-auto mb-2" />
                <p className="text-white/25 text-sm">Aucun résultat enregistré</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1 scrollbar-thin">
                {recentResults.map(result => (
                  <ResultRow
                    key={result.id}
                    result={result}
                    showClubLogos={showClubLogos}
                    logoDirectory={logoDirectory}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* ── Quick Links ── */}
        <div className="flex flex-wrap gap-3 pt-2 border-t border-white/5">
          {[
            { href: '/scoreboard', label: 'Vue Tatami Plein Écran', icon: Activity },
            { href: '/match-results', label: 'Résultats Matchs', icon: Trophy },
            { href: '/live-match-dashboard', label: 'Dashboard Live', icon: Radio },
            { href: '/competition-results', label: 'Classements Finaux', icon: Medal },
          ].map(link => (
            <Link
              key={link.href}
              href={link.href}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white/50 hover:text-white/80 text-sm font-500 transition-colors"
            >
              <link.icon size={14} />
              {link.label}
              <ChevronRight size={12} className="text-white/20" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
