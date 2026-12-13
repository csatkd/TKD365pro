'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { TrendingUp, TrendingDown, Users, Trophy, Building2, Award, ChevronUp, ChevronDown, Target, ArrowUpRight, ArrowDownRight, Filter, RefreshCw,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

interface SeasonSnapshot {
  season: string;
  total_licenses: number;
  new_licenses: number;
  renewed_licenses: number;
  total_athletes: number;
  total_clubs: number;
  total_competitions: number;
  total_participants: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
}

interface ClubRanking {
  club_name: string;
  ligue: string;
  season: string;
  athletes_count: number;
  medals_total: number;
  podium_rate: number;
  performance_score: number;
  rank_position: number;
  prev_rank: number | null;
}

interface AthleteRanking {
  athlete_name: string;
  club_name: string;
  category: string;
  season: string;
  total_points: number;
  gold: number;
  silver: number;
  bronze: number;
  competitions_count: number;
  rank_position: number;
  prev_rank: number | null;
}

// ─── Static fallback data ─────────────────────────────────────────────────────

const SEASONS = ['2022-2023', '2023-2024', '2024-2025', '2025-2026'];

const FALLBACK_SNAPSHOTS: SeasonSnapshot[] = [
  { season: '2022-2023', total_licenses: 4820, new_licenses: 680, renewed_licenses: 4140, total_athletes: 4820, total_clubs: 87, total_competitions: 18, total_participants: 3240, gold_medals: 180, silver_medals: 180, bronze_medals: 360 },
  { season: '2023-2024', total_licenses: 5340, new_licenses: 820, renewed_licenses: 4520, total_athletes: 5340, total_clubs: 94, total_competitions: 22, total_participants: 3890, gold_medals: 220, silver_medals: 220, bronze_medals: 440 },
  { season: '2024-2025', total_licenses: 6120, new_licenses: 1040, renewed_licenses: 5080, total_athletes: 6120, total_clubs: 102, total_competitions: 27, total_participants: 4610, gold_medals: 270, silver_medals: 270, bronze_medals: 540 },
  { season: '2025-2026', total_licenses: 6890, new_licenses: 1180, renewed_licenses: 5710, total_athletes: 6890, total_clubs: 112, total_competitions: 31, total_participants: 5280, gold_medals: 310, silver_medals: 310, bronze_medals: 620 },
];

const FALLBACK_CLUBS: ClubRanking[] = [
  { club_name: 'Étoile Tunis TKD', ligue: 'Tunis', season: '2025-2026', athletes_count: 148, medals_total: 34, podium_rate: 23.0, performance_score: 96.4, rank_position: 1, prev_rank: 1 },
  { club_name: 'Académie Sfax', ligue: 'Sfax', season: '2025-2026', athletes_count: 132, medals_total: 28, podium_rate: 21.2, performance_score: 91.7, rank_position: 2, prev_rank: 3 },
  { club_name: 'Sousse Champions', ligue: 'Sousse', season: '2025-2026', athletes_count: 119, medals_total: 24, podium_rate: 20.2, performance_score: 88.2, rank_position: 3, prev_rank: 2 },
  { club_name: 'Bizerte Elite', ligue: 'Nord', season: '2025-2026', athletes_count: 104, medals_total: 19, podium_rate: 18.3, performance_score: 83.5, rank_position: 4, prev_rank: 6 },
  { club_name: 'Nabeul Sport', ligue: 'Cap Bon', season: '2025-2026', athletes_count: 97, medals_total: 16, podium_rate: 16.5, performance_score: 79.8, rank_position: 5, prev_rank: 4 },
  { club_name: 'Monastir TKD', ligue: 'Centre', season: '2025-2026', athletes_count: 88, medals_total: 14, podium_rate: 15.9, performance_score: 76.3, rank_position: 6, prev_rank: 7 },
  { club_name: 'Gafsa Martial', ligue: 'Sud-Ouest', season: '2025-2026', athletes_count: 76, medals_total: 11, podium_rate: 14.5, performance_score: 71.9, rank_position: 7, prev_rank: 5 },
  { club_name: 'Ariana Academy', ligue: 'Tunis', season: '2025-2026', athletes_count: 71, medals_total: 9, podium_rate: 12.7, performance_score: 68.4, rank_position: 8, prev_rank: 8 },
];

const FALLBACK_ATHLETES: AthleteRanking[] = [
  { athlete_name: 'Youssef Ben Ali', club_name: 'Étoile Tunis TKD', category: 'Kyorugi -68kg', season: '2025-2026', total_points: 1240, gold: 4, silver: 2, bronze: 1, competitions_count: 8, rank_position: 1, prev_rank: 2 },
  { athlete_name: 'Mariem Trabelsi', club_name: 'Académie Sfax', category: 'Kyorugi -57kg', season: '2025-2026', total_points: 1180, gold: 3, silver: 3, bronze: 2, competitions_count: 9, rank_position: 2, prev_rank: 1 },
  { athlete_name: 'Khalil Mansouri', club_name: 'Sousse Champions', category: 'Poomsae Senior', season: '2025-2026', total_points: 1090, gold: 3, silver: 2, bronze: 1, competitions_count: 7, rank_position: 3, prev_rank: 4 },
  { athlete_name: 'Sana Bouazizi', club_name: 'Bizerte Elite', category: 'Kyorugi -49kg', season: '2025-2026', total_points: 980, gold: 2, silver: 3, bronze: 2, competitions_count: 8, rank_position: 4, prev_rank: 3 },
  { athlete_name: 'Amine Chaabane', club_name: 'Nabeul Sport', category: 'Kyorugi -80kg', season: '2025-2026', total_points: 920, gold: 2, silver: 2, bronze: 3, competitions_count: 7, rank_position: 5, prev_rank: 6 },
  { athlete_name: 'Rania Jebali', club_name: 'Monastir TKD', category: 'Poomsae Junior', season: '2025-2026', total_points: 870, gold: 2, silver: 2, bronze: 2, competitions_count: 6, rank_position: 6, prev_rank: 5 },
];

const COMPETITION_VOLUME_DATA = [
  { season: '22-23', kyorugi: 11, poomsae: 5, casse: 2, total: 18 },
  { season: '23-24', kyorugi: 13, poomsae: 6, casse: 3, total: 22 },
  { season: '24-25', kyorugi: 16, poomsae: 8, casse: 3, total: 27 },
  { season: '25-26', kyorugi: 18, poomsae: 9, casse: 4, total: 31 },
];

const MEDAL_DISTRIBUTION = [
  { name: 'Or', value: 310, fill: '#f59e0b' },
  { name: 'Argent', value: 310, fill: '#94a3b8' },
  { name: 'Bronze', value: 620, fill: '#b45309' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pct(current: number, previous: number): number {
  if (!previous) return 0;
  return Math.round(((current - previous) / previous) * 100);
}

function RankBadge({ current, prev }: { current: number; prev: number | null }) {
  if (prev === null) return <span className="text-xs text-slate-400">—</span>;
  const diff = prev - current;
  if (diff > 0) return (
    <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600">
      <ArrowUpRight className="w-3 h-3" />+{diff}
    </span>
  );
  if (diff < 0) return (
    <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-red-500">
      <ArrowDownRight className="w-3 h-3" />{diff}
    </span>
  );
  return <span className="text-xs text-slate-400">—</span>;
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

interface KpiCardProps {
  label: string;
  value: string | number;
  delta?: number;
  icon: React.ReactNode;
  accent: string;
}

function KpiCard({ label, value, delta, icon, accent }: KpiCardProps) {
  return (
    <div className={`bg-white rounded-2xl border border-slate-100 p-5 shadow-sm flex flex-col gap-3`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{label}</span>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${accent}`}>
          {icon}
        </div>
      </div>
      <div className="flex items-end justify-between">
        <span className="text-3xl font-bold text-slate-800">{value}</span>
        {delta !== undefined && (
          <span className={`inline-flex items-center gap-1 text-sm font-semibold px-2 py-0.5 rounded-full ${delta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
            {delta >= 0 ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Custom Tooltip ───────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs">
      <p className="font-semibold text-slate-700 mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color }} className="font-medium">
          {p.name}: <span className="text-slate-800">{p.value?.toLocaleString()}</span>
        </p>
      ))}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function MultiSeasonAnalyticsPage() {
  const [snapshots, setSnapshots] = useState<SeasonSnapshot[]>(FALLBACK_SNAPSHOTS);
  const [clubs, setClubs] = useState<ClubRanking[]>(FALLBACK_CLUBS);
  const [athletes, setAthletes] = useState<AthleteRanking[]>(FALLBACK_ATHLETES);
  const [selectedSeason, setSelectedSeason] = useState('2025-2026');
  const [activeTab, setActiveTab] = useState<'overview' | 'clubs' | 'athletes' | 'competitions'>('overview');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const supabase = createClient();

      const { data: snapshotData } = await supabase
        .from('season_analytics_snapshots')
        .select('*')
        .order('season', { ascending: true });

      if (snapshotData && snapshotData.length > 0) {
        setSnapshots(snapshotData);
      }

      const { data: clubData } = await supabase
        .from('season_club_rankings')
        .select('*')
        .eq('season', selectedSeason)
        .order('rank_position', { ascending: true })
        .limit(20);

      if (clubData && clubData.length > 0) {
        setClubs(clubData);
      }

      const { data: athleteData } = await supabase
        .from('season_athlete_rankings')
        .select('*')
        .eq('season', selectedSeason)
        .order('rank_position', { ascending: true })
        .limit(20);

      if (athleteData && athleteData.length > 0) {
        setAthletes(athleteData);
      }
    } catch {
      // use fallback data
    } finally {
      setLoading(false);
    }
  }

  // Derived data
  const currentSnap = snapshots.find(s => s.season === selectedSeason) ?? snapshots[snapshots.length - 1];
  const prevSnap = snapshots[snapshots.findIndex(s => s.season === selectedSeason) - 1];

  const licenseGrowthData = snapshots.map(s => ({
    season: s.season.replace('20', '').replace('-20', '-'),
    total: s.total_licenses,
    new: s.new_licenses,
    renewed: s.renewed_licenses,
  }));

  const clubGrowthData = snapshots.map(s => ({
    season: s.season.replace('20', '').replace('-20', '-'),
    clubs: s.total_clubs,
    athletes: s.total_athletes,
  }));

  const filteredClubs = clubs.filter(c => c.season === selectedSeason);
  const filteredAthletes = athletes.filter(a => a.season === selectedSeason);

  const TABS = [
    { id: 'overview', label: 'Vue d\'ensemble' },
    { id: 'clubs', label: 'Classement Clubs' },
    { id: 'athletes', label: 'Classement Athlètes' },
    { id: 'competitions', label: 'Volume Compétitions' },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Analytique Multi-Saisons</h1>
            <p className="text-sm text-slate-500 mt-0.5">Suivi de la croissance, classements et performances d'une saison à l'autre</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-sm">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={selectedSeason}
                onChange={e => setSelectedSeason(e.target.value)}
                className="text-sm font-medium text-slate-700 bg-transparent outline-none cursor-pointer"
              >
                {SEASONS.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-sm text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard
            label="Licences Totales"
            value={currentSnap?.total_licenses?.toLocaleString() ?? '—'}
            delta={prevSnap ? pct(currentSnap.total_licenses, prevSnap.total_licenses) : undefined}
            icon={<Users className="w-4.5 h-4.5 text-blue-600" />}
            accent="bg-blue-50"
          />
          <KpiCard
            label="Clubs Actifs"
            value={currentSnap?.total_clubs ?? '—'}
            delta={prevSnap ? pct(currentSnap.total_clubs, prevSnap.total_clubs) : undefined}
            icon={<Building2 className="w-4.5 h-4.5 text-violet-600" />}
            accent="bg-violet-50"
          />
          <KpiCard
            label="Compétitions"
            value={currentSnap?.total_competitions ?? '—'}
            delta={prevSnap ? pct(currentSnap.total_competitions, prevSnap.total_competitions) : undefined}
            icon={<Trophy className="w-4.5 h-4.5 text-amber-600" />}
            accent="bg-amber-50"
          />
          <KpiCard
            label="Participants"
            value={currentSnap?.total_participants?.toLocaleString() ?? '—'}
            delta={prevSnap ? pct(currentSnap.total_participants, prevSnap.total_participants) : undefined}
            icon={<Target className="w-4.5 h-4.5 text-emerald-600" />}
            accent="bg-emerald-50"
          />
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-2xl p-1 shadow-sm mb-8 overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 min-w-max px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                activeTab === tab.id
                  ? 'bg-slate-800 text-white shadow'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Overview Tab ── */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* License Growth Chart */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-base font-bold text-slate-800">Croissance des Licences</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Évolution annuelle — nouvelles vs renouvellements</p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />Total</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-emerald-400 inline-block" />Nouvelles</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-slate-300 inline-block" />Renouvellements</span>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={licenseGrowthData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradNew" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="season" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="total" name="Total" stroke="#3b82f6" strokeWidth={2.5} fill="url(#gradTotal)" dot={{ r: 4, fill: '#3b82f6' }} />
                  <Area type="monotone" dataKey="new" name="Nouvelles" stroke="#34d399" strokeWidth={2} fill="url(#gradNew)" dot={{ r: 3, fill: '#34d399' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Two-column row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Clubs & Athletes Growth */}
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h2 className="text-base font-bold text-slate-800 mb-1">Clubs & Athlètes</h2>
                <p className="text-xs text-slate-400 mb-5">Croissance du réseau fédéral</p>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={clubGrowthData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="season" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="clubs" name="Clubs" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="athletes" name="Athlètes" fill="#c4b5fd" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Medal Distribution */}
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h2 className="text-base font-bold text-slate-800 mb-1">Répartition des Médailles</h2>
                <p className="text-xs text-slate-400 mb-5">Saison {selectedSeason}</p>
                <div className="flex items-center gap-6">
                  <ResponsiveContainer width="50%" height={200}>
                    <PieChart>
                      <Pie
                        data={MEDAL_DISTRIBUTION}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={80}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {MEDAL_DISTRIBUTION.map((entry, i) => (
                          <Cell key={i} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex flex-col gap-3">
                    {MEDAL_DISTRIBUTION.map((m, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: m.fill }} />
                        <span className="text-sm text-slate-600">{m.name}</span>
                        <span className="ml-auto text-sm font-bold text-slate-800">{m.value}</span>
                      </div>
                    ))}
                    <div className="border-t border-slate-100 pt-2 mt-1">
                      <div className="flex items-center gap-2">
                        <Award className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-sm text-slate-500">Total</span>
                        <span className="ml-auto text-sm font-bold text-slate-800">
                          {MEDAL_DISTRIBUTION.reduce((a, m) => a + m.value, 0)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Season comparison table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <h2 className="text-base font-bold text-slate-800 mb-5">Comparaison Saisons</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2 pr-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Saison</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Licences</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Nouvelles</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Clubs</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Compétitions</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Participants</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Croissance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshots.map((s, i) => {
                      const prev = snapshots[i - 1];
                      const growth = prev ? pct(s.total_licenses, prev.total_licenses) : null;
                      const isCurrent = s.season === selectedSeason;
                      return (
                        <tr
                          key={s.season}
                          className={`border-b border-slate-50 transition-colors ${isCurrent ? 'bg-blue-50/60' : 'hover:bg-slate-50'}`}
                        >
                          <td className="py-3 pr-4">
                            <span className={`font-semibold ${isCurrent ? 'text-blue-700' : 'text-slate-700'}`}>
                              {s.season}
                            </span>
                            {isCurrent && (
                              <span className="ml-2 text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full font-medium">Actuelle</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-slate-800">{s.total_licenses.toLocaleString()}</td>
                          <td className="py-3 px-3 text-right text-emerald-600 font-medium">+{s.new_licenses.toLocaleString()}</td>
                          <td className="py-3 px-3 text-right text-slate-600">{s.total_clubs}</td>
                          <td className="py-3 px-3 text-right text-slate-600">{s.total_competitions}</td>
                          <td className="py-3 px-3 text-right text-slate-600">{s.total_participants.toLocaleString()}</td>
                          <td className="py-3 px-3 text-right">
                            {growth !== null ? (
                              <span className={`inline-flex items-center gap-0.5 text-xs font-semibold px-2 py-0.5 rounded-full ${growth >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                                {growth >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                {growth >= 0 ? '+' : ''}{growth}%
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Clubs Tab ── */}
        {activeTab === 'clubs' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="text-base font-bold text-slate-800">Classement des Clubs</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Saison {selectedSeason} — Score de performance composite</p>
                </div>
                <span className="text-xs text-slate-500 bg-slate-100 px-3 py-1 rounded-full font-medium">{filteredClubs.length} clubs</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-10">Rang</th>
                      <th className="text-left py-2 pr-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Club</th>
                      <th className="text-left py-2 pr-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Ligue</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Athlètes</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Médailles</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Taux Podium</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Score</th>
                      <th className="text-right py-2 pl-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Évolution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredClubs.map((club) => (
                      <tr key={club.club_name} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                        <td className="py-3 pr-3">
                          <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold ${
                            club.rank_position === 1 ? 'bg-amber-100 text-amber-700' :
                            club.rank_position === 2 ? 'bg-slate-100 text-slate-600' :
                            club.rank_position === 3 ? 'bg-orange-100 text-orange-700': 'bg-slate-50 text-slate-500'
                          }`}>
                            {club.rank_position}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-semibold text-slate-800">{club.club_name}</td>
                        <td className="py-3 pr-4 text-slate-500">{club.ligue}</td>
                        <td className="py-3 px-3 text-right text-slate-700">{club.athletes_count}</td>
                        <td className="py-3 px-3 text-right">
                          <span className="font-semibold text-amber-600">{club.medals_total}</span>
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600">{club.podium_rate.toFixed(1)}%</td>
                        <td className="py-3 px-3 text-right">
                          <span className="font-bold text-slate-800">{club.performance_score.toFixed(1)}</span>
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <RankBadge current={club.rank_position} prev={club.prev_rank} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Club performance bar chart */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <h2 className="text-base font-bold text-slate-800 mb-5">Score de Performance — Top 8 Clubs</h2>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={filteredClubs.slice(0, 8)} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="club_name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={120} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="performance_score" name="Score" radius={[0, 6, 6, 0]}>
                    {filteredClubs.slice(0, 8).map((_, i) => (
                      <Cell key={i} fill={i === 0 ? '#f59e0b' : i === 1 ? '#94a3b8' : i === 2 ? '#b45309' : '#3b82f6'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ── Athletes Tab ── */}
        {activeTab === 'athletes' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="text-base font-bold text-slate-800">Classement des Athlètes</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Saison {selectedSeason} — Points cumulés toutes catégories</p>
                </div>
                <span className="text-xs text-slate-500 bg-slate-100 px-3 py-1 rounded-full font-medium">{filteredAthletes.length} athlètes</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2 pr-3 text-xs font-semibold text-slate-500 uppercase tracking-wider w-10">Rang</th>
                      <th className="text-left py-2 pr-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Athlète</th>
                      <th className="text-left py-2 pr-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Club</th>
                      <th className="text-left py-2 pr-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Catégorie</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Points</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">🥇</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">🥈</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">🥉</th>
                      <th className="text-right py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Compét.</th>
                      <th className="text-right py-2 pl-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Évolution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAthletes.map((a) => (
                      <tr key={a.athlete_name} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                        <td className="py-3 pr-3">
                          <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold ${
                            a.rank_position === 1 ? 'bg-amber-100 text-amber-700' :
                            a.rank_position === 2 ? 'bg-slate-100 text-slate-600' :
                            a.rank_position === 3 ? 'bg-orange-100 text-orange-700': 'bg-slate-50 text-slate-500'
                          }`}>
                            {a.rank_position}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-semibold text-slate-800">{a.athlete_name}</td>
                        <td className="py-3 pr-4 text-slate-500 text-xs">{a.club_name}</td>
                        <td className="py-3 pr-4">
                          <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-medium">{a.category}</span>
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-slate-800">{a.total_points.toLocaleString()}</td>
                        <td className="py-3 px-3 text-right font-semibold text-amber-600">{a.gold}</td>
                        <td className="py-3 px-3 text-right font-semibold text-slate-500">{a.silver}</td>
                        <td className="py-3 px-3 text-right font-semibold text-orange-600">{a.bronze}</td>
                        <td className="py-3 px-3 text-right text-slate-600">{a.competitions_count}</td>
                        <td className="py-3 pl-3 text-right">
                          <RankBadge current={a.rank_position} prev={a.prev_rank} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Points line chart */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <h2 className="text-base font-bold text-slate-800 mb-5">Points — Top 6 Athlètes</h2>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={filteredAthletes.slice(0, 6)} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="athlete_name" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="total_points" name="Points" radius={[6, 6, 0, 0]}>
                    {filteredAthletes.slice(0, 6).map((_, i) => (
                      <Cell key={i} fill={['#f59e0b', '#94a3b8', '#b45309', '#3b82f6', '#8b5cf6', '#10b981'][i]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ── Competitions Tab ── */}
        {activeTab === 'competitions' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <h2 className="text-base font-bold text-slate-800 mb-1">Volume des Compétitions par Saison</h2>
              <p className="text-xs text-slate-400 mb-6">Répartition par discipline — Kyorugi, Poomsae, Cassé</p>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={COMPETITION_VOLUME_DATA} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="season" tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                  <Bar dataKey="kyorugi" name="Kyorugi" fill="#3b82f6" radius={[4, 4, 0, 0]} stackId="a" />
                  <Bar dataKey="poomsae" name="Poomsae" fill="#8b5cf6" radius={[0, 0, 0, 0]} stackId="a" />
                  <Bar dataKey="casse" name="Cassé" fill="#f97316" radius={[4, 4, 0, 0]} stackId="a" />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Competition volume trend */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <h2 className="text-base font-bold text-slate-800 mb-1">Tendance — Total Compétitions</h2>
              <p className="text-xs text-slate-400 mb-6">Progression du nombre total de compétitions organisées</p>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={COMPETITION_VOLUME_DATA} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="season" tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Line
                    type="monotone"
                    dataKey="total"
                    name="Total"
                    stroke="#1e3a5f"
                    strokeWidth={3}
                    dot={{ r: 6, fill: '#1e3a5f', strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 8 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Stats grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {COMPETITION_VOLUME_DATA.map((d) => (
                <div key={d.season} className={`bg-white rounded-2xl border shadow-sm p-5 ${d.season === '25-26' ? 'border-blue-200 bg-blue-50/40' : 'border-slate-100'}`}>
                  <p className="text-xs font-semibold text-slate-500 mb-2">Saison {d.season}</p>
                  <p className="text-3xl font-bold text-slate-800 mb-3">{d.total}</p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-blue-600 font-medium">Kyorugi</span>
                      <span className="font-semibold text-slate-700">{d.kyorugi}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-violet-600 font-medium">Poomsae</span>
                      <span className="font-semibold text-slate-700">{d.poomsae}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-orange-600 font-medium">Cassé</span>
                      <span className="font-semibold text-slate-700">{d.casse}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
