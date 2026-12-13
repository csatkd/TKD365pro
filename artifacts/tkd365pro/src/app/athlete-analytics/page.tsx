'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import {
  LineChart, Line, BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { TrendingUp, Minus, Trophy, Target, Award, Swords, User, ChevronDown, ChevronUp, Search, Download, BarChart2, Activity, Star, Calendar, FileText } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteRow {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  gender: string;
  category: string;
  age: number;
  status: string;
}

interface BeltHistory {
  id: string;
  athlete_id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
}

interface PerformanceMetric {
  id: string;
  athlete_id: string;
  period_label: string;
  period_month: number;
  period_year: number;
  wins: number;
  losses: number;
  draws: number;
  total_matches: number;
  win_rate: number;
  avg_score: number;
  poomsae_avg: number;
  attendance_rate: number;
}

interface MatchScore {
  id: string;
  athlete_red_id: string | null;
  athlete_blue_id: string | null;
  athlete_red_name: string;
  athlete_blue_name: string;
  score_red: number;
  score_blue: number;
  winner_side: string | null;
  created_at: string;
}

interface CompetitionEntry {
  id: string;
  athlete_id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  location: string;
  category: string;
  result: string;
  rank_position: number | null;
}

type MainTab = 'overview' | 'winrates' | 'scoring' | 'belts' | 'h2h' | 'profile';

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_ORDER = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan'];

const BELT_COLORS: Record<string, { bg: string; border: string; text: string; dot: string }> = {
  'Blanche': { bg: 'bg-gray-100', border: 'border-gray-300', text: 'text-gray-700', dot: '#94a3b8' },
  'Jaune':   { bg: 'bg-yellow-100', border: 'border-yellow-300', text: 'text-yellow-700', dot: '#eab308' },
  'Orange':  { bg: 'bg-orange-100', border: 'border-orange-300', text: 'text-orange-700', dot: '#f97316' },
  'Verte':   { bg: 'bg-green-100', border: 'border-green-300', text: 'text-green-700', dot: '#16a34a' },
  'Bleue':   { bg: 'bg-blue-100', border: 'border-blue-300', text: 'text-blue-700', dot: '#3b82f6' },
  'Rouge':   { bg: 'bg-red-100', border: 'border-red-300', text: 'text-red-700', dot: '#ef4444' },
  '1er Dan': { bg: 'bg-gray-900', border: 'border-gray-700', text: 'text-white', dot: '#1e293b' },
  '2e Dan':  { bg: 'bg-gray-900', border: 'border-gray-700', text: 'text-white', dot: '#1e293b' },
  '3e Dan':  { bg: 'bg-gray-900', border: 'border-gray-700', text: 'text-white', dot: '#1e293b' },
};

const PIE_COLORS = ['#16a34a', '#ef4444', '#94a3b8'];

// ─── Tooltip ──────────────────────────────────────────────────────────────────

const ChartTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-lg text-xs">
      <p className="font-700 text-slate-800 mb-2">{label}</p>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center gap-2 mb-1">
          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }} />
          <span className="text-slate-500">{p.name}:</span>
          <span className="font-600 text-slate-700">{typeof p.value === 'number' ? p.value.toFixed(1) : p.value}</span>
        </div>
      ))}
    </div>
  );
};

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KPICard({ icon: Icon, label, value, sub, trend, trendVal, iconBg, iconColor }: {
  icon: React.ElementType; label: string; value: string; sub: string;
  trend: 'up' | 'down' | 'neutral'; trendVal: string; iconBg: string; iconColor: string;
}) {
  const TrendIcon = trend === 'up' ? ChevronUp : trend === 'down' ? ChevronDown : Minus;
  const trendColor = trend === 'up' ? 'text-emerald-600' : trend === 'down' ? 'text-red-500' : 'text-slate-400';
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5 flex items-start gap-4">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${iconBg}`}>
        <Icon className={`w-5 h-5 ${iconColor}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500 font-500 truncate">{label}</p>
        <p className="text-xl font-800 text-slate-800 mt-0.5">{value}</p>
        <div className="flex items-center gap-1 mt-1">
          <TrendIcon className={`w-3 h-3 ${trendColor}`} />
          <span className={`text-xs font-600 ${trendColor}`}>{trendVal}</span>
          <span className="text-xs text-slate-400 ml-1">{sub}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Tab Button ───────────────────────────────────────────────────────────────

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2.5 rounded-lg text-sm font-600 border transition-all duration-150 whitespace-nowrap ${
        active
          ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
          : 'bg-white text-slate-600 border-slate-200 hover:border-orange-300 hover:text-orange-600'
      }`}
    >
      {children}
    </button>
  );
}

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ belt }: { belt: string }) {
  const c = BELT_COLORS[belt] ?? { bg: 'bg-slate-100', border: 'border-slate-300', text: 'text-slate-700', dot: '#94a3b8' };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${c.bg} ${c.border} ${c.text}`}>
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: c.dot }} />
      {belt}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteAnalyticsPage() {
  const supabase = createClient();

  // Athlete list & selection
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClub, setFilterClub] = useState('');
  const [filterBelt, setFilterBelt] = useState('');
  const [selectedAthlete, setSelectedAthlete] = useState<AthleteRow | null>(null);
  const [showAthleteList, setShowAthleteList] = useState(false);

  // Athlete data
  const [beltHistory, setBeltHistory] = useState<BeltHistory[]>([]);
  const [metrics, setMetrics] = useState<PerformanceMetric[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchScore[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionEntry[]>([]);
  const [loadingAthlete, setLoadingAthlete] = useState(false);

  // UI
  const [activeTab, setActiveTab] = useState<MainTab>('overview');
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); fetchAthletes(); }, []);

  async function fetchAthletes() {
    const { data } = await supabase.from('athletes').select('*').eq('status', 'active').order('name').limit(200);
    setAthletes(data || []);
    if (data && data.length > 0) selectAthlete(data[0]);
  }

  const selectAthlete = useCallback(async (athlete: AthleteRow) => {
    setSelectedAthlete(athlete);
    setShowAthleteList(false);
    setLoadingAthlete(true);
    try {
      const [beltRes, metricsRes, matchRedRes, matchBlueRes, compRes] = await Promise.all([
        supabase.from('athlete_belt_history').select('*').eq('athlete_id', athlete.id).order('exam_date', { ascending: true }),
        supabase.from('athlete_performance_metrics').select('*').eq('athlete_id', athlete.id).order('period_year').order('period_month'),
        supabase.from('match_scores').select('*').eq('athlete_red_id', athlete.id).order('created_at', { ascending: false }).limit(50),
        supabase.from('match_scores').select('*').eq('athlete_blue_id', athlete.id).order('created_at', { ascending: false }).limit(50),
        supabase.from('athlete_competition_entries').select('*').eq('athlete_id', athlete.id).order('competition_date', { ascending: false }),
      ]);
      setBeltHistory(beltRes.data || []);
      setMetrics(metricsRes.data || []);
      const all = [...(matchRedRes.data || []), ...(matchBlueRes.data || [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      setMatchHistory(all.slice(0, 40));
      setCompetitions(compRes.data || []);
    } finally {
      setLoadingAthlete(false);
    }
  }, [supabase]);

  // ── Derived data ────────────────────────────────────────────────────────────

  const filteredAthletes = athletes.filter(a => {
    const q = searchQuery.toLowerCase();
    const matchQ = !q || a.name.toLowerCase().includes(q) || a.license_no?.toLowerCase().includes(q) || a.club?.toLowerCase().includes(q);
    const matchClub = !filterClub || a.club === filterClub;
    const matchBelt = !filterBelt || a.belt === filterBelt;
    return matchQ && matchClub && matchBelt;
  });

  const clubs = Array.from(new Set(athletes.map(a => a.club).filter(Boolean))).sort();

  // Win rate data from metrics
  const winRateData = metrics.map(m => ({
    period: m.period_label,
    winRate: m.win_rate,
    wins: m.wins,
    losses: m.losses,
    draws: m.draws,
    total: m.total_matches,
  }));

  // Scoring trend data
  const scoringData = metrics.map(m => ({
    period: m.period_label,
    avgScore: m.avg_score,
    poomsaeAvg: m.poomsae_avg,
    attendance: m.attendance_rate,
  }));

  // Overall stats
  const totalWins = metrics.reduce((s, m) => s + (m.wins || 0), 0);
  const totalLosses = metrics.reduce((s, m) => s + (m.losses || 0), 0);
  const totalDraws = metrics.reduce((s, m) => s + (m.draws || 0), 0);
  const totalMatches = totalWins + totalLosses + totalDraws;
  const overallWinRate = totalMatches > 0 ? ((totalWins / totalMatches) * 100).toFixed(1) : '—';
  const avgScore = metrics.length > 0 ? (metrics.reduce((s, m) => s + (m.avg_score || 0), 0) / metrics.length).toFixed(1) : '—';
  const latestMetric = metrics[metrics.length - 1];
  const prevMetric = metrics[metrics.length - 2];
  const winRateTrend: 'up' | 'down' | 'neutral' = latestMetric && prevMetric
    ? latestMetric.win_rate > prevMetric.win_rate ? 'up' : latestMetric.win_rate < prevMetric.win_rate ? 'down' : 'neutral'
    : 'neutral';

  // H2H data: group matches by opponent
  const h2hMap: Record<string, { opponent: string; wins: number; losses: number; draws: number }> = {};
  matchHistory.forEach(m => {
    if (!selectedAthlete) return;
    const isRed = m.athlete_red_id === selectedAthlete.id;
    const opponent = isRed ? m.athlete_blue_name : m.athlete_red_name;
    if (!opponent) return;
    if (!h2hMap[opponent]) h2hMap[opponent] = { opponent, wins: 0, losses: 0, draws: 0 };
    const myScore = isRed ? m.score_red : m.score_blue;
    const oppScore = isRed ? m.score_blue : m.score_red;
    if (m.winner_side === null) h2hMap[opponent].draws++;
    else if ((isRed && m.winner_side === 'red') || (!isRed && m.winner_side === 'blue')) h2hMap[opponent].wins++;
    else h2hMap[opponent].losses++;
  });
  const h2hList = Object.values(h2hMap).sort((a, b) => (b.wins + b.losses + b.draws) - (a.wins + a.losses + a.draws)).slice(0, 10);

  // Belt timeline
  const beltTimeline = beltHistory.map((b, i) => ({
    belt: b.belt,
    date: b.exam_date ? new Date(b.exam_date).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }) : '—',
    certifiedBy: b.certified_by || '—',
    daysToNext: beltHistory[i + 1]?.exam_date && b.exam_date
      ? Math.round((new Date(beltHistory[i + 1].exam_date!).getTime() - new Date(b.exam_date).getTime()) / (1000 * 60 * 60 * 24))
      : null,
  }));

  // Pie chart data
  const pieData = [
    { name: 'Victoires', value: totalWins },
    { name: 'Défaites', value: totalLosses },
    { name: 'Nuls', value: totalDraws },
  ].filter(d => d.value > 0);

  // ── Export ──────────────────────────────────────────────────────────────────

  function exportCSV() {
    if (!selectedAthlete) return;
    const rows: string[][] = [
      ['Athlète', selectedAthlete.name],
      ['Licence', selectedAthlete.license_no],
      ['Club', selectedAthlete.club],
      ['Ceinture', selectedAthlete.belt],
      [],
      ['=== MÉTRIQUES DE PERFORMANCE ==='],
      ['Période', 'Victoires', 'Défaites', 'Nuls', 'Total', 'Taux Victoire (%)', 'Score Moyen', 'Moy. Poomsae', 'Présence (%)'],
      ...metrics.map(m => [
        m.period_label, String(m.wins), String(m.losses), String(m.draws),
        String(m.total_matches), String(m.win_rate), String(m.avg_score),
        String(m.poomsae_avg), String(m.attendance_rate),
      ]),
      [],
      ['=== HISTORIQUE CEINTURES ==='],
      ['Ceinture', 'Date Examen', 'Certifié par'],
      ...beltHistory.map(b => [b.belt, b.exam_date || '—', b.certified_by || '—']),
      [],
      ['=== FACE-À-FACE ==='],
      ['Adversaire', 'Victoires', 'Défaites', 'Nuls'],
      ...h2hList.map(h => [h.opponent, String(h.wins), String(h.losses), String(h.draws)]),
    ];
    const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics_${selectedAthlete.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportJSON() {
    if (!selectedAthlete) return;
    const data = {
      athlete: selectedAthlete,
      summary: { totalWins, totalLosses, totalDraws, totalMatches, overallWinRate, avgScore },
      metrics,
      beltHistory,
      h2h: h2hList,
      competitions,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics_${selectedAthlete.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!mounted) return null;

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Page Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-orange-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/3 w-64 h-64 bg-green-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-orange-500/20 flex items-center justify-center">
                  <BarChart2 className="w-5 h-5 text-orange-400" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Analytics Athlètes</h1>
              </div>
              <p className="text-slate-400 text-sm">
                Métriques de progression, taux de victoire, tendances de score et profils de croissance individuels
              </p>
            </div>
            {selectedAthlete && (
              <div className="flex items-center gap-2">
                <button
                  onClick={exportCSV}
                  className="flex items-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-sm font-600 border border-white/20 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  CSV
                </button>
                <button
                  onClick={exportJSON}
                  className="flex items-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-sm font-600 transition-colors"
                >
                  <FileText className="w-4 h-4" />
                  JSON
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-16 py-6 lg:py-8">
        <div className="flex flex-col xl:flex-row gap-6">

          {/* ── Sidebar: Athlete Selector ─────────────────────────────────── */}
          <aside className="xl:w-72 flex-shrink-0">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="text-sm font-700 text-slate-800 mb-3">Sélectionner un Athlète</h2>
                <div className="relative mb-3">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent"
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    value={filterClub}
                    onChange={e => setFilterClub(e.target.value)}
                    className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white text-slate-600"
                  >
                    <option value="">Tous les clubs</option>
                    {clubs.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select
                    value={filterBelt}
                    onChange={e => setFilterBelt(e.target.value)}
                    className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white text-slate-600"
                  >
                    <option value="">Toutes ceintures</option>
                    {BELT_ORDER.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              </div>
              <div className="overflow-y-auto max-h-[calc(100vh-320px)] scrollbar-none">
                {filteredAthletes.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-sm">Aucun athlète trouvé</div>
                ) : (
                  filteredAthletes.map(a => (
                    <button
                      key={a.id}
                      onClick={() => selectAthlete(a)}
                      className={`w-full text-left px-4 py-3 border-b border-slate-50 transition-colors hover:bg-orange-50 ${
                        selectedAthlete?.id === a.id ? 'bg-orange-50 border-l-2 border-l-orange-500' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0">
                          <User className="w-4 h-4 text-slate-400" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-600 text-slate-800 truncate">{a.name}</p>
                          <p className="text-xs text-slate-400 truncate">{a.club} · {a.belt}</p>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </aside>

          {/* ── Main Content ──────────────────────────────────────────────── */}
          <div className="flex-1 min-w-0">
            {!selectedAthlete ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center">
                <User className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-500">Sélectionnez un athlète pour voir ses analytics</p>
              </div>
            ) : loadingAthlete ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 text-center">
                <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-slate-500 text-sm">Chargement des données...</p>
              </div>
            ) : (
              <>
                {/* Athlete Header Card */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 mb-5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center flex-shrink-0">
                      <User className="w-7 h-7 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h2 className="text-xl font-800 text-slate-800">{selectedAthlete.name}</h2>
                        <BeltBadge belt={selectedAthlete.belt} />
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>🏫 {selectedAthlete.club}</span>
                        <span>🏅 {selectedAthlete.ligue}</span>
                        <span>📋 {selectedAthlete.license_no}</span>
                        <span>⚧ {selectedAthlete.gender}</span>
                        <span>📦 {selectedAthlete.category}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={exportCSV}
                        className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-600 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Exporter
                      </button>
                    </div>
                  </div>
                </div>

                {/* KPI Row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
                  <KPICard
                    icon={Trophy}
                    label="Taux de Victoire"
                    value={`${overallWinRate}%`}
                    sub="global"
                    trend={winRateTrend}
                    trendVal={latestMetric ? `${latestMetric.win_rate.toFixed(1)}%` : '—'}
                    iconBg="bg-emerald-100"
                    iconColor="text-emerald-600"
                  />
                  <KPICard
                    icon={Swords}
                    label="Matchs Disputés"
                    value={String(totalMatches)}
                    sub={`${totalWins}V / ${totalLosses}D`}
                    trend="neutral"
                    trendVal={`${totalDraws} nuls`}
                    iconBg="bg-blue-100"
                    iconColor="text-blue-600"
                  />
                  <KPICard
                    icon={Star}
                    label="Score Moyen"
                    value={avgScore}
                    sub="pts / match"
                    trend={latestMetric && prevMetric ? (latestMetric.avg_score > prevMetric.avg_score ? 'up' : 'down') : 'neutral'}
                    trendVal={latestMetric ? `${latestMetric.avg_score.toFixed(1)} pts` : '—'}
                    iconBg="bg-orange-100"
                    iconColor="text-orange-600"
                  />
                  <KPICard
                    icon={Award}
                    label="Ceintures Obtenues"
                    value={String(beltHistory.length)}
                    sub="passages réussis"
                    trend="neutral"
                    trendVal={selectedAthlete.belt}
                    iconBg="bg-purple-100"
                    iconColor="text-purple-600"
                  />
                </div>

                {/* Tabs */}
                <div className="flex gap-2 overflow-x-auto scrollbar-none pb-1 mb-5">
                  {([
                    { key: 'overview', label: 'Vue d\'ensemble', icon: Activity },
                    { key: 'winrates', label: 'Taux de Victoire', icon: TrendingUp },
                    { key: 'scoring', label: 'Tendances Score', icon: Target },
                    { key: 'belts', label: 'Progression Ceintures', icon: Award },
                    { key: 'h2h', label: 'Face-à-Face', icon: Swords },
                    { key: 'profile', label: 'Profil de Croissance', icon: User },
                  ] as { key: MainTab; label: string; icon: React.ElementType }[]).map(t => (
                    <TabBtn key={t.key} active={activeTab === t.key} onClick={() => setActiveTab(t.key)}>
                      {t.label}
                    </TabBtn>
                  ))}
                </div>

                {/* ── Tab: Overview ─────────────────────────────────────── */}
                {activeTab === 'overview' && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Win/Loss Pie */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Répartition Victoires / Défaites</h3>
                      {pieData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={220}>
                          <PieChart>
                            <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
                              {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i]} />)}
                            </Pie>
                            <Tooltip />
                            <Legend />
                          </PieChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[220px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée disponible</div>
                      )}
                    </div>

                    {/* Win Rate Trend */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Évolution du Taux de Victoire</h3>
                      {winRateData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={220}>
                          <AreaChart data={winRateData}>
                            <defs>
                              <linearGradient id="winGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#16a34a" stopOpacity={0.3} />
                                <stop offset="95%" stopColor="#16a34a" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} unit="%" />
                            <Tooltip content={<ChartTooltip />} />
                            <Area type="monotone" dataKey="winRate" name="Taux Victoire %" stroke="#16a34a" fill="url(#winGrad)" strokeWidth={2} dot={{ r: 3 }} />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[220px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée disponible</div>
                      )}
                    </div>

                    {/* Recent Competitions */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 lg:col-span-2">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Compétitions Récentes</h3>
                      {competitions.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-slate-100">
                                <th className="text-left py-2 px-3 text-slate-500 font-600">Compétition</th>
                                <th className="text-left py-2 px-3 text-slate-500 font-600">Type</th>
                                <th className="text-left py-2 px-3 text-slate-500 font-600">Date</th>
                                <th className="text-left py-2 px-3 text-slate-500 font-600">Catégorie</th>
                                <th className="text-left py-2 px-3 text-slate-500 font-600">Résultat</th>
                                <th className="text-left py-2 px-3 text-slate-500 font-600">Classement</th>
                              </tr>
                            </thead>
                            <tbody>
                              {competitions.slice(0, 8).map(c => (
                                <tr key={c.id} className="border-b border-slate-50 hover:bg-slate-50">
                                  <td className="py-2.5 px-3 font-600 text-slate-800">{c.competition_name}</td>
                                  <td className="py-2.5 px-3 text-slate-500">{c.competition_type}</td>
                                  <td className="py-2.5 px-3 text-slate-500">{c.competition_date ? new Date(c.competition_date).toLocaleDateString('fr-FR') : '—'}</td>
                                  <td className="py-2.5 px-3 text-slate-500">{c.category}</td>
                                  <td className="py-2.5 px-3">
                                    <span className={`px-2 py-0.5 rounded-full font-600 ${
                                      c.result === 'win' ? 'bg-emerald-100 text-emerald-700' :
                                      c.result === 'loss'? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'
                                    }`}>
                                      {c.result === 'win' ? 'Victoire' : c.result === 'loss' ? 'Défaite' : c.result || '—'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-500">{c.rank_position ? `#${c.rank_position}` : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="py-8 text-center text-slate-400 text-sm">Aucune compétition enregistrée</div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Tab: Win Rates ────────────────────────────────────── */}
                {activeTab === 'winrates' && (
                  <div className="space-y-5">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Taux de Victoire par Période</h3>
                      {winRateData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={280}>
                          <BarChart data={winRateData} barGap={4}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip content={<ChartTooltip />} />
                            <Legend />
                            <Bar dataKey="wins" name="Victoires" fill="#16a34a" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="losses" name="Défaites" fill="#ef4444" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="draws" name="Nuls" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[280px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée disponible</div>
                      )}
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Taux de Victoire (%) — Évolution</h3>
                      {winRateData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={240}>
                          <LineChart data={winRateData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} unit="%" />
                            <Tooltip content={<ChartTooltip />} />
                            <Line type="monotone" dataKey="winRate" name="Taux Victoire %" stroke="#f97316" strokeWidth={2.5} dot={{ r: 4, fill: '#f97316' }} activeDot={{ r: 6 }} />
                          </LineChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[240px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée disponible</div>
                      )}
                    </div>

                    {/* Metrics Table */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Détail par Période</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-100">
                              {['Période', 'Victoires', 'Défaites', 'Nuls', 'Total', 'Taux V.', 'Présence'].map(h => (
                                <th key={h} className="text-left py-2 px-3 text-slate-500 font-600">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {metrics.map(m => (
                              <tr key={m.id} className="border-b border-slate-50 hover:bg-slate-50">
                                <td className="py-2.5 px-3 font-600 text-slate-800">{m.period_label}</td>
                                <td className="py-2.5 px-3 text-emerald-600 font-600">{m.wins}</td>
                                <td className="py-2.5 px-3 text-red-500 font-600">{m.losses}</td>
                                <td className="py-2.5 px-3 text-slate-500">{m.draws}</td>
                                <td className="py-2.5 px-3 text-slate-700 font-600">{m.total_matches}</td>
                                <td className="py-2.5 px-3">
                                  <span className={`font-700 ${m.win_rate >= 60 ? 'text-emerald-600' : m.win_rate >= 40 ? 'text-orange-500' : 'text-red-500'}`}>
                                    {m.win_rate.toFixed(1)}%
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-slate-500">{m.attendance_rate.toFixed(1)}%</td>
                              </tr>
                            ))}
                            {metrics.length === 0 && (
                              <tr><td colSpan={7} className="py-8 text-center text-slate-400">Aucune donnée disponible</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── Tab: Scoring Trends ───────────────────────────────── */}
                {activeTab === 'scoring' && (
                  <div className="space-y-5">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Tendances de Score — Kyorugi & Poomsae</h3>
                      {scoringData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={280}>
                          <LineChart data={scoringData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip content={<ChartTooltip />} />
                            <Legend />
                            <Line type="monotone" dataKey="avgScore" name="Score Moyen Kyorugi" stroke="#f97316" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                            <Line type="monotone" dataKey="poomsaeAvg" name="Score Moyen Poomsae" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                          </LineChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[280px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée disponible</div>
                      )}
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Taux de Présence aux Compétitions</h3>
                      {scoringData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={220}>
                          <AreaChart data={scoringData}>
                            <defs>
                              <linearGradient id="attGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} unit="%" />
                            <Tooltip content={<ChartTooltip />} />
                            <Area type="monotone" dataKey="attendance" name="Présence %" stroke="#3b82f6" fill="url(#attGrad)" strokeWidth={2} dot={{ r: 3 }} />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[220px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée disponible</div>
                      )}
                    </div>

                    {/* Recent Matches */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Historique des Matchs Récents</h3>
                      {matchHistory.length > 0 ? (
                        <div className="space-y-2">
                          {matchHistory.slice(0, 10).map(m => {
                            const isRed = m.athlete_red_id === selectedAthlete?.id;
                            const myScore = isRed ? m.score_red : m.score_blue;
                            const oppScore = isRed ? m.score_blue : m.score_red;
                            const opponent = isRed ? m.athlete_blue_name : m.athlete_red_name;
                            const won = m.winner_side === null ? null : (isRed ? m.winner_side === 'red' : m.winner_side === 'blue');
                            return (
                              <div key={m.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                                <div className="flex items-center gap-3">
                                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${won === true ? 'bg-emerald-500' : won === false ? 'bg-red-500' : 'bg-slate-400'}`} />
                                  <div>
                                    <p className="text-xs font-600 text-slate-800">vs {opponent || 'Inconnu'}</p>
                                    <p className="text-xs text-slate-400">{new Date(m.created_at).toLocaleDateString('fr-FR')}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="text-sm font-800 text-slate-800">{myScore} — {oppScore}</span>
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${
                                    won === true ? 'bg-emerald-100 text-emerald-700' :
                                    won === false ? 'bg-red-100 text-red-700': 'bg-slate-100 text-slate-600'
                                  }`}>
                                    {won === true ? 'V' : won === false ? 'D' : 'N'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-8 text-center text-slate-400 text-sm">Aucun match enregistré</div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Tab: Belt Advancement ─────────────────────────────── */}
                {activeTab === 'belts' && (
                  <div className="space-y-5">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-5">Chronologie de Progression des Ceintures</h3>
                      {beltTimeline.length > 0 ? (
                        <div className="relative">
                          <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-slate-200" />
                          <div className="space-y-4">
                            {beltTimeline.map((b, i) => {
                              const c = BELT_COLORS[b.belt] ?? { bg: 'bg-slate-100', border: 'border-slate-300', text: 'text-slate-700', dot: '#94a3b8' };
                              return (
                                <div key={i} className="relative flex items-start gap-4 pl-12">
                                  <div
                                    className="absolute left-4 top-3 w-4 h-4 rounded-full border-2 border-white shadow-sm flex-shrink-0"
                                    style={{ backgroundColor: c.dot }}
                                  />
                                  <div className={`flex-1 p-4 rounded-xl border ${c.bg} ${c.border}`}>
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        <span className={`text-sm font-700 ${c.text}`}>{b.belt}</span>
                                        {i === beltTimeline.length - 1 && (
                                          <span className="px-2 py-0.5 bg-orange-500 text-white text-xs font-600 rounded-full">Actuelle</span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-3 text-xs">
                                        <span className={`${c.text} opacity-70`}>📅 {b.date}</span>
                                        {b.certifiedBy !== '—' && <span className={`${c.text} opacity-70`}>👤 {b.certifiedBy}</span>}
                                      </div>
                                    </div>
                                    {b.daysToNext !== null && (
                                      <p className={`text-xs mt-1 ${c.text} opacity-60`}>
                                        ⏱ {b.daysToNext} jours jusqu&apos;à la ceinture suivante
                                      </p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="py-8 text-center text-slate-400 text-sm">Aucun historique de ceinture disponible</div>
                      )}
                    </div>

                    {/* Belt progression bar */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Progression vers la Ceinture Noire</h3>
                      <div className="flex items-center gap-2 flex-wrap mb-4">
                        {BELT_ORDER.map((b, i) => {
                          const obtained = beltHistory.some(bh => bh.belt === b);
                          const isCurrent = selectedAthlete.belt === b;
                          const c = BELT_COLORS[b] ?? { bg: 'bg-slate-100', border: 'border-slate-300', text: 'text-slate-700', dot: '#94a3b8' };
                          return (
                            <div key={b} className="flex items-center gap-1">
                              <div className={`px-2.5 py-1.5 rounded-lg text-xs font-600 border transition-all ${
                                isCurrent ? `${c.bg} ${c.border} ${c.text} ring-2 ring-orange-400` :
                                obtained ? `${c.bg} ${c.border} ${c.text} opacity-80` :
                                'bg-slate-50 border-slate-200 text-slate-300'
                              }`}>
                                {b}
                              </div>
                              {i < BELT_ORDER.length - 1 && (
                                <div className={`w-4 h-0.5 ${obtained ? 'bg-orange-400' : 'bg-slate-200'}`} />
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 bg-slate-100 rounded-full h-2">
                          <div
                            className="bg-gradient-to-r from-orange-400 to-orange-600 h-2 rounded-full transition-all"
                            style={{ width: `${Math.min(100, (beltHistory.length / BELT_ORDER.length) * 100)}%` }}
                          />
                        </div>
                        <span className="text-xs font-700 text-orange-600">{beltHistory.length}/{BELT_ORDER.length}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── Tab: Head-to-Head ─────────────────────────────────── */}
                {activeTab === 'h2h' && (
                  <div className="space-y-5">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Records Face-à-Face</h3>
                      {h2hList.length > 0 ? (
                        <div className="space-y-3">
                          {h2hList.map((h, i) => {
                            const total = h.wins + h.losses + h.draws;
                            const winPct = total > 0 ? (h.wins / total) * 100 : 0;
                            return (
                              <div key={i} className="p-4 bg-slate-50 rounded-xl border border-slate-100">
                                <div className="flex items-center justify-between mb-2">
                                  <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center">
                                      <User className="w-4 h-4 text-slate-500" />
                                    </div>
                                    <div>
                                      <p className="text-sm font-700 text-slate-800">{h.opponent}</p>
                                      <p className="text-xs text-slate-400">{total} confrontation{total > 1 ? 's' : ''}</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 text-sm font-800">
                                    <span className="text-emerald-600">{h.wins}V</span>
                                    <span className="text-slate-400">—</span>
                                    <span className="text-red-500">{h.losses}D</span>
                                    {h.draws > 0 && <><span className="text-slate-400">—</span><span className="text-slate-500">{h.draws}N</span></>}
                                  </div>
                                </div>
                                <div className="flex h-2 rounded-full overflow-hidden gap-0.5">
                                  {h.wins > 0 && <div className="bg-emerald-500 rounded-l-full" style={{ width: `${(h.wins / total) * 100}%` }} />}
                                  {h.draws > 0 && <div className="bg-slate-300" style={{ width: `${(h.draws / total) * 100}%` }} />}
                                  {h.losses > 0 && <div className="bg-red-400 rounded-r-full" style={{ width: `${(h.losses / total) * 100}%` }} />}
                                </div>
                                <p className="text-xs text-slate-400 mt-1">{winPct.toFixed(0)}% de victoires</p>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-12 text-center text-slate-400 text-sm">Aucun historique face-à-face disponible</div>
                      )}
                    </div>

                    {/* H2H Bar Chart */}
                    {h2hList.length > 0 && (
                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                        <h3 className="text-sm font-700 text-slate-800 mb-4">Bilan Face-à-Face — Graphique</h3>
                        <ResponsiveContainer width="100%" height={260}>
                          <BarChart data={h2hList.slice(0, 8)} layout="vertical" barGap={2}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                            <XAxis type="number" tick={{ fontSize: 11 }} />
                            <YAxis type="category" dataKey="opponent" tick={{ fontSize: 10 }} width={100} />
                            <Tooltip content={<ChartTooltip />} />
                            <Legend />
                            <Bar dataKey="wins" name="Victoires" fill="#16a34a" radius={[0, 4, 4, 0]} />
                            <Bar dataKey="losses" name="Défaites" fill="#ef4444" radius={[0, 4, 4, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Tab: Growth Profile ───────────────────────────────── */}
                {activeTab === 'profile' && (
                  <div className="space-y-5">
                    {/* Profile Summary */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-9 h-9 rounded-xl bg-orange-100 flex items-center justify-center">
                            <Trophy className="w-4 h-4 text-orange-600" />
                          </div>
                          <h4 className="text-sm font-700 text-slate-800">Performance Globale</h4>
                        </div>
                        <div className="space-y-2 text-xs">
                          <div className="flex justify-between"><span className="text-slate-500">Victoires totales</span><span className="font-700 text-emerald-600">{totalWins}</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Défaites totales</span><span className="font-700 text-red-500">{totalLosses}</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Matchs nuls</span><span className="font-700 text-slate-500">{totalDraws}</span></div>
                          <div className="flex justify-between border-t border-slate-100 pt-2"><span className="text-slate-700 font-600">Taux de victoire</span><span className="font-800 text-orange-600">{overallWinRate}%</span></div>
                        </div>
                      </div>

                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center">
                            <Award className="w-4 h-4 text-blue-600" />
                          </div>
                          <h4 className="text-sm font-700 text-slate-800">Progression Ceintures</h4>
                        </div>
                        <div className="space-y-2 text-xs">
                          <div className="flex justify-between"><span className="text-slate-500">Ceinture actuelle</span><BeltBadge belt={selectedAthlete.belt} /></div>
                          <div className="flex justify-between"><span className="text-slate-500">Passages réussis</span><span className="font-700 text-blue-600">{beltHistory.length}</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Prochain niveau</span><span className="font-600 text-slate-600">{BELT_ORDER[BELT_ORDER.indexOf(selectedAthlete.belt) + 1] || 'Niveau max'}</span></div>
                        </div>
                      </div>

                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-9 h-9 rounded-xl bg-purple-100 flex items-center justify-center">
                            <Calendar className="w-4 h-4 text-purple-600" />
                          </div>
                          <h4 className="text-sm font-700 text-slate-800">Activité Compétitive</h4>
                        </div>
                        <div className="space-y-2 text-xs">
                          <div className="flex justify-between"><span className="text-slate-500">Compétitions</span><span className="font-700 text-purple-600">{competitions.length}</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Matchs joués</span><span className="font-700 text-slate-700">{totalMatches}</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Score moyen</span><span className="font-700 text-slate-700">{avgScore} pts</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Adversaires uniques</span><span className="font-700 text-slate-700">{h2hList.length}</span></div>
                        </div>
                      </div>
                    </div>

                    {/* Growth Chart */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Courbe de Croissance — Score & Présence</h3>
                      {scoringData.length > 0 ? (
                        <ResponsiveContainer width="100%" height={280}>
                          <AreaChart data={scoringData}>
                            <defs>
                              <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#f97316" stopOpacity={0.3} />
                                <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                              </linearGradient>
                              <linearGradient id="pooGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2} />
                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip content={<ChartTooltip />} />
                            <Legend />
                            <Area type="monotone" dataKey="avgScore" name="Score Kyorugi" stroke="#f97316" fill="url(#scoreGrad)" strokeWidth={2} dot={{ r: 3 }} />
                            <Area type="monotone" dataKey="poomsaeAvg" name="Score Poomsae" stroke="#3b82f6" fill="url(#pooGrad)" strokeWidth={2} dot={{ r: 3 }} />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[280px] flex items-center justify-center text-slate-400 text-sm">Aucune donnée disponible</div>
                      )}
                    </div>

                    {/* Export Section */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                      <h3 className="text-sm font-700 text-slate-800 mb-4">Exporter le Profil de Croissance</h3>
                      <p className="text-xs text-slate-500 mb-4">
                        Téléchargez le profil complet de <span className="font-600 text-slate-700">{selectedAthlete.name}</span> incluant toutes les métriques, l&apos;historique des ceintures, les records face-à-face et les tendances de performance.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <button
                          onClick={exportCSV}
                          className="flex items-center gap-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-600 transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          Exporter en CSV
                        </button>
                        <button
                          onClick={exportJSON}
                          className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-sm font-600 transition-colors"
                        >
                          <FileText className="w-4 h-4" />
                          Exporter en JSON
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
