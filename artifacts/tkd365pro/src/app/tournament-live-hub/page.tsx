'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Activity, Wifi, WifiOff, RefreshCw, Swords, Trophy, Clock, MapPin, LayoutGrid, List, CheckCircle2, AlertCircle, Crown, TrendingUp, Layers, Loader2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type Discipline = 'kyorugi' | 'poomsae' | 'casse' | 'all';
type ViewMode = 'grid' | 'list';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  status: string;
}

interface PoolMatch {
  id: string;
  competition_id: string | null;
  red_athlete_name: string;
  red_club: string;
  blue_athlete_name: string;
  blue_club: string;
  category_name: string | null;
  round_name: string | null;
  tatami_number: number;
  tatami_name: string | null;
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  bout_status: MatchStatus;
  winner: string;
  notes: string | null;
  updated_at: string;
}

interface BracketPool {
  id: string;
  competition_id: string;
  bracket_config_id?: string;
  pool_number: number;
  pool_label: string;
  discipline: string;
  weight_min: number | null;
  weight_max: number | null;
  age_category: string;
  gender: string;
  ring_number: number | null;
  pool_status: string;
  athlete_count: number;
  notes: string;
}

interface BracketConfig {
  id: string;
  competition_id: string;
  discipline: string;
  category_name: string;
  bracket_format: string;
  config_status: string;
  total_pools: number;
  total_rounds: number;
}

interface RingStatus {
  ring: number;
  activeMatch: PoolMatch | null;
  queueCount: number;
  discipline: string;
}

interface TournamentStats {
  totalMatches: number;
  completedMatches: number;
  activeMatches: number;
  pendingMatches: number;
  totalRings: number;
  activeRings: number;
  totalPools: number;
  activePools: number;
}

interface StandingRow {
  name: string;
  club: string;
  played: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  fouls: number;
  rank: number;
  position: string;
}

interface CategoryStandings {
  category: string;
  rows: StandingRow[];
  total: number;
  completed: number;
  active: number;
  pending: number;
  finalDone: boolean;
}

function normalizeSide(winner: string | null | undefined): 'red' | 'blue' | null {
  const w = (winner || '').toLowerCase();
  if (w === 'red' || w === 'rouge') return 'red';
  if (w === 'blue' || w === 'bleu') return 'blue';
  return null;
}

function buildStandings(matches: PoolMatch[]): CategoryStandings[] {
  const byCat: Record<string, PoolMatch[]> = {};
  matches.forEach(m => {
    const key = m.category_name || 'Sans catégorie';
    if (!byCat[key]) byCat[key] = [];
    byCat[key].push(m);
  });

  return Object.entries(byCat).map(([category, list]) => {
    const map: Record<string, StandingRow> = {};
    const ensure = (name: string, club: string) => {
      const k = `${name}||${club}`;
      if (!map[k]) {
        map[k] = { name, club, played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, fouls: 0, rank: 0, position: '' };
      }
      return map[k];
    };

    list.forEach(m => {
      if (m.red_athlete_name) ensure(m.red_athlete_name, m.red_club);
      if (m.blue_athlete_name) ensure(m.blue_athlete_name, m.blue_club);
      if (m.bout_status !== 'completed') return;
      const red = m.red_athlete_name ? ensure(m.red_athlete_name, m.red_club) : null;
      const blue = m.blue_athlete_name ? ensure(m.blue_athlete_name, m.blue_club) : null;
      const side = normalizeSide(m.winner);
      if (red) {
        red.played += 1;
        red.pointsFor += m.red_score || 0;
        red.pointsAgainst += m.blue_score || 0;
        red.fouls += m.red_gam_jeom || 0;
        if (side === 'red') red.wins += 1;
        else if (side === 'blue') red.losses += 1;
      }
      if (blue) {
        blue.played += 1;
        blue.pointsFor += m.blue_score || 0;
        blue.pointsAgainst += m.red_score || 0;
        blue.fouls += m.blue_gam_jeom || 0;
        if (side === 'blue') blue.wins += 1;
        else if (side === 'red') blue.losses += 1;
      }
    });

    const rows = Object.values(map).sort((a, b) =>
      b.wins - a.wins ||
      (b.pointsFor - b.pointsAgainst) - (a.pointsFor - a.pointsAgainst) ||
      b.pointsFor - a.pointsFor ||
      a.fouls - b.fouls ||
      a.name.localeCompare(b.name)
    );

    const completed = list.filter(m => m.bout_status === 'completed').length;
    const active = list.filter(m => m.bout_status === 'in_progress').length;
    const pending = list.filter(m => m.bout_status === 'pending').length;
    const finalDone = list.length > 0 && active === 0 && pending === 0 && completed > 0;

    rows.forEach((r, i) => {
      r.rank = i + 1;
      if (r.played === 0) r.position = 'Non classé';
      else if (finalDone && i === 0) r.position = 'Or';
      else if (finalDone && i === 1) r.position = 'Argent';
      else if (finalDone && i === 2) r.position = 'Bronze';
      else if (!finalDone && r.losses === 0 && r.wins > 0) r.position = 'Qualifié';
      else if (r.losses > 0) r.position = 'Éliminé';
      else r.position = 'En lice';
    });

    return { category, rows, total: list.length, completed, active, pending, finalDone };
  }).sort((a, b) => a.category.localeCompare(b.category));
}

function PositionBadge({ position }: { position: string }) {
  const cls: Record<string, string> = {
    Or: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    Argent: 'bg-slate-400/20 text-slate-200 border-slate-400/30',
    Bronze: 'bg-orange-600/20 text-orange-300 border-orange-600/30',
    Qualifié: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    'En lice': 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    Éliminé: 'bg-red-500/10 text-red-400 border-red-500/20',
    'Non classé': 'bg-slate-600/20 text-slate-500 border-slate-600/30',
  };
  return (
    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${cls[position] || cls['Non classé']}`}>
      {position}
    </span>
  );
}

// ─── Pulse Dot ────────────────────────────────────────────────────────────────

function PulseDot({ color = 'emerald' }: { color?: string }) {
  const colors: Record<string, string> = {
    emerald: 'bg-emerald-400',
    amber: 'bg-amber-400',
    red: 'bg-red-400',
    slate: 'bg-slate-500',
    blue: 'bg-blue-400',
  };
  return (
    <span className="relative flex h-2.5 w-2.5">
      <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${colors[color] || colors.emerald} opacity-75`} />
      <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${colors[color] || colors.emerald}`} />
    </span>
  );
}

// ─── Match Status Badge ───────────────────────────────────────────────────────

function MatchStatusBadge({ status }: { status: MatchStatus }) {
  const cfg: Record<MatchStatus, { label: string; cls: string; dot: string }> = {
    in_progress: { label: 'En cours', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', dot: 'emerald' },
    pending: { label: 'En attente', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30', dot: 'amber' },
    completed: { label: 'Terminé', cls: 'bg-slate-500/20 text-slate-400 border-slate-500/30', dot: 'slate' },
    cancelled: { label: 'Annulé', cls: 'bg-red-500/20 text-red-400 border-red-500/30', dot: 'red' },
  };
  const c = cfg[status] || cfg.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${c.cls}`}>
      <PulseDot color={c.dot} />
      {c.label}
    </span>
  );
}

// ─── Score Display ────────────────────────────────────────────────────────────

function ScoreDisplay({ match }: { match: PoolMatch }) {
  const redWins = match.winner === 'red';
  const blueWins = match.winner === 'blue';
  const isActive = match.bout_status === 'in_progress';

  return (
    <div className="flex items-center gap-2">
      {/* Red side */}
      <div className={`flex flex-col items-end min-w-0 flex-1 ${redWins ? 'opacity-100' : blueWins ? 'opacity-50' : 'opacity-100'}`}>
        <span className="text-xs text-slate-400 truncate max-w-full">{match.red_athlete_name}</span>
        <span className="text-xs text-slate-500 truncate max-w-full">{match.red_club}</span>
      </div>
      {/* Scores */}
      <div className={`flex items-center gap-1 shrink-0 px-3 py-1.5 rounded-xl ${isActive ? 'bg-slate-700/80 ring-1 ring-emerald-500/40' : 'bg-slate-800/60'}`}>
        <span className={`text-2xl font-black tabular-nums leading-none ${redWins ? 'text-red-400' : 'text-slate-200'}`}>
          {match.red_score}
        </span>
        <span className="text-slate-600 font-bold text-lg mx-0.5">:</span>
        <span className={`text-2xl font-black tabular-nums leading-none ${blueWins ? 'text-blue-400' : 'text-slate-200'}`}>
          {match.blue_score}
        </span>
      </div>
      {/* Blue side */}
      <div className={`flex flex-col items-start min-w-0 flex-1 ${blueWins ? 'opacity-100' : redWins ? 'opacity-50' : 'opacity-100'}`}>
        <span className="text-xs text-slate-400 truncate max-w-full">{match.blue_athlete_name}</span>
        <span className="text-xs text-slate-500 truncate max-w-full">{match.blue_club}</span>
      </div>
    </div>
  );
}

// ─── Match Card ───────────────────────────────────────────────────────────────

function MatchCard({ match, compact = false }: { match: PoolMatch; compact?: boolean }) {
  const isActive = match.bout_status === 'in_progress';
  const isCompleted = match.bout_status === 'completed';

  return (
    <div className={`rounded-2xl border transition-all duration-300 ${
      isActive
        ? 'bg-gradient-to-br from-slate-800/90 to-slate-900/90 border-emerald-500/40 shadow-lg shadow-emerald-900/20'
        : isCompleted
        ? 'bg-slate-900/60 border-slate-700/40' :'bg-slate-800/50 border-slate-700/30'
    } ${compact ? 'p-3' : 'p-4'}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-bold shrink-0 ${
            isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700/60 text-slate-400'
          }`}>
            <MapPin size={10} />
            Ring {match.tatami_number}
            {match.tatami_name && <span className="text-slate-500">· {match.tatami_name}</span>}
          </div>
          {match.category_name && (
            <span className="text-xs text-slate-500 truncate">{match.category_name}</span>
          )}
        </div>
        <MatchStatusBadge status={match.bout_status} />
      </div>

      {/* Score */}
      <ScoreDisplay match={match} />

      {/* Footer */}
      {!compact && (
        <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-700/30">
          <div className="flex items-center gap-3">
            {match.round_name && (
              <span className="text-xs text-slate-500 flex items-center gap-1">
                <Layers size={10} />
                {match.round_name}
              </span>
            )}
            {(match.red_gam_jeom > 0 || match.blue_gam_jeom > 0) && (
              <span className="text-xs text-amber-500/80 flex items-center gap-1">
                <AlertCircle size={10} />
                Gam-Jeom: {match.red_gam_jeom}/{match.blue_gam_jeom}
              </span>
            )}
          </div>
          {match.winner && match.winner !== 'none' && match.winner !== '' && (
            <span className={`text-xs font-bold flex items-center gap-1 ${
              match.winner === 'red' ? 'text-red-400' : 'text-blue-400'
            }`}>
              <Crown size={10} />
              {match.winner === 'red' ? match.red_athlete_name : match.blue_athlete_name}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Pool Card ────────────────────────────────────────────────────────────────

function PoolCard({ pool }: { pool: BracketPool }) {
  const statusCfg: Record<string, { label: string; cls: string }> = {
    active: { label: 'Actif', cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
    completed: { label: 'Terminé', cls: 'text-slate-400 bg-slate-500/10 border-slate-500/20' },
    pending: { label: 'En attente', cls: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
    seeded: { label: 'Seedé', cls: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
    locked: { label: 'Verrouillé', cls: 'text-purple-400 bg-purple-500/10 border-purple-500/20' },
  };
  const sc = statusCfg[pool.pool_status] || statusCfg.pending;
  const discCfg: Record<string, { icon: string; cls: string }> = {
    kyorugi: { icon: '🥊', cls: 'text-red-400' },
    poomsae: { icon: '🌀', cls: 'text-blue-400' },
    casse: { icon: '🧱', cls: 'text-amber-400' },
  };
  const dc = discCfg[pool.discipline] || { icon: '🏆', cls: 'text-slate-400' };

  return (
    <div className="bg-slate-800/50 border border-slate-700/30 rounded-2xl p-4 hover:border-slate-600/50 transition-all">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-lg">{dc.icon}</span>
          <div>
            <p className={`text-sm font-bold ${dc.cls}`}>{pool.pool_label}</p>
            <p className="text-xs text-slate-500">{pool.age_category} · {pool.gender}</p>
          </div>
        </div>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${sc.cls}`}>{sc.label}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="bg-slate-900/50 rounded-xl p-2">
          <p className="text-lg font-black text-slate-200">{pool.athlete_count}</p>
          <p className="text-xs text-slate-500">Athlètes</p>
        </div>
        <div className="bg-slate-900/50 rounded-xl p-2">
          <p className="text-lg font-black text-slate-200">
            {pool.weight_min && pool.weight_max ? `${pool.weight_min}-${pool.weight_max}` : pool.weight_min || pool.weight_max || '—'}
          </p>
          <p className="text-xs text-slate-500">Poids (kg)</p>
        </div>
        <div className="bg-slate-900/50 rounded-xl p-2">
          <p className="text-lg font-black text-slate-200">{pool.ring_number ?? '—'}</p>
          <p className="text-xs text-slate-500">Ring</p>
        </div>
      </div>
    </div>
  );
}

// ─── Ring Status Card ─────────────────────────────────────────────────────────

function RingStatusCard({ ring }: { ring: RingStatus }) {
  const isActive = !!ring.activeMatch;
  return (
    <div className={`rounded-2xl border p-4 transition-all ${
      isActive
        ? 'bg-gradient-to-br from-emerald-950/40 to-slate-900/80 border-emerald-500/30 shadow-md shadow-emerald-900/20'
        : 'bg-slate-800/40 border-slate-700/30'
    }`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          {isActive ? <PulseDot color="emerald" /> : <div className="w-2.5 h-2.5 rounded-full bg-slate-600" />}
          <span className="font-bold text-slate-200 text-sm">Ring {ring.ring}</span>
        </div>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
          isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700/50 text-slate-500'
        }`}>
          {isActive ? 'Actif' : 'Libre'}
        </span>
      </div>
      {isActive && ring.activeMatch ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="truncate">{ring.activeMatch.red_athlete_name}</span>
            <span className="font-black text-slate-200 mx-2 shrink-0">
              {ring.activeMatch.red_score} : {ring.activeMatch.blue_score}
            </span>
            <span className="truncate text-right">{ring.activeMatch.blue_athlete_name}</span>
          </div>
          {ring.activeMatch.category_name && (
            <p className="text-xs text-slate-500 text-center">{ring.activeMatch.category_name}</p>
          )}
        </div>
      ) : (
        <p className="text-xs text-slate-600 text-center">Aucun match en cours</p>
      )}
      {ring.queueCount > 0 && (
        <div className="mt-2 pt-2 border-t border-slate-700/30 flex items-center gap-1.5 text-xs text-amber-400/80">
          <Clock size={10} />
          {ring.queueCount} match{ring.queueCount > 1 ? 's' : ''} en attente
        </div>
      )}
    </div>
  );
}

// ─── Stats Bar ────────────────────────────────────────────────────────────────

function StatsBar({ stats }: { stats: TournamentStats }) {
  const pct = stats.totalMatches > 0 ? Math.round((stats.completedMatches / stats.totalMatches) * 100) : 0;
  const items = [
    { label: 'Matchs actifs', value: stats.activeMatches, icon: <Activity size={14} />, cls: 'text-emerald-400' },
    { label: 'En attente', value: stats.pendingMatches, icon: <Clock size={14} />, cls: 'text-amber-400' },
    { label: 'Terminés', value: stats.completedMatches, icon: <CheckCircle2 size={14} />, cls: 'text-slate-400' },
    { label: 'Rings actifs', value: `${stats.activeRings}/${stats.totalRings}`, icon: <MapPin size={14} />, cls: 'text-blue-400' },
    { label: 'Pools actives', value: `${stats.activePools}/${stats.totalPools}`, icon: <Layers size={14} />, cls: 'text-purple-400' },
    { label: 'Progression', value: `${pct}%`, icon: <TrendingUp size={14} />, cls: 'text-cyan-400' },
  ];
  return (
    <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
      {items.map((item) => (
        <div key={item.label} className="bg-slate-800/60 border border-slate-700/30 rounded-2xl p-3 text-center">
          <div className={`flex items-center justify-center gap-1 mb-1 ${item.cls}`}>
            {item.icon}
          </div>
          <p className={`text-xl font-black ${item.cls}`}>{item.value}</p>
          <p className="text-xs text-slate-500 mt-0.5 leading-tight">{item.label}</p>
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TournamentLiveHubPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [matches, setMatches] = useState<PoolMatch[]>([]);
  const [pools, setPools] = useState<BracketPool[]>([]);
  const [bracketConfigs, setBracketConfigs] = useState<BracketConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MatchStatus>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [activeTab, setActiveTab] = useState<'matches' | 'pools' | 'rings' | 'brackets' | 'standings' | 'divisions'>('matches');
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Fetch competitions ──────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status')
      .in('status', ['en cours', 'à venir'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (!error && data) {
      setCompetitions(data);
      if (data.length > 0 && !selectedCompId) setSelectedCompId(data[0].id);
    }
  }, [supabase, selectedCompId]);

  // ── Fetch matches ───────────────────────────────────────────────────────────
  const fetchMatches = useCallback(async (compId: string) => {
    if (!compId) return;
    const { data, error } = await supabase
      .from('referee_bouts')
      .select('*')
      .eq('competition_id', compId)
      .order('updated_at', { ascending: false })
      .limit(100);
    if (!error && data) setMatches(data);
  }, [supabase]);

  // ── Fetch pools ─────────────────────────────────────────────────────────────
  const fetchPools = useCallback(async (compId: string) => {
    if (!compId) return;
    const { data, error } = await supabase
      .from('bracket_pools')
      .select('*, bracket_configs!inner(competition_id)')
      .eq('bracket_configs.competition_id', compId)
      .order('pool_number', { ascending: true });
    if (!error && data) setPools(data);
  }, [supabase]);

  // ── Fetch bracket configs ───────────────────────────────────────────────────
  const fetchBracketConfigs = useCallback(async (compId: string) => {
    if (!compId) return;
    const { data, error } = await supabase
      .from('bracket_configs')
      .select('id, competition_id, discipline, category_name, bracket_format, config_status, total_pools, total_rounds')
      .eq('competition_id', compId)
      .order('created_at', { ascending: true });
    if (!error && data) setBracketConfigs(data);
  }, [supabase]);

  // ── Full refresh ────────────────────────────────────────────────────────────
  const refresh = useCallback(async (compId: string, silent = false) => {
    if (!silent) setRefreshing(true);
    await Promise.all([fetchMatches(compId), fetchPools(compId), fetchBracketConfigs(compId)]);
    setLastUpdated(new Date());
    if (!silent) setRefreshing(false);
  }, [fetchMatches, fetchPools, fetchBracketConfigs]);

  // ── Initial load ────────────────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await fetchCompetitions();
      setLoading(false);
    };
    init();
  }, []);

  useEffect(() => {
    if (selectedCompId) refresh(selectedCompId);
  }, [selectedCompId]);

  // ── Real-time subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const channel = supabase
      .channel(`tournament_live_hub_${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'referee_bouts',
        filter: `competition_id=eq.${selectedCompId}`,
      }, (payload) => {
        setConnected(true);
        setLastUpdated(new Date());
        if (payload.eventType === 'INSERT') {
          setMatches(prev => [payload.new as PoolMatch, ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          setMatches(prev => prev.map(m => m.id === (payload.new as PoolMatch).id ? payload.new as PoolMatch : m));
        } else if (payload.eventType === 'DELETE') {
          setMatches(prev => prev.filter(m => m.id !== (payload.old as any).id));
        }
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'bracket_pools',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        fetchPools(selectedCompId);
        setLastUpdated(new Date());
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'bracket_configs',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        fetchBracketConfigs(selectedCompId);
        setLastUpdated(new Date());
      })
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase, fetchPools, fetchBracketConfigs]);

  // ── Auto-refresh every 30s ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    const interval = setInterval(() => refresh(selectedCompId, true), 30000);
    return () => clearInterval(interval);
  }, [selectedCompId, refresh]);

  // ── Derived data ────────────────────────────────────────────────────────────
  const filteredMatches = matches.filter(m => {
    if (statusFilter !== 'all' && m.bout_status !== statusFilter) return false;
    return true;
  });

  const stats: TournamentStats = {
    totalMatches: matches.length,
    completedMatches: matches.filter(m => m.bout_status === 'completed').length,
    activeMatches: matches.filter(m => m.bout_status === 'in_progress').length,
    pendingMatches: matches.filter(m => m.bout_status === 'pending').length,
    totalRings: Math.max(...matches.map(m => m.tatami_number), 0),
    activeRings: new Set(matches.filter(m => m.bout_status === 'in_progress').map(m => m.tatami_number)).size,
    totalPools: pools.length,
    activePools: pools.filter(p => p.pool_status === 'active').length,
  };

  // Build ring statuses
  const ringNumbers = Array.from(new Set(matches.map(m => m.tatami_number))).sort((a, b) => a - b);
  const ringStatuses: RingStatus[] = ringNumbers.map(ring => {
    const ringMatches = matches.filter(m => m.tatami_number === ring);
    const activeMatch = ringMatches.find(m => m.bout_status === 'in_progress') || null;
    const queueCount = ringMatches.filter(m => m.bout_status === 'pending').length;
    return { ring, activeMatch, queueCount, discipline: 'kyorugi' };
  });

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  const categoryStandings = buildStandings(matches);
  const divisionRows = Array.from(
    new Set([
      ...bracketConfigs.map(c => c.discipline),
      ...pools.map(p => p.discipline),
    ].filter(Boolean))
  ).map(discipline => {
    const cfgs = bracketConfigs.filter(c => c.discipline === discipline);
    const dPools = pools.filter(p => p.discipline === discipline);
    const cats = cfgs.map(c => c.category_name);
    const dMatches = matches.filter(m => m.category_name && cats.includes(m.category_name));
    return {
      discipline,
      categories: cfgs.length,
      pools: dPools.length,
      poolsActive: dPools.filter(p => p.pool_status === 'active').length,
      poolsCompleted: dPools.filter(p => p.pool_status === 'completed').length,
      total: dMatches.length,
      active: dMatches.filter(m => m.bout_status === 'in_progress').length,
      pending: dMatches.filter(m => m.bout_status === 'pending').length,
      completed: dMatches.filter(m => m.bout_status === 'completed').length,
    };
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-10 h-10 text-emerald-400 animate-spin" />
            <p className="text-slate-400 text-sm">Chargement du hub en direct…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="flex-1 max-w-[1600px] mx-auto w-full px-4 sm:px-6 py-6 space-y-6">

        {/* ── Header ─────────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Activity className="text-emerald-400" size={20} />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-100 leading-tight">Hub Tournoi en Direct</h1>
              <p className="text-xs text-slate-500">Matchs actifs, scores, brackets & assignation rings</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Connection status */}
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
              connected
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :'bg-red-500/10 text-red-400 border-red-500/20'
            }`}>
              {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {connected ? 'Temps réel' : 'Déconnecté'}
            </div>
            {lastUpdated && (
              <span className="text-xs text-slate-600">
                Mis à jour {lastUpdated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
            <button
              onClick={() => selectedCompId && refresh(selectedCompId)}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Competition Selector ────────────────────────────────────────────── */}
        {competitions.length > 0 ? (
          <div className="bg-slate-800/50 border border-slate-700/30 rounded-2xl p-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-2 shrink-0">
                <Trophy size={14} className="text-amber-400" />
                <span className="text-sm font-semibold text-slate-300">Compétition</span>
              </div>
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="flex-1 bg-slate-900/60 border border-slate-600/50 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.city ? ` — ${c.city}` : ''}{c.date_start ? ` (${new Date(c.date_start).toLocaleDateString('fr-FR')})` : ''}
                  </option>
                ))}
              </select>
              {selectedComp && (
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${
                  selectedComp.status === 'active' || selectedComp.status === 'in_progress' ?'bg-emerald-500/20 text-emerald-300' :'bg-slate-600/30 text-slate-400'
                }`}>
                  {selectedComp.status}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-slate-800/40 border border-slate-700/30 rounded-2xl p-8 text-center">
            <Trophy className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400 font-semibold">Aucune compétition active</p>
            <p className="text-slate-600 text-sm mt-1">Les compétitions actives apparaîtront ici</p>
          </div>
        )}

        {selectedCompId && (
          <>
            {/* ── Stats ──────────────────────────────────────────────────────── */}
            <StatsBar stats={stats} />

            {/* ── Progress bar ───────────────────────────────────────────────── */}
            {stats.totalMatches > 0 && (
              <div className="bg-slate-800/50 border border-slate-700/30 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-400">Progression du tournoi</span>
                  <span className="text-xs font-black text-slate-300">
                    {stats.completedMatches}/{stats.totalMatches} matchs
                  </span>
                </div>
                <div className="h-2.5 bg-slate-700/60 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 rounded-full transition-all duration-700"
                    style={{ width: `${stats.totalMatches > 0 ? (stats.completedMatches / stats.totalMatches) * 100 : 0}%` }}
                  />
                </div>
                <div className="flex items-center gap-4 mt-2">
                  <span className="flex items-center gap-1 text-xs text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                    {stats.activeMatches} en cours
                  </span>
                  <span className="flex items-center gap-1 text-xs text-amber-400">
                    <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                    {stats.pendingMatches} en attente
                  </span>
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-slate-500 inline-block" />
                    {stats.completedMatches} terminés
                  </span>
                </div>
              </div>
            )}

            {/* ── Tabs ───────────────────────────────────────────────────────── */}
            <div className="flex items-center gap-1 bg-slate-800/50 border border-slate-700/30 rounded-2xl p-1.5">
              {([
                { key: 'matches', label: 'Matchs Live', icon: <Swords size={14} />, count: stats.activeMatches },
                { key: 'rings', label: 'Rings', icon: <MapPin size={14} />, count: stats.activeRings },
                { key: 'pools', label: 'Pools', icon: <Layers size={14} />, count: pools.length },
                { key: 'brackets', label: 'Brackets', icon: <GitBranchIcon size={14} />, count: bracketConfigs.length },
                { key: 'standings', label: 'Classements', icon: <Crown size={14} />, count: categoryStandings.length },
                { key: 'divisions', label: 'Divisions', icon: <TrendingUp size={14} />, count: divisionRows.length },
              ] as const).map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === tab.key
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :'text-slate-400 hover:text-slate-300 hover:bg-slate-700/40'
                  }`}
                >
                  {tab.icon}
                  <span className="hidden sm:inline">{tab.label}</span>
                  {tab.count > 0 && (
                    <span className={`text-xs px-1.5 py-0.5 rounded-full font-black ${
                      activeTab === tab.key ? 'bg-emerald-500/30 text-emerald-200' : 'bg-slate-700 text-slate-400'
                    }`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* ── Tab: Matches ────────────────────────────────────────────────── */}
            {activeTab === 'matches' && (
              <div className="space-y-4">
                {/* Filters */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-slate-800/50 border border-slate-700/30 rounded-xl p-1">
                    {(['all', 'in_progress', 'pending', 'completed'] as const).map(s => (
                      <button
                        key={s}
                        onClick={() => setStatusFilter(s)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          statusFilter === s
                            ? 'bg-emerald-500/20 text-emerald-300' :'text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {s === 'all' ? 'Tous' : s === 'in_progress' ? 'En cours' : s === 'pending' ? 'En attente' : 'Terminés'}
                      </button>
                    ))}
                  </div>
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      onClick={() => setViewMode('grid')}
                      className={`p-2 rounded-xl transition-colors ${viewMode === 'grid' ? 'bg-slate-700 text-slate-200' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                      <LayoutGrid size={14} />
                    </button>
                    <button
                      onClick={() => setViewMode('list')}
                      className={`p-2 rounded-xl transition-colors ${viewMode === 'list' ? 'bg-slate-700 text-slate-200' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                      <List size={14} />
                    </button>
                  </div>
                </div>

                {/* Active matches highlight */}
                {matches.filter(m => m.bout_status === 'in_progress').length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <PulseDot color="emerald" />
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Matchs en cours</span>
                    </div>
                    <div className={viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'space-y-2'}>
                      {matches.filter(m => m.bout_status === 'in_progress').map(m => (
                        <MatchCard key={m.id} match={m} compact={viewMode === 'list'} />
                      ))}
                    </div>
                  </div>
                )}

                {/* All filtered matches */}
                {statusFilter !== 'in_progress' && (
                  <div className="space-y-2">
                    {statusFilter === 'all' && matches.filter(m => m.bout_status !== 'in_progress').length > 0 && (
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Autres matchs</span>
                    )}
                    {filteredMatches.filter(m => statusFilter === 'all' ? m.bout_status !== 'in_progress' : true).length > 0 ? (
                      <div className={viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'space-y-2'}>
                        {filteredMatches
                          .filter(m => statusFilter === 'all' ? m.bout_status !== 'in_progress' : true)
                          .map(m => (
                            <MatchCard key={m.id} match={m} compact={viewMode === 'list'} />
                          ))}
                      </div>
                    ) : statusFilter !== 'all' && filteredMatches.length === 0 ? (
                      <div className="text-center py-10 text-slate-600">
                        <Swords className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p className="text-sm">Aucun match dans ce statut</p>
                      </div>
                    ) : null}
                  </div>
                )}

                {matches.length === 0 && (
                  <div className="text-center py-16 text-slate-600">
                    <Swords className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="font-semibold text-slate-500">Aucun match enregistré</p>
                    <p className="text-sm mt-1">Les matchs apparaîtront ici en temps réel</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Rings ──────────────────────────────────────────────────── */}
            {activeTab === 'rings' && (
              <div className="space-y-4">
                {ringStatuses.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {ringStatuses.map(ring => (
                      <RingStatusCard key={ring.ring} ring={ring} />
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-16 text-slate-600">
                    <MapPin className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="font-semibold text-slate-500">Aucun ring actif</p>
                    <p className="text-sm mt-1">Les rings apparaîtront dès que des matchs sont créés</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Pools ──────────────────────────────────────────────────── */}
            {activeTab === 'pools' && (
              <div className="space-y-4">
                {pools.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {pools.map(pool => (
                      <PoolCard key={pool.id} pool={pool} />
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-16 text-slate-600">
                    <Layers className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="font-semibold text-slate-500">Aucune pool configurée</p>
                    <p className="text-sm mt-1">Configurez les pools depuis la page Configuration Brackets</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Brackets ───────────────────────────────────────────────── */}
            {activeTab === 'brackets' && (
              <div className="space-y-3">
                {bracketConfigs.length > 0 ? (
                  bracketConfigs.map(cfg => {
                    const discCfg: Record<string, { icon: string; cls: string }> = {
                      kyorugi: { icon: '🥊', cls: 'text-red-400' },
                      poomsae: { icon: '🌀', cls: 'text-blue-400' },
                      casse: { icon: '🧱', cls: 'text-amber-400' },
                    };
                    const dc = discCfg[cfg.discipline] || { icon: '🏆', cls: 'text-slate-400' };
                    const statusCfg: Record<string, { label: string; cls: string }> = {
                      active: { label: 'Actif', cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
                      locked: { label: 'Verrouillé', cls: 'text-purple-400 bg-purple-500/10 border-purple-500/20' },
                      ready: { label: 'Prêt', cls: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
                      draft: { label: 'Brouillon', cls: 'text-slate-400 bg-slate-500/10 border-slate-500/20' },
                    };
                    const sc = statusCfg[cfg.config_status] || statusCfg.draft;
                    const cfgPools = pools.filter(p => p.bracket_config_id === cfg.id);

                    return (
                      <div key={cfg.id} className="bg-slate-800/50 border border-slate-700/30 rounded-2xl p-5">
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-center gap-3">
                            <span className="text-2xl">{dc.icon}</span>
                            <div>
                              <p className={`font-bold text-slate-200`}>{cfg.category_name}</p>
                              <p className={`text-xs ${dc.cls}`}>{cfg.discipline} · {cfg.bracket_format}</p>
                            </div>
                          </div>
                          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${sc.cls}`}>{sc.label}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-3 mb-4">
                          <div className="bg-slate-900/50 rounded-xl p-3 text-center">
                            <p className="text-xl font-black text-slate-200">{cfg.total_pools}</p>
                            <p className="text-xs text-slate-500">Pools</p>
                          </div>
                          <div className="bg-slate-900/50 rounded-xl p-3 text-center">
                            <p className="text-xl font-black text-slate-200">{cfg.total_rounds}</p>
                            <p className="text-xs text-slate-500">Rounds</p>
                          </div>
                          <div className="bg-slate-900/50 rounded-xl p-3 text-center">
                            <p className="text-xl font-black text-slate-200">
                              {cfgPools.filter(p => p.pool_status === 'completed').length}/{cfgPools.length}
                            </p>
                            <p className="text-xs text-slate-500">Pools terminées</p>
                          </div>
                        </div>
                        {cfgPools.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Pools</p>
                            <div className="flex flex-wrap gap-2">
                              {cfgPools.map(pool => {
                                const psc: Record<string, string> = {
                                  active: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                                  completed: 'bg-slate-600/20 text-slate-400 border-slate-600/30',
                                  pending: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                                  seeded: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                                  locked: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
                                };
                                return (
                                  <span key={pool.id} className={`text-xs px-2.5 py-1 rounded-full border font-semibold ${psc[pool.pool_status] || psc.pending}`}>
                                    {pool.pool_label}
                                    {pool.ring_number && <span className="ml-1 opacity-60">· Ring {pool.ring_number}</span>}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-16 text-slate-600">
                    <GitBranchIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="font-semibold text-slate-500">Aucun bracket configuré</p>
                    <p className="text-sm mt-1">Configurez les brackets depuis la page Configuration Brackets Tournoi</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Standings ──────────────────────────────────────────────── */}
            {activeTab === 'standings' && (
              <div className="space-y-4">
                {categoryStandings.length > 0 ? (
                  categoryStandings.map(cs => (
                    <div key={cs.category} className="bg-slate-800/50 border border-slate-700/30 rounded-2xl overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-700/30">
                        <div className="flex items-center gap-2">
                          <Crown size={14} className="text-amber-400" />
                          <h3 className="font-bold text-slate-200 text-sm">{cs.category}</h3>
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          {cs.active > 0 && (
                            <span className="flex items-center gap-1.5 text-emerald-400"><PulseDot color="emerald" />{cs.active} en cours</span>
                          )}
                          <span className="text-amber-400">{cs.pending} en attente</span>
                          <span className="text-slate-500">{cs.completed}/{cs.total} terminés</span>
                          {cs.finalDone && <span className="text-emerald-300 font-semibold">Catégorie terminée</span>}
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-slate-500 text-left">
                              <th className="px-4 py-2 font-semibold">#</th>
                              <th className="px-2 py-2 font-semibold">Athlète</th>
                              <th className="px-2 py-2 font-semibold hidden sm:table-cell">Club</th>
                              <th className="px-2 py-2 font-semibold text-center">J</th>
                              <th className="px-2 py-2 font-semibold text-center">V</th>
                              <th className="px-2 py-2 font-semibold text-center">D</th>
                              <th className="px-2 py-2 font-semibold text-center">Pts +/-</th>
                              <th className="px-2 py-2 font-semibold text-center hidden sm:table-cell">Gam-Jeom</th>
                              <th className="px-4 py-2 font-semibold">Position</th>
                            </tr>
                          </thead>
                          <tbody>
                            {cs.rows.map(r => (
                              <tr key={`${r.name}-${r.club}`} className="border-t border-slate-700/20 text-slate-300">
                                <td className="px-4 py-2 font-black text-slate-400">{r.rank}</td>
                                <td className="px-2 py-2 font-semibold text-slate-200">{r.name}</td>
                                <td className="px-2 py-2 text-slate-500 hidden sm:table-cell">{r.club || '—'}</td>
                                <td className="px-2 py-2 text-center">{r.played}</td>
                                <td className="px-2 py-2 text-center text-emerald-400 font-semibold">{r.wins}</td>
                                <td className="px-2 py-2 text-center text-red-400">{r.losses}</td>
                                <td className="px-2 py-2 text-center">{r.pointsFor}-{r.pointsAgainst}</td>
                                <td className="px-2 py-2 text-center hidden sm:table-cell">{r.fouls}</td>
                                <td className="px-4 py-2"><PositionBadge position={r.position} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-16 text-slate-600">
                    <Crown className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="font-semibold text-slate-500">Aucun classement disponible</p>
                    <p className="text-sm mt-1">Les classements par catégorie apparaîtront dès que des matchs sont enregistrés</p>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Divisions ──────────────────────────────────────────────── */}
            {activeTab === 'divisions' && (
              <div className="space-y-4">
                {divisionRows.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {divisionRows.map(d => {
                      const pct = d.total > 0 ? Math.round((d.completed / d.total) * 100) : 0;
                      const label = d.discipline === 'kyorugi' ? '🥊 Kyorugi' : d.discipline === 'poomsae' ? '🌀 Poomsae' : d.discipline === 'casse' ? '🧱 Casse' : `🏆 ${d.discipline}`;
                      return (
                        <div key={d.discipline} className="bg-slate-800/50 border border-slate-700/30 rounded-2xl p-5">
                          <div className="flex items-center justify-between mb-3">
                            <h3 className="font-bold text-slate-200">{label}</h3>
                            <span className="text-xs text-slate-500">{d.categories} catégorie{d.categories > 1 ? 's' : ''}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 mb-3">
                            <div className="bg-slate-900/50 rounded-xl p-2.5 text-center">
                              <p className="text-lg font-black text-emerald-400">{d.active}</p>
                              <p className="text-[11px] text-slate-500">En cours</p>
                            </div>
                            <div className="bg-slate-900/50 rounded-xl p-2.5 text-center">
                              <p className="text-lg font-black text-amber-400">{d.pending}</p>
                              <p className="text-[11px] text-slate-500">En attente</p>
                            </div>
                            <div className="bg-slate-900/50 rounded-xl p-2.5 text-center">
                              <p className="text-lg font-black text-slate-300">{d.completed}</p>
                              <p className="text-[11px] text-slate-500">Terminés</p>
                            </div>
                          </div>
                          <div className="h-2 bg-slate-700/60 rounded-full overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 rounded-full transition-all duration-700" style={{ width: `${pct}%` }} />
                          </div>
                          <div className="flex items-center justify-between mt-2 text-xs text-slate-500">
                            <span>{pct}% • {d.completed}/{d.total} matchs</span>
                            <span>Pools : {d.poolsCompleted}/{d.pools} terminées{d.poolsActive > 0 ? ` · ${d.poolsActive} actives` : ''}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-16 text-slate-600">
                    <TrendingUp className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p className="font-semibold text-slate-500">Aucune division configurée</p>
                    <p className="text-sm mt-1">Les divisions apparaîtront dès que des brackets sont configurés</p>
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

// ─── Git Branch Icon (inline) ─────────────────────────────────────────────────
function GitBranchIcon({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <line x1="6" y1="3" x2="6" y2="15" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M18 9a9 9 0 0 1-9 9" />
    </svg>
  );
}
