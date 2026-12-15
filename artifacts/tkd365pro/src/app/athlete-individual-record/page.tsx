'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { User, Search, Trophy, Award, BarChart2, TrendingUp, Calendar, Shield, MapPin, ChevronDown, Star, Medal, Target, ArrowUp, ArrowDown, Minus, Filter, Loader2, Activity, Zap, CheckCircle2, Clock, Hash } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis } from 'recharts';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Athlete {
  id: string;
  name: string;
  license_no: string | null;
  club: string | null;
  ligue: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  coach: string | null;
  join_date: string | null;
  profile_photo_url: string | null;
}

interface CompetitionEntry {
  id: string;
  athlete_id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string | null;
  category: string | null;
  result: string | null;
  rank: number | null;
  notes: string | null;
  created_at: string;
}

interface BeltHistoryEntry {
  id: string;
  athlete_id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
  notes: string | null;
  created_at: string;
}

interface LeaderboardEntry {
  id: string;
  athlete_name: string;
  competition_type: string;
  category_name: string;
  age_group: string;
  weight_class: string | null;
  total_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_competitions: number;
  wins: number;
  losses: number;
  win_rate: number;
  rank_position: number;
  previous_rank: number | null;
  rank_delta: number;
  season: string;
  last_competition_date: string | null;
}

interface SeasonRanking {
  id: string;
  athlete_id: string;
  season: string;
  competition_type: string | null;
  total_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_competitions: number;
  rank_position: number | null;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELT_ORDER = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];

const BELT_STYLES: Record<string, { bg: string; text: string; border: string; dot: string; hex: string }> = {
  'Blanche':  { bg: 'bg-slate-100',  text: 'text-slate-700',  border: 'border-slate-300',  dot: 'bg-slate-400',  hex: '#94a3b8' },
  'Jaune':    { bg: 'bg-yellow-100', text: 'text-yellow-700', border: 'border-yellow-300', dot: 'bg-yellow-400', hex: '#facc15' },
  'Orange':   { bg: 'bg-orange-100', text: 'text-orange-700', border: 'border-orange-300', dot: 'bg-orange-500', hex: '#f97316' },
  'Verte':    { bg: 'bg-green-100',  text: 'text-green-700',  border: 'border-green-300',  dot: 'bg-green-500',  hex: '#22c55e' },
  'Bleue':    { bg: 'bg-blue-100',   text: 'text-blue-700',   border: 'border-blue-300',   dot: 'bg-blue-500',   hex: '#3b82f6' },
  'Rouge':    { bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-300',    dot: 'bg-red-500',    hex: '#ef4444' },
  '1er Dan':  { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900',  hex: '#0f172a' },
  '2e Dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900',  hex: '#0f172a' },
  '3e Dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900',  hex: '#0f172a' },
  '4e Dan':   { bg: 'bg-slate-900',  text: 'text-white',      border: 'border-slate-700',  dot: 'bg-slate-900',  hex: '#0f172a' },
  '5e Dan':   { bg: 'bg-slate-900',  text: 'text-yellow-300', border: 'border-yellow-500', dot: 'bg-yellow-400', hex: '#0f172a' },
  '6e Dan':   { bg: 'bg-slate-900',  text: 'text-yellow-300', border: 'border-yellow-500', dot: 'bg-yellow-400', hex: '#0f172a' },
};

const getBeltStyle = (belt: string) =>
  BELT_STYLES[belt] ?? { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', dot: 'bg-slate-400', hex: '#94a3b8' };

const COMP_TYPE_COLORS: Record<string, { bg: string; text: string; hex: string }> = {
  Kyorugi: { bg: 'bg-orange-100', text: 'text-orange-700', hex: '#f97316' },
  Poomsae: { bg: 'bg-purple-100', text: 'text-purple-700', hex: '#8b5cf6' },
  Cassé:   { bg: 'bg-cyan-100',   text: 'text-cyan-700',   hex: '#06b6d4' },
  Autre:   { bg: 'bg-slate-100',  text: 'text-slate-600',  hex: '#64748b' },
};

const getCompTypeStyle = (type: string) =>
  COMP_TYPE_COLORS[type] ?? COMP_TYPE_COLORS['Autre'];

function BeltBadge({ belt, size = 'sm' }: { belt: string; size?: 'xs' | 'sm' | 'md' }) {
  const s = getBeltStyle(belt);
  const cls = size === 'xs' ?'px-1.5 py-0.5 text-[10px]'
    : size === 'md' ?'px-3 py-1.5 text-sm' :'px-2 py-0.5 text-xs';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-600 border ${cls} ${s.bg} ${s.text} ${s.border}`}>
      <span className={`w-2 h-2 rounded-full ${s.dot}`} />
      {belt}
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="text-lg">🥇</span>;
  if (rank === 2) return <span className="text-lg">🥈</span>;
  if (rank === 3) return <span className="text-lg">🥉</span>;
  return (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-600 text-xs font-700">
      {rank}
    </span>
  );
}

const ACTIVE_TAB_CLASSES = 'border-b-2 border-primary-500 text-primary-600 font-700';
const INACTIVE_TAB_CLASSES = 'text-slate-500 hover:text-navy-700 font-500';

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteIndividualRecordPage() {
  const supabase = createClient();
  const { role, isSuperAdmin } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [filteredAthletes, setFilteredAthletes] = useState<Athlete[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loadingAthletes, setLoadingAthletes] = useState(true);
  const [selectedAthlete, setSelectedAthlete] = useState<Athlete | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [competitionEntries, setCompetitionEntries] = useState<CompetitionEntry[]>([]);
  const [beltHistory, setBeltHistory] = useState<BeltHistoryEntry[]>([]);
  const [rankings, setRankings] = useState<LeaderboardEntry[]>([]);
  const [seasonRankings, setSeasonRankings] = useState<SeasonRanking[]>([]);

  const [activeTab, setActiveTab] = useState<'competitions' | 'belt' | 'rankings' | 'stats'>('competitions');
  const [compTypeFilter, setCompTypeFilter] = useState<string>('all');

  const dropdownRef = useRef<HTMLDivElement>(null);

  // ─── Load athletes ──────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      setLoadingAthletes(true);
      const { data } = await supabase
        .from('athletes')
        .select('id, name, license_no, club, ligue, belt, status, age, gender, category, weight, coach, join_date, profile_photo_url')
        .order('name');
      setAthletes(data || []);
      setLoadingAthletes(false);
    }
    load();
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredAthletes(athletes.slice(0, 20));
    } else {
      const q = searchQuery.toLowerCase();
      setFilteredAthletes(
        athletes.filter(a =>
          a.name.toLowerCase().includes(q) ||
          (a.license_no ?? '').toLowerCase().includes(q) ||
          (a.club ?? '').toLowerCase().includes(q)
        ).slice(0, 20)
      );
    }
  }, [searchQuery, athletes]);

  // ─── Load athlete data ──────────────────────────────────────────────────────

  const loadAthleteData = useCallback(async (athlete: Athlete) => {
    setLoadingData(true);
    try {
      const [compRes, beltRes, rankRes, seasonRes] = await Promise.all([
        supabase
          .from('athlete_competition_entries')
          .select('*')
          .eq('athlete_id', athlete.id)
          .order('competition_date', { ascending: false }),
        supabase
          .from('athlete_belt_history')
          .select('*')
          .eq('athlete_id', athlete.id)
          .order('exam_date', { ascending: true }),
        supabase
          .from('historical_leaderboard')
          .select('*')
          .or(`athlete_id.eq.${athlete.id},athlete_name.ilike.%${athlete.name}%`)
          .order('rank_position', { ascending: true }),
        supabase
          .from('season_athlete_rankings')
          .select('*')
          .eq('athlete_name', athlete.name ?? '')
          .order('season', { ascending: false }),
      ]);
      setCompetitionEntries((compRes.data || []) as CompetitionEntry[]);
      setBeltHistory((beltRes.data || []) as BeltHistoryEntry[]);
      setRankings((rankRes.data || []) as LeaderboardEntry[]);
      setSeasonRankings((seasonRes.data || []) as SeasonRanking[]);
    } catch {
      // silent
    } finally {
      setLoadingData(false);
    }
  }, [supabase]);

  function selectAthlete(athlete: Athlete) {
    setSelectedAthlete(athlete);
    setSearchQuery(athlete.name);
    setShowDropdown(false);
    setActiveTab('competitions');
    setCompTypeFilter('all');
    loadAthleteData(athlete);
  }

  // ─── Computed stats ─────────────────────────────────────────────────────────

  const totalComps = competitionEntries.length;
  const gold = competitionEntries.filter(e => e.rank === 1).length;
  const silver = competitionEntries.filter(e => e.rank === 2).length;
  const bronze = competitionEntries.filter(e => e.rank === 3).length;
  const podiums = gold + silver + bronze;
  const podiumRate = totalComps > 0 ? Math.round((podiums / totalComps) * 100) : 0;

  const totalPoints = rankings.reduce((s, r) => s + r.total_points, 0);
  const totalWins = rankings.reduce((s, r) => s + r.wins, 0);
  const totalLosses = rankings.reduce((s, r) => s + r.losses, 0);
  const avgWinRate = rankings.length > 0
    ? Math.round(rankings.reduce((s, r) => s + Number(r.win_rate), 0) / rankings.length)
    : 0;

  const currentBeltIdx = selectedAthlete?.belt ? BELT_ORDER.indexOf(selectedAthlete.belt) : -1;

  const compTypes = ['all', ...Array.from(new Set(competitionEntries.map(e => e.competition_type || 'Autre')))];
  const filteredEntries = compTypeFilter === 'all'
    ? competitionEntries
    : competitionEntries.filter(e => (e.competition_type || 'Autre') === compTypeFilter);

  // Chart: competitions by year
  const compByYear = competitionEntries.reduce<Record<string, { total: number; podium: number }>>((acc, e) => {
    const year = e.competition_date ? new Date(e.competition_date).getFullYear().toString() : 'N/A';
    if (!acc[year]) acc[year] = { total: 0, podium: 0 };
    acc[year].total++;
    if (e.rank && e.rank <= 3) acc[year].podium++;
    return acc;
  }, {});
  const compChartData = Object.entries(compByYear)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, val]) => ({ year, ...val }));

  // Chart: medals breakdown
  const medalData = [
    { name: 'Or', value: gold, fill: '#f59e0b' },
    { name: 'Argent', value: silver, fill: '#94a3b8' },
    { name: 'Bronze', value: bronze, fill: '#c2773a' },
  ];

  // Radar chart for performance profile
  const radarData = [
    { subject: 'Compétitions', value: Math.min(100, totalComps * 5) },
    { subject: 'Podiums', value: podiumRate },
    { subject: 'Victoires', value: avgWinRate },
    { subject: 'Points', value: Math.min(100, totalPoints / 10) },
    { subject: 'Médailles', value: Math.min(100, (gold * 3 + silver * 2 + bronze) * 5) },
    { subject: 'Ceinture', value: currentBeltIdx >= 0 ? Math.round((currentBeltIdx / (BELT_ORDER.length - 1)) * 100) : 0 },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* ── Page Header ── */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <h1 className="text-xl font-700 text-navy-900 flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary-50 border border-primary-100">
                  <User size={18} className="text-primary-600" />
                </div>
                Fiche Individuelle Athlète
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Historique compétitions · Progression ceintures · Classements · Statistiques de performance
              </p>
            </div>

            {/* Athlete search */}
            <div className="relative w-full sm:w-80" ref={dropdownRef}>
              <div className="flex items-center gap-2 px-3 py-2.5 bg-white border border-slate-200 rounded-xl shadow-sm focus-within:border-primary-400 focus-within:ring-2 focus-within:ring-primary-100 transition-all">
                <Search size={15} className="text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Nom, licence ou club…"
                  value={searchQuery}
                  onChange={e => { setSearchQuery(e.target.value); setShowDropdown(true); }}
                  onFocus={() => setShowDropdown(true)}
                  className="flex-1 text-sm text-navy-800 placeholder-slate-400 bg-transparent outline-none"
                />
                {loadingAthletes && <Loader2 size={13} className="animate-spin text-slate-400 shrink-0" />}
                {!loadingAthletes && <ChevronDown size={13} className="text-slate-400 shrink-0" />}
              </div>

              {showDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-72 overflow-y-auto">
                  {filteredAthletes.length === 0 ? (
                    <div className="px-4 py-4 text-sm text-slate-400 text-center">Aucun athlète trouvé</div>
                  ) : (
                    filteredAthletes.map(a => (
                      <button
                        key={a.id}
                        onClick={() => selectAthlete(a)}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-600 text-navy-800 truncate">{a.name}</p>
                            <p className="text-xs text-slate-500 truncate">{a.license_no ?? '—'} · {a.club ?? '—'}</p>
                          </div>
                          {a.belt && <BeltBadge belt={a.belt} size="xs" />}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {!selectedAthlete ? (
          /* ── Empty state ── */
          <div className="flex flex-col items-center justify-center py-28 text-center">
            <div className="w-20 h-20 rounded-2xl bg-slate-100 flex items-center justify-center mb-5">
              <User size={36} className="text-slate-300" />
            </div>
            <h2 className="text-lg font-700 text-navy-800 mb-2">Sélectionnez un athlète</h2>
            <p className="text-sm text-slate-500 max-w-sm">
              Utilisez la barre de recherche pour afficher la fiche individuelle d'un athlète avec son historique complet.
            </p>
          </div>
        ) : loadingData ? (
          <div className="flex items-center justify-center py-28">
            <Loader2 className="animate-spin text-primary-500" size={32} />
          </div>
        ) : (
          <div className="space-y-5">

            {/* ── Identity Card ── */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-gradient-to-r from-navy-900 via-navy-800 to-navy-700 px-6 py-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  {/* Avatar */}
                  <div className="shrink-0">
                    {selectedAthlete.profile_photo_url ? (
                      <img
                        src={selectedAthlete.profile_photo_url}
                        alt={`Photo de profil de ${selectedAthlete.name}`}
                        className="w-16 h-16 rounded-2xl object-cover border-2 border-white/20"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-white/10 border-2 border-white/20 flex items-center justify-center text-white text-2xl font-700">
                        {selectedAthlete.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <h2 className="text-xl font-700 text-white">{selectedAthlete.name}</h2>
                      {selectedAthlete.belt && <BeltBadge belt={selectedAthlete.belt} size="sm" />}
                      {selectedAthlete.status && (
                        <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${
                          selectedAthlete.status === 'actif' || selectedAthlete.status === 'active'
                            ? 'bg-green-500/20 text-green-300 border-green-500/30' :'bg-white/10 text-white/60 border-white/20'
                        }`}>
                          {selectedAthlete.status === 'actif' || selectedAthlete.status === 'active' ? 'Actif' : selectedAthlete.status}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/70">
                      {selectedAthlete.license_no && (
                        <span className="flex items-center gap-1"><Shield size={11} />{selectedAthlete.license_no}</span>
                      )}
                      {selectedAthlete.club && (
                        <span className="flex items-center gap-1"><MapPin size={11} />{selectedAthlete.club}</span>
                      )}
                      {selectedAthlete.ligue && <span>{selectedAthlete.ligue}</span>}
                      {selectedAthlete.age && <span>{selectedAthlete.age} ans</span>}
                      {selectedAthlete.gender && <span>{selectedAthlete.gender}</span>}
                      {selectedAthlete.weight && <span>{selectedAthlete.weight} kg</span>}
                      {selectedAthlete.category && <span>{selectedAthlete.category}</span>}
                      {selectedAthlete.coach && <span>Coach : {selectedAthlete.coach}</span>}
                    </div>
                  </div>

                  {/* KPI pills */}
                  <div className="flex flex-wrap gap-3 shrink-0">
                    {[
                      { label: 'Compétitions', value: totalComps, icon: Trophy },
                      { label: 'Podiums', value: podiums, icon: Medal },
                      { label: 'Points', value: totalPoints, icon: Star },
                    ].map(kpi => (
                      <div key={kpi.label} className="text-center px-4 py-2.5 bg-white/10 rounded-xl border border-white/20 min-w-[72px]">
                        <p className="text-xl font-700 text-white">{kpi.value}</p>
                        <p className="text-[10px] text-white/60 mt-0.5">{kpi.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Tabs ── */}
              <div className="flex border-b border-slate-200 px-6 overflow-x-auto">
                {([
                  { key: 'competitions', label: 'Compétitions', icon: Trophy },
                  { key: 'belt', label: 'Ceintures', icon: Award },
                  { key: 'rankings', label: 'Classements', icon: BarChart2 },
                  { key: 'stats', label: 'Statistiques', icon: Activity },
                ] as const).map(tab => (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex items-center gap-1.5 px-4 py-3.5 text-sm whitespace-nowrap transition-colors ${
                      activeTab === tab.key ? ACTIVE_TAB_CLASSES : INACTIVE_TAB_CLASSES
                    }`}
                  >
                    <tab.icon size={14} />
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* ── Tab Content ── */}

            {/* COMPETITIONS TAB */}
            {activeTab === 'competitions' && (
              <div className="space-y-4">
                {/* Summary row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Total compétitions', value: totalComps, color: 'text-navy-800', bg: 'bg-white' },
                    { label: 'Médailles or', value: gold, color: 'text-amber-600', bg: 'bg-amber-50' },
                    { label: 'Médailles argent', value: silver, color: 'text-slate-600', bg: 'bg-slate-50' },
                    { label: 'Médailles bronze', value: bronze, color: 'text-orange-600', bg: 'bg-orange-50' },
                  ].map(stat => (
                    <div key={stat.label} className={`${stat.bg} rounded-xl border border-slate-200 p-4 text-center shadow-sm`}>
                      <p className={`text-2xl font-700 ${stat.color}`}>{stat.value}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{stat.label}</p>
                    </div>
                  ))}
                </div>

                {/* Filter + list */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-orange-100"><Trophy size={14} className="text-orange-600" /></div>
                      <h3 className="text-sm font-700 text-navy-800">Historique des Compétitions</h3>
                      <span className="text-xs text-slate-400">({filteredEntries.length})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Filter size={13} className="text-slate-400" />
                      <div className="flex gap-1 flex-wrap">
                        {compTypes.map(type => (
                          <button
                            key={type}
                            onClick={() => setCompTypeFilter(type)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-600 transition-colors ${
                              compTypeFilter === type
                                ? 'bg-primary-500 text-white' :'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {type === 'all' ? 'Tous' : type}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {filteredEntries.length === 0 ? (
                    <div className="text-center py-12 text-sm text-slate-400">
                      <Trophy size={28} className="mx-auto mb-3 text-slate-200" />
                      Aucune compétition enregistrée
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {filteredEntries.map(entry => {
                        const typeStyle = getCompTypeStyle(entry.competition_type || 'Autre');
                        return (
                          <div key={entry.id} className="px-5 py-3.5 hover:bg-slate-50 transition-colors">
                            <div className="flex items-start gap-3">
                              {/* Rank */}
                              <div className="shrink-0 pt-0.5">
                                {entry.rank ? (
                                  <RankBadge rank={entry.rank} />
                                ) : (
                                  <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center">
                                    <Minus size={12} className="text-slate-400" />
                                  </div>
                                )}
                              </div>

                              {/* Content */}
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 mb-0.5">
                                  <p className="text-sm font-600 text-navy-800">{entry.competition_name}</p>
                                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-600 ${typeStyle.bg} ${typeStyle.text}`}>
                                    {entry.competition_type || 'Autre'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                                  {entry.competition_date && (
                                    <span className="flex items-center gap-1">
                                      <Calendar size={10} />
                                      {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(entry.competition_date))}
                                    </span>
                                  )}
                                  {entry.category && <span>{entry.category}</span>}
                                  {entry.result && (
                                    <span className={`font-600 ${
                                      entry.result.toLowerCase().includes('victoire') || entry.result.toLowerCase().includes('1er')
                                        ? 'text-green-600' : entry.result.toLowerCase().includes('défaite')
                                        ? 'text-red-500' :'text-slate-600'
                                    }`}>
                                      {entry.result}
                                    </span>
                                  )}
                                </div>
                                {entry.notes && (
                                  <p className="text-xs text-slate-400 mt-0.5 italic">{entry.notes}</p>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Competitions chart */}
                {compChartData.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                    <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-blue-100"><BarChart2 size={14} className="text-blue-600" /></div>
                      Compétitions par Année
                    </h3>
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={compChartData} barSize={20} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                          <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }}
                            formatter={(v: number, name: string) => [v, name === 'total' ? 'Total' : 'Podiums']}
                          />
                          <Bar dataKey="total" fill="#6366f1" radius={[4, 4, 0, 0]} name="total" />
                          <Bar dataKey="podium" fill="#f59e0b" radius={[4, 4, 0, 0]} name="podium" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex items-center gap-4 mt-2 justify-center text-xs text-slate-500">
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-indigo-500 inline-block" />Total</span>
                      <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-400 inline-block" />Podiums</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* BELT PROGRESSION TAB */}
            {activeTab === 'belt' && (
              <div className="space-y-4">
                {/* Belt progression visual */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                  <h3 className="text-sm font-700 text-navy-800 mb-5 flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-amber-100"><Award size={14} className="text-amber-600" /></div>
                    Progression des Ceintures
                  </h3>

                  {/* Visual belt track */}
                  <div className="flex items-end gap-1 flex-wrap mb-6">
                    {BELT_ORDER.map((belt, idx) => {
                      const achieved = currentBeltIdx >= idx;
                      const isCurrent = currentBeltIdx === idx;
                      const s = getBeltStyle(belt);
                      return (
                        <React.Fragment key={belt}>
                          <div className={`flex flex-col items-center gap-1.5 transition-all ${isCurrent ? 'scale-110' : ''}`}>
                            <div className={`relative w-8 h-8 rounded-full border-2 flex items-center justify-center transition-all ${
                              achieved
                                ? `${s.dot} border-transparent shadow-sm`
                                : 'bg-slate-100 border-slate-200'
                            }`}>
                              {isCurrent && <Star size={12} className="text-white fill-white" />}
                              {achieved && !isCurrent && <CheckCircle2 size={12} className="text-white" />}
                            </div>
                            <span className={`text-[9px] font-500 text-center leading-tight ${achieved ? 'text-navy-700' : 'text-slate-400'}`} style={{ maxWidth: 36 }}>
                              {belt.replace('er ', '').replace('e ', '')}
                            </span>
                          </div>
                          {idx < BELT_ORDER.length - 1 && (
                            <div className={`flex-1 h-0.5 mb-6 min-w-[6px] rounded-full ${idx < currentBeltIdx ? 'bg-primary-400' : 'bg-slate-200'}`} />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {/* Current belt highlight */}
                  {selectedAthlete.belt && (
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${getBeltStyle(selectedAthlete.belt).dot}`}>
                        <Award size={18} className="text-white" />
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Ceinture actuelle</p>
                        <BeltBadge belt={selectedAthlete.belt} size="md" />
                      </div>
                      <div className="ml-auto text-right">
                        <p className="text-xs text-slate-500">Niveau</p>
                        <p className="text-sm font-700 text-navy-800">{currentBeltIdx + 1} / {BELT_ORDER.length}</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Belt history list */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-amber-100"><Clock size={14} className="text-amber-600" /></div>
                      <h3 className="text-sm font-700 text-navy-800">Historique des Passages</h3>
                    </div>
                    <span className="text-xs text-slate-400">{beltHistory.length} entrée{beltHistory.length !== 1 ? 's' : ''}</span>
                  </div>

                  {beltHistory.length === 0 ? (
                    <div className="text-center py-12 text-sm text-slate-400">
                      <Award size={28} className="mx-auto mb-3 text-slate-200" />
                      Aucun historique de ceinture enregistré
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {beltHistory.map((entry, idx) => {
                        const s = getBeltStyle(entry.belt);
                        const prevBelt = idx < beltHistory.length - 1 ? beltHistory[idx + 1].belt : null;
                        return (
                          <div key={entry.id} className="px-5 py-4 hover:bg-slate-50 transition-colors">
                            <div className="flex items-start gap-3">
                              <div className={`w-3 h-3 rounded-full mt-1.5 shrink-0 ${s.dot}`} />
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 mb-1">
                                  {prevBelt && (
                                    <>
                                      <BeltBadge belt={prevBelt} size="xs" />
                                      <span className="text-slate-300 text-xs">→</span>
                                    </>
                                  )}
                                  <BeltBadge belt={entry.belt} size="xs" />
                                </div>
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                                  {entry.exam_date && (
                                    <span className="flex items-center gap-1">
                                      <Calendar size={10} />
                                      {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(entry.exam_date))}
                                    </span>
                                  )}
                                  {entry.certified_by && <span>Certifié par : {entry.certified_by}</span>}
                                </div>
                                {entry.notes && (
                                  <p className="text-xs text-slate-400 mt-0.5 italic">{entry.notes}</p>
                                )}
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

            {/* RANKINGS TAB */}
            {activeTab === 'rankings' && (
              <div className="space-y-4">
                {/* Rankings summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Points totaux', value: totalPoints, color: 'text-primary-600', bg: 'bg-primary-50' },
                    { label: 'Victoires', value: totalWins, color: 'text-green-600', bg: 'bg-green-50' },
                    { label: 'Défaites', value: totalLosses, color: 'text-red-500', bg: 'bg-red-50' },
                    { label: 'Taux victoires', value: `${avgWinRate}%`, color: 'text-navy-700', bg: 'bg-slate-50' },
                  ].map(stat => (
                    <div key={stat.label} className={`${stat.bg} rounded-xl border border-slate-200 p-4 text-center shadow-sm`}>
                      <p className={`text-2xl font-700 ${stat.color}`}>{stat.value}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{stat.label}</p>
                    </div>
                  ))}
                </div>

                {/* Historical leaderboard */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-yellow-100"><Trophy size={14} className="text-yellow-600" /></div>
                      <h3 className="text-sm font-700 text-navy-800">Classements Historiques</h3>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>🥇 {rankings.reduce((s, r) => s + r.gold_medals, 0)}</span>
                      <span>🥈 {rankings.reduce((s, r) => s + r.silver_medals, 0)}</span>
                      <span>🥉 {rankings.reduce((s, r) => s + r.bronze_medals, 0)}</span>
                    </div>
                  </div>

                  {rankings.length === 0 ? (
                    <div className="text-center py-12 text-sm text-slate-400">
                      <BarChart2 size={28} className="mx-auto mb-3 text-slate-200" />
                      Aucun classement enregistré
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {rankings.map(r => {
                        const typeStyle = getCompTypeStyle(r.competition_type);
                        const delta = r.rank_delta;
                        return (
                          <div key={r.id} className="px-5 py-4 hover:bg-slate-50 transition-colors">
                            <div className="flex items-start gap-3">
                              {/* Rank */}
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-700 text-sm shrink-0 ${
                                r.rank_position === 1 ? 'bg-amber-100 text-amber-700' :
                                r.rank_position === 2 ? 'bg-slate-200 text-slate-700' :
                                r.rank_position === 3 ? 'bg-orange-100 text-orange-700': 'bg-navy-100 text-navy-700'
                              }`}>
                                #{r.rank_position}
                              </div>

                              {/* Details */}
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 mb-0.5">
                                  <p className="text-sm font-600 text-navy-800">{r.category_name}</p>
                                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-600 ${typeStyle.bg} ${typeStyle.text}`}>
                                    {r.competition_type === 'Cassé' ? 'Casse' : r.competition_type}
                                  </span>
                                  <span className="text-xs text-slate-400">{r.season}</span>
                                </div>
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                                  <span>{r.age_group}</span>
                                  {r.weight_class && <span>{r.weight_class}</span>}
                                  <span className="text-green-600 font-600">{r.wins}V</span>
                                  <span className="text-red-500 font-600">{r.losses}D</span>
                                  <span>{Number(r.win_rate).toFixed(0)}% victoires</span>
                                  {r.last_competition_date && (
                                    <span className="flex items-center gap-1">
                                      <Calendar size={10} />
                                      {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(r.last_competition_date))}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                                  {r.gold_medals > 0 && <span className="text-xs">🥇 {r.gold_medals}</span>}
                                  {r.silver_medals > 0 && <span className="text-xs">🥈 {r.silver_medals}</span>}
                                  {r.bronze_medals > 0 && <span className="text-xs">🥉 {r.bronze_medals}</span>}
                                </div>
                              </div>

                              {/* Points + delta */}
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span className="text-base font-700 text-navy-800">{r.total_points} pts</span>
                                {delta !== 0 && (
                                  <span className={`text-[10px] font-600 flex items-center gap-0.5 ${delta < 0 ? 'text-green-600' : 'text-red-500'}`}>
                                    {delta < 0 ? <ArrowUp size={9} /> : <ArrowDown size={9} />}
                                    {Math.abs(delta)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Season rankings */}
                {seasonRankings.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-blue-100"><TrendingUp size={14} className="text-blue-600" /></div>
                      <h3 className="text-sm font-700 text-navy-800">Classements par Saison</h3>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {seasonRankings.map(sr => (
                        <div key={sr.id} className="px-5 py-3.5 hover:bg-slate-50 transition-colors">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-primary-50 border border-primary-100 flex items-center justify-center shrink-0">
                              <Hash size={14} className="text-primary-600" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-600 text-navy-800">Saison {sr.season}</p>
                                {sr.competition_type && (
                                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-600 ${getCompTypeStyle(sr.competition_type).bg} ${getCompTypeStyle(sr.competition_type).text}`}>
                                    {sr.competition_type}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                                <span>{sr.total_competitions} compét.</span>
                                <span className="font-600 text-navy-700">{sr.total_points} pts</span>
                                {sr.gold_medals > 0 && <span>🥇 {sr.gold_medals}</span>}
                                {sr.silver_medals > 0 && <span>🥈 {sr.silver_medals}</span>}
                                {sr.bronze_medals > 0 && <span>🥉 {sr.bronze_medals}</span>}
                              </div>
                            </div>
                            {sr.rank_position && (
                              <div className="text-right shrink-0">
                                <p className="text-lg font-700 text-navy-800">#{sr.rank_position}</p>
                                <p className="text-[10px] text-slate-400">Rang</p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STATS TAB */}
            {activeTab === 'stats' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Performance radar */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                    <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-purple-100"><Zap size={14} className="text-purple-600" /></div>
                      Profil de Performance
                    </h3>
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={radarData}>
                          <PolarGrid stroke="#e2e8f0" />
                          <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: '#64748b' }} />
                          <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                          <Radar name="Athlète" dataKey="value" stroke="#6366f1" fill="#6366f1" fillOpacity={0.2} strokeWidth={2} />
                          <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Medal breakdown */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                    <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-yellow-100"><Medal size={14} className="text-yellow-600" /></div>
                      Palmarès
                    </h3>
                    <div className="space-y-3">
                      {medalData.map(m => (
                        <div key={m.name} className="flex items-center gap-3">
                          <span className="text-sm font-600 text-slate-600 w-14">{m.name}</span>
                          <div className="flex-1 bg-slate-100 rounded-full h-3 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: totalComps > 0 ? `${(m.value / totalComps) * 100}%` : '0%',
                                backgroundColor: m.fill,
                              }}
                            />
                          </div>
                          <span className="text-sm font-700 text-navy-800 w-6 text-right">{m.value}</span>
                        </div>
                      ))}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span>Taux de podium</span>
                        <span className="font-700 text-navy-700">{podiumRate}%</span>
                      </div>
                    </div>

                    {/* Competition type breakdown */}
                    {competitionEntries.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-slate-100">
                        <p className="text-xs font-600 text-slate-500 mb-2">Par discipline</p>
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(
                            competitionEntries.reduce<Record<string, number>>((acc, e) => {
                              const t = e.competition_type || 'Autre';
                              acc[t] = (acc[t] || 0) + 1;
                              return acc;
                            }, {})
                          ).map(([type, count]) => {
                            const s = getCompTypeStyle(type);
                            return (
                              <div key={type} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 ${s.bg}`}>
                                <span className={`text-xs font-600 ${s.text}`}>{type === 'Cassé' ? 'Casse' : type}</span>
                                <span className="text-xs font-700 text-navy-700">{count}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Key stats grid */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 lg:col-span-2">
                    <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-green-100"><Target size={14} className="text-green-600" /></div>
                      Indicateurs Clés
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {[
                        { label: 'Compétitions', value: totalComps, icon: '🏆' },
                        { label: 'Podiums', value: podiums, icon: '🎖️' },
                        { label: 'Taux podium', value: `${podiumRate}%`, icon: '📊' },
                        { label: 'Victoires', value: totalWins, icon: '✅' },
                        { label: 'Défaites', value: totalLosses, icon: '❌' },
                        { label: 'Moy. victoires', value: `${avgWinRate}%`, icon: '📈' },
                      ].map(stat => (
                        <div key={stat.label} className="text-center p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="text-xl mb-1">{stat.icon}</div>
                          <p className="text-lg font-700 text-navy-800">{stat.value}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">{stat.label}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}
      </div>

      {/* Click outside to close dropdown */}
      {showDropdown && (
        <div className="fixed inset-0 z-40" onClick={() => setShowDropdown(false)} />
      )}
    </div>
  );
}
