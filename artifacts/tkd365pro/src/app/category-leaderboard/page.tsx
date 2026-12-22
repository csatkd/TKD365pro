'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { getAnnualSeasonOptions, getCurrentSeasonYear, getSeasonOptionLabel, LEGACY_SEASON_ARCHIVE_KEYS, useCurrentSeasonYear } from '@/lib/annualSeason';
import { Trophy, Search, RefreshCw, Download, ChevronDown, ArrowUp, ArrowDown, Minus, Users, Star, BarChart2, Crown } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface LeaderboardEntry {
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

interface CategoryGroup {
  key: string;
  label: string;
  gender: string;
  age_group: string;
  weight_class: string | null;
  competition_type: string;
  entries: LeaderboardEntry[];
}

// ─── Constants ────────────────────────────────────────────────────────────────
const GENDERS = ['Tous', 'Hommes', 'Femmes', 'Mixte'];
const AGE_GROUPS = ['Tous', 'Cadet', 'Junior', 'Senior', 'Vétéran'];
const COMP_TYPES = ['Tous', 'Kyorugi', 'Poomsae'];
const VIEW_MODES = [
  { key: 'grouped', label: 'Par Catégorie' },
  { key: 'flat', label: 'Classement Global' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-0.5 text-slate-400 text-xs"><Minus className="w-3 h-3" /></span>;
  if (delta > 0) return <span className="flex items-center gap-0.5 text-emerald-500 text-xs font-semibold"><ArrowUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-0.5 text-red-400 text-xs font-semibold"><ArrowDown className="w-3 h-3" />{delta}</span>;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-yellow-50 border-2 border-yellow-300">🥇</div>;
  if (rank === 2) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-slate-50 border-2 border-slate-300">🥈</div>;
  if (rank === 3) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-orange-50 border-2 border-orange-300">🥉</div>;
  return (
    <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold bg-slate-100 text-slate-600 border border-slate-200">
      {rank}
    </div>
  );
}

function GenderBadge({ gender }: { gender: string }) {
  const map: Record<string, string> = {
    'Hommes': 'bg-blue-100 text-blue-700',
    'Femmes': 'bg-pink-100 text-pink-700',
    'Mixte': 'bg-purple-100 text-purple-700',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${map[gender] ?? 'bg-slate-100 text-slate-600'}`}>
      {gender}
    </span>
  );
}

function AgeBadge({ age }: { age: string }) {
  const map: Record<string, string> = {
    'Cadet': 'bg-green-100 text-green-700',
    'Junior': 'bg-teal-100 text-teal-700',
    'Senior': 'bg-indigo-100 text-indigo-700',
    'Vétéran': 'bg-amber-100 text-amber-700',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${map[age] ?? 'bg-slate-100 text-slate-600'}`}>
      {age}
    </span>
  );
}

function TypeBadge({ type }: { type: string }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${type === 'Kyorugi' ? 'bg-red-100 text-red-700' : 'bg-violet-100 text-violet-700'}`}>
      {type}
    </span>
  );
}

function MedalCount({ gold, silver, bronze }: { gold: number; silver: number; bronze: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="flex items-center gap-0.5 text-yellow-600 font-semibold text-sm">🥇{gold}</span>
      <span className="flex items-center gap-0.5 text-slate-500 font-semibold text-sm">🥈{silver}</span>
      <span className="flex items-center gap-0.5 text-orange-500 font-semibold text-sm">🥉{bronze}</span>
    </div>
  );
}

// ─── Stats Bar ────────────────────────────────────────────────────────────────
function StatsBar({ entries }: { entries: LeaderboardEntry[] }) {
  const totalGold = entries.reduce((s, e) => s + e.gold_medals, 0);
  const totalSilver = entries.reduce((s, e) => s + e.silver_medals, 0);
  const totalBronze = entries.reduce((s, e) => s + e.bronze_medals, 0);
  const totalPoints = entries.reduce((s, e) => s + e.total_points, 0);
  const uniqueCategories = new Set(entries.map(e => e.category_name)).size;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
      {[
        { label: 'Athlètes', value: entries.length, icon: <Users className="w-4 h-4 text-indigo-500" />, color: 'bg-indigo-50 border-indigo-100' },
        { label: 'Catégories', value: uniqueCategories, icon: <BarChart2 className="w-4 h-4 text-violet-500" />, color: 'bg-violet-50 border-violet-100' },
        { label: 'Médailles Or', value: totalGold, icon: <span className="text-base">🥇</span>, color: 'bg-yellow-50 border-yellow-100' },
        { label: 'Médailles Argent', value: totalSilver, icon: <span className="text-base">🥈</span>, color: 'bg-slate-50 border-slate-200' },
        { label: 'Points Cumulés', value: totalPoints.toLocaleString('fr-FR'), icon: <Star className="w-4 h-4 text-amber-500" />, color: 'bg-amber-50 border-amber-100' },
      ].map((stat, i) => (
        <div key={i} className={`rounded-xl border p-3 flex items-center gap-3 ${stat.color}`}>
          <div className="shrink-0">{stat.icon}</div>
          <div>
            <div className="text-lg font-bold text-slate-800 leading-tight">{stat.value}</div>
            <div className="text-xs text-slate-500">{stat.label}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Athlete Row ──────────────────────────────────────────────────────────────
function AthleteRow({ entry, showCategory }: { entry: LeaderboardEntry; showCategory?: boolean }) {
  return (
    <div className={`flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0 ${entry.rank_position <= 3 ? 'bg-gradient-to-r from-yellow-50/30 to-transparent' : ''}`}>
      <RankBadge rank={entry.rank_position} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-slate-800 text-sm">{entry.athlete_name}</span>
          {showCategory && (
            <span className="text-xs text-slate-400 truncate">{entry.category_name}</span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-xs text-slate-500 truncate">{entry.club_name ?? '—'}</span>
          {entry.ligue_name && <span className="text-xs text-slate-400">· {entry.ligue_name}</span>}
          <span className="text-xs text-slate-400 italic">{entry.belt_level}</span>
        </div>
      </div>
      <div className="hidden sm:flex items-center gap-4 shrink-0">
        <MedalCount gold={entry.gold_medals} silver={entry.silver_medals} bronze={entry.bronze_medals} />
        <div className="text-right min-w-[60px]">
          <div className="text-sm font-bold text-indigo-700">{entry.total_points} pts</div>
          <div className="text-xs text-slate-400">{entry.total_competitions} comp.</div>
        </div>
        <div className="min-w-[36px] text-right">
          <RankDelta delta={entry.rank_delta} />
        </div>
      </div>
      {/* Mobile compact */}
      <div className="flex sm:hidden flex-col items-end gap-0.5 shrink-0">
        <span className="text-sm font-bold text-indigo-700">{entry.total_points} pts</span>
        <MedalCount gold={entry.gold_medals} silver={entry.silver_medals} bronze={entry.bronze_medals} />
      </div>
    </div>
  );
}

// ─── Category Card ────────────────────────────────────────────────────────────
function CategoryCard({ group, defaultExpanded }: { group: CategoryGroup; defaultExpanded: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const top3 = group.entries.slice(0, 3);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition-colors"
      >
        <div className="flex items-center gap-3 flex-wrap">
          <Crown className="w-4 h-4 text-amber-500 shrink-0" />
          <span className="font-semibold text-slate-800 text-sm">{group.label}</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <GenderBadge gender={group.gender} />
            <AgeBadge age={group.age_group} />
            <TypeBadge type={group.competition_type} />
            {group.weight_class && (
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">{group.weight_class}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {/* Mini podium */}
          <div className="hidden md:flex items-center gap-1">
            {top3.map((e, i) => (
              <span key={e.id} className="text-xs text-slate-500 font-medium">
                {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} {e.athlete_name.split(' ')[0]}
              </span>
            ))}
          </div>
          <span className="text-xs text-slate-400 font-medium">{group.entries.length} athlètes</span>
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {/* Entries */}
      {expanded && (
        <div className="border-t border-slate-100">
          {/* Column headers */}
          <div className="hidden sm:flex items-center gap-3 px-4 py-2 bg-slate-50 border-b border-slate-100 text-xs text-slate-400 font-medium">
            <div className="w-8 shrink-0">Rang</div>
            <div className="flex-1">Athlète / Club</div>
            <div className="w-32 text-center">Médailles</div>
            <div className="w-20 text-right">Points</div>
            <div className="w-10 text-right">Δ Rang</div>
          </div>
          {group.entries.map(entry => (
            <AthleteRow key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function CategoryLeaderboardPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();
  const currentSeasonYear = useCurrentSeasonYear();
  const seasonOptions = [...getAnnualSeasonOptions(currentSeasonYear), ...LEGACY_SEASON_ARCHIVE_KEYS];
  const previousCurrentSeasonYear = useRef(currentSeasonYear);

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filterGender, setFilterGender] = useState('Tous');
  const [filterAge, setFilterAge] = useState('Tous');
  const [filterType, setFilterType] = useState('Tous');
  const [filterSeason, setFilterSeason] = useState(() => String(getCurrentSeasonYear()));
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [sortBy, setSortBy] = useState<'points' | 'gold' | 'total_medals'>('points');

  useEffect(() => {
    const previousYear = String(previousCurrentSeasonYear.current);
    setFilterSeason((selected) => selected === previousYear ? String(currentSeasonYear) : selected);
    previousCurrentSeasonYear.current = currentSeasonYear;
  }, [currentSeasonYear]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('historical_leaderboard')
        .select('*')
        .eq('season', filterSeason)
        .order('rank_position', { ascending: true });

      if (filterGender !== 'Tous') query = query.eq('gender', filterGender);
      if (filterAge !== 'Tous') query = query.eq('age_group', filterAge);
      if (filterType !== 'Tous') query = query.eq('competition_type', filterType);

      const { data, error } = await query;
      if (error) {
        addToast('Erreur lors du chargement du classement', 'error');
        return;
      }
      setEntries(data ?? []);
    } finally {
      setLoading(false);
    }
  }, [filterGender, filterAge, filterType, filterSeason]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Derived data ──────────────────────────────────────────────────────────
  const filtered = entries.filter(e => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      e.athlete_name.toLowerCase().includes(q) ||
      (e.club_name ?? '').toLowerCase().includes(q) ||
      (e.ligue_name ?? '').toLowerCase().includes(q) ||
      e.category_name.toLowerCase().includes(q)
    );
  });

  // Sort flat view
  const sortedFlat = [...filtered].sort((a, b) => {
    if (sortBy === 'gold') return b.gold_medals - a.gold_medals || b.total_points - a.total_points;
    if (sortBy === 'total_medals') return (b.gold_medals + b.silver_medals + b.bronze_medals) - (a.gold_medals + a.silver_medals + a.bronze_medals);
    return b.total_points - a.total_points;
  }).map((e, i) => ({ ...e, rank_position: i + 1 }));

  // Group by category
  const categoryGroups: CategoryGroup[] = [];
  const groupMap = new Map<string, LeaderboardEntry[]>();
  filtered.forEach(e => {
    const key = `${e.competition_type}__${e.gender}__${e.age_group}__${e.weight_class ?? 'null'}`;
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(e);
  });
  groupMap.forEach((groupEntries, key) => {
    const [compType, gender, ageGroup, weightClass] = key.split('__');
    const sorted = [...groupEntries].sort((a, b) => {
      if (sortBy === 'gold') return b.gold_medals - a.gold_medals;
      if (sortBy === 'total_medals') return (b.gold_medals + b.silver_medals + b.bronze_medals) - (a.gold_medals + a.silver_medals + a.bronze_medals);
      return b.total_points - a.total_points;
    }).map((e, i) => ({ ...e, rank_position: i + 1 }));

    const label = weightClass !== 'null'
      ? `${weightClass} — ${ageGroup} ${gender} (${compType})`
      : `${ageGroup} ${gender} — ${compType}`;

    categoryGroups.push({
      key,
      label,
      gender,
      age_group: ageGroup,
      weight_class: weightClass !== 'null' ? weightClass : null,
      competition_type: compType,
      entries: sorted,
    });
  });
  categoryGroups.sort((a, b) => a.label.localeCompare(b.label));

  // ─── Export ────────────────────────────────────────────────────────────────
  const handleExport = () => {
    const lines: string[] = [];
    lines.push(`CLASSEMENT PAR CATÉGORIE — ${COUNTRY_PROFILE.federation.name.toUpperCase()}`);
    lines.push(`Saison: ${filterSeason} | Genre: ${filterGender} | Âge: ${filterAge} | Type: ${filterType}`);
    lines.push('='.repeat(100));
    lines.push('');
    if (viewMode === 'grouped') {
      categoryGroups.forEach(g => {
        lines.push(`\n── ${g.label} ──`);
        lines.push('Rang'.padEnd(6) + 'Athlète'.padEnd(30) + 'Club'.padEnd(25) + 'Or'.padEnd(5) + 'Arg'.padEnd(5) + 'Bro'.padEnd(5) + 'Points');
        g.entries.forEach(e => {
          lines.push(
            String(e.rank_position).padEnd(6) +
            e.athlete_name.padEnd(30) +
            (e.club_name ?? '—').padEnd(25) +
            String(e.gold_medals).padEnd(5) +
            String(e.silver_medals).padEnd(5) +
            String(e.bronze_medals).padEnd(5) +
            String(e.total_points)
          );
        });
      });
    } else {
      lines.push('Rang'.padEnd(6) + 'Athlète'.padEnd(30) + 'Club'.padEnd(25) + 'Catégorie'.padEnd(30) + 'Or'.padEnd(5) + 'Arg'.padEnd(5) + 'Bro'.padEnd(5) + 'Points');
      sortedFlat.forEach(e => {
        lines.push(
          String(e.rank_position).padEnd(6) +
          e.athlete_name.padEnd(30) +
          (e.club_name ?? '—').padEnd(25) +
          e.category_name.padEnd(30) +
          String(e.gold_medals).padEnd(5) +
          String(e.silver_medals).padEnd(5) +
          String(e.bronze_medals).padEnd(5) +
          String(e.total_points)
        );
      });
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `classement-categories-${filterSeason}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Export téléchargé', 'success');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Trophy className="w-6 h-6 text-amber-500" />
              <h1 className="text-2xl font-bold text-slate-900">Classement par Catégorie</h1>
            </div>
            <p className="text-sm text-slate-500">Points cumulés et médailles sur toutes les compétitions fédérales</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
            >
              <Download className="w-4 h-4" />
              Exporter
            </button>
          </div>
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 mb-5">
          <div className="flex flex-wrap gap-3 items-center">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, catégorie…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>

            {/* Season */}
            <div className="relative">
              <select
                value={filterSeason}
                onChange={e => setFilterSeason(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
              >
                {seasonOptions.map(s => <option key={s} value={s}>{getSeasonOptionLabel(s)}</option>)}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Gender */}
            <div className="relative">
              <select
                value={filterGender}
                onChange={e => setFilterGender(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
              >
                {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Age */}
            <div className="relative">
              <select
                value={filterAge}
                onChange={e => setFilterAge(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
              >
                {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Type */}
            <div className="relative">
              <select
                value={filterType}
                onChange={e => setFilterType(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
              >
                {COMP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            {/* Sort */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as typeof sortBy)}
                className="appearance-none pl-3 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
              >
                <option value="points">Trier: Points</option>
                <option value="gold">Trier: Médailles Or</option>
                <option value="total_medals">Trier: Total Médailles</option>
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* View mode toggle */}
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-100">
            <span className="text-xs text-slate-500 font-medium">Vue :</span>
            {VIEW_MODES.map(m => (
              <button
                key={m.key}
                onClick={() => setViewMode(m.key as 'grouped' | 'flat')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${viewMode === m.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Stats ── */}
        <StatsBar entries={filtered} />

        {/* ── Loading ── */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <RefreshCw className="w-6 h-6 text-indigo-500 animate-spin" />
            <span className="ml-2 text-slate-500">Chargement du classement…</span>
          </div>
        )}

        {/* ── Empty ── */}
        {!loading && filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Trophy className="w-12 h-12 text-slate-300 mb-3" />
            <p className="text-slate-500 font-medium">Aucun résultat trouvé</p>
            <p className="text-slate-400 text-sm mt-1">Modifiez les filtres pour afficher le classement</p>
          </div>
        )}

        {/* ── Grouped View ── */}
        {!loading && filtered.length > 0 && viewMode === 'grouped' && (
          <div className="space-y-4">
            {categoryGroups.map((group, idx) => (
              <CategoryCard key={group.key} group={group} defaultExpanded={idx < 3} />
            ))}
          </div>
        )}

        {/* ── Flat View ── */}
        {!loading && filtered.length > 0 && viewMode === 'flat' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Column headers */}
            <div className="hidden sm:flex items-center gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs text-slate-500 font-semibold uppercase tracking-wide">
              <div className="w-8 shrink-0">Rang</div>
              <div className="flex-1">Athlète / Club</div>
              <div className="w-40 text-center">Catégorie</div>
              <div className="w-32 text-center">Médailles</div>
              <div className="w-20 text-right">Points</div>
              <div className="w-10 text-right">Δ</div>
            </div>
            {sortedFlat.map(entry => (
              <div key={entry.id} className={`flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0 ${entry.rank_position <= 3 ? 'bg-gradient-to-r from-yellow-50/30 to-transparent' : ''}`}>
                <RankBadge rank={entry.rank_position} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-800 text-sm">{entry.athlete_name}</div>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-xs text-slate-500">{entry.club_name ?? '—'}</span>
                    <GenderBadge gender={entry.gender} />
                    <AgeBadge age={entry.age_group} />
                    <TypeBadge type={entry.competition_type} />
                  </div>
                </div>
                <div className="hidden sm:block w-40 text-center">
                  <span className="text-xs text-slate-500 truncate block">{entry.category_name}</span>
                </div>
                <div className="hidden sm:block w-32 text-center">
                  <MedalCount gold={entry.gold_medals} silver={entry.silver_medals} bronze={entry.bronze_medals} />
                </div>
                <div className="text-right min-w-[60px]">
                  <div className="text-sm font-bold text-indigo-700">{entry.total_points} pts</div>
                  <div className="text-xs text-slate-400">{entry.total_competitions} comp.</div>
                </div>
                <div className="hidden sm:block w-10 text-right">
                  <RankDelta delta={entry.rank_delta} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
