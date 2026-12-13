'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Medal, Star, Award, RefreshCw, TrendingUp, Users, Filter, Zap,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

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
  participants_count: number;
  rank_position: number;
  category_name: string;
  is_published: boolean;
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
  tatami: number;
  match_status: string;
  created_at: string;
}

interface MedalSummary {
  entity: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
  category: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MEDAL_STYLES: Record<number, { bg: string; border: string; text: string; icon: string; label: string }> = {
  1: { bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700', icon: '🥇', label: 'Or' },
  2: { bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600',  icon: '🥈', label: 'Argent' },
  3: { bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', icon: '🥉', label: 'Bronze' },
};

function RankBadge({ rank }: { rank: number }) {
  const s = MEDAL_STYLES[rank];
  if (s) {
    return (
      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-lg border-2 ${s.bg} ${s.border}`}>
        {s.icon}
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-800 bg-navy-50 text-navy-600 border border-navy-200">
      {rank}
    </div>
  );
}

function LiveDot({ active }: { active: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`w-2 h-2 rounded-full ${active ? 'bg-green-500 animate-pulse' : 'bg-slate-400'}`} />
      <span className={`text-xs font-600 ${active ? 'text-green-600' : 'text-slate-500'}`}>
        {active ? 'EN DIRECT' : 'HORS LIGNE'}
      </span>
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function LiveLeaderboardPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [leaderboards, setLeaderboards] = useState<LeaderboardEntry[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<'medals' | 'athletes' | 'clubs' | 'live'>('medals');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [expandedEntry, setExpandedEntry] = useState<string | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  // Track whether the component is still mounted to prevent state updates after unmount
  const mountedRef = useRef(true);

  // ─── Cleanup on unmount ───────────────────────────────────────────────────
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Explicit channel cleanup on unmount to prevent connection exhaustion
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);

  // ─── Fetch competitions ──────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, status')
        .order('date_start', { ascending: false })
        .limit(20);
      if (data && mountedRef.current) {
        setCompetitions(data as Competition[]);
        // Auto-select the most recent active competition
        const active = data.find((c) => c.status === 'active' || c.status === 'en_cours');
        if (active) setSelectedComp(active.id);
      }
    };
    fetchComps();
  }, []);

  // ─── Fetch leaderboard + recent matches ──────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!mountedRef.current) return;
    setLoading(true);
    try {
      const [lbRes, matchRes] = await Promise.all([
        (() => {
          let q = supabase
            .from('event_leaderboards')
            .select('*')
            .eq('is_published', true)
            .order('rank_position');
          if (selectedComp) q = q.eq('competition_id', selectedComp);
          return q;
        })(),
        supabase
          .from('kyorugi_matches')
          .select('*')
          .in('match_status', ['completed', 'in_progress'])
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      if (!mountedRef.current) return;
      if (lbRes.data) setLeaderboards(lbRes.data as LeaderboardEntry[]);
      if (matchRes.data) setRecentMatches(matchRes.data as MatchResult[]);
      setLastUpdate(new Date());
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Real-time subscription with proper cleanup ───────────────────────────
  useEffect(() => {
    // Remove any existing channel before creating a new one (prevents duplicate subscriptions)
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    // Use a unique channel name per competition to avoid conflicts
    const channelName = `live-leaderboard-${selectedComp || 'all'}-${Date.now()}`;

    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_leaderboards' }, () => {
        if (mountedRef.current) fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, (payload) => {
        if (!mountedRef.current) return;
        const updated = payload.new as MatchResult;
        if (updated?.match_status === 'completed' || updated?.match_status === 'in_progress') {
          setRecentMatches((prev) => {
            const idx = prev.findIndex((m) => m.id === updated.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = updated;
              return next;
            }
            return [updated, ...prev].slice(0, 30);
          });
          setLastUpdate(new Date());
        }
      })
      .subscribe((status) => {
        if (mountedRef.current) setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;

    // Cleanup: remove channel when selectedComp changes or component unmounts
    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [selectedComp]);

  // ─── Derived data ─────────────────────────────────────────────────────────

  const categories = ['all', ...Array.from(new Set(leaderboards.map((l) => l.category_name).filter(Boolean)))];

  const filteredLB = leaderboards.filter((l) => {
    const matchCat = categoryFilter === 'all' || l.category_name === categoryFilter;
    const matchEnt = entityFilter === 'all' || l.entity_type === entityFilter;
    return matchCat && matchEnt;
  });

  // Medal summary by category
  const medalSummary: MedalSummary[] = filteredLB
    .filter((l) => l.rank_position <= 3)
    .map((l) => ({
      entity: l.entity_name,
      gold: l.gold_medals,
      silver: l.silver_medals,
      bronze: l.bronze_medals,
      total: l.gold_medals + l.silver_medals + l.bronze_medals,
      category: l.category_name,
    }))
    .sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);

  // Athlete rankings from match results
  const athleteRankings = Object.values(
    recentMatches.reduce((acc, m) => {
      const winner = m.winner_side === 'red' ? m.red_name : m.winner_side === 'blue' ? m.blue_name : null;
      const winnerClub = m.winner_side === 'red' ? m.red_club : m.blue_club;
      const loser = m.winner_side === 'red' ? m.blue_name : m.winner_side === 'blue' ? m.red_name : null;
      const loserClub = m.winner_side === 'red' ? m.blue_club : m.red_club;
      if (winner) {
        if (!acc[winner]) acc[winner] = { name: winner, club: winnerClub, wins: 0, losses: 0 };
        acc[winner].wins++;
      }
      if (loser) {
        if (!acc[loser]) acc[loser] = { name: loser, club: loserClub, wins: 0, losses: 0 };
        acc[loser].losses++;
      }
      return acc;
    }, {} as Record<string, { name: string; club: string; wins: number; losses: number }>)
  ).sort((a, b) => b.wins - a.wins || a.losses - b.losses);

  // Club rankings
  const clubRankings = Object.values(
    recentMatches.reduce((acc, m) => {
      const winnerClub = m.winner_side === 'red' ? m.red_club : m.winner_side === 'blue' ? m.blue_club : null;
      if (winnerClub) {
        if (!acc[winnerClub]) acc[winnerClub] = { club: winnerClub, wins: 0 };
        acc[winnerClub].wins++;
      }
      return acc;
    }, {} as Record<string, { club: string; wins: number }>)
  ).sort((a, b) => b.wins - a.wins);

  const liveMatches = recentMatches.filter((m) => m.match_status === 'in_progress');
  const completedMatches = recentMatches.filter((m) => m.match_status === 'completed');

  const selectedCompName = competitions.find((c) => c.id === selectedComp)?.name ?? 'Toutes les compétitions';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-yellow-400 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-64 h-64 bg-primary-400 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2.5 rounded-xl bg-yellow-500/20 border border-yellow-500/30">
                  <Trophy size={22} className="text-yellow-300" />
                </div>
                <div>
                  <h1 className="text-2xl lg:text-3xl font-800 text-white">Classement en Direct</h1>
                  <p className="text-navy-300 text-sm mt-0.5">Résultats en temps réel, médailles et classements par catégorie</p>
                </div>
              </div>
              <div className="flex items-center gap-4 mt-3">
                <LiveDot active={realtimeConnected} />
                {lastUpdate && (
                  <span className="text-xs text-navy-400">
                    Mis à jour: {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                )}
                {liveMatches.length > 0 && (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-400/30 text-red-300 text-xs font-700">
                    <Zap size={11} className="fill-current" />
                    {liveMatches.length} match{liveMatches.length > 1 ? 's' : ''} en cours
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp}
                onChange={(e) => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[220px]"
              >
                <option value="" className="text-navy-800 bg-white">Toutes les compétitions</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">
                    {c.name}
                  </option>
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

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">

        {/* Summary stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Médailles attribuées', value: leaderboards.reduce((s, l) => s + l.gold_medals + l.silver_medals + l.bronze_medals, 0), icon: Medal, color: 'text-yellow-600', bg: 'bg-yellow-50' },
            { label: 'Athlètes classés', value: athleteRankings.length, icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Matchs terminés', value: completedMatches.length, icon: Trophy, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Matchs en cours', value: liveMatches.length, icon: Zap, color: 'text-red-600', bg: 'bg-red-50' },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="bg-white rounded-2xl border border-navy-100 p-4 flex items-center gap-3">
                <div className={`p-2.5 rounded-xl ${s.bg}`}>
                  <Icon size={18} className={s.color} />
                </div>
                <div>
                  <div className="text-xl font-800 text-navy-800">{s.value}</div>
                  <div className="text-xs text-navy-400">{s.label}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 bg-white rounded-2xl border border-navy-100 p-1.5 w-fit overflow-x-auto">
          {[
            { key: 'medals', label: 'Tableau des médailles', icon: Medal },
            { key: 'athletes', label: 'Classement athlètes', icon: Star },
            { key: 'clubs', label: 'Classement clubs', icon: Award },
            { key: 'live', label: `Résultats live${liveMatches.length > 0 ? ` (${liveMatches.length})` : ''}`, icon: Zap },
          ].map((tab) => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as typeof activeTab)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'text-navy-600 hover:bg-navy-50'
                }`}
              >
                <TabIcon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ── Tab: Medal Table ── */}
        {activeTab === 'medals' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-wrap gap-2 items-center">
              <div className="flex items-center gap-1.5 text-xs text-navy-500 font-600">
                <Filter size={13} />
                Catégorie:
              </div>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-600 transition-all ${
                    categoryFilter === cat
                      ? 'bg-primary-500 text-white' :'bg-white border border-navy-200 text-navy-600 hover:bg-navy-50'
                  }`}
                >
                  {cat === 'all' ? 'Toutes' : cat}
                </button>
              ))}
              <div className="ml-2 flex items-center gap-1.5 text-xs text-navy-500 font-600">
                Type:
              </div>
              {['all', 'athlete', 'club', 'team', 'ligue'].map((type) => (
                <button
                  key={type}
                  onClick={() => setEntityFilter(type)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-600 transition-all ${
                    entityFilter === type
                      ? 'bg-navy-700 text-white' :'bg-white border border-navy-200 text-navy-600 hover:bg-navy-50'
                  }`}
                >
                  {type === 'all' ? 'Tous' : type === 'athlete' ? 'Athlètes' : type === 'club' ? 'Clubs' : type === 'team' ? 'Équipes' : 'Ligues'}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-navy-500 text-sm">Chargement des classements…</p>
              </div>
            ) : filteredLB.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <Trophy size={40} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucun classement publié</p>
                <p className="text-navy-400 text-sm mt-1">Les classements seront disponibles après la compétition</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Trophy size={16} className="text-yellow-500" />
                    <h3 className="font-700 text-navy-800">Tableau des médailles — {selectedCompName}</h3>
                  </div>
                  <span className="text-xs text-navy-400">{filteredLB.length} entrées</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-navy-50 border-b border-navy-100">
                      <tr>
                        {['Rang', 'Nom', 'Type', 'Catégorie / Division', '🥇 Or', '🥈 Argent', '🥉 Bronze', 'Total', 'Points'].map((h) => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredLB.map((entry) => {
                        const medalCfg = MEDAL_STYLES[entry.rank_position];
                        const isExpanded = expandedEntry === entry.id;
                        return (
                          <React.Fragment key={entry.id}>
                            <tr
                              className={`hover:bg-slate-50 transition-colors cursor-pointer ${entry.rank_position <= 3 ? (medalCfg?.bg || '') : ''}`}
                              onClick={() => setExpandedEntry(isExpanded ? null : entry.id)}
                            >
                              <td className="px-4 py-3">
                                <RankBadge rank={entry.rank_position} />
                              </td>
                              <td className="px-4 py-3 font-700 text-navy-800">{entry.entity_name}</td>
                              <td className="px-4 py-3">
                                <span className="px-2 py-0.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 capitalize">{entry.entity_type}</span>
                              </td>
                              <td className="px-4 py-3 text-navy-500 text-xs">{entry.category_name || '—'}</td>
                              <td className="px-4 py-3">
                                <span className="flex items-center gap-1 text-yellow-700 font-800">
                                  <span className="text-base">🥇</span> {entry.gold_medals}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span className="flex items-center gap-1 text-slate-600 font-700">
                                  <span className="text-base">🥈</span> {entry.silver_medals}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span className="flex items-center gap-1 text-orange-700 font-700">
                                  <span className="text-base">🥉</span> {entry.bronze_medals}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span className="font-800 text-navy-700">
                                  {entry.gold_medals + entry.silver_medals + entry.bronze_medals}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-primary-700 font-800">{entry.total_points}</td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-navy-50/50">
                                <td colSpan={9} className="px-6 py-3">
                                  <div className="flex items-center gap-6 text-xs text-navy-500">
                                    <span><span className="font-600 text-navy-700">Participants:</span> {entry.participants_count}</span>
                                    <span><span className="font-600 text-navy-700">Catégorie:</span> {entry.category_name || 'N/A'}</span>
                                    <span><span className="font-600 text-navy-700">Statut:</span> {entry.is_published ? '✅ Publié' : '⏳ En attente'}</span>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Athlete Rankings ── */}
        {activeTab === 'athletes' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center gap-2">
              <Star size={16} className="text-yellow-500" />
              <h3 className="font-700 text-navy-800">Classement des Athlètes</h3>
              <span className="ml-auto text-xs text-navy-400">{athleteRankings.length} athlètes</span>
            </div>
            {athleteRankings.length === 0 ? (
              <div className="p-12 text-center">
                <Users size={36} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500">Aucun résultat disponible</p>
              </div>
            ) : (
              <div className="divide-y divide-navy-50">
                {athleteRankings.map((a, idx) => {
                  const winRate = a.wins + a.losses > 0 ? Math.round((a.wins / (a.wins + a.losses)) * 100) : 0;
                  return (
                    <div key={a.name} className="px-5 py-3.5 flex items-center gap-4">
                      <RankBadge rank={idx + 1} />
                      <div className="flex-1 min-w-0">
                        <div className="font-700 text-navy-800 text-sm">{a.name}</div>
                        <div className="text-xs text-navy-400 mt-0.5">{a.club || 'Club inconnu'}</div>
                      </div>
                      <div className="flex items-center gap-4 text-sm">
                        <div className="text-center">
                          <div className="font-800 text-green-700">{a.wins}</div>
                          <div className="text-xs text-navy-400">Victoires</div>
                        </div>
                        <div className="text-center">
                          <div className="font-700 text-red-500">{a.losses}</div>
                          <div className="text-xs text-navy-400">Défaites</div>
                        </div>
                        <div className="text-center min-w-[60px]">
                          <div className="font-700 text-primary-600">{winRate}%</div>
                          <div className="text-xs text-navy-400">Taux victoire</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Club Rankings ── */}
        {activeTab === 'clubs' && (
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-100 flex items-center gap-2">
              <Award size={16} className="text-primary-500" />
              <h3 className="font-700 text-navy-800">Classement des Clubs</h3>
              <span className="ml-auto text-xs text-navy-400">{clubRankings.length} clubs</span>
            </div>
            {clubRankings.length === 0 ? (
              <div className="p-12 text-center">
                <Award size={36} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500">Aucun résultat disponible</p>
              </div>
            ) : (
              <div className="divide-y divide-navy-50">
                {clubRankings.map((c, idx) => (
                  <div key={c.club} className="px-5 py-3.5 flex items-center gap-4">
                    <RankBadge rank={idx + 1} />
                    <div className="flex-1 min-w-0">
                      <div className="font-700 text-navy-800 text-sm">{c.club || 'Club inconnu'}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-primary-700 font-800 text-sm">{c.wins}</span>
                      <span className="text-xs text-navy-400">victoires</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Live Results ── */}
        {activeTab === 'live' && (
          <div className="space-y-4">
            {/* Live matches */}
            {liveMatches.length > 0 && (
              <div className="bg-white rounded-2xl border border-red-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-red-100 flex items-center gap-2 bg-red-50">
                  <Zap size={16} className="text-red-500 fill-current" />
                  <h3 className="font-700 text-red-700">Matchs en cours</h3>
                  <span className="ml-auto flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-xs font-600 text-red-600">LIVE</span>
                  </span>
                </div>
                <div className="divide-y divide-red-50">
                  {liveMatches.map((m) => (
                    <div key={m.id} className="px-5 py-4">
                      <div className="flex items-center justify-between text-xs text-navy-400 mb-2">
                        <span className="font-600">Tatami {m.tatami} · {m.round_name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-700 text-xs animate-pulse">EN COURS</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 text-right">
                          <div className="font-700 text-navy-800 text-sm">{m.red_name}</div>
                          <div className="text-xs text-navy-400">{m.red_club}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center font-800 text-red-700 text-lg">{m.red_score}</span>
                          <span className="text-navy-400 font-700">—</span>
                          <span className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center font-800 text-blue-700 text-lg">{m.blue_score}</span>
                        </div>
                        <div className="flex-1">
                          <div className="font-700 text-navy-800 text-sm">{m.blue_name}</div>
                          <div className="text-xs text-navy-400">{m.blue_club}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Completed matches */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center gap-2">
                <TrendingUp size={16} className="text-green-500" />
                <h3 className="font-700 text-navy-800">Résultats récents</h3>
                <span className="ml-auto text-xs text-navy-400">{completedMatches.length} matchs</span>
              </div>
              {completedMatches.length === 0 ? (
                <div className="p-12 text-center">
                  <TrendingUp size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500">Aucun résultat disponible</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50 max-h-[600px] overflow-y-auto">
                  {completedMatches.map((m) => {
                    const redWon = m.winner_side === 'red';
                    const blueWon = m.winner_side === 'blue';
                    return (
                      <div key={m.id} className="px-5 py-3.5">
                        <div className="flex items-center justify-between text-xs text-navy-400 mb-1.5">
                          <span>Tatami {m.tatami} · {m.round_name}</span>
                          <span className="text-navy-500 font-500">{m.win_method}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className={`flex-1 text-right ${redWon ? 'opacity-100' : 'opacity-60'}`}>
                            <div className={`font-700 text-sm ${redWon ? 'text-navy-800' : 'text-navy-500'}`}>
                              {redWon && <span className="mr-1">🏆</span>}{m.red_name}
                            </div>
                            <div className="text-xs text-navy-400">{m.red_club}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`w-7 h-7 rounded-lg flex items-center justify-center font-800 text-sm ${redWon ? 'bg-green-100 text-green-700' : 'bg-navy-50 text-navy-600'}`}>{m.red_score}</span>
                            <span className="text-navy-300 text-xs font-600">—</span>
                            <span className={`w-7 h-7 rounded-lg flex items-center justify-center font-800 text-sm ${blueWon ? 'bg-green-100 text-green-700' : 'bg-navy-50 text-navy-600'}`}>{m.blue_score}</span>
                          </div>
                          <div className={`flex-1 ${blueWon ? 'opacity-100' : 'opacity-60'}`}>
                            <div className={`font-700 text-sm ${blueWon ? 'text-navy-800' : 'text-navy-500'}`}>
                              {blueWon && <span className="mr-1">🏆</span>}{m.blue_name}
                            </div>
                            <div className="text-xs text-navy-400">{m.blue_club}</div>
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
      </div>
    </div>
  );
}
