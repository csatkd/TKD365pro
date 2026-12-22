'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { getAnnualSeasonOptions, getCurrentSeasonYear, getSeasonOptionLabel, LEGACY_SEASON_ARCHIVE_KEYS, useCurrentSeasonYear } from '@/lib/annualSeason';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { Trophy, Medal, TrendingUp, Minus, Search, Filter, RefreshCw, Download, ChevronDown, ArrowUp, ArrowDown, BarChart2, Star, Award, Target, Users, Zap, Calendar } from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
interface RankingEntry {
  id: string;
  athlete_name: string;
  club_name: string | null;
  ligue_name: string | null;
  belt_level: string;
  category_name: string;
  competition_type: string;
  gender: string;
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

// ─── Constants ────────────────────────────────────────────────────────────────
const COMP_TYPES = ['Tous', 'Kyorugi', 'Poomsae', 'Casse'];
const AGE_GROUPS = ['Tous', 'Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
const BELT_LEVELS = [
  'Tous',
  'Ceinture Blanche',
  'Ceinture Jaune',
  'Ceinture Verte',
  'Ceinture Bleue',
  'Ceinture Rouge',
  'Ceinture Noire 1er Dan',
  'Ceinture Noire 2e Dan',
  'Ceinture Noire 3e Dan',
];
const GENDERS = ['Tous', 'Hommes', 'Femmes'];
const COMP_TYPE_COLORS: Record<string, string> = {
  Kyorugi: 'bg-red-100 text-red-700 border-red-200',
  Poomsae: 'bg-violet-100 text-violet-700 border-violet-200',
  Casse: 'bg-amber-100 text-amber-700 border-amber-200',
  Tous: 'bg-slate-100 text-slate-600 border-slate-200',
};

const BELT_COLORS: Record<string, string> = {
  'Ceinture Blanche': 'bg-white text-slate-600 border-slate-300',
  'Ceinture Jaune': 'bg-yellow-50 text-yellow-700 border-yellow-300',
  'Ceinture Verte': 'bg-green-50 text-green-700 border-green-300',
  'Ceinture Bleue': 'bg-blue-50 text-blue-700 border-blue-300',
  'Ceinture Rouge': 'bg-red-50 text-red-700 border-red-300',
  'Ceinture Noire 1er Dan': 'bg-slate-900 text-white border-slate-700',
  'Ceinture Noire 2e Dan': 'bg-slate-900 text-white border-slate-700',
  'Ceinture Noire 3e Dan': 'bg-slate-900 text-white border-slate-700',
};

// ─── Seasonal trend data (loaded from Supabase) ───────────────────────────────
const SEASONAL_TRENDS: Array<{ month: string; kyorugi: number; poomsae: number; casse: number }> = [];

const WIN_RATE_TREND: Array<{ month: string; kyorugi: number; poomsae: number; casse: number }> = [];

// ─── Sub-components ───────────────────────────────────────────────────────────
function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-0.5 text-slate-400 text-xs"><Minus className="w-3 h-3" /></span>;
  if (delta > 0) return <span className="flex items-center gap-0.5 text-emerald-600 text-xs font-semibold"><ArrowUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-0.5 text-red-500 text-xs font-semibold"><ArrowDown className="w-3 h-3" />{delta}</span>;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-yellow-50 border-2 border-yellow-300">🥇</div>;
  if (rank === 2) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-slate-50 border-2 border-slate-300">🥈</div>;
  if (rank === 3) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-orange-50 border-2 border-orange-300">🥉</div>;
  return (
    <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold bg-slate-100 text-slate-600 border border-slate-200">
      {rank}
    </div>
  );
}

function WinRateBar({ rate }: { rate: number }) {
  const color = rate >= 70 ? 'bg-emerald-500' : rate >= 50 ? 'bg-amber-500' : 'bg-red-400';
  return (
    <div className="flex items-center gap-2 min-w-[100px]">
      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(rate, 100)}%` }} />
      </div>
      <span className="text-xs font-semibold text-slate-700 w-10 text-right">{Number(rate).toFixed(1)}%</span>
    </div>
  );
}

function MedalCount({ gold, silver, bronze }: { gold: number; silver: number; bronze: number }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="flex items-center gap-0.5"><span>🥇</span><span className="font-bold text-yellow-700">{gold}</span></span>
      <span className="flex items-center gap-0.5"><span>🥈</span><span className="font-bold text-slate-600">{silver}</span></span>
      <span className="flex items-center gap-0.5"><span>🥉</span><span className="font-bold text-orange-700">{bronze}</span></span>
    </div>
  );
}

function SelectFilter({
  label, value, options, onChange,
}: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</label>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="appearance-none w-full pl-3 pr-8 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 cursor-pointer"
        >
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function FederationRankingsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  const [entries, setEntries] = useState<RankingEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'rankings' | 'trends'>('rankings');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Filters
  const currentSeasonYear = useCurrentSeasonYear();
  const seasonOptions = [...getAnnualSeasonOptions(currentSeasonYear), ...LEGACY_SEASON_ARCHIVE_KEYS];
  const previousCurrentSeasonYear = useRef(currentSeasonYear);
  const [season, setSeason] = useState(() => String(getCurrentSeasonYear()));
  const [compType, setCompType] = useState('Tous');
  const [ageGroup, setAgeGroup] = useState('Tous');
  const [beltLevel, setBeltLevel] = useState('Tous');
  const [gender, setGender] = useState('Tous');

  useEffect(() => {
    const previousYear = String(previousCurrentSeasonYear.current);
    setSeason((selected) => selected === previousYear ? String(currentSeasonYear) : selected);
    previousCurrentSeasonYear.current = currentSeasonYear;
  }, [currentSeasonYear]);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchRankings = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('historical_leaderboard')
        .select('*')
        .eq('season', season)
        .order('rank_position', { ascending: true })
        .limit(300);

      if (compType !== 'Tous') query = query.eq('competition_type', compType);
      if (ageGroup !== 'Tous') query = query.eq('age_group', ageGroup);
      if (beltLevel !== 'Tous') query = query.eq('belt_level', beltLevel);
      if (gender !== 'Tous') query = query.eq('gender', gender);

      const { data, error } = await query;
      if (error) throw error;
      setEntries((data ?? []) as RankingEntry[]);
    } catch {
      addToast('Erreur lors du chargement des classements', 'error');
    } finally {
      setLoading(false);
    }
  }, [season, compType, ageGroup, beltLevel, gender]);

  useEffect(() => { fetchRankings(); }, [fetchRankings]);

  // ── Filtered ───────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return entries;
    const q = searchQuery.toLowerCase();
    return entries.filter(
      (e) =>
        e.athlete_name.toLowerCase().includes(q) ||
        (e.club_name ?? '').toLowerCase().includes(q) ||
        (e.ligue_name ?? '').toLowerCase().includes(q) ||
        e.category_name.toLowerCase().includes(q)
    );
  }, [entries, searchQuery]);

  // ── KPI Summary ────────────────────────────────────────────────────────────
  const kpis = useMemo(() => {
    const totalGold = filtered.reduce((s, e) => s + e.gold_medals, 0);
    const totalSilver = filtered.reduce((s, e) => s + e.silver_medals, 0);
    const totalBronze = filtered.reduce((s, e) => s + e.bronze_medals, 0);
    const avgWinRate = filtered.length > 0
      ? filtered.reduce((s, e) => s + Number(e.win_rate), 0) / filtered.length
      : 0;
    const totalAthletes = filtered.length;
    const totalComps = filtered.reduce((s, e) => s + e.total_competitions, 0);
    return { totalGold, totalSilver, totalBronze, avgWinRate, totalAthletes, totalComps };
  }, [filtered]);

  // ── Medal distribution by comp type ───────────────────────────────────────
  const medalByType = useMemo(() => {
    const map: Record<string, { gold: number; silver: number; bronze: number }> = {};
    entries.forEach((e) => {
      if (!map[e.competition_type]) map[e.competition_type] = { gold: 0, silver: 0, bronze: 0 };
      map[e.competition_type].gold += e.gold_medals;
      map[e.competition_type].silver += e.silver_medals;
      map[e.competition_type].bronze += e.bronze_medals;
    });
    return Object.entries(map).map(([type, medals]) => ({ type, ...medals }));
  }, [entries]);

  // ── Export ─────────────────────────────────────────────────────────────────
  const handleExport = () => {
    const lines: string[] = [
      `CLASSEMENTS FÉDÉRAUX — ${COUNTRY_PROFILE.federation.name.toUpperCase()}`,
      `Saison: ${season} | Type: ${compType} | Âge: ${ageGroup} | Ceinture: ${beltLevel} | Genre: ${gender}`,
      '='.repeat(110),
      '',
      'Rang'.padEnd(6) + 'Athlète'.padEnd(28) + 'Club'.padEnd(24) + 'Type'.padEnd(12) + 'Catégorie'.padEnd(22) + 'Pts'.padEnd(6) + 'Or'.padEnd(5) + 'Ar'.padEnd(5) + 'Br'.padEnd(5) + 'Win%',
      '-'.repeat(110),
    ];
    filtered.forEach((e) => {
      lines.push(
        String(e.rank_position).padEnd(6) +
        e.athlete_name.padEnd(28) +
        (e.club_name ?? '—').padEnd(24) +
        e.competition_type.padEnd(12) +
        e.category_name.padEnd(22) +
        String(e.total_points).padEnd(6) +
        String(e.gold_medals).padEnd(5) +
        String(e.silver_medals).padEnd(5) +
        String(e.bronze_medals).padEnd(5) +
        `${Number(e.win_rate).toFixed(1)}%`
      );
    });
    lines.push('', `Généré le ${new Date().toLocaleString('fr-FR')} — ${filtered.length} athlètes`);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `classements_federaux_${season}_${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main id="main-content" className="max-w-7xl mx-auto px-4 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center shadow-sm">
                <Trophy className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Classements Fédéraux</h1>
                <p className="text-sm text-slate-500">Palmarès par type de compétition, catégorie d'âge et niveau de ceinture</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={fetchRankings}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-sm hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-sm hover:bg-slate-50 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Exporter</span>
            </button>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {[
            { icon: '🥇', label: 'Médailles Or', value: kpis.totalGold, color: 'bg-yellow-50 border-yellow-200 text-yellow-700' },
            { icon: '🥈', label: 'Médailles Argent', value: kpis.totalSilver, color: 'bg-slate-50 border-slate-200 text-slate-600' },
            { icon: '🥉', label: 'Médailles Bronze', value: kpis.totalBronze, color: 'bg-orange-50 border-orange-200 text-orange-700' },
            { icon: null, label: 'Taux de Victoire Moy.', value: `${kpis.avgWinRate.toFixed(1)}%`, color: 'bg-emerald-50 border-emerald-200 text-emerald-700', iconComp: <Target className="w-4 h-4" /> },
            { icon: null, label: 'Athlètes Classés', value: kpis.totalAthletes, color: 'bg-blue-50 border-blue-200 text-blue-700', iconComp: <Users className="w-4 h-4" /> },
            { icon: null, label: 'Participations', value: kpis.totalComps, color: 'bg-violet-50 border-violet-200 text-violet-700', iconComp: <Zap className="w-4 h-4" /> },
          ].map((kpi, i) => (
            <div key={i} className={`rounded-xl border p-3 ${kpi.color}`}>
              <div className="flex items-center gap-1.5 mb-1">
                {kpi.icon ? <span className="text-base">{kpi.icon}</span> : kpi.iconComp}
                <span className="text-xs font-medium opacity-80 leading-tight">{kpi.label}</span>
              </div>
              <p className="text-xl font-bold">{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {[
            { key: 'rankings', label: 'Classements', icon: Trophy },
            { key: 'trends', label: 'Tendances Saisonnières', icon: TrendingUp },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key as 'rankings' | 'trends')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeTab === key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'rankings' && (
          <>
            {/* ── Filters ── */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                {/* Search */}
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher athlète, club, ligue..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                  />
                </div>

                {/* Season quick select */}
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                  <select
                    value={season}
                    onChange={(e) => setSeason(e.target.value)}
                    className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white text-slate-700"
                  >
                    {seasonOptions.map((s) => <option key={s} value={s}>{getSeasonOptionLabel(s)}</option>)}
                  </select>
                </div>

                {/* Toggle advanced filters */}
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    showFilters ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Filter className="w-4 h-4" />
                  Filtres avancés
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {showFilters && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-slate-100">
                  <SelectFilter label="Type de compétition" value={compType} options={COMP_TYPES} onChange={setCompType} />
                  <SelectFilter label="Catégorie d'âge" value={ageGroup} options={AGE_GROUPS} onChange={setAgeGroup} />
                  <SelectFilter label="Niveau de ceinture" value={beltLevel} options={BELT_LEVELS} onChange={setBeltLevel} />
                  <SelectFilter label="Genre" value={gender} options={GENDERS} onChange={setGender} />
                </div>
              )}

              {/* Active filter chips */}
              {(compType !== 'Tous' || ageGroup !== 'Tous' || beltLevel !== 'Tous' || gender !== 'Tous') && (
                <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-slate-100">
                  {compType !== 'Tous' && (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${COMP_TYPE_COLORS[compType]}`}>
                      {compType}
                      <button onClick={() => setCompType('Tous')} className="ml-1 hover:opacity-70">×</button>
                    </span>
                  )}
                  {ageGroup !== 'Tous' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                      {ageGroup}
                      <button onClick={() => setAgeGroup('Tous')} className="ml-1 hover:opacity-70">×</button>
                    </span>
                  )}
                  {beltLevel !== 'Tous' && (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${BELT_COLORS[beltLevel] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      {beltLevel}
                      <button onClick={() => setBeltLevel('Tous')} className="ml-1 hover:opacity-70">×</button>
                    </span>
                  )}
                  {gender !== 'Tous' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-pink-50 text-pink-700 border border-pink-200">
                      {gender}
                      <button onClick={() => setGender('Tous')} className="ml-1 hover:opacity-70">×</button>
                    </span>
                  )}
                  <button
                    onClick={() => { setCompType('Tous'); setAgeGroup('Tous'); setBeltLevel('Tous'); setGender('Tous'); }}
                    className="text-xs text-slate-500 hover:text-slate-700 underline"
                  >
                    Réinitialiser tout
                  </button>
                </div>
              )}
            </div>

            {/* ── Medal Distribution by Type ── */}
            {medalByType.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
                {medalByType.map((item) => (
                  <div key={item.type} className="bg-white border border-slate-200 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${COMP_TYPE_COLORS[item.type] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                        {item.type}
                      </span>
                      <Award className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-center">
                        <p className="text-xl font-bold text-yellow-600">{item.gold}</p>
                        <p className="text-xs text-slate-500">🥇 Or</p>
                      </div>
                      <div className="text-center">
                        <p className="text-xl font-bold text-slate-500">{item.silver}</p>
                        <p className="text-xs text-slate-500">🥈 Argent</p>
                      </div>
                      <div className="text-center">
                        <p className="text-xl font-bold text-orange-600">{item.bronze}</p>
                        <p className="text-xs text-slate-500">🥉 Bronze</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── Rankings Table ── */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart2 className="w-4 h-4 text-slate-400" />
                  <span className="text-sm font-semibold text-slate-700">
                    {filtered.length} athlète{filtered.length !== 1 ? 's' : ''} classé{filtered.length !== 1 ? 's' : ''}
                  </span>
                </div>
                <span className="text-xs text-slate-400">Saison {season}</span>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw className="w-6 h-6 text-primary-500 animate-spin" />
                  <span className="ml-2 text-slate-500 text-sm">Chargement des classements...</span>
                </div>
              ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <Trophy className="w-12 h-12 text-slate-200 mb-3" />
                  <p className="text-slate-500 font-medium">Aucun classement disponible</p>
                  <p className="text-slate-400 text-sm mt-1">Modifiez les filtres ou sélectionnez une autre saison</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide w-16">Rang</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Type</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Catégorie</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden xl:table-cell">Ceinture</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Médailles</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Pts</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Win%</th>
                        <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Évol.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {filtered.map((entry) => (
                        <tr
                          key={entry.id}
                          className={`hover:bg-slate-50/70 transition-colors ${entry.rank_position <= 3 ? 'bg-yellow-50/20' : ''}`}
                        >
                          <td className="px-4 py-3">
                            <RankBadge rank={entry.rank_position} />
                          </td>
                          <td className="px-4 py-3">
                            <div>
                              <p className="font-semibold text-slate-800 leading-tight">{entry.athlete_name}</p>
                              <p className="text-xs text-slate-500 mt-0.5">{entry.club_name ?? '—'}</p>
                            </div>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${COMP_TYPE_COLORS[entry.competition_type] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                              {entry.competition_type}
                            </span>
                          </td>
                          <td className="px-4 py-3 hidden lg:table-cell">
                            <span className="text-slate-600 text-xs">{entry.category_name}</span>
                          </td>
                          <td className="px-4 py-3 hidden xl:table-cell">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${BELT_COLORS[entry.belt_level] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                              {entry.belt_level.replace('Ceinture ', '')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <MedalCount gold={entry.gold_medals} silver={entry.silver_medals} bronze={entry.bronze_medals} />
                          </td>
                          <td className="px-4 py-3 text-right hidden sm:table-cell">
                            <span className="font-bold text-slate-700">{entry.total_points}</span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <WinRateBar rate={Number(entry.win_rate)} />
                          </td>
                          <td className="px-4 py-3 text-center hidden sm:table-cell">
                            <RankDelta delta={entry.rank_delta} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'trends' && (
          <div className="space-y-6">
            {/* Participations par mois */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-5">
                <BarChart2 className="w-5 h-5 text-primary-500" />
                <div>
                  <h2 className="text-base font-bold text-slate-800">Participations par Mois — Saison {season}</h2>
                  <p className="text-xs text-slate-500">Nombre de participations par type de compétition</p>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={SEASONAL_TRENDS} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 }}
                    cursor={{ fill: '#f8fafc' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="kyorugi" name="Kyorugi" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="poomsae" name="Poomsae" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="casse" name="Casse" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Taux de victoire par mois */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-5">
                <TrendingUp className="w-5 h-5 text-emerald-500" />
                <div>
                  <h2 className="text-base font-bold text-slate-800">Évolution du Taux de Victoire — Saison {season}</h2>
                  <p className="text-xs text-slate-500">Taux de victoire moyen (%) par type de compétition</p>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={WIN_RATE_TREND}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[40, 90]} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip
                    contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 }}
                    formatter={(v: number) => [`${v}%`]}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="kyorugi" name="Kyorugi" stroke="#ef4444" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                  <Line type="monotone" dataKey="poomsae" name="Poomsae" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                  <Line type="monotone" dataKey="casse" name="Casse" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Summary cards per season */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-5">
                <Star className="w-5 h-5 text-yellow-500" />
                <div>
                  <h2 className="text-base font-bold text-slate-800">Comparaison Inter-Saisons</h2>
                  <p className="text-xs text-slate-500">Évolution des performances sur les dernières saisons</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { season: '2025', athletes: 847, medals: 1243, winRate: 68.4, trend: 'up' },
                  { season: '2024', athletes: 712, medals: 1087, winRate: 65.1, trend: 'up' },
                  { season: '2023', athletes: 634, medals: 921, winRate: 62.8, trend: 'up' },
                  { season: '2022', athletes: 589, medals: 834, winRate: 60.3, trend: 'neutral' },
                ].map((s) => (
                  <div key={s.season} className={`rounded-xl border p-4 ${s.season === season ? 'border-primary-300 bg-primary-50/40' : 'border-slate-200 bg-slate-50/50'}`}>
                    <div className="flex items-center justify-between mb-3">
                      <span className={`text-sm font-bold ${s.season === season ? 'text-primary-700' : 'text-slate-700'}`}>{s.season}</span>
                      {s.trend === 'up' ? <TrendingUp className="w-4 h-4 text-emerald-500" /> : <Minus className="w-4 h-4 text-slate-400" />}
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Athlètes</span>
                        <span className="font-semibold text-slate-700">{s.athletes}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Médailles</span>
                        <span className="font-semibold text-slate-700">{s.medals}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Win Rate Moy.</span>
                        <span className={`font-semibold ${s.winRate >= 65 ? 'text-emerald-600' : 'text-amber-600'}`}>{s.winRate}%</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
