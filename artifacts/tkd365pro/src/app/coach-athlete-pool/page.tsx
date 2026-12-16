'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Users, Calendar, BarChart2, Search, RefreshCw, ChevronDown, ChevronUp, Star, Swords, Target, Shield, Clock, CheckCircle2, XCircle, Medal, TrendingUp, Activity, Filter, ArrowUpRight, Dumbbell,  } from 'lucide-react';
import Link from '@/lib/next-compat/link';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PoolAthlete {
  id: string;
  full_name: string;
  belt_level: string | null;
  category: string | null;
  gender: string | null;
  age: number | null;
  club_name: string | null;
  status: string | null;
  wins: number;
  losses: number;
  draws: number;
  total_points: number;
  rank_position: number | null;
}

interface DisciplineRegistration {
  discipline: string;
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  athletes: { name: string; category: string | null; status: string }[];
}

interface PerformanceRanking {
  athlete_id: string;
  athlete_name: string;
  belt_level: string | null;
  discipline: string;
  total_points: number;
  wins: number;
  losses: number;
  rank_position: number | null;
  medal_count: number;
}

interface UpcomingMatch {
  id: string;
  competition_title: string;
  discipline: string | null;
  date_start: string | null;
  location: string | null;
  status: string;
  registered_athletes: number;
  phase: string | null;
}

interface KPIs {
  totalAthletes: number;
  activeRegistrations: number;
  topRankedAthletes: number;
  upcomingMatches: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINE_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', icon: <Swords size={14} /> },
  poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <Star size={14} /> },
  casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <Target size={14} /> },
};

const BELT_STYLE: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700 border border-gray-300',
  jaune:   'bg-yellow-100 text-yellow-800 border border-yellow-300',
  orange:  'bg-orange-100 text-orange-800 border border-orange-300',
  verte:   'bg-green-100 text-green-800 border border-green-300',
  bleue:   'bg-blue-100 text-blue-800 border border-blue-300',
  rouge:   'bg-red-100 text-red-800 border border-red-300',
  '1dan':  'bg-gray-900 text-white border border-gray-700',
  '2dan':  'bg-gray-900 text-white border border-gray-700',
  '3dan':  'bg-gray-900 text-white border border-gray-700',
  '4dan':  'bg-gray-900 text-white border border-gray-700',
};

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  pending:  { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50' },
  approved: { label: 'Approuvé',   color: 'text-green-700', bg: 'bg-green-50' },
  rejected: { label: 'Rejeté',     color: 'text-red-700',   bg: 'bg-red-50'   },
  active:   { label: 'Actif',      color: 'text-green-700', bg: 'bg-green-50' },
  inactive: { label: 'Inactif',    color: 'text-gray-600',  bg: 'bg-gray-100' },
};

type TabKey = 'pool' | 'registrations' | 'rankings' | 'matches';

function getBeltStyle(belt: string | null): string {
  if (!belt) return 'bg-gray-100 text-gray-500 border border-gray-200';
  const key = belt.toLowerCase().replace(/\s+/g, '').replace('ceinture', '').trim();
  for (const k of Object.keys(BELT_STYLE)) {
    if (key.includes(k)) return BELT_STYLE[k];
  }
  return 'bg-gray-100 text-gray-600 border border-gray-200';
}

function formatDate(d: string | null): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch { return '—'; }
}

function winRate(wins: number, losses: number, draws: number): string {
  const total = wins + losses + draws;
  if (total === 0) return '—';
  return `${Math.round((wins / total) * 100)}%`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CoachAthletePoolPage() {
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('pool');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');

  const [kpis, setKpis] = useState<KPIs>({ totalAthletes: 0, activeRegistrations: 0, topRankedAthletes: 0, upcomingMatches: 0 });
  const [athletes, setAthletes] = useState<PoolAthlete[]>([]);
  const [registrations, setRegistrations] = useState<DisciplineRegistration[]>([]);
  const [rankings, setRankings] = useState<PerformanceRanking[]>([]);
  const [matches, setMatches] = useState<UpcomingMatch[]>([]);

  const [expandedDiscipline, setExpandedDiscipline] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    const supabase = createClient();
    setLoading(true);

    try {
      // ── Athlete Pool ──────────────────────────────────────────────────────
      const { data: rosterData } = await supabase
        .from('coach_athlete_roster')
        .select(`
          athlete_id,
          athletes:athlete_id (
            id, full_name:name, belt_level:belt, category, gender, status,
            clubs:club_id (name))`)
        .eq('coach_id', profile.id);

      const athleteIds: string[] = [];
      const poolAthletes: PoolAthlete[] = [];

      if (rosterData) {
        for (const row of rosterData as any[]) {
          const a = row.athletes;
          if (!a) continue;
          athleteIds.push(a.id);
          poolAthletes.push({
            id: a.id,
            full_name: a.full_name ?? '—',
            belt_level: a.belt_level,
            category: a.category,
            gender: a.gender,
            age: null,
            club_name: a.clubs?.name ?? null,
            status: a.status,
            wins: 0,
            losses: 0,
            draws: 0,
            total_points: 0,
            rank_position: null,
          });
        }
      }

      // ── Match Results for win/loss ────────────────────────────────────────
      if (athleteIds.length > 0) {
        // kyorugi_matches stores red/blue athletes + winner_side ('red' | 'blue' | 'draw')
        const { data: matchData } = await supabase
          .from('kyorugi_matches')
          .select('red_athlete_id, blue_athlete_id, winner_side')
          .eq('match_status', 'completed')
          .not('winner_side', 'is', null)
          .or(`red_athlete_id.in.(${athleteIds.join(',')}),blue_athlete_id.in.(${athleteIds.join(',')})`);

        if (matchData) {
          for (const m of matchData as any[]) {
            const winnerId = m.winner_side === 'red' ? m.red_athlete_id : m.winner_side === 'blue' ? m.blue_athlete_id : m.red_athlete_id;
            const loserId  = m.winner_side === 'red' ? m.blue_athlete_id : m.winner_side === 'blue' ? m.red_athlete_id : m.blue_athlete_id;
            const winner = poolAthletes.find(a => a.id === winnerId);
            const loser  = poolAthletes.find(a => a.id === loserId);
            if (m.winner_side === 'draw') {
              if (winner) winner.draws++;
              if (loser)  loser.draws++;
            } else {
              if (winner) { winner.wins++; winner.total_points += 3; }
              if (loser)  loser.losses++;
            }
          }
        }

        // ── Rankings ─────────────────────────────────────────────────────────
        // athlete_federal_rankings is keyed by athlete_name (its athlete_id points to user_profiles, not athletes)
        const poolNames = poolAthletes.map(a => a.full_name).filter(Boolean);
        const { data: rankData } = await supabase
          .from('athlete_federal_rankings')
          .select('athlete_name, total_points, rank_position, gold_medals, silver_medals, bronze_medals, kyorugi_points, poomsae_points, casse_points')
          .in('athlete_name', poolNames)
          .order('total_points', { ascending: false });

        const rankList: PerformanceRanking[] = [];
        if (rankData) {
          for (const r of rankData as any[]) {
            const athlete = poolAthletes.find(a => a.full_name === r.athlete_name);
            if (!athlete) continue;
            const byDisc: [string, number][] = [['kyorugi', r.kyorugi_points ?? 0], ['poomsae', r.poomsae_points ?? 0], ['casse', r.casse_points ?? 0]];
            const mainDisc = byDisc.reduce((best, cur) => (cur[1] > best[1] ? cur : best))[0];
            rankList.push({
              athlete_id: athlete.id,
              athlete_name: athlete.full_name,
              belt_level: athlete.belt_level,
              discipline: mainDisc,
              total_points: r.total_points ?? 0,
              wins: athlete.wins,
              losses: athlete.losses,
              rank_position: r.rank_position,
              medal_count: (r.gold_medals ?? 0) + (r.silver_medals ?? 0) + (r.bronze_medals ?? 0),
            });
          }
        }
        setRankings(rankList);

        // ── Registrations by discipline ───────────────────────────────────────
        const { data: regData } = await supabase
          .from('athlete_competition_entries')
          .select('athlete_id, discipline, entry_status, admin_approval_status, athletes!athlete_competition_entries_athlete_id_fkey(full_name:name), competition_categories:category_id(name)')
          .in('athlete_id', athleteIds);

        const discMap: Record<string, DisciplineRegistration> = {};
        if (regData) {
          for (const r of regData as any[]) {
            const disc = (r.discipline ?? 'kyorugi').toLowerCase();
            if (!discMap[disc]) {
              discMap[disc] = { discipline: disc, total: 0, pending: 0, approved: 0, rejected: 0, athletes: [] };
            }
            discMap[disc].total++;
            const status = r.admin_approval_status ?? r.entry_status ?? 'pending';
            if (status === 'approved') discMap[disc].approved++;
            else if (status === 'rejected') discMap[disc].rejected++;
            else discMap[disc].pending++;
            discMap[disc].athletes.push({
              name: r.athletes?.full_name ?? '—',
              category: r.competition_categories?.name ?? null,
              status,
            });
          }
        }
        setRegistrations(Object.values(discMap));
      }

      // ── Upcoming Matches / Competitions ───────────────────────────────────
      const { data: compData } = await supabase
        .from('competitions')
        .select('id, title:name, discipline:comp_type, date_start, location, status, current_phase:staging_status')
        .in('status', ['à venir', 'en cours'])
        .order('date_start', { ascending: true })
        .limit(10);

      const upcomingList: UpcomingMatch[] = [];
      if (compData) {
        for (const c of compData as any[]) {
          // Count registered athletes from this coach's pool
          let regCount = 0;
          if (athleteIds.length > 0) {
            const { count } = await supabase
              .from('athlete_competition_entries')
              .select('id', { count: 'exact', head: true })
              .eq('competition_id', c.id)
              .in('athlete_id', athleteIds);
            regCount = count ?? 0;
          }
          upcomingList.push({
            id: c.id,
            competition_title: c.title ?? '—',
            discipline: c.discipline,
            date_start: c.date_start,
            location: c.location,
            status: c.status,
            registered_athletes: regCount,
            phase: c.current_phase,
          });
        }
      }
      setMatches(upcomingList);

      // ── KPIs ──────────────────────────────────────────────────────────────
      const activeRegs = registrations.reduce((s, d) => s + d.approved + d.pending, 0);
      setKpis({
        totalAthletes: poolAthletes.length,
        activeRegistrations: activeRegs,
        topRankedAthletes: rankings.filter(r => r.rank_position !== null && r.rank_position <= 3).length,
        upcomingMatches: upcomingList.length,
      });

      setAthletes(poolAthletes);
    } catch (err) {
      console.error(err);
      addToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => { loadData(); }, [loadData]);

  // Recalculate KPIs after data is set
  useEffect(() => {
    const activeRegs = registrations.reduce((s, d) => s + d.approved + d.pending, 0);
    const topRanked = rankings.filter(r => r.rank_position !== null && r.rank_position <= 3).length;
    setKpis(prev => ({ ...prev, activeRegistrations: activeRegs, topRankedAthletes: topRanked }));
  }, [registrations, rankings]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const filteredAthletes = athletes.filter(a =>
    a.full_name.toLowerCase().includes(search.toLowerCase()) ||
    (a.category ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const filteredRankings = rankings.filter(r =>
    (disciplineFilter === 'all' || r.discipline === disciplineFilter) &&
    r.athlete_name.toLowerCase().includes(search.toLowerCase())
  );

  const filteredMatches = matches.filter(m =>
    disciplineFilter === 'all' || (m.discipline ?? '').toLowerCase() === disciplineFilter
  );

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ───────────────────────────────────────────────────────────────

  const tabs: { key: TabKey; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'pool',          label: 'Pool Athlètes',       icon: <Users size={16} />,    count: athletes.length },
    { key: 'registrations', label: 'Inscriptions',         icon: <Shield size={16} />,   count: registrations.reduce((s, d) => s + d.total, 0) },
    { key: 'rankings',      label: 'Classements',          icon: <BarChart2 size={16} />, count: rankings.length },
    { key: 'matches',       label: 'Prochains Matchs',     icon: <Calendar size={16} />, count: matches.length },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Dumbbell className="text-blue-600" size={26} />
              Pool Athlètes — Tableau de Bord Coach
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Effectif du club, inscriptions par discipline, classements & prochains matchs
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Cards ──────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Athlètes dans le pool', value: kpis.totalAthletes, icon: <Users size={20} />, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Inscriptions actives', value: kpis.activeRegistrations, icon: <Shield size={20} />, color: 'text-violet-600', bg: 'bg-violet-50' },
            { label: 'Athlètes top 3', value: kpis.topRankedAthletes, icon: <Medal size={20} />, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Compétitions à venir', value: kpis.upcomingMatches, icon: <Calendar size={20} />, color: 'text-green-600', bg: 'bg-green-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
              <div className={`inline-flex items-center justify-center w-10 h-10 rounded-lg ${kpi.bg} ${kpi.color} mb-3`}>
                {kpi.icon}
              </div>
              <div className="text-2xl font-bold text-gray-900">
                {loading ? <span className="inline-block w-8 h-6 bg-gray-100 rounded animate-pulse" /> : kpi.value}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">{kpi.label}</div>
            </div>
          ))}
        </div>

        {/* ── Tabs ───────────────────────────────────────────────────────── */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          {/* Tab bar */}
          <div className="flex border-b border-gray-100 overflow-x-auto">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? 'border-blue-600 text-blue-600 bg-blue-50/40' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.count !== undefined && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                    activeTab === tab.key ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Search + filter bar */}
          <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-gray-50">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher un athlète…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </div>
            {(activeTab === 'rankings' || activeTab === 'matches') && (
              <div className="relative">
                <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <select
                  value={disciplineFilter}
                  onChange={e => setDisciplineFilter(e.target.value)}
                  className="pl-8 pr-8 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 appearance-none bg-white"
                >
                  <option value="all">Toutes disciplines</option>
                  <option value="kyorugi">Kyorugi</option>
                  <option value="poomsae">Poomsae</option>
                  <option value="casse">Casse</option>
                </select>
              </div>
            )}
          </div>

          {/* ── Tab Content ──────────────────────────────────────────────── */}
          <div className="p-4">

            {/* POOL TAB */}
            {activeTab === 'pool' && (
              <div>
                {loading ? (
                  <div className="space-y-3">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />
                    ))}
                  </div>
                ) : filteredAthletes.length === 0 ? (
                  <div className="text-center py-16 text-gray-400">
                    <Users size={40} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">Aucun athlète dans le pool</p>
                    <p className="text-xs mt-1">Ajoutez des athlètes via la gestion du roster</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                          <th className="pb-3 pr-4 font-medium">Athlète</th>
                          <th className="pb-3 pr-4 font-medium">Ceinture</th>
                          <th className="pb-3 pr-4 font-medium">Catégorie</th>
                          <th className="pb-3 pr-4 font-medium">Club</th>
                          <th className="pb-3 pr-4 font-medium">V / D / N</th>
                          <th className="pb-3 font-medium">Taux victoire</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {filteredAthletes.map(a => (
                          <tr key={a.id} className="hover:bg-gray-50/60 transition-colors">
                            <td className="py-3 pr-4">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-semibold text-xs flex-shrink-0">
                                  {a.full_name.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="font-medium text-gray-900">{a.full_name}</div>
                                  <div className="text-xs text-gray-400">{a.gender ?? '—'}</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 pr-4">
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getBeltStyle(a.belt_level)}`}>
                                {a.belt_level ?? '—'}
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-gray-600">{a.category ?? '—'}</td>
                            <td className="py-3 pr-4 text-gray-500 text-xs">{a.club_name ?? '—'}</td>
                            <td className="py-3 pr-4">
                              <span className="text-green-600 font-medium">{a.wins}</span>
                              <span className="text-gray-300 mx-1">/</span>
                              <span className="text-red-500">{a.losses}</span>
                              <span className="text-gray-300 mx-1">/</span>
                              <span className="text-gray-500">{a.draws}</span>
                            </td>
                            <td className="py-3">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden w-16">
                                  {(a.wins + a.losses + a.draws) > 0 && (
                                    <div
                                      className="h-full bg-green-500 rounded-full"
                                      style={{ width: `${(a.wins / (a.wins + a.losses + a.draws)) * 100}%` }}
                                    />
                                  )}
                                </div>
                                <span className="text-xs text-gray-500 w-8">{winRate(a.wins, a.losses, a.draws)}</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* REGISTRATIONS TAB */}
            {activeTab === 'registrations' && (
              <div className="space-y-4">
                {loading ? (
                  <div className="space-y-3">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="h-24 bg-gray-100 rounded-xl animate-pulse" />
                    ))}
                  </div>
                ) : registrations.length === 0 ? (
                  <div className="text-center py-16 text-gray-400">
                    <Shield size={40} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">Aucune inscription trouvée</p>
                  </div>
                ) : (
                  registrations.map(disc => {
                    const cfg = DISCIPLINE_CONFIG[disc.discipline] ?? DISCIPLINE_CONFIG.kyorugi;
                    const isExpanded = expandedDiscipline === disc.discipline;
                    return (
                      <div key={disc.discipline} className={`border rounded-xl overflow-hidden ${cfg.border}`}>
                        <button
                          onClick={() => setExpandedDiscipline(isExpanded ? null : disc.discipline)}
                          className={`w-full flex items-center justify-between p-4 ${cfg.bg} hover:opacity-90 transition-opacity`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={`${cfg.color}`}>{cfg.icon}</span>
                            <span className={`font-semibold ${cfg.color}`}>{cfg.label}</span>
                            <span className={`text-xs px-2 py-0.5 rounded-full bg-white/70 ${cfg.color} font-medium`}>
                              {disc.total} inscription{disc.total > 1 ? 's' : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="flex items-center gap-3 text-xs">
                              <span className="flex items-center gap-1 text-green-700">
                                <CheckCircle2 size={12} /> {disc.approved}
                              </span>
                              <span className="flex items-center gap-1 text-amber-700">
                                <Clock size={12} /> {disc.pending}
                              </span>
                              <span className="flex items-center gap-1 text-red-600">
                                <XCircle size={12} /> {disc.rejected}
                              </span>
                            </div>
                            {isExpanded ? <ChevronUp size={16} className={cfg.color} /> : <ChevronDown size={16} className={cfg.color} />}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="divide-y divide-gray-50">
                            {disc.athletes
                              .filter(a => a.name.toLowerCase().includes(search.toLowerCase()))
                              .map((a, i) => {
                                const sc = STATUS_CONFIG[a.status] ?? STATUS_CONFIG.pending;
                                return (
                                  <div key={i} className="flex items-center justify-between px-4 py-3 bg-white hover:bg-gray-50/50">
                                    <div className="flex items-center gap-2.5">
                                      <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 text-xs font-semibold">
                                        {a.name.charAt(0).toUpperCase()}
                                      </div>
                                      <div>
                                        <div className="text-sm font-medium text-gray-800">{a.name}</div>
                                        {a.category && <div className="text-xs text-gray-400">{a.category}</div>}
                                      </div>
                                    </div>
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${sc.bg} ${sc.color}`}>
                                      {sc.label}
                                    </span>
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* RANKINGS TAB */}
            {activeTab === 'rankings' && (
              <div>
                {loading ? (
                  <div className="space-y-3">
                    {[...Array(5)].map((_, i) => (
                      <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />
                    ))}
                  </div>
                ) : filteredRankings.length === 0 ? (
                  <div className="text-center py-16 text-gray-400">
                    <BarChart2 size={40} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">Aucun classement disponible</p>
                    <p className="text-xs mt-1">Les classements apparaissent après les compétitions</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-400 uppercase tracking-wide border-b border-gray-100">
                          <th className="pb-3 pr-4 font-medium w-10">#</th>
                          <th className="pb-3 pr-4 font-medium">Athlète</th>
                          <th className="pb-3 pr-4 font-medium">Discipline</th>
                          <th className="pb-3 pr-4 font-medium">Ceinture</th>
                          <th className="pb-3 pr-4 font-medium">Points</th>
                          <th className="pb-3 pr-4 font-medium">V / D</th>
                          <th className="pb-3 font-medium">Médailles</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {filteredRankings.map((r, idx) => {
                          const cfg = DISCIPLINE_CONFIG[r.discipline] ?? DISCIPLINE_CONFIG.kyorugi;
                          const isTop3 = r.rank_position !== null && r.rank_position <= 3;
                          return (
                            <tr key={`${r.athlete_id}-${r.discipline}`} className={`hover:bg-gray-50/60 transition-colors ${isTop3 ? 'bg-amber-50/30' : ''}`}>
                              <td className="py-3 pr-4">
                                {r.rank_position !== null ? (
                                  <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                                    r.rank_position === 1 ? 'bg-yellow-100 text-yellow-700' :
                                    r.rank_position === 2 ? 'bg-gray-100 text-gray-600' :
                                    r.rank_position === 3 ? 'bg-orange-100 text-orange-700': 'bg-gray-50 text-gray-400'
                                  }`}>
                                    {r.rank_position}
                                  </span>
                                ) : (
                                  <span className="text-gray-300 text-xs">—</span>
                                )}
                              </td>
                              <td className="py-3 pr-4">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 text-xs font-semibold">
                                    {r.athlete_name.charAt(0).toUpperCase()}
                                  </div>
                                  <span className="font-medium text-gray-900">{r.athlete_name}</span>
                                  {isTop3 && <TrendingUp size={13} className="text-amber-500" />}
                                </div>
                              </td>
                              <td className="py-3 pr-4">
                                <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                                  {cfg.icon} {cfg.label}
                                </span>
                              </td>
                              <td className="py-3 pr-4">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getBeltStyle(r.belt_level)}`}>
                                  {r.belt_level ?? '—'}
                                </span>
                              </td>
                              <td className="py-3 pr-4">
                                <span className="font-bold text-gray-900">{r.total_points}</span>
                                <span className="text-gray-400 text-xs ml-1">pts</span>
                              </td>
                              <td className="py-3 pr-4 text-sm">
                                <span className="text-green-600 font-medium">{r.wins}</span>
                                <span className="text-gray-300 mx-1">/</span>
                                <span className="text-red-500">{r.losses}</span>
                              </td>
                              <td className="py-3">
                                <div className="flex items-center gap-1">
                                  {r.medal_count > 0 ? (
                                    <>
                                      <Medal size={14} className="text-amber-500" />
                                      <span className="text-sm font-medium text-gray-700">{r.medal_count}</span>
                                    </>
                                  ) : (
                                    <span className="text-gray-300 text-xs">—</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Link to full rankings */}
                <div className="mt-4 pt-4 border-t border-gray-100 flex justify-end">
                  <Link
                    href="/federation-rankings"
                    className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 font-medium"
                  >
                    Voir classements fédéraux complets
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              </div>
            )}

            {/* MATCHES TAB */}
            {activeTab === 'matches' && (
              <div className="space-y-3">
                {loading ? (
                  <div className="space-y-3">
                    {[...Array(4)].map((_, i) => (
                      <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />
                    ))}
                  </div>
                ) : filteredMatches.length === 0 ? (
                  <div className="text-center py-16 text-gray-400">
                    <Calendar size={40} className="mx-auto mb-3 opacity-40" />
                    <p className="text-sm">Aucun match à venir</p>
                  </div>
                ) : (
                  filteredMatches.map(m => {
                    const disc = (m.discipline ?? 'kyorugi').toLowerCase();
                    const cfg = DISCIPLINE_CONFIG[disc] ?? DISCIPLINE_CONFIG.kyorugi;
                    const statusLabel: Record<string, { label: string; color: string; bg: string }> = {
                      registration_open: { label: 'Inscriptions ouvertes', color: 'text-green-700', bg: 'bg-green-50' },
                      in_progress:       { label: 'En cours',              color: 'text-blue-700',  bg: 'bg-blue-50'  },
                      upcoming:          { label: 'À venir',               color: 'text-gray-600',  bg: 'bg-gray-100' },
                      draw_done:         { label: 'Tirages effectués',     color: 'text-violet-700',bg: 'bg-violet-50'},
                      tatami_assigned:   { label: 'Tatamis assignés',      color: 'text-amber-700', bg: 'bg-amber-50' },
                    };
                    const sc = statusLabel[m.status] ?? { label: m.status, color: 'text-gray-600', bg: 'bg-gray-100' };

                    return (
                      <div key={m.id} className="bg-white border border-gray-100 rounded-xl p-4 hover:border-gray-200 hover:shadow-sm transition-all">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1.5">
                              <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                                {cfg.icon} {cfg.label}
                              </span>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${sc.bg} ${sc.color}`}>
                                {sc.label}
                              </span>
                              {m.status === 'in_progress' && (
                                <span className="flex items-center gap-1 text-xs text-red-600 font-semibold animate-pulse">
                                  <Activity size={11} /> LIVE
                                </span>
                              )}
                            </div>
                            <h3 className="font-semibold text-gray-900 text-sm truncate">{m.competition_title}</h3>
                            <div className="flex items-center gap-4 mt-1.5 text-xs text-gray-400">
                              {m.date_start && (
                                <span className="flex items-center gap-1">
                                  <Clock size={11} /> {formatDate(m.date_start)}
                                </span>
                              )}
                              {m.location && (
                                <span className="truncate max-w-[180px]">{m.location}</span>
                              )}
                              {m.phase && (
                                <span className="text-gray-400">Phase : {m.phase}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-2 flex-shrink-0">
                            <div className="flex items-center gap-1 text-xs text-blue-600 font-medium bg-blue-50 px-2 py-1 rounded-lg">
                              <Users size={11} />
                              {m.registered_athletes} athlète{m.registered_athletes !== 1 ? 's' : ''}
                            </div>
                            {m.status === 'in_progress' && (
                              <Link
                                href="/live-match-countdown"
                                className="flex items-center gap-1 text-xs text-white bg-red-500 hover:bg-red-600 px-2.5 py-1 rounded-lg font-medium transition-colors"
                              >
                                <Activity size={11} /> Live
                              </Link>
                            )}
                            {m.status === 'registration_open' && (
                              <Link
                                href="/coach-club-registrations"
                                className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium"
                              >
                                Inscrire <ArrowUpRight size={11} />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Quick links */}
                <div className="mt-2 pt-4 border-t border-gray-100 flex flex-wrap gap-3">
                  <Link href="/competition-interactive-calendar" className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 font-medium">
                    <Calendar size={14} /> Calendrier interactif
                  </Link>
                  <Link href="/coach-club-registrations" className="flex items-center gap-1.5 text-sm text-violet-600 hover:text-violet-700 font-medium">
                    <Shield size={14} /> Gérer les inscriptions
                  </Link>
                  <Link href="/live-match-countdown" className="flex items-center gap-1.5 text-sm text-red-500 hover:text-red-600 font-medium">
                    <Activity size={14} /> Compte à rebours live
                  </Link>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
